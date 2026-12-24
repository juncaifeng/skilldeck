const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = process.cwd();
const TARGET_DIR = path.resolve(ROOT, process.env.TARGET_DIR || 'target/debug');
const EXT = process.platform === 'win32' ? '.exe' : '';
const SERVER_BIN = path.join(TARGET_DIR, `skilldeck-server${EXT}`);
const CLI_BIN = path.join(TARGET_DIR, `skills${EXT}`);
const OUT_DIR = path.join(ROOT, 'docs', 'assets');
const PORT = 18090;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'snapshot-token';

function run(cmd, args, opts = {}) {
  const p = spawnSync(cmd, args, { encoding: 'utf-8', ...opts });
  if (p.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed (${p.status}):\n${p.stdout}\n${p.stderr}`);
  }
  return p;
}

function writeSkill(dir, rel, meta) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const fm = [
    '---',
    `name: ${meta.id}`,
    `title: ${meta.title}`,
    `description: ${meta.desc}`,
    `version: ${meta.version}`,
    `tags: [${meta.tags.join(', ')}]`,
    `group: ${meta.group}`,
    '---',
    '',
    `# ${meta.title}`,
    '',
    meta.body,
    '',
  ].join('\n');
  fs.writeFileSync(full, fm, 'utf-8');
  fs.mkdirSync(path.join(path.dirname(full), 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(full), 'scripts', 'run.py'), `print('${meta.id} helper')\n`, 'utf-8');
}

async function clearToasts(page) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((el) => el.remove()));
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-snap-'));
  const home = path.join(tmp, 'home');
  const repo = path.join(tmp, 'fixture-repo');
  fs.mkdirSync(repo, { recursive: true });

  writeSkill(repo, 'skills/pdf-extract/SKILL.md', {
    id: 'pdf-extract', title: 'PDF 文档提取', version: '2.4.1', group: '文档',
    desc: '从扫描件与复杂版式 PDF 中提取表格、页眉页脚与结构化正文，输出 Markdown 或 JSON。',
    tags: ['PDF', '解析'], body: '## 使用步骤\n\n1. 读取输入 PDF 页面结构。\n2. 识别表格区域并导出为 Markdown。\n3. 保留页眉页脚引用信息。',
  });
  writeSkill(repo, 'skills/docx-compose/SKILL.md', {
    id: 'docx-compose', title: 'Word 排版生成', version: '1.8.0', group: '文档',
    desc: '按样式模板生成排版规整的 Word 文档，支持目录、页眉、批注与多级编号。',
    tags: ['DOCX', '排版'], body: '## 样式映射\n\n支持标题层级自动映射到 Word 样式库。',
  });
  writeSkill(repo, 'skills/git-commit-helper/SKILL.md', {
    id: 'git-commit-helper', title: 'Git 提交助手', version: '3.1.0', group: '开发',
    desc: '读取暂存区 diff，归纳变更意图并生成符合 Conventional Commits 规范的提交说明。',
    tags: ['Git', '提交'], body: '## 提交格式\n\ntype(scope): subject',
  });
  writeSkill(repo, 'skills/sql-query-optimizer/SKILL.md', {
    id: 'sql-query-optimizer', title: 'SQL 查询优化', version: '0.12.0', group: '数据',
    desc: '结合执行计划定位慢查询根因，给出索引调整、分页改写与子查询展开方案。',
    tags: ['SQL', '性能'], body: '## 执行计划检查\n\n优先检查全表扫描与嵌套循环。',
  });
  writeSkill(repo, 'ops/docker-compose-doctor/SKILL.md', {
    id: 'docker-compose-doctor', title: 'Compose 诊断', version: '2.0.5', group: '运维',
    desc: '解析 compose 配置并汇总服务健康检查、端口冲突与卷挂载异常。',
    tags: ['Docker', '诊断'], body: '## 诊断项\n\n端口冲突、健康检查超时、只读挂载。',
  });
  writeSkill(repo, 'skills/xlsx-analyst/SKILL.md', {
    id: 'xlsx-analyst', title: '表格数据分析', version: '2.2.0', group: '数据',
    desc: '读取多工作表数据，识别缺失值与异常分布，生成透视汇总与可复用公式。',
    tags: ['Excel', '分析'], body: '## 透视汇总\n\n支持按字段分组聚合。',
  });

  run('git', ['init', '-b', 'main'], { cwd: repo });
  run('git', ['config', 'user.name', 'Snapshot Fixture'], { cwd: repo });
  run('git', ['config', 'user.email', 'snapshot@skilldeck.local'], { cwd: repo });
  run('git', ['add', '.'], { cwd: repo });
  run('git', ['commit', '-m', 'snapshot fixture'], { cwd: repo });

  const fileUrl = require('url').pathToFileURL(repo).href;
  const cliEnv = { ...process.env, SKILLDECK_NO_SEED: '1', SKILLDECK_NO_AUTOSYNC: '1' };
  run(CLI_BIN, ['--home', home, 'repo', 'add', fileUrl, '--branch', 'main', '--alias', 'Skills 示例仓库'], { env: cliEnv });
  run(CLI_BIN, ['--home', home, 'publish', '--yes'], { env: cliEnv });

  const logPath = path.join(tmp, 'server.log');
  const logFd = fs.openSync(logPath, 'w');
  const server = spawn(SERVER_BIN, [
    '--host', '127.0.0.1', '--port', String(PORT), '--home', home, '--auth-token', TOKEN,
  ], { env: { ...cliEnv, SKILLDECK_HOME: home }, stdio: ['ignore', logFd, logFd] });

  let browser;
  try {
    // Wait for HTTP ready
    const start = Date.now();
    while (Date.now() - start < 30000) {
      try {
        const r = await fetch(`${BASE}/api/health`);
        if (r.ok) break;
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 300));
    }

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 920 },
      locale: 'zh-CN',
      colorScheme: 'dark',
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(`${BASE}/?token=${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.skill-card', { timeout: 30000 });
    await page.waitForTimeout(600);
    const initialCards = await page.locator('.skill-card').count();
    if (initialCards < 6) throw new Error(`expected >=6 cards, got ${initialCards}`);

    await clearToasts(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'ui.png') });

    // Search filter
    await page.fill('#browse-search', 'PDF');
    await page.waitForFunction(() => {
      const cards = document.querySelectorAll('#skill-results .skill-card');
      return cards.length >= 1 && cards.length < 6;
    }, null, { timeout: 15000 });
    const filteredCards = await page.locator('#skill-results .skill-card').count();
    await page.fill('#browse-search', '');
    await page.waitForFunction(() => document.querySelectorAll('#skill-results .skill-card').length >= 6, null, { timeout: 15000 });

    // Copy button writes to real clipboard
    await page.locator('.skill-card .copy-main').first().click();
    await page.waitForSelector('.toast', { timeout: 10000 });
    const clipText = await page.evaluate(() => navigator.clipboard.readText());
    if (!clipText) throw new Error('clipboard was empty after copy action');

    // Detail drawer reads real SKILL.md
    await page.locator('.skill-name-btn').first().click();
    await page.waitForSelector('#skill-detail-dialog[open]', { timeout: 10000 });
    await page.click('[data-action="drawer-content-tab"][data-tab="body"]');
    await page.waitForSelector('#skill-detail-content .markdown-preview', { timeout: 20000 });
    const mdText = await page.locator('#skill-detail-content .markdown-preview').innerText();
    if (!mdText.includes('使用步骤') && !mdText.includes('#')) {
      throw new Error('drawer markdown body did not contain expected SKILL.md content: ' + mdText.slice(0, 200));
    }
    await page.click('[data-action="drawer-content-tab"][data-tab="frontmatter"]');
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#skill-detail-content .code-pre')).some((el) => el.innerText.includes('name:')), null, { timeout: 10000 });
    await page.click('[data-action="drawer-content-tab"][data-tab="body"]');
    await clearToasts(page);
    await page.evaluate(() => { const el = document.querySelector('#skill-detail-content .markdown-preview'); if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' }); });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, 'ui-drawer.png') });
    await page.click('[data-dialog="skill-detail-dialog"][data-action="close-dialog"]');
    await page.waitForFunction(() => !document.getElementById('skill-detail-dialog').open);

    // Admin workspace + validation guard
    await page.click('[data-action="switch-workspace"][data-ws="admin"]');
    await page.waitForSelector('.repo-row', { timeout: 15000 });
    const repoText = await page.locator('.repo-row').first().innerText();
    if (!repoText.includes('已同步')) throw new Error('expected repo status 已同步, got: ' + repoText);
    await clearToasts(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'ui-admin.png') });

    await page.click('[data-action="open-repo-dialog"]');
    await page.fill('#repo-url', 'not-a-valid-git-url');
    await page.click('#repo-submit-btn');
    await page.waitForSelector('#err-repo-url:not([hidden])');
    await page.click('#repo-cancel-btn');

    // Settings real connection tests against MinIO + Meilisearch containers on runner
    await page.click('[data-nav="settings"]');
    await page.waitForSelector('#view-settings .settings-panels');
    await page.click('[data-action="set-storage-backend"][data-val="minio"]');
    await page.fill('#inp-storage-minio-endpoint', 'http://127.0.0.1:9000');
    await page.fill('#inp-storage-minio-bucket', 'skilldeck-assets');
    await page.fill('#inp-storage-minio-accessKey', 'minioadmin');
    await page.fill('#inp-storage-minio-secretKey', 'minioadmin');
    await page.click('#test-minio-btn');
    await page.waitForSelector('#minio-test-result.test-ok', { timeout: 30000 });

    await page.click('[data-action="set-metadata-backend"][data-val="meilisearch"]');
    await page.fill('#inp-metadata-meilisearch-host', 'http://127.0.0.1:7700');
    await page.fill('#inp-metadata-meilisearch-index', 'skills_index');
    await page.click('#test-meili-btn');
    await page.waitForSelector('#meili-test-result.test-ok', { timeout: 30000 });

    // Vector section expanded (enabled by default) + save settings clears dirty banner
    await page.click('#settings-save-btn');
    await page.waitForFunction(() => document.getElementById('settings-banner').hidden === true, null, { timeout: 20000 });

    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.evaluate(() => { document.getElementById('main-area').scrollTop = 0; });
    await page.waitForTimeout(400);
    await clearToasts(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'ui-settings.png') });
    await page.evaluate(() => {
      const sec = document.getElementById('sec-metadata');
      if (sec) sec.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    await clearToasts(page);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT_DIR, 'ui-settings-meili.png') });

    if (pageErrors.length) {
      throw new Error('Uncaught browser page errors: ' + JSON.stringify(pageErrors));
    }
    if (consoleErrors.length) {
      throw new Error('Browser console errors: ' + JSON.stringify(consoleErrors));
    }

    const report = {
      ok: true,
      initialCards,
      filteredCards,
      clipboard: clipText.slice(0, 60),
      minioTest: 'passed real HeadBucket + read/write probe',
      meiliTest: 'passed real /health and /stats',
      pageErrors: pageErrors.length,
      consoleErrors: consoleErrors.length,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'snapshot-report.json'), JSON.stringify(report, null, 2), 'utf-8');
    console.log('SNAPSHOT & BROWSER E2E PASSED:', JSON.stringify(report));
  } catch (err) {
    console.error('SNAPSHOT FAILED:', err);
    if (fs.existsSync(logPath)) {
      console.error(fs.readFileSync(logPath, 'utf-8').slice(-5000));
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    fs.closeSync(logFd);
  }
})();
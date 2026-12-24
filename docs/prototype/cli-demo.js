(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const REDUCED = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ICONS = {
    copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  const icon = (name, size = 14) => `<svg class="od-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="--od-icon-size:${size}px">${ICONS[name] || ''}</svg>`;

  /* ---------- Simulated session state ---------- */
  const termRepos = [
    { name: 'anthropics/skills', url: 'https://github.com/anthropics/skills.git', branch: 'main', commit: 'a3f91c2', count: 12, synced: '2 分钟前' },
    { name: 'acme-corp/agent-skills', url: 'git@github.com:acme-corp/agent-skills.git', branch: 'release/2.4', commit: 'c19d077', count: 6, synced: '15 分钟前' }
  ];
  const termSkills = [
    { id: 'pdf-extract', title: 'PDF 文档提取', version: '2.4.1', repo: 'anthropics/skills', path: 'skills/pdf-extract/SKILL.md', desc: 'Extract tables, text and structured metadata from complex PDF files.', tags: ['pdf', 'parser', 'documents'], commit: 'a3f91c2' },
    { id: 'docx-compose', title: 'Word 排版生成', version: '1.8.0', repo: 'anthropics/skills', path: 'skills/docx-compose/SKILL.md', desc: 'Compose styled Word documents with headings, tables and TOC.', tags: ['docx', 'office'], commit: 'a3f91c2' },
    { id: 'mermaid-diagram', title: '架构图绘制', version: '1.4.7', repo: 'anthropics/skills', path: 'skills/mermaid-diagram/SKILL.md', desc: 'Generate Mermaid diagrams from system descriptions.', tags: ['mermaid', 'diagram'], commit: 'a3f91c2' },
    { id: 'git-commit-helper', title: 'Git 提交助手', version: '3.1.0', repo: 'anthropics/skills', path: 'skills/git-commit-helper/SKILL.md', desc: 'Generate conventional commit messages from staged diffs.', tags: ['git', 'commit'], commit: 'a3f91c2' },
    { id: 'code-review-pro', title: '代码审查专家', version: '1.9.3', repo: 'anthropics/skills', path: 'skills/code-review-pro/SKILL.md', desc: 'Review patches for edge cases, concurrency and resource leaks.', tags: ['review', 'security'], commit: 'a3f91c2' },
    { id: 'tauri-v2-plugin', title: 'Tauri 插件脚手架', version: '0.8.1', repo: 'acme-corp/agent-skills', path: 'dev/tauri-v2-plugin/SKILL.md', desc: 'Scaffold Tauri v2 plugins with permissions and Rust commands.', tags: ['tauri', 'rust'], commit: 'c19d077' },
    { id: 'meilisearch-sync', title: '搜索索引同步', version: '1.2.4', repo: 'acme-corp/agent-skills', path: 'metadata/meilisearch-sync/SKILL.md', desc: 'Sync local metadata records into a Meilisearch index.', tags: ['search', 'meilisearch'], commit: 'c19d077' },
    { id: 'minio-bucket-admin', title: 'MinIO 桶管理', version: '0.9.8', repo: 'acme-corp/agent-skills', path: 'storage/minio-bucket-admin/SKILL.md', desc: 'Inspect buckets, policies and multipart uploads via S3 API.', tags: ['minio', 's3'], commit: 'c19d077' },
    { id: 'sql-query-optimizer', title: 'SQL 查询优化', version: '0.12.0', repo: 'acme-corp/agent-skills', path: 'skills/sql-query-optimizer/SKILL.md', desc: 'Analyze EXPLAIN plans and suggest indexes and rewrites.', tags: ['sql', 'database'], commit: 'c19d077' }
  ];
  const termConfig = {
    storage: 'minio',
    metadata: 'meilisearch',
    minioEndpoint: 'http://127.0.0.1:9000',
    bucket: 'skilldeck-assets',
    meiliHost: 'http://127.0.0.1:7700',
    index: 'skills_index',
    localPath: '/var/lib/skilldeck/objects',
    metaDir: '/var/lib/skilldeck/metadata'
  };

  const COMPLETIONS = [
    'skills help', 'skills --version', 'skills doctor', 'skills list',
    'skills search pdf', 'skills search minio', 'skills info pdf-extract',
    'skills use pdf-extract', 'skills repo list', 'skills repo sync',
    'skills repo add https://github.com/open-skills/collection.git',
    'skills config get', 'skills config set storage local', 'skills config set storage minio',
    'skills config set metadata localjson', 'skills config set metadata meilisearch', 'skills clear'
  ];

  let busy = false;
  let abortToken = 0;
  const history = [];
  let historyIdx = -1;
  let draftInput = '';

  const input = $('#term-input');
  const linesBox = $('#term-lines');
  const scrollBox = $('#term-scroll');
  const statusEl = $('#term-status');

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, REDUCED ? Math.min(ms, 12) : ms));
  }
  function scrollBottom() {
    scrollBox.scrollTop = scrollBox.scrollHeight;
  }
  function line(html, cls = '') {
    const div = document.createElement('div');
    div.className = 'term-line' + (cls ? ' ' + cls : '');
    div.innerHTML = html;
    linesBox.appendChild(div);
    scrollBottom();
    return div;
  }
  function padEndAnsi(str, width) {
    return String(str) + ' '.repeat(Math.max(1, width - String(str).length));
  }
  function promptLabel() {
    return '<span class="t-prompt">dev@mac</span> <span class="t-path">skills</span> %';
  }
  function echoCommand(cmd) {
    line(`${promptLabel()} <span class="t-bold">${esc(cmd)}</span>`);
  }

  function setBusy(next, labelText) {
    busy = next;
    $$('[data-action="run-script"], [data-action="run-cmd"]').forEach((b) => { b.disabled = next; });
    $('#stop-script-btn').disabled = !next;
    input.readOnly = next;
    statusEl.textContent = next ? `● ${labelText || '正在演示'}…` : '● 就绪 · 空闲';
    statusEl.style.color = next ? '#F2CC60' : '#7EE787';
  }

  function progressBar(pct) {
    const total = 28;
    const filled = Math.round((pct / 100) * total);
    return '█'.repeat(filled) + '░'.repeat(total - filled);
  }

  /* ---------- Command implementations (async streaming) ---------- */
  async function runSyncProgress(url, token) {
    line(`<span class="t-dim">remote:</span> Enumerating objects: 148, done.`);
    await sleep(140);
    if (token !== abortToken) return false;
    line(`<span class="t-dim">remote:</span> Counting objects: 100% (148/148), done.`);
    line(`Receiving objects:   0% (1/148)`);
    const progLine = linesBox.lastElementChild;
    for (let p = 0; p <= 100; p += 20) {
      if (token !== abortToken) return false;
      progLine.innerHTML = `<span class="t-cyan">Receiving objects:</span> ${progressBar(p)} ${String(p).padStart(3, ' ')}% <span class="t-dim">(${Math.round(148 * p / 100)}/148)</span>`;
      scrollBottom();
      await sleep(110);
    }
    line(`<span class="t-ok">✔</span> 已拉取 SKILL.md 并写入元数据索引`);
    return true;
  }

  async function executeCommand(raw, token = abortToken) {
    const original = raw.trim();
    echoCommand(original);
    if (!original) return;

    // Normalize leading binary name
    let body = original.replace(/^(?:\.\/)?skills\s+/, '');
    if (body === original && /^skills$/i.test(original)) body = '';
    const tokens = (body.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || []).map((t) => t.replace(/^["']|["']$/g, ''));
    const cmd = (tokens[0] || '').toLowerCase();
    const sub = (tokens[1] || '').toLowerCase();

    if (cmd === 'clear') {
      linesBox.innerHTML = '';
      line('<span class="t-dim">终端已清空 · 输入 help 查看可用命令</span>');
      return;
    }

    if (cmd === '' || cmd === 'help' || cmd === '--help' || cmd === '-h') {
      line('<span class="t-bold">SkillDeck CLI</span> <span class="t-dim">v0.8.2 — 桌面端共用同一 Rust 内核，适合脚本与 CI 调用</span>');
      line('');
      line('<span class="t-cyan">用法</span>  skills <子命令> [参数] [--flags]');
      line('');
      line('<span class="t-cyan">命令列表</span>');
      const rows = [
        ['doctor', '检查本地运行环境、Git、对象存储与索引服务连通性'],
        ['repo list', '列出已配置的 Git 仓库及最近同步状态'],
        ['repo add <url>', '克隆 Git 仓库并扫描 SKILL.md（--branch 指定分支）'],
        ['repo sync [repo]', '增量同步指定仓库；省略参数时同步全部仓库'],
        ['list', '列出当前已索引的全部 Skills'],
        ['search <关键词>', '按 ID、标签或描述检索 Skills'],
        ['info <id>', '查看单个 Skill 的版本、来源与元数据'],
        ['use <id>', '解析调用对象（JSON）并复制到剪贴板'],
        ['config get', '查看当前 Storage / Metadata 配置（TOML 格式）'],
        ['config set storage <minio|local>', '切换对象存储后端'],
        ['config set metadata <meilisearch|localjson>', '切换元数据后端'],
        ['clear', '清空当前终端屏幕']
      ];
      rows.forEach(([c, d]) => line(`  <span class="t-ok">${esc(padEndAnsi(c, 40))}</span>${esc(d)}`));
      line('');
      line('<span class="t-dim">也可以省略前缀直接输入，例如：repo list 或 search pdf</span>');
      return;
    }

    if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
      line('<span class="t-bold">skills 0.8.2</span> (tauri-skill-runtime, commit 55ee02f, build 2026-12-24)');
      line('<span class="t-dim">rust 1.84.0 · git2 0.20 · serde_json 1.0</span>');
      return;
    }

    if (cmd === 'doctor') {
      line('<span class="t-dim">正在检查运行环境…</span>');
      await sleep(220);
      if (token !== abortToken) return;
      const checks = [
        ['Rust Runtime / Tauri Core', 'v2.4.1 正常', 34],
        ['Git CLI', 'git version 2.47.1 已就绪', 18],
        ['Storage (' + (termConfig.storage === 'minio' ? 'MinIO' : 'Local') + ')', termConfig.storage === 'minio' ? `连接正常 · bucket=${termConfig.bucket}` : `目录可写 · ${termConfig.localPath}`, 46],
        ['Metadata (' + (termConfig.metadata === 'meilisearch' ? 'Meilisearch' : 'Local JSON') + ')', termConfig.metadata === 'meilisearch' ? `status=available · index=${termConfig.index}` : `文件可读 · ${termConfig.metaDir}/skills.meta.json`, 62]
      ];
      for (const [name, ok, ms] of checks) {
        if (token !== abortToken) return;
        line(`  <span class="t-ok">✔</span> ${esc(padEndAnsi(name, 34))} <span class="t-dim">(${ms} ms)</span> ${esc(ok)}`);
        await sleep(90);
      }
      line('<span class="t-ok">所有核心依赖检查通过，可以正常同步与调用。</span>');
      return;
    }

    if (cmd === 'repo' && sub === 'list') {
      if (!termRepos.length) {
        line('<span class="t-warn">当前尚未配置任何仓库。</span> 使用 <span class="t-cyan">skills repo add &lt;url&gt;</span> 添加。');
        return;
      }
      line(`<span class="t-dim">共 ${termRepos.length} 个已配置仓库（↑ 已同步  ·  本地缓存位于 ~/.skilldeck/repos）</span>`);
      line(`<span class="t-dim">${esc(padEndAnsi('REPOSITORY', 26))}${esc(padEndAnsi('BRANCH', 14))}${esc(padEndAnsi('COMMIT', 10))}${esc(padEndAnsi('SYNCED', 12))}URL</span>`);
      termRepos.forEach((r) => {
        line(`  <span class="t-bold">${esc(padEndAnsi(r.name, 24))}</span>${esc(padEndAnsi(r.branch, 14))}<span class="t-cyan">${esc(padEndAnsi(r.commit, 10))}</span>${esc(padEndAnsi(r.synced, 12))}<span class="t-dim">${esc(r.url)}</span>`);
      });
      return;
    }

    if (cmd === 'repo' && sub === 'add') {
      const url = tokens[2] || '';
      const bIdx = tokens.indexOf('--branch');
      const branch = bIdx >= 0 && tokens[bIdx + 1] ? tokens[bIdx + 1] : 'main';
      if (!url || (!/^https?:\/\/[^\s]+\/.+/.test(url) && !/^git@[^\s:]+\:.+/.test(url))) {
        line(`<span class="t-err">错误：无效的 Git 仓库地址 "${esc(url)}"</span>`);
        line('<span class="t-dim">示例：skills repo add https://github.com/org/skills.git --branch main</span>');
        return;
      }
      const shortName = (url.match(/([^/]+?)(?:\.git)?$/) || [null, url])[1].replace(/\.git$/, '');
      line(`<span class="t-dim">$ git clone --depth 1 --branch ${esc(branch)} ${esc(url)}</span>`);
      await sleep(180);
      if (token !== abortToken) return;
      const ok = await runSyncProgress(url, token);
      if (!ok) return;
      const exist = termRepos.find((r) => r.url.toLowerCase() === url.toLowerCase());
      if (exist) {
        exist.lastSync = '刚刚';
        line(`<span class="t-warn">提示：该仓库已在配置列表中（${esc(exist.name)}），已直接拉取最新提交。</span>`);
      } else {
        termRepos.push({
          name: shortName,
          url, branch,
          commit: 'd8e41f' + Math.floor(Math.random() * 9),
          count: 4,
          synced: '刚刚'
        });
        line(`<span class="t-ok">✔</span> 已添加仓库 <span class="t-bold">${esc(shortName)}</span>（分支 ${esc(branch)}，检出提交已写入本地索引）`);
      }
      return;
    }

    if (cmd === 'repo' && sub === 'sync') {
      const filter = tokens[2];
      const targets = filter
        ? termRepos.filter((r) => r.name.includes(filter))
        : termRepos;
      if (!targets.length) {
        line(`<span class="t-err">未找到名称包含 "${esc(filter)}" 的仓库。</span>`);
        return;
      }
      for (const r of targets) {
        if (token !== abortToken) return;
        line(`<span class="t-cyan">→</span> 正在同步 <span class="t-bold">${esc(r.name)}</span> (${esc(r.branch)})`);
        await sleep(160);
        line(`  <span class="t-dim">From ${esc(r.url)}</span>`);
        line(`  <span class="t-dim">   * branch            ${esc(r.branch)} -&gt; FETCH_HEAD</span>`);
        await sleep(140);
        if (token !== abortToken) return;
        r.commit = 'f' + Math.random().toString(16).slice(2, 8);
        r.synced = '刚刚';
        line(`  <span class="t-ok">✔ 已是最新索引</span> <span class="t-dim">commit ${esc(r.commit)}</span>`);
      }
      line(`<span class="t-ok">完成：</span>已同步 ${targets.length} 个仓库，元数据索引已刷新。`);
      return;
    }

    if (cmd === 'list') {
      line(`<span class="t-dim">已索引 Skills 共 ${termSkills.length} 个（来自 ${termRepos.length} 个仓库）：</span>`);
      line(`<span class="t-dim">${esc(padEndAnsi('ID', 24))}${esc(padEndAnsi('VERSION', 12))}仓库 / 名称</span>`);
      termSkills.forEach((s) => {
        line(`  <span class="t-cyan">${esc(padEndAnsi(s.id, 22))}</span>${esc(padEndAnsi('v' + s.version, 12))}<span class="t-dim">${esc(s.repo)}</span>  ${esc(s.title)}`);
      });
      return;
    }

    if (cmd === 'search') {
      const kw = tokens.slice(1).join(' ').trim().toLowerCase();
      if (!kw) {
        line('<span class="t-err">用法：skills search &lt;关键词或标签&gt;</span>  <span class="t-dim">例如 skills search pdf</span>');
        return;
      }
      line(`<span class="t-dim">查询 "${esc(kw)}" · 全文 + 标签模糊匹配 (Meilisearch 模拟引擎)…</span>`);
      await sleep(160);
      if (token !== abortToken) return;
      const hits = termSkills.filter((s) =>
        s.id.includes(kw) || s.desc.toLowerCase().includes(kw) || s.title.toLowerCase().includes(kw) || s.tags.some((t) => t.includes(kw))
      );
      if (!hits.length) {
        line(`<span class="t-warn">未找到与 "${esc(kw)}" 匹配的 Skill。</span><span class="t-dim">可尝试关键词：pdf、git、minio、sql、tauri</span>`);
        return;
      }
      line(`找到 <span class="t-bold">${hits.length}</span> 个匹配结果（耗时 4.2 ms）：`);
      hits.forEach((s, i) => {
        line(`  <span class="t-dim">${i + 1}.</span> <span class="t-ok">${esc(s.id)}</span> <span class="t-dim">v${esc(s.version)}</span>  [${esc(s.tags.join(', '))}]`);
        line(`      <span class="t-dim">${esc(s.desc)}</span>`);
      });
      line(`<span class="t-dim">提示：运行 skills use &lt;id&gt; 可直接生成并复制调用对象。</span>`);
      return;
    }

    if (cmd === 'info') {
      const id = tokens[1] || '';
      const s = termSkills.find((x) => x.id === id);
      if (!s) {
        line(`<span class="t-err">未找到 ID 为 "${esc(id)}" 的 Skill。</span><span class="t-dim">先用 skills list 查看可用 ID。</span>`);
        return;
      }
      line(`<span class="t-bold">${esc(s.title)}</span> <span class="t-dim">(${esc(s.id)} @ v${esc(s.version)})</span>`);
      line(`  ${esc(s.desc)}`);
      line(`  标签     <span class="t-cyan">${esc(s.tags.join(', '))}</span>`);
      line(`  来源     ${esc(s.repo)} @ ${esc(s.commit)}`);
      line(`  路径     ~/.skilldeck/repos/${esc(s.repo)}/${esc(s.path)}`);
      return;
    }

    if (cmd === 'use' || cmd === 'get') {
      const id = tokens[1] || '';
      const s = termSkills.find((x) => x.id === id);
      if (!s) {
        line(`<span class="t-err">无法组装调用对象：Skill "${esc(id)}" 不存在。</span><span class="t-dim">使用 skills list 查看可用 Skill ID。</span>`);
        return;
      }
      line('<span class="t-dim">正在从对象存储解析资源并校验元数据…</span>');
      await sleep(200);
      if (token !== abortToken) return;
      const obj = {
        skill_id: s.id,
        version: s.version,
        invoke: '/' + s.id,
        source: { repo: s.repo, commit: s.commit, entry: s.path },
        storage_backend: termConfig.storage
      };
      line('<span class="t-ok">✔ 调用对象已生成（已复制到剪贴板）：</span>');
      line(esc(JSON.stringify(obj, null, 2)));
      try { if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(JSON.stringify(obj, null, 2)); } catch (_) {}
      return;
    }

    if (cmd === 'config' && (sub === 'get' || sub === 'list' || !sub)) {
      line('<span class="t-dim"># ~/.config/skilldeck/config.toml</span>');
      line('<span class="t-cyan">[storage]</span>');
      line(`backend = <span class="t-warn">"${esc(termConfig.storage)}"</span>`);
      if (termConfig.storage === 'minio') {
        line(`endpoint = <span class="t-warn">"${esc(termConfig.minioEndpoint)}"</span>`);
        line(`bucket   = <span class="t-warn">"${esc(termConfig.bucket)}"</span>`);
        line('use_ssl  = false');
      } else {
        line(`path     = <span class="t-warn">"${esc(termConfig.localPath)}"</span>`);
      }
      line('');
      line('<span class="t-cyan">[metadata]</span>');
      line(`backend = <span class="t-warn">"${esc(termConfig.metadata)}"</span>`);
      if (termConfig.metadata === 'meilisearch') {
        line(`host    = <span class="t-warn">"${esc(termConfig.meiliHost)}"</span>`);
        line(`index   = <span class="t-warn">"${esc(termConfig.index)}"</span>`);
      } else {
        line(`file    = <span class="t-warn">"${esc(termConfig.metaDir)}/skills.meta.json"</span>`);
      }
      return;
    }

    if (cmd === 'config' && sub === 'set') {
      const section = (tokens[2] || '').toLowerCase();
      const value = (tokens[3] || '').toLowerCase();
      if (section === 'storage' && (value === 'minio' || value === 'local')) {
        termConfig.storage = value;
        line(`<span class="t-ok">✔</span> 已更新配置 <span class="t-cyan">storage.backend</span> = "${esc(value)}"`);
        line(`  <span class="t-dim">存储端点已热重载：${value === 'minio' ? termConfig.minioEndpoint + ' (bucket=' + termConfig.bucket + ')' : termConfig.localPath}</span>`);
        line('  <span class="t-dim">提示：可用 skills config get 查看完整配置文件。</span>');
        return;
      }
      if (section === 'metadata' && (value === 'meilisearch' || value === 'localjson')) {
        termConfig.metadata = value;
        line(`<span class="t-ok">✔</span> 已更新配置 <span class="t-cyan">metadata.backend</span> = "${esc(value)}"`);
        line(`  <span class="t-dim">索引引擎已切换：${value === 'meilisearch' ? termConfig.meiliHost + ' (index=' + termConfig.index + ')' : termConfig.metaDir + '/skills.meta.json'}</span>`);
        line('  <span class="t-dim">提示：可用 skills doctor 检查新后端的连通性。</span>');
        return;
      }
      line('<span class="t-err">错误：不支持的配置项或取值。</span>');
      line('<span class="t-dim">支持的写法：</span>');
      line('  skills config set storage minio|local');
      line('  skills config set metadata meilisearch|localjson');
      return;
    }

    line(`<span class="t-err">skills: 未知命令 "${esc(cmd || original)}"</span>`);
    line(`<span class="t-dim">运行 skills --help 或输入 help 查看支持的命令列表。</span>`);
  }

  /* ---------- Auto scripts (character-by-character typing) ---------- */
  function isCancelled(token) { return token !== abortToken; }

  async function typeAndRun(cmd, token) {
    if (isCancelled(token)) return false;
    input.value = '';
    input.focus({ preventScroll: true });
    for (let i = 0; i < cmd.length; i++) {
      if (isCancelled(token)) { input.value = ''; return false; }
      input.value += cmd[i];
      scrollBottom();
      await sleep(16 + (cmd[i] === ' ' ? 10 : 0));
    }
    await sleep(260);
    if (isCancelled(token)) return false;
    await executeCommand(cmd, token);
    input.value = '';
    return !isCancelled(token);
  }

  function buildSteps(key) {
    if (key === 's1') return [
      'skills repo add https://github.com/open-skills/collection.git --branch main',
      'skills repo sync',
      'skills repo list'
    ];
    if (key === 's2') return [
      'skills search pdf',
      'skills info pdf-extract',
      'skills use pdf-extract'
    ];
    if (key === 's3') return [
      'skills config set storage local',
      'skills config set metadata localjson',
      'skills config get',
      'skills doctor'
    ];
    return buildSteps('s1').concat(buildSteps('s2'), buildSteps('s3'));
  }

  async function runScript(key) {
    if (busy) return;
    const token = ++abortToken;
    setBusy(true, key === 'full' ? '完整流程演示中' : '分步演示中');
    line('<span class="t-dim">──────────────────────────────────────────────────────────</span>');
    const steps = buildSteps(key);
    let completed = true;
    for (const step of steps) {
      const ok = await typeAndRun(step, token);
      if (!ok) { completed = false; break; }
      await sleep(420);
      if (isCancelled(token)) { completed = false; break; }
    }
    if (completed) {
      line('<span class="t-dim">──────────────────────────────────────────────────────────</span>');
      line('<span class="t-ok">✔ 自动演示播放完毕</span> <span class="t-dim">现在可以直接在下方输入命令继续操作。</span>');
    }
    if (!isCancelled(token)) setBusy(false);
    input.focus({ preventScroll: true });
  }

  async function runSingleCommand(cmd) {
    if (busy) return;
    const token = ++abortToken;
    setBusy(true, '正在执行命令');
    await typeAndRun(cmd, token);
    if (!isCancelled(token)) setBusy(false);
    input.focus({ preventScroll: true });
  }

  function stopScript() {
    if (!busy) return;
    abortToken++;
    setBusy(false);
    input.readOnly = false;
    input.value = '';
    line('<span class="t-err">^C</span> <span class="t-dim">已手动中断自动演示，可以继续输入新命令。</span>');
    input.focus();
  }

  function welcomeBanner() {
    line('<span class="t-cyan">  ███████╗██╗  ██╗██╗██╗     ██╗     ██████╗███████╗██████╗</span>');
    line('<span class="t-cyan">  ██╔════╝██║ ██╔╝██║██║     ██║     ██╔═══██╗██╔════╝██╔══██╗</span>');
    line('<span class="t-cyan">  ███████╗█████╔╝ ██║██║     ██║     ██║   ██║█████╗  ██║  ██║</span>');
    line('<span class="t-cyan">  ╚════██║██╔═██╗ ██║██║     ██║     ██║   ██║██╔══╝  ██║  ██║</span>');
    line('<span class="t-cyan">  ███████║██║  ██╗██║███████╗███████╗╚██████╔╝███████╗██████╔╝</span>');
    line('<span class="t-cyan">  ╚══════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝ ╚═════╝ ╚══════╝╚═════╝</span>');
    line('');
    line('<span class="t-bold">SkillDeck CLI 交互式终端</span> <span class="t-dim">(v0.8.2 · 模拟 zsh 会话 · 不连接真实外部服务)</span>');
    line('可以直接输入 <span class="t-ok">help</span> 查看命令，或点击上方的「一键演示完整流程」自动播放。');
    line('');
  }

  async function copyLog() {
    const text = Array.from(linesBox.children).map((el) => el.innerText).join('\n') + '\n' + promptLabel().replace(/<[^>]+>/g, '') + ' ' + input.value;
    try {
      await navigator.clipboard.writeText(text);
      statusEl.textContent = '● 终端日志已复制到剪贴板';
    } catch (_) {
      statusEl.textContent = '● 剪贴板受限，请使用「下载 .log」';
    }
    setTimeout(() => { if (!busy) statusEl.textContent = '● 就绪 · 空闲'; }, 2200);
  }

  function downloadLog() {
    const text = Array.from(linesBox.children).map((el) => el.innerText).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'skilldeck-cli-session.log';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    statusEl.textContent = '● 已导出 skilldeck-cli-session.log';
    setTimeout(() => { if (!busy) statusEl.textContent = '● 就绪 · 空闲'; }, 2200);
  }

  /* ---------- Events ---------- */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'run-script') runScript(btn.dataset.script);
    else if (action === 'run-cmd') runSingleCommand(btn.dataset.cmd);
    else if (action === 'stop-script') stopScript();
    else if (action === 'clear-term') {
      abortToken++;
      linesBox.innerHTML = '';
      if (busy) { setBusy(false); input.value = ''; }
      line('<span class="t-dim">屏幕已清空 · 输入 help 查看命令</span>');
      input.focus();
    } else if (action === 'copy-log') copyLog();
    else if (action === 'download-log') downloadLog();
  });

  $('#term-scroll').addEventListener('click', () => {
    const sel = window.getSelection();
    if (sel && String(sel).length > 0) return;
    if (!input.readOnly) input.focus({ preventScroll: true });
  });

  input.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (busy) stopScript();
      else {
        line(`${promptLabel()} <span class="t-bold">${esc(input.value)}</span>^C`);
        input.value = '';
      }
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      linesBox.innerHTML = '';
      return;
    }
    if (busy) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = input.value.trim();
      input.value = '';
      if (val) { history.push(val); historyIdx = history.length; }
      const token = ++abortToken;
      setBusy(true, '执行中');
      executeCommand(val, token).then(() => {
        if (!isCancelled(token)) setBusy(false);
        scrollBottom();
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!history.length) return;
      if (historyIdx === history.length) draftInput = input.value;
      historyIdx = Math.max(0, historyIdx - 1);
      input.value = history[historyIdx];
      requestAnimationFrame(() => { try { input.setSelectionRange(input.value.length, input.value.length); } catch (_) {} });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!history.length || historyIdx >= history.length) return;
      historyIdx++;
      input.value = historyIdx === history.length ? draftInput : history[historyIdx];
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const cur = input.value.trim().toLowerCase();
      if (!cur) return;
      const match = COMPLETIONS.find((c) => c.toLowerCase().startsWith(cur));
      if (match) {
        input.value = match;
        line(`<span class="t-dim">补全候选：${esc(COMPLETIONS.filter((c) => c.toLowerCase().startsWith(cur)).join('   '))}</span>`);
      }
    }
  });

  welcomeBanner();
  statusEl.style.color = '#7EE787';
})();

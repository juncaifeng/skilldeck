(() => {
  'use strict';

  /* ---------- DOM helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const clone = (obj) => JSON.parse(JSON.stringify(obj));

  /* ---------- Icon family (single outline stroke) ---------- */
  const ICONS = {
    'layers': '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    'code': '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    'git-branch': '<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    'settings': '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    'search': '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    'copy': '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    'check': '<polyline points="20 6 9 17 4 12"/>',
    'chevron-down': '<polyline points="6 9 12 15 18 9"/>',
    'arrow-left': '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    'chevron-right': '<polyline points="9 18 15 12 9 6"/>',
    'x': '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    'plus': '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    'refresh': '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    'trash': '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    'folder': '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    'database': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 5c0 2.76-4.03 5-9 5s-9-2.24-9-5"/><path d="M3 5v14c0 2.76 4.03 5 9 5s9-2.24 9-5V5"/><path d="M3 12c0 2.76 4.03 5 9 5s9-2.24 9-5"/>',
    'hard-drive': '<line x1="22" y1="12" x2="2" y2="12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" y1="16" x2="6.01" y2="16"/><line x1="10" y1="16" x2="10.01" y2="16"/>',
    'server': '<rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
    'sun': '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
    'moon': '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    'alert-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    'info': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    'eye': '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
    'clock': '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    'file-json': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1"/><path d="M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1"/>',
    'layout-grid': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    'list': '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    'square': '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
    'restore': '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    'menu': '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    'save': '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    'undo': '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
    'link': '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    'shield': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    'box': '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    'external': '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'
  };
  const icon = (name, size = 16) => `<svg class="od-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="--od-icon-size:${size}px">${ICONS[name] || ICONS.box}</svg>`;

  /* ---------- Seed data ---------- */
  const VECTOR_DEFAULTS = {
    ollama: { endpoint: 'http://127.0.0.1:11434', model: 'bge-m3', dimensions: 1024, hint: 'Ollama 服务地址，如 http://127.0.0.1:11434，支持局域网模型服务' },
    openai: { endpoint: 'https://api.openai.com/v1', model: 'text-embedding-3-small', dimensions: 1536, hint: 'OpenAI 兼容接口根路径（/v1），兼容 vLLM / Xinference / 硅基流动等端点' },
    rest: { endpoint: 'http://127.0.0.1:8080/embed', model: 'custom-embedder', dimensions: 768, hint: '自定义 REST 向量化接口的完整 URL（POST JSON 推理）' }
  };
  function defaultVectorConfig() {
    return {
      enabled: true,
      provider: 'ollama',
      endpoint: VECTOR_DEFAULTS.ollama.endpoint,
      model: VECTOR_DEFAULTS.ollama.model,
      apiKey: '',
      dimensions: VECTOR_DEFAULTS.ollama.dimensions,
      semanticRatio: 0.5
    };
  }
  function normalizeConfig(cfg) {
    if (cfg && cfg.metadata && cfg.metadata.meilisearch) {
      const m = cfg.metadata.meilisearch;
      m.vector = m.vector ? { ...defaultVectorConfig(), ...m.vector } : defaultVectorConfig();
    }
    if (cfg && typeof cfg.autoSyncOnLaunch !== 'boolean') cfg.autoSyncOnLaunch = true;
    return cfg;
  }

  const DEFAULT_CONFIG = {
    theme: 'dark',
    autoSyncOnLaunch: true,
    storage: {
      backend: 'minio',
      minio: {
        endpoint: 'http://127.0.0.1:9000',
        bucket: 'skilldeck-assets',
        accessKey: 'skilldeck_admin',
        secretKey: 'minioadmin_2026',
        useSSL: false,
        pathStyle: true
      },
      local: { path: 'D:\\SkillDeck\\objects' }
    },
    metadata: {
      backend: 'meilisearch',
      meilisearch: { host: 'http://127.0.0.1:7700', apiKey: 'ms_demo_key_8f3a21', index: 'skills_index', vector: defaultVectorConfig() },
      local: { dir: 'D:\\SkillDeck\\metadata', lastRebuilt: '2026-12-24 10:32' }
    }
  };

  const SEED_REPOS = [
    { id: 'repo-official', name: '官方 Skills', url: 'https://github.com/anthropics/skills.git', branch: 'main', enabled: true, status: 'synced', commit: 'a3f91c2', lastSync: '12 分钟前', autoSync: true, error: '', seeded: true },
    { id: 'repo-community', name: '社区精选', url: 'https://github.com/open-skills/collection.git', branch: 'main', enabled: true, status: 'synced', commit: '7be04d8', lastSync: '48 分钟前', autoSync: true, error: '', seeded: true },
    { id: 'repo-team', name: '团队内部库', url: 'git@github.com:acme-corp/agent-skills.git', branch: 'release/2.4', enabled: true, status: 'synced', commit: 'c19d077', lastSync: '3 小时前', autoSync: false, error: '', seeded: true },
    { id: 'repo-lab', name: '实验性仓库', url: 'https://github.com/devtools-lab/experimental-skills.git', branch: 'main', enabled: true, status: 'failed', commit: 'e5c21a0', lastSync: '昨天 21:14', autoSync: false, error: 'HTTP 403：当前访问令牌无该私有仓库的读取权限。请检查凭据或改用有权限的 SSH 地址后重新同步。', seeded: true }
  ];

  const SEED_SKILLS = [
    { id: 'pdf-extract', title: 'PDF 文档提取', version: '2.4.1', repoId: 'repo-official', group: '文档', tags: ['PDF', '解析'], path: 'skills/pdf-extract/SKILL.md', updated: '2026-12-22', desc: '从扫描件与复杂版式 PDF 中提取表格、页眉页脚与结构化正文，输出 Markdown 或 JSON。' },
    { id: 'docx-compose', title: 'Word 排版生成', version: '1.8.0', repoId: 'repo-official', group: '文档', tags: ['DOCX', '排版'], path: 'skills/docx-compose/SKILL.md', updated: '2026-12-18', desc: '按样式模板生成排版规整的 Word 文档，支持目录、页眉、批注与多级编号。' },
    { id: 'git-commit-helper', title: 'Git 提交助手', version: '3.1.0', repoId: 'repo-community', group: '开发', tags: ['Git', '提交'], path: 'skills/git-commit-helper/SKILL.md', updated: '2026-12-21', desc: '读取暂存区 diff，归纳变更意图并生成符合 Conventional Commits 规范的提交说明。' },
    { id: 'code-review-pro', title: '代码审查专家', version: '1.9.3', repoId: 'repo-official', group: '开发', tags: ['审查', '质量'], path: 'skills/code-review-pro/SKILL.md', updated: '2026-12-20', desc: '针对边界条件、并发安全与资源释放逐项审查补丁，按严重程度输出可执行的修改建议。' },
    { id: 'sql-query-optimizer', title: 'SQL 查询优化', version: '0.12.0', repoId: 'repo-community', group: '数据', tags: ['SQL', '性能'], path: 'skills/sql-query-optimizer/SKILL.md', updated: '2026-12-15', desc: '结合执行计划定位慢查询根因，给出索引调整、分页改写与子查询展开方案。' },
    { id: 'meilisearch-sync', title: '搜索索引同步', version: '1.2.4', repoId: 'repo-team', group: '数据', tags: ['搜索', '索引'], path: 'metadata/meilisearch-sync/SKILL.md', updated: '2026-12-19', desc: '将本地元数据增量同步至 Meilisearch 索引，自动对齐可筛选字段与排序规则。' },
    { id: 'minio-bucket-admin', title: 'MinIO 桶管理', version: '0.9.8', repoId: 'repo-team', group: '运维', tags: ['MinIO', '存储'], path: 'storage/minio-bucket-admin/SKILL.md', updated: '2026-12-14', desc: '封装 S3 兼容接口，检查桶策略、生命周期规则与大对象分片上传状态。' },
    { id: 'docker-compose-doctor', title: 'Compose 诊断', version: '2.0.5', repoId: 'repo-community', group: '运维', tags: ['Docker', '诊断'], path: 'ops/docker-compose-doctor/SKILL.md', updated: '2026-12-17', desc: '解析 compose 配置并汇总服务健康检查、端口冲突与卷挂载异常。' },
    { id: 'web-scrape-clean', title: '网页正文清洗', version: '1.6.2', repoId: 'repo-community', group: '数据', tags: ['网页', '清洗'], path: 'skills/web-scrape-clean/SKILL.md', updated: '2026-12-12', desc: '去除导航、广告与脚本噪声，保留正文层级、表格与引用链接，生成干净语料。' },
    { id: 'xlsx-analyst', title: '表格数据分析', version: '2.2.0', repoId: 'repo-official', group: '数据', tags: ['Excel', '分析'], path: 'skills/xlsx-analyst/SKILL.md', updated: '2026-12-16', desc: '读取多工作表数据，识别缺失值与异常分布，生成透视汇总与可复用公式。' },
    { id: 'mermaid-diagram', title: '架构图绘制', version: '1.4.7', repoId: 'repo-community', group: '文档', tags: ['图表', '架构'], path: 'skills/mermaid-diagram/SKILL.md', updated: '2026-12-11', desc: '根据模块关系或接口描述生成 Mermaid 时序图、流程图与组件依赖图。' },
    { id: 'tauri-v2-plugin', title: 'Tauri 插件脚手架', version: '0.8.1', repoId: 'repo-team', group: '开发', tags: ['Tauri', 'Rust'], path: 'dev/tauri-v2-plugin/SKILL.md', updated: '2026-12-23', desc: '生成 Tauri v2 插件目录结构，自动补齐 permissions、commands 与前端绑定代码。' },
    { id: 'prompt-eval-runner', title: '提示词评测', version: '1.3.2', repoId: 'repo-team', group: '开发', tags: ['评测', 'LLM'], path: 'dev/prompt-eval-runner/SKILL.md', updated: '2026-12-13', desc: '批量运行提示词测试集，对比输出一致性并汇总失败样例与评分维度。' },
    { id: 'slack-digest', title: '消息摘要汇总', version: '0.5.9', repoId: 'repo-community', group: '效率', tags: ['摘要', '协作'], path: 'skills/slack-digest/SKILL.md', updated: '2026-12-10', desc: '按话题聚合频道讨论，提炼决策结论、待办负责人与截止时间。' },
    { id: 'release-notes-gen', title: '发版说明生成', version: '1.7.1', repoId: 'repo-official', group: '效率', tags: ['发版', '文档'], path: 'skills/release-notes-gen/SKILL.md', updated: '2026-12-09', desc: '对比两个 tag 之间的合并记录，整理新功能、修复与破坏性变更清单。' },
    { id: 'log-anomaly-scan', title: '日志异常巡检', version: '0.4.3', repoId: 'repo-team', group: '运维', tags: ['日志', '告警'], path: 'ops/log-anomaly-scan/SKILL.md', updated: '2026-12-08', desc: '对结构化运行日志做聚类与突增检测，定位高频报错堆栈与触发时段。' },
    { id: 'brand-guidelines', title: '品牌规范检查', version: '2.1.0', repoId: 'repo-community', group: '效率', tags: ['品牌', '设计'], path: 'skills/brand-guidelines/SKILL.md', updated: '2026-12-07', desc: '核对文案与物料中的品牌用词、色值与标识安全区，输出偏差位置清单。' },
    { id: 'meeting-notes-tidy', title: '会议纪要整理', version: '1.0.6', repoId: 'repo-community', group: '文档', tags: ['纪要', '办公'], path: 'skills/meeting-notes-tidy/SKILL.md', updated: '2026-12-06', desc: '将零散记录整理为议题、结论、行动项三段式纪要，自动标出待确认事项。' }
  ];

  const COPY_FORMATS = {
    id: { label: 'Skill ID', short: 'ID', hint: '唯一标识符，适合脚本或配置引用', get: (s) => s.id },
    slash: { label: '调用标识', short: '调用标识', hint: '对话中的 / 命令调用形式', get: (s) => '/' + s.id },
    json: { label: 'JSON 调用对象', short: 'JSON', hint: '包含来源与版本的完整调用对象', get: (s) => JSON.stringify({ skill_id: s.id, version: s.version, source: repoShortName(s.repoId) }) }
  };

  /* ---------- App state ---------- */
  const STORAGE_KEY = 'skilldeck-proto-state-v4';

  function shortRepoFromUrl(url, fallback) {
    const m = String(url || '').match(/[:/]([^/:]+)\/([^/]+?)(?:\.git)?$/);
    return m ? `${m[1]}/${m[2]}` : (fallback || 'local');
  }
  function buildInitialPublished(skills, repos) {
    const enabled = repos.filter((r) => r.enabled && r.status !== 'failed');
    const ids = new Set(enabled.map((r) => r.id));
    const reposInfo = {};
    enabled.forEach((r) => {
      reposInfo[r.id] = { name: r.name, short: shortRepoFromUrl(r.url, r.name), url: r.url, branch: r.branch, commit: r.commit };
    });
    return {
      skillIds: skills.filter((s) => ids.has(s.repoId)).map((s) => s.id),
      reposInfo,
      versionLabel: 'rel-20261224.3',
      versionNum: 3,
      commit: 'a3f91c2',
      publishedAt: '12 分钟前',
      storageBackend: 'minio',
      metaBackend: 'meilisearch'
    };
  }

  const state = {
    workspace: 'consumer',
    publishDirty: false,
    publishing: false,
    savedConfig: clone(DEFAULT_CONFIG),
    draftConfig: clone(DEFAULT_CONFIG),
    repos: clone(SEED_REPOS),
    skills: clone(SEED_SKILLS),
    published: buildInitialPublished(SEED_SKILLS, SEED_REPOS),
    ui: {
      view: 'browse',
      query: '',
      repoFilter: 'all',
      group: '全部',
      sort: 'updated',
      layout: 'grid',
      openMenuSkillId: null,
      showSecret: false,
      secretMeili: false
    }
  };
  const testState = {
    minio: { status: 'idle', html: '' },
    meili: { status: 'idle', html: '' },
    vector: { status: 'idle', html: '' }
  };
  let drawerState = { skillId: '', fmt: 'slash' };
  let confirmAction = null;
  let folderTargetPath = '';
  let folderSelectedPreset = '';
  let repoSubmitTimer = null;
  const dialogTriggers = new Map();
  let storageAvailable = true;

  /* ---------- Persistence ---------- */
  function persist() {
    if (!storageAvailable) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        savedConfig: state.savedConfig,
        repos: state.repos,
        customSkills: state.skills.filter((s) => s.custom),
        published: state.published,
        publishDirty: state.publishDirty
      }));
    } catch (_) {
      storageAvailable = false;
    }
  }
  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data && data.savedConfig && data.savedConfig.storage && data.savedConfig.metadata) {
        state.savedConfig = data.savedConfig;
        state.draftConfig = clone(data.savedConfig);
      }
      if (Array.isArray(data.repos) && data.repos.length >= 0) {
        // Restore transient syncing states as synced on reload
        state.repos = data.repos.map((r) => r.status === 'syncing' ? { ...r, status: 'synced' } : r);
      }
      if (Array.isArray(data.customSkills) && data.customSkills.length) {
        const existing = new Set(state.skills.map((s) => s.id));
        data.customSkills.forEach((s) => { if (!existing.has(s.id)) state.skills.push(s); });
      }
      if (data.published && Array.isArray(data.published.skillIds) && data.published.reposInfo) {
        state.published = data.published;
      }
      if (typeof data.publishDirty === 'boolean') state.publishDirty = data.publishDirty;
    } catch (_) {
      storageAvailable = false;
    }
  }

  /* ---------- Generic helpers ---------- */
  function repoById(id) { return state.repos.find((r) => r.id === id); }
  function repoShortName(repoId) {
    return pubRepoInfo(repoId).short;
  }
  function pubRepoInfo(repoId) {
    const info = state.published.reposInfo && state.published.reposInfo[repoId];
    if (info) return info;
    const r = repoById(repoId);
    if (r) return { name: r.name, short: shortRepoFromUrl(r.url, r.name), url: r.url, branch: r.branch, commit: r.commit };
    return { name: '历史发布源', short: 'archived/source', url: '-', branch: '-', commit: '-' };
  }
  function repoAliasFromUrl(url) {
    const m = url.match(/[:/]([^/:]+?)(?:\.git)?$/);
    if (!m) return '自定义仓库';
    const raw = m[1].replace(/\.git$/i, '').replace(/[-_]/g, ' ');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  function getByPath(obj, path) {
    return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
  }
  function setByPath(obj, path, value) {
    const keys = path.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!cur[keys[i]] || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
  }
  function isDirty() {
    return JSON.stringify(state.draftConfig) !== JSON.stringify(state.savedConfig);
  }
  function formatNow() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function randomHash() {
    const chars = '0123456789abcdef';
    let s = '';
    for (let i = 0; i < 7; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  /* ---------- Toast & Clipboard ---------- */
  function showToast(title, detail = '', kind = 'ok') {
    const region = $('#toast-region');
    if (!region) return;
    while (region.children.length >= 3) region.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    const ic = kind === 'error' ? 'alert-circle' : kind === 'info' ? 'info' : 'check-circle';
    el.innerHTML = `<span class="toast-icon">${icon(ic, 18)}</span><div class="toast-body"><div>${esc(title)}</div>${detail ? `<span class="toast-mono">${esc(detail)}</span>` : ''}</div><button type="button" class="icon-btn" style="width:24px;height:24px" aria-label="关闭提示" data-action="dismiss-toast">${icon('x', 14)}</button>`;
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="dismiss-toast"]')) el.remove();
    });
    region.appendChild(el);
    setTimeout(() => { if (el.isConnected) el.remove(); }, 3600);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* fallback below */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function doCopy(text, label) {
    const ok = await copyText(text);
    if (ok) showToast(`${label}已复制`, text);
    else showToast('剪贴板受限，请手动复制以下内容', text, 'info');
  }

  /* ---------- Dialog management ---------- */
  function openDialogEl(dlg, focusSel) {
    if (!dlg || dlg.open) return;
    dialogTriggers.set(dlg.id, document.activeElement);
    dlg.showModal();
    requestAnimationFrame(() => {
      const target = (focusSel && $(focusSel, dlg)) || $('button, input, select, textarea', dlg);
      if (target) target.focus();
    });
  }
  function closeDialogEl(dlg) {
    if (dlg && dlg.open) dlg.close();
  }
  function askConfirm({ title, bodyHtml, okText = '确认', danger = true, onOk }) {
    $('#confirm-title').textContent = title;
    $('#confirm-body').innerHTML = bodyHtml;
    const okBtn = $('#confirm-ok-btn');
    okBtn.textContent = okText;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    confirmAction = onOk;
    openDialogEl($('#confirm-dialog'), '#confirm-cancel-btn');
  }

  function hydrateStaticIcons() {
    $('#sidebar-toggle-btn').innerHTML = icon('menu', 18);
    $('#win-max-btn').innerHTML = icon('square', 13);
    $('#titlebar-search-icon').innerHTML = icon('search', 15);
    $$('[data-icon]').forEach((el) => {
      if (!el.querySelector('svg')) el.innerHTML = icon(el.dataset.icon, 16);
    });
    renderThemeIcon();
  }

  function renderThemeIcon() {
    const theme = state.savedConfig.theme;
    $('#theme-toggle-btn').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 16);
    $('#theme-toggle-btn').title = theme === 'dark' ? '切换为浅色主题' : '切换为深色主题';
    $('#theme-toggle-btn').setAttribute('aria-label', theme === 'dark' ? '当前为深色主题，点击切换为浅色主题' : '当前为浅色主题，点击切换为深色主题');
  }

  function applyTheme(theme, persistTheme = true) {
    document.documentElement.dataset.theme = theme;
    state.savedConfig.theme = theme;
    state.draftConfig.theme = theme;
    renderThemeIcon();
    if (persistTheme) persist();
    if (state.ui.view === 'settings' && $('#view-settings').children.length) {
      $$('#view-settings [data-action="settings-theme"]').forEach((b) => {
        const active = (b.dataset.themeVal || b.dataset.val) === theme;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-checked', String(active));
      });
    }
  }

  /* ---------- Navigation & Chrome ---------- */
  function publishedSkills() {
    const ids = new Set(state.published.skillIds);
    return state.skills.filter((s) => ids.has(s.id));
  }
  function candidateSkills() {
    const ids = new Set(state.repos.filter((r) => r.enabled && r.status === 'synced').map((r) => r.id));
    return state.skills.filter((s) => ids.has(s.repoId));
  }
  function visibleSkills() { return publishedSkills(); }

  function computePublishDiff() {
    const pubIds = new Set(state.published.skillIds);
    const candIds = new Set(candidateSkills().map((s) => s.id));
    let added = 0;
    let removed = 0;
    candIds.forEach((id) => { if (!pubIds.has(id)) added++; });
    pubIds.forEach((id) => { if (!candIds.has(id)) removed++; });
    return { added, removed, candidateCount: candIds.size };
  }

  function setView(name) {
    const allowed = state.workspace === 'admin' ? ['repos', 'settings'] : ['browse'];
    if (!allowed.includes(name)) name = allowed[0];
    state.ui.view = name;
    state.ui.openMenuSkillId = null;
    $$('.view').forEach((sec) => { sec.hidden = sec.dataset.view !== name; });
    $$('[data-nav]').forEach((btn) => {
      const visibleNav = (state.workspace === 'admin') === (btn.closest('#nav-admin') !== null);
      if (visibleNav && btn.dataset.nav === name) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    closeSidebarMobile();
    if (name === 'browse') renderBrowse();
    if (name === 'repos') renderRepos();
    if (name === 'settings') renderSettings();
    renderChrome();
  }

  function switchWorkspace(mode) {
    if (mode !== 'admin' && mode !== 'consumer') return;
    if (state.workspace === mode) { closeSidebarMobile(); return; }
    state.workspace = mode;
    if (mode === 'consumer') setView('browse');
    else setView('repos');
    if (mode === 'admin') {
      showToast('已进入管理端工作区', '此处管理全局唯一源；更改需「发布统一目录」后才影响使用端', 'info');
    } else {
      const dirtyNote = isDirty() ? '（管理端未保存的表单草稿已保留）' : '';
      if (state.publishDirty) {
        showToast(`已返回使用端（仍是 ${state.published.versionLabel}）`, `管理端尚有未发布的源更改，不会影响使用端唯一目录${dirtyNote}`, 'info');
      } else {
        showToast('已返回使用端工作区', `正在浏览最新发布的统一目录 ${state.published.versionLabel}${dirtyNote}`, 'info');
      }
    }
  }

  function syncSidebarInert() {
    const isNarrow = window.innerWidth <= 960;
    const isOpen = document.body.classList.contains('sidebar-open');
    const sidebar = $('#sidebar');
    if (sidebar) sidebar.inert = isNarrow && !isOpen;
  }

  function closeSidebarMobile(restoreFocusToToggle = false) {
    const focusWasInside = document.activeElement && $('#sidebar').contains(document.activeElement);
    document.body.classList.remove('sidebar-open');
    $('#sidebar-backdrop').hidden = true;
    $('#sidebar-toggle-btn').setAttribute('aria-expanded', 'false');
    syncSidebarInert();
    if (focusWasInside) {
      const target = restoreFocusToToggle ? $('#sidebar-toggle-btn') : $('#main-area');
      if (target) target.focus({ preventScroll: true });
    }
  }

  function renderChrome() {
    const isAdmin = state.workspace === 'admin';
    $('#nav-consumer').hidden = isAdmin;
    $('#nav-admin').hidden = !isAdmin;
    $('#nav-section-title').textContent = isAdmin ? '管理端' : '使用端';
    $('#nav-count-browse').textContent = String(publishedSkills().length);
    $('#nav-count-repos').textContent = String(state.repos.length);
    $('#nav-settings-dirty').hidden = !isDirty();

    const envChip = $('#titlebar-env-chip');
    envChip.textContent = isAdmin ? '管理端' : '使用端';
    envChip.classList.toggle('is-admin', isAdmin);

    $('#sidebar-storage-card').innerHTML = `
      <button type="button" class="ws-foot-link" data-action="switch-workspace" data-ws="${isAdmin ? 'consumer' : 'admin'}">
        <span>${isAdmin ? '返回使用端' : '进入管理端'}</span>
        <span aria-hidden="true">${icon(isAdmin ? 'arrow-left' : 'chevron-right', 15)}</span>
      </button>
      <div class="ws-foot-note">${isAdmin ? '管理全局仓库源与存储索引' : '统一目录由管理端维护'}</div>`;

    const pubStLabel = state.published.storageBackend === 'minio' ? 'MinIO' : 'Local';
    const pubMtLabel = state.published.metaBackend === 'meilisearch' ? 'Meilisearch' : 'Local JSON';
    if (isAdmin) {
      $('#statusbar-left').innerHTML = `<span class="status-item">${esc(state.published.versionLabel)} 运行中 · ${state.publishDirty ? '有待发布更改' : '已与使用端同步'}</span>`;
      $('#statusbar-right').innerHTML = `<span class="status-item">${publishedSkills().length} 个已发布 Skills</span>`;
    } else {
      $('#statusbar-left').innerHTML = `<span class="status-item">统一目录 ${esc(state.published.versionLabel)}</span>`;
      $('#statusbar-right').innerHTML = `<span class="status-item">${esc(pubStLabel)} · ${esc(pubMtLabel)} · 只读</span>`;
    }
  }

  /* ---------- Browse View ---------- */
  const GROUPS = ['全部', '文档', '开发', '数据', '运维', '效率'];

  function getFilteredSkills() {
    const q = state.ui.query.trim().toLowerCase();
    let list = visibleSkills();
    if (state.ui.repoFilter !== 'all') list = list.filter((s) => s.repoId === state.ui.repoFilter);
    if (state.ui.group !== '全部') list = list.filter((s) => s.group === state.ui.group);
    if (q) {
      list = list.filter((s) =>
        s.id.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    if (state.ui.sort === 'name') list = list.slice().sort((a, b) => a.id.localeCompare(b.id));
    else if (state.ui.sort === 'version') list = list.slice().sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
    else list = list.slice().sort((a, b) => b.updated.localeCompare(a.updated));
    return list;
  }

  function renderBrowse() {
    const view = $('#view-browse');
    const repoIdsInCatalog = new Set(publishedSkills().map((s) => s.repoId));
    if (state.ui.repoFilter !== 'all' && !state.published.reposInfo[state.ui.repoFilter]) state.ui.repoFilter = 'all';
    const repoOptsList = Object.entries(state.published.reposInfo).filter(([id]) => repoIdsInCatalog.has(id));
    const reposOpts = ['<option value="all">全部来源</option>'].concat(
      repoOptsList.map(([id, info]) => `<option value="${esc(id)}"${state.ui.repoFilter === id ? ' selected' : ''}>${esc(info.name)}</option>`)
    ).join('');
    view.innerHTML = `
      <div class="page-head">
        <div class="od-field">
          <h1 class="page-title">Skills 浏览</h1>
          <p class="page-desc">统一目录中已发布的 Skills，点击卡片查看详情并复制调用。</p>
        </div>
      </div>

      <div class="filter-plain">
        <div class="filter-row-main">
          <label class="filter-inline-label" for="browse-search">搜索</label>
          <div class="search-wrap">
            <span class="search-leading">${icon('search', 15)}</span>
            <input class="input" id="browse-search" type="search" value="${esc(state.ui.query)}" placeholder="名称、ID 或标签…" autocomplete="off">
            <kbd class="kbd search-kbd">/</kbd>
          </div>
          <label class="filter-inline-label" for="filter-repo">来源</label>
          <select class="select" id="filter-repo">${reposOpts}</select>
          <div class="icon-toggle-group" role="group" aria-label="视图模式">
            <button type="button" class="icon-toggle-btn${state.ui.layout === 'grid' ? ' is-active' : ''}" data-action="set-layout" data-layout="grid" aria-pressed="${state.ui.layout === 'grid'}" aria-label="网格视图" title="网格视图">${icon('layout-grid', 15)}</button>
            <button type="button" class="icon-toggle-btn${state.ui.layout === 'list' ? ' is-active' : ''}" data-action="set-layout" data-layout="list" aria-pressed="${state.ui.layout === 'list'}" aria-label="列表视图" title="列表视图">${icon('list', 15)}</button>
          </div>
        </div>
        <div class="filter-row-sub">
          <div class="filter-chip-group" id="group-chips" role="group" aria-label="按分类筛选">
            ${GROUPS.map((g) => `<button type="button" class="chip${state.ui.group === g ? ' is-active' : ''}" data-action="set-group" data-group="${esc(g)}" aria-pressed="${state.ui.group === g}">${esc(g)}</button>`).join('')}
          </div>
          <div class="filter-count-text" id="result-meta"></div>
        </div>
      </div>

      <div id="skill-results" class="skills-grid"></div>`;

    $('#browse-search').addEventListener('input', (e) => {
      state.ui.query = e.target.value;
      renderSkillResults();
    });
    $('#filter-repo').addEventListener('change', (e) => {
      state.ui.repoFilter = e.target.value;
      renderSkillResults();
    });
    renderSkillResults();
  }

  function skillCardHTML(s) {
    const fmt = s._copyFmt || 'id';
    const fmeta = COPY_FORMATS[fmt] || COPY_FORMATS.id;
    const menuOpen = state.ui.openMenuSkillId === s.id;
    const groupIcons = { '文档': 'file-text', '开发': 'code', '数据': 'database', '运维': 'server', '效率': 'clock' };
    const gIcon = groupIcons[s.group] || 'layers';
    return `
      <article class="skill-card${state.ui.layout === 'list' ? ' is-list' : ''}" data-skill-card="${esc(s.id)}">
        <div class="skill-head">
          <span class="skill-icon-box" aria-hidden="true">${icon(gIcon, 18)}</span>
          <div class="skill-head-text">
            <button type="button" class="skill-name-btn od-truncate" data-action="open-skill" data-id="${esc(s.id)}" title="查看 ${esc(s.title)} 详情">${esc(s.title)}</button>
            <code class="skill-id-sub od-truncate" title="${esc(s.id)}">${esc(s.id)}</code>
          </div>
        </div>

        <p class="skill-desc od-clamp-2" title="${esc(s.desc)}">${esc(s.desc)}</p>

        <div class="skill-card-foot">
          <span class="skill-foot-meta od-truncate" title="${esc(pubRepoInfo(s.repoId).name)}">v${esc(s.version)} · ${esc(pubRepoInfo(s.repoId).name)}</span>
          <div class="copy-split od-fixed">
            <button type="button" class="btn btn-secondary btn-sm copy-main" data-action="copy-skill-format" data-id="${esc(s.id)}" data-fmt="${esc(fmt)}" title="复制${esc(fmeta.label)}：${esc(fmeta.get(s))}">${icon('copy', 14)}<span>复制${esc(fmeta.short)}</span></button>
            <button type="button" class="btn btn-secondary btn-sm copy-caret" data-action="toggle-copy-menu" data-id="${esc(s.id)}" aria-label="选择复制格式（当前：${esc(fmeta.label)}）" aria-expanded="${menuOpen}" title="更多复制格式">${icon('chevron-down', 14)}</button>
            ${menuOpen ? `<div class="copy-menu" role="menu" aria-label="选择复制内容">
              ${Object.entries(COPY_FORMATS).map(([key, m]) => `
                <button type="button" class="copy-menu-item" role="menuitem" data-action="pick-copy-format" data-id="${esc(s.id)}" data-fmt="${key}">
                  <span class="cm-title"><span>${esc(m.label)}</span>${key === fmt ? icon('check', 14) : ''}</span>
                  <span class="cm-preview">${esc(m.get(s))}</span>
                </button>`).join('')}
            </div>` : ''}
          </div>
        </div>
      </article>`;
  }

  function renderSkillResults() {
    const wrap = $('#skill-results');
    const meta = $('#result-meta');
    if (!wrap || !meta) return;
    const list = getFilteredSkills();
    meta.innerHTML = `<span>${list.length} 个 Skill</span>${(state.ui.query || state.ui.repoFilter !== 'all' || state.ui.group !== '全部') ? `<button type="button" class="btn btn-ghost btn-sm" style="min-height:26px;padding:0 6px" data-action="reset-filters">清除筛选</button>` : ''}`;

    if (!list.length) {
      const hasAny = publishedSkills().length > 0;
      wrap.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${icon('search', 22)}</div>
          <h2 class="empty-title">${hasAny ? '没有匹配的 Skills' : '统一目录暂无已发布内容'}</h2>
          <p class="empty-desc">${hasAny ? '没有找到符合当前关键词、分类或来源筛选条件的 Skill，试试缩短关键词或清除筛选。' : '使用端只读取管理端发布的统一目录。请进入管理端配置仓库源并点击「发布统一目录」。'}</p>
          <button type="button" class="btn btn-primary" data-action="${hasAny ? 'reset-filters' : 'go-admin'}">${hasAny ? '清除全部筛选' : '进入管理端发布'}</button>
        </div>`;
      return;
    }
    wrap.className = state.ui.layout === 'grid' ? 'skills-grid' : 'skills-list';
    wrap.innerHTML = list.map(skillCardHTML).join('');
  }

  function closeCopyMenu() {
    if (!state.ui.openMenuSkillId) return;
    state.ui.openMenuSkillId = null;
    $$('.copy-menu').forEach((m) => m.remove());
    $$('[data-action="toggle-copy-menu"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  /* ---------- Detail Drawer ---------- */
  function drawerPayload(s) {
    if (drawerState.fmt === 'id') return s.id;
    if (drawerState.fmt === 'json') return JSON.stringify({ skill_id: s.id, version: s.version, source: pubRepoInfo(s.repoId).short, repo_branch: pubRepoInfo(s.repoId).branch }, null, 2);
    return `/${s.id} --input ./example.md`;
  }
  function renderDrawerContent() {
    const s = state.skills.find((x) => x.id === drawerState.skillId);
    const box = $('#skill-detail-content');
    if (!s || !box) return;
    const src = pubRepoInfo(s.repoId);
    const fm = [
      '---',
      `id: ${s.id}`,
      `name: ${s.title}`,
      `version: ${s.version}`,
      `license: MIT`,
      `entry: ${s.path}`,
      `tags: [${s.tags.join(', ')}]`,
      '---'
    ].join('\n');
    box.innerHTML = `
      <div class="drawer-head od-row">
        <div class="od-field" style="--od-gap:8px;flex:1;min-width:0">
          <div class="od-cluster" style="--od-gap:8px">
            <span class="chip chip-accent mono" style="color:var(--accent-bright)">${esc(s.id)}</span>
            <span class="chip">v${esc(s.version)}</span>
          </div>
          <h2 class="page-title" id="drawer-skill-title" style="font-size:20px">${esc(s.title)}</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-dialog" data-dialog="skill-detail-dialog" aria-label="关闭详情抽屉">${icon('x', 18)}</button>
      </div>
      <div class="drawer-body">
        <p class="skill-desc" style="font-size:16px;color:var(--text)">${esc(s.desc)}</p>

        <div>
          <div class="section-label">快速复制调用对象</div>
          <div class="seg-group" style="margin-bottom:10px" role="group" aria-label="复制格式切换">
            <button type="button" class="seg-btn${drawerState.fmt === 'slash' ? ' is-active' : ''}" aria-pressed="${drawerState.fmt === 'slash'}" data-action="drawer-tab" data-fmt="slash">调用标识</button>
            <button type="button" class="seg-btn${drawerState.fmt === 'id' ? ' is-active' : ''}" aria-pressed="${drawerState.fmt === 'id'}" data-action="drawer-tab" data-fmt="id">Skill ID</button>
            <button type="button" class="seg-btn${drawerState.fmt === 'json' ? ' is-active' : ''}" aria-pressed="${drawerState.fmt === 'json'}" data-action="drawer-tab" data-fmt="json">JSON 对象</button>
          </div>
          <div class="code-block">
            <div class="code-head"><span id="drawer-code-label">${drawerState.fmt === 'slash' ? '调用示例' : drawerState.fmt === 'id' ? '唯一标识' : '结构化调用参数'}</span><button type="button" class="btn btn-secondary btn-sm" data-action="drawer-copy">${icon('copy', 13)}复制内容</button></div>
            <pre class="code-pre"><code id="drawer-code-pre">${esc(drawerPayload(s))}</code></pre>
          </div>
        </div>

        <div>
          <div class="section-label">元数据信息</div>
          <dl class="kv-list">
            <dt class="kv-k">来源仓库（发布版）</dt><dd class="kv-v">${esc(src.name)}</dd>
            <dt class="kv-k">Git 地址</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(src.url)}</dd>
            <dt class="kv-k">分支 / 提交</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(src.branch)} @ ${esc(src.commit)}</dd>
            <dt class="kv-k">文件位置</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(s.path)}</dd>
            <dt class="kv-k">最近更新</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(s.updated)}</dd>
            <dt class="kv-k">标签分类</dt><dd class="kv-v">${s.tags.map((t) => `<span class="chip" style="margin-right:6px">${esc(t)}</span>`).join('')}</dd>
          </dl>
        </div>

        <div>
          <div class="section-label">SKILL.md Frontmatter 预览</div>
          <div class="code-block">
            <div class="code-head"><span>SKILL.md</span><button type="button" class="btn btn-ghost btn-sm" data-action="copy-raw" data-copy-value="${esc(fm)}" data-label="Frontmatter 内容">${icon('copy', 13)}复制</button></div>
            <pre class="code-pre" style="font-size:12.5px">${esc(fm)}</pre>
          </div>
        </div>
      </div>
      <div class="drawer-foot od-row" style="justify-content:flex-end;--od-gap:8px">
        <button type="button" class="btn btn-secondary" data-action="copy-skill-drawer" data-fmt="id" data-id="${esc(s.id)}">复制 Skill ID</button>
        <button type="button" class="btn btn-primary" data-action="copy-skill-drawer" data-fmt="slash" data-id="${esc(s.id)}">${icon('copy', 14)}复制调用标识</button>
      </div>`;
  }
  function openSkillDetail(id) {
    const s = state.skills.find((x) => x.id === id);
    if (!s) return;
    closeCopyMenu();
    drawerState = { skillId: id, fmt: 'slash' };
    renderDrawerContent();
    openDialogEl($('#skill-detail-dialog'), '#skill-detail-content [data-action="close-dialog"]');
  }

  /* ---------- Repos View ---------- */
  function repoStatusBadge(r) {
    if (!r.enabled) return `<span class="status-badge status-off">${icon('info', 12)}未纳入</span>`;
    if (r.status === 'syncing') return `<span class="status-badge status-syncing"><span class="spin" style="display:inline-flex">${icon('refresh', 12)}</span>正在同步</span>`;
    if (r.status === 'failed') return `<span class="status-badge status-err">${icon('alert-circle', 12)}同步失败</span>`;
    return `<span class="status-badge status-ok">${icon('check-circle', 12)}已同步</span>`;
  }

  function repoPublishInfo(r) {
    const pub = state.published.reposInfo && state.published.reposInfo[r.id];
    const included = r.enabled && r.status === 'synced';
    if (!included) return { badge: `<span class="status-badge status-off" title="该源未纳入或未成功同步，不会进入下次发布">不参与本次发布</span>`, pubCommitText: '—' };
    if (!pub) return { badge: `<span class="status-badge status-warn">${icon('clock', 12)}新增待发布</span>`, pubCommitText: '未发布' };
    if (pub.commit !== r.commit) return { badge: `<span class="status-badge status-warn" title="源已拉取新提交，使用端仍停留在旧提交">有更新待发布</span>`, pubCommitText: `${pub.commit}（旧）` };
    return { badge: `<span class="status-badge status-ok">${icon('check', 12)}使用端已是最新</span>`, pubCommitText: pub.commit };
  }

  function renderRepos() {
    const view = $('#view-repos');
    const enabledCount = state.repos.filter((r) => r.enabled).length;
    const syncingAny = state.repos.some((r) => r.status === 'syncing');
    const hasPending = hasPendingPublish();

    const listHTML = state.repos.length ? `
      <div class="repo-table-wrap">
        <div class="repo-grid-head" aria-hidden="true">
          <span>仓库源</span><span>分支</span><span>同步状态</span><span>Skills</span><span style="text-align:right">纳入 · 操作</span>
        </div>
        ${state.repos.map((r) => {
          const count = state.skills.filter((s) => s.repoId === r.id).length;
          const pub = state.published.reposInfo && state.published.reposInfo[r.id];
          let subNote = esc(r.lastSync);
          if (!r.enabled) subNote = '未纳入目录';
          else if (r.status === 'failed') subNote = '拉取失败';
          else if (pub && pub.commit !== r.commit) subNote = `使用端为 ${pub.commit}`;
          else if (!pub) subNote = '尚未发布';
          return `
            <div class="repo-row">
              <div class="repo-cell-main" style="min-width:0">
                <span class="repo-cell-name">${esc(r.name)}</span>
                <button type="button" class="repo-url-plain" data-action="copy-raw" data-copy-value="${esc(r.url)}" data-label="Git 仓库地址" title="${esc(r.url)}（点击复制）">${esc(r.url)}</button>
              </div>
              <div class="repo-cell-mono">${esc(r.branch)}</div>
              <div class="repo-status-cell">
                ${repoStatusBadge(r)}
                <span class="repo-status-sub">${subNote}</span>
              </div>
              <div class="repo-cell-mono">${count}</div>
              <div class="repo-row-ops">
                <label class="switch-label" title="${r.enabled ? '已纳入统一目录' : '未纳入统一目录'}" style="margin-right:8px">
                  <input type="checkbox" class="switch-input" data-change="toggle-repo" data-id="${esc(r.id)}"${r.enabled ? ' checked' : ''} aria-label="将 ${esc(r.name)} 纳入统一目录">
                </label>
                <button type="button" class="btn btn-ghost btn-sm" data-action="sync-repo" data-id="${esc(r.id)}"${(!r.enabled || r.status === 'syncing') ? ' disabled' : ''}>${r.status === 'syncing' ? `<span class="spin" style="display:inline-flex">${icon('refresh', 14)}</span>` : icon('refresh', 14)}${r.status === 'syncing' ? '同步中' : (r.status === 'failed' ? '重试' : '同步')}</button>
                <button type="button" class="btn btn-ghost btn-sm" style="color:var(--red)" data-action="remove-repo" data-id="${esc(r.id)}"${r.status === 'syncing' ? ' disabled' : ''} aria-label="移除仓库源 ${esc(r.name)}">移除</button>
              </div>
              ${r.status === 'failed' && r.enabled && r.error ? `<div class="repo-inline-error" role="alert">${esc(r.error)}</div>` : ''}
            </div>`;
        }).join('')}
      </div>` : `
      <div class="empty-state">
        <div class="empty-icon">${icon('git-branch', 22)}</div>
        <h2 class="empty-title">尚未添加任何 Git 仓库源</h2>
        <p class="empty-desc">添加包含 SKILL.md 的 Git 仓库源，同步并发布后即可供使用端浏览。</p>
        <button type="button" class="btn btn-primary" data-action="open-repo-dialog">${icon('plus', 15)}添加 Git 仓库源</button>
      </div>`;

    view.innerHTML = `
      <div class="page-head">
        <div class="od-field">
          <h1 class="page-title">仓库源管理</h1>
          <p class="page-desc">管理全局 Git 仓库来源；更改经发布后才更新到使用端。</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" data-action="sync-all-repos"${(!enabledCount || syncingAny) ? ' disabled' : ''}>${icon('refresh', 15)}全部同步</button>
          <button type="button" class="btn ${hasPending ? 'btn-publish-ready' : 'btn-secondary'}" data-action="publish-catalog"${state.publishing ? ' disabled' : ''}>${state.publishing ? '发布中…' : '发布统一目录'}</button>
          <button type="button" class="btn btn-primary" data-action="open-repo-dialog">${icon('plus', 16)}添加仓库源</button>
        </div>
      </div>
      ${adminPublishStripHTML()}
      <div class="summary-line">共 ${state.repos.length} 个源 · 纳入 ${enabledCount} 个 · 候选 ${candidateSkills().length} 个 Skills · 使用端当前 ${publishedSkills().length} 个</div>
      ${listHTML}`;
  }

  function syncRepo(repoId, silent = false) {
    const r = repoById(repoId);
    if (!r || r.status === 'syncing') return;
    r.status = 'syncing';
    r.error = '';
    if (state.ui.view === 'repos') renderRepos();
    renderChrome();
    setTimeout(() => {
      const cur = repoById(repoId);
      if (!cur) return;
      cur.status = 'synced';
      cur.lastSync = '刚刚';
      cur.commit = randomHash();
      cur.error = '';
      let added = 0;
      if (!cur.seeded) {
        cur.seeded = true;
        const pool = [
          { base: 'api-schema-lint', title: '接口契约校验', group: '开发', tags: ['API', '校验'], desc: '根据 OpenAPI 契约校验接口定义变更，标注不兼容字段调整。' },
          { base: 'markdown-translator', title: '文档本地化润色', group: '文档', tags: ['翻译', '文档'], desc: '在保留代码块与术语表的前提下翻译技术文档并统一语言风格。' },
          { base: 'env-config-audit', title: '环境变量核查', group: '运维', tags: ['配置', '安全'], desc: '比对不同环境变量模板，发现缺失键名与潜在敏感信息泄露。' }
        ];
        pool.slice(0, 2).forEach((item, idx) => {
          let sid = item.base;
          let n = 2;
          while (state.skills.some((s) => s.id === sid)) { sid = `${item.base}-${n++}`; }
          state.skills.push({
            id: sid, title: item.title, version: `0.${n}.${idx + 1}`, repoId: cur.id,
            group: item.group, tags: item.tags, path: `skills/${sid}/SKILL.md`,
            updated: formatNow().slice(0, 10), desc: item.desc, custom: true
          });
          added++;
        });
      }
      state.publishDirty = true;
      persist();
      if (state.ui.view === 'repos') renderRepos();
      renderChrome();
      if (!silent) showToast(`「${cur.name}」源同步完成（尚未发布）`, added ? `拉取分支 ${cur.branch}，候选新增 ${added} 个 Skills，待发布到使用端` : `已拉取提交 ${cur.commit}（分支 ${cur.branch}），待发布到使用端`);
    }, 1200);
  }

  function syncAllRepos() {
    const targets = state.repos.filter((r) => r.enabled && r.status !== 'syncing');
    if (!targets.length) { showToast('没有需要同步的启用仓库', '', 'info'); return; }
    targets.forEach((r) => { r.status = 'syncing'; r.error = ''; });
    if (state.ui.view === 'repos') renderRepos();
    else if (state.ui.view === 'browse') showToast('已开始后台同步启用仓库', `${targets.length} 个仓库正在拉取最新提交`, 'info');
    targets.forEach((r, idx) => setTimeout(() => syncRepo(r.id, true), 100 + idx * 220));
    setTimeout(() => {
      state.publishDirty = true;
      persist();
      if (state.ui.view === 'repos') renderRepos();
      renderChrome();
      showToast('仓库源批量拉取完成（尚未发布）', `${targets.length} 个源已更新候选索引，点击「发布统一目录」后更新使用端`);
    }, 1300 + targets.length * 220);
  }

  /* ---------- Publish catalog (admin -> consumer single source) ---------- */
  function hasPendingPublish() {
    const diff = computePublishDiff();
    return state.publishDirty || diff.added > 0 || diff.removed > 0;
  }

  function adminPublishStripHTML() {
    const diff = computePublishDiff();
    if (!hasPendingPublish()) return '';
    return `
      <div class="notice-line" role="status">
        ${icon('alert-circle', 16)}
        <span>有尚未发布到使用端的更改${(diff.added || diff.removed) ? `（+${diff.added} 新增 / -${diff.removed} 移除）` : ''}，当前使用端仍运行 ${esc(state.published.versionLabel)}。</span>
      </div>`;
  }

  function publishCatalog() {
    if (state.publishing) return;

    // 1) Unsaved settings draft guard: never silently publish an older saved config while a draft sits in the form
    if (isDirty()) {
      askConfirm({
        title: '检测到未保存的后端配置草稿',
        bodyHtml: '<p class="confirm-copy">你在「存储与元数据」页面还有尚未点击保存的修改。若直接发布，本次只会发布<strong>已保存的配置</strong>，未保存的草稿不会生效。</p>',
        okText: '保存草稿并继续发布',
        danger: false,
        onOk: () => {
          // Reuse normal save path synchronously to persist and validate first
          const validSt = state.draftConfig.storage.backend === 'minio'
            ? ['endpoint', 'bucket', 'accessKey', 'secretKey'].every((k) => !!String(state.draftConfig.storage.minio[k]).trim())
            : !!String(state.draftConfig.storage.local.path).trim();
          if (!validSt) { showToast('草稿必填项为空，已取消本次发布', '请先回设置页保存并修正配置', 'error'); return; }
          state.savedConfig = clone(state.draftConfig);
          state.publishDirty = true;
          persist();
          confirmRiskyPublish(true);
        }
      });
      return;
    }
    confirmRiskyPublish(false);
  }

  function confirmRiskyPublish(draftJustSaved) {
    const diff = computePublishDiff();
    const stOld = state.published.storageBackend === 'minio' ? 'MinIO' : 'Local 本地目录';
    const stNew = state.savedConfig.storage.backend === 'minio' ? 'MinIO' : 'Local 本地目录';
    const mtOld = state.published.metaBackend === 'meilisearch' ? 'Meilisearch' : 'Local JSON';
    const mtNew = state.savedConfig.metadata.backend === 'meilisearch' ? 'Meilisearch' : 'Local JSON';
    const stSwitch = state.published.storageBackend !== state.savedConfig.storage.backend;
    const mtSwitch = state.published.metaBackend !== state.savedConfig.metadata.backend;

    if (diff.removed > 0 || stSwitch || mtSwitch) {
      const removedIds = state.published.skillIds.filter((id) => !candidateSkills().some((s) => s.id === id));
      const riskBlocks = [];
      if (diff.removed > 0) {
        riskBlocks.push(`<li><strong>将从使用端下线 ${diff.removed} 个 Skills</strong><br><span class="mono" style="font-size:12px">${esc(removedIds.slice(0, 4).join(', '))}${removedIds.length > 4 ? ' 等' : ''}</span></li>`);
      }
      if (stSwitch) riskBlocks.push(`<li><strong>存储后端切换</strong>：${stOld} → <strong>${stNew}</strong>（发布后使用端重连新存储，请确认对象数据已就绪）</li>`);
      if (mtSwitch) riskBlocks.push(`<li><strong>元数据引擎切换</strong>：${mtOld} → <strong>${mtNew}</strong>（索引查询入口将切换）</li>`);
      askConfirm({
        title: '发布前确认：本次包含高风险变更',
        bodyHtml: `<p class="confirm-copy">发布是将管理端候选<strong>原子替换</strong>为使用端唯一目录。本次新增 ${diff.added} 个，另包含以下变更：</p><ul style="margin:12px 0 0;padding-left:20px;font-size:15px;line-height:1.8;color:var(--text)">${riskBlocks.join('')}</ul>`,
        okText: '确认并原子发布',
        danger: diff.removed > 0 || stSwitch || mtSwitch,
        onOk: () => executePublishCatalog(draftJustSaved)
      });
      return;
    }
    executePublishCatalog(draftJustSaved);
  }

  function executePublishCatalog(draftJustSaved = false) {
    if (state.publishing) return;
    state.publishing = true;
    if (state.ui.view === 'repos') renderRepos();
    if (state.ui.view === 'settings') renderSettings();
    renderChrome();
    showToast('正在构建并发布统一目录…', '同步候选源 → 校验存储桶 → 原子更新元数据索引版本', 'info');
    setTimeout(() => {
      // Finalize any repos still marked syncing during publish into synced state
      state.repos.forEach((r) => {
        if (r.enabled && r.status === 'syncing') {
          r.status = 'synced';
          r.lastSync = '刚刚';
        }
      });
      const list = candidateSkills();
      const reposInfo = {};
      state.repos.forEach((r) => {
        if (r.enabled && r.status === 'synced') {
          reposInfo[r.id] = { name: r.name, short: shortRepoFromUrl(r.url, r.name), url: r.url, branch: r.branch, commit: r.commit };
        }
      });
      const num = (state.published.versionNum || 3) + 1;
      const d = new Date();
      const dateStr = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      const versionLabel = `rel-${dateStr}.${num}`;
      const commit = randomHash();
      state.published = {
        skillIds: list.map((s) => s.id),
        reposInfo,
        versionLabel,
        versionNum: num,
        commit,
        publishedAt: formatNow().slice(11) + ' 刚刚',
        storageBackend: state.savedConfig.storage.backend,
        metaBackend: state.savedConfig.metadata.backend
      };
      state.publishDirty = false;
      state.publishing = false;
      // Prune archived skills no longer in published or candidate repos from memory store
      const liveRepoIds = new Set(state.repos.map((r) => r.id));
      state.skills = state.skills.filter((s) => liveRepoIds.has(s.repoId));
      if (state.ui.repoFilter !== 'all' && !reposInfo[state.ui.repoFilter]) state.ui.repoFilter = 'all';
      persist();
      if (state.ui.view === 'repos') renderRepos();
      if (state.ui.view === 'settings') renderSettings();
      renderChrome();
      showToast(draftJustSaved ? '草稿已保存，统一目录已发布到使用端' : '统一目录已原子发布到使用端', `${versionLabel} · 共 ${state.published.skillIds.length} 个 Skills · commit ${commit}`);
    }, 1300);
  }

  function openRepoDialog() {
    $('#repo-url').value = '';
    $('#repo-branch').value = 'main';
    $('#repo-alias').value = '';
    $('#repo-autosync').checked = state.savedConfig.autoSyncOnLaunch;
    clearRepoFormErrors();
    $('#repo-submit-btn').disabled = false;
    $('#repo-submit-btn').textContent = '添加并同步';
    openDialogEl($('#repo-dialog'), '#repo-url');
  }

  function setRepoFieldError(inputId, errId, msg) {
    const input = $('#' + inputId);
    const err = $('#' + errId);
    if (msg) {
      input.setAttribute('aria-invalid', 'true');
      err.textContent = msg;
      err.hidden = false;
    } else {
      input.setAttribute('aria-invalid', 'false');
      err.textContent = '';
      err.hidden = true;
    }
  }
  function clearRepoFormErrors() {
    setRepoFieldError('repo-url', 'err-repo-url', '');
    setRepoFieldError('repo-branch', 'err-repo-branch', '');
    const sum = $('#repo-form-summary');
    sum.hidden = true;
    sum.innerHTML = '';
  }

  function validateGitUrl(val) {
    const v = val.trim();
    if (!v) return '请输入 Git 仓库地址，不能为空。';
    if (/\s/.test(v)) return '地址中不能包含空格，请检查复制内容。';
    const isHttp = /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/.+/.test(v);
    const isSsh = /^git@[a-zA-Z0-9.-]+:[^\s:]+\/.+/.test(v);
    if (!isHttp && !isSsh) return '格式不正确：请使用 https:// 开头的仓库地址，或 git@host:org/repo.git 形式的 SSH 地址。';
    return '';
  }
  function validateBranch(val) {
    const v = val.trim();
    if (!v) return '分支名不能为空，默认填写 main。';
    if (/\s|~|\^|:|\.\./.test(v)) return '分支名不能包含空格、~、^、: 或连续点号。';
    return '';
  }

  function normalizeRepoUrl(u) {
    return u.trim().toLowerCase().replace(/\/+$/, '').replace(/\.git$/, '');
  }

  function validateRepoForm(showSummary) {
    const url = $('#repo-url').value;
    const branch = $('#repo-branch').value;
    let urlErr = validateGitUrl(url);
    if (!urlErr && state.repos.some((r) => normalizeRepoUrl(r.url) === normalizeRepoUrl(url))) {
      urlErr = '该 Git 仓库已在列表中（忽略 .git 后缀与末尾斜杠差异），无需重复添加。';
    }
    const branchErr = validateBranch(branch);
    setRepoFieldError('repo-url', 'err-repo-url', urlErr);
    setRepoFieldError('repo-branch', 'err-repo-branch', branchErr);
    const sum = $('#repo-form-summary');
    if (showSummary && (urlErr || branchErr)) {
      sum.innerHTML = `<strong>请先修正以下信息后再添加：</strong><ul>${urlErr ? `<li><button type="button" data-action="focus-repo-field" data-target="repo-url">Git 仓库地址：${esc(urlErr)}</button></li>` : ''}${branchErr ? `<li><button type="button" data-action="focus-repo-field" data-target="repo-branch">跟踪分支：${esc(branchErr)}</button></li>` : ''}</ul>`;
      sum.hidden = false;
      sum.focus();
      return false;
    }
    if (!urlErr && !branchErr) { sum.hidden = true; sum.innerHTML = ''; }
    return !(urlErr || branchErr);
  }

  function submitRepo() {
    if (!validateRepoForm(true)) return;
    const btn = $('#repo-submit-btn');
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 14)}</span>正在验证并添加…`;
    setTimeout(() => {
      const url = $('#repo-url').value.trim();
      const branch = $('#repo-branch').value.trim();
      const alias = $('#repo-alias').value.trim() || repoAliasFromUrl(url);
      const autoSync = $('#repo-autosync').checked;
      const repo = {
        id: 'repo-' + Date.now().toString(36),
        name: alias, url, branch, enabled: true, status: 'syncing',
        commit: randomHash(), lastSync: '排队中', autoSync, error: '', seeded: false
      };
      state.repos.unshift(repo);
      state.publishDirty = true;
      closeDialogEl($('#repo-dialog'));
      btn.disabled = false;
      btn.textContent = '添加并同步';
      persist();
      setView('repos');
      showToast('已添加仓库源到管理端候选', '首次同步完成后仍需发布统一目录才会对使用端可见', 'info');
      setTimeout(() => syncRepo(repo.id, false), 700);
    }, 600);
  }

  function removeRepo(repoId) {
    const r = repoById(repoId);
    if (!r) return;
    const count = state.skills.filter((s) => s.repoId === r.id).length;
    askConfirm({
      title: `从管理端移除仓库源「${r.name}」？`,
      bodyHtml: `<p class="confirm-copy">确认后先将其移出候选源。当前已收录的 <strong>${count}</strong> 个 Skills 会在下次<strong>发布统一目录</strong>时才从使用端下线，在此之前使用端照常可用。</p><div class="code-block" style="margin-top:12px"><pre class="code-pre" style="font-size:12px;padding:10px 12px">${esc(r.url)}</pre></div>`,
      okText: '移出候选源',
      onOk: () => {
        state.repos = state.repos.filter((x) => x.id !== repoId);
        state.publishDirty = true;
        if (state.ui.repoFilter === repoId) state.ui.repoFilter = 'all';
        persist();
        renderRepos();
        renderChrome();
        showToast(`已将「${r.name}」移出候选源（尚未发布）`, '使用端当前仍保留旧目录，点击「发布统一目录」后下线对应 Skills');
      }
    });
  }

  /* ---------- Settings View ---------- */
  function fieldHTML(o) {
    const id = 'inp-' + o.path.replace(/\./g, '-');
    const errId = 'err-' + o.path.replace(/\./g, '-');
    const hintId = 'hint-' + o.path.replace(/\./g, '-');
    const isSecret = !!o.secret;
    const inputType = isSecret && !o.revealed ? 'password' : (o.type || 'text');
    let right = '';
    if (isSecret) {
      right = `<button type="button" class="input-affix-btn" data-action="toggle-field-secret" data-target="${esc(id)}" aria-label="${o.revealed ? '隐藏' : '显示'}${esc(o.label)}">${icon(o.revealed ? 'eye-off' : 'eye', 16)}</button>`;
    } else if (o.browse) {
      right = `<button type="button" class="input-inline-btn" data-browse-path="${esc(o.path)}" data-action="open-folder" data-path="${esc(o.path)}">浏览…</button>`;
    }
    return `
      <div class="field-block od-field ${o.span2 ? 'span-2' : ''}" style="--od-gap:6px">
        <label class="field-label" for="${id}">${esc(o.label)} ${o.required ? '<span class="req">*</span>' : ''}</label>
        <div class="input-wrap">
          <input class="input ${o.mono === false ? '' : 'mono'}${o.browse ? ' with-browse' : ''}" id="${id}" type="${inputType}" value="${esc(o.value)}" placeholder="${esc(o.placeholder || '')}" data-cfg="${esc(o.path)}" data-rule="${esc(o.rule || 'required')}" data-required="${o.required ? '1' : '0'}" data-err-id="${errId}" aria-describedby="${o.hint ? hintId + ' ' : ''}${errId}" aria-invalid="false" autocomplete="off" spellcheck="false">
          ${right}
        </div>
        ${o.hint ? `<span class="field-hint" id="${hintId}">${esc(o.hint)}</span>` : ''}
        <span class="field-error" id="${errId}" hidden></span>
      </div>`;
  }

  function switchHTML(path, label, checked, hint) {
    return `
      <label class="setting-switch-row">
        <span class="od-field" style="--od-gap:3px">
          <span style="font-size:15px;color:var(--text);font-weight:550">${esc(label)}</span>
          ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
        </span>
        <input type="checkbox" class="switch-input" data-cfg-check="${esc(path)}"${checked ? ' checked' : ''}>
      </label>`;
  }

  function simpleSeg(actionName, options, current, ariaLabel) {
    return `
      <div class="simple-seg" role="radiogroup" aria-label="${esc(ariaLabel)}">
        ${options.map(([val, label]) => `<button type="button" role="radio" aria-checked="${current === val}" class="${current === val ? 'is-active' : ''}" data-action="${actionName}" data-val="${val}">${esc(label)}</button>`).join('')}
      </div>`;
  }

  function renderSettings() {
    normalizeConfig(state.draftConfig);
    const d = state.draftConfig;
    const view = $('#view-settings');
    const dirty = isDirty();

    let storageFields = '';
    if (d.storage.backend === 'minio') {
      const m = d.storage.minio;
      storageFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'storage.minio.endpoint', label: 'Endpoint 地址', value: m.endpoint, placeholder: 'http://127.0.0.1:9000', rule: 'url', required: true })}
          ${fieldHTML({ path: 'storage.minio.bucket', label: 'Bucket 桶名称', value: m.bucket, placeholder: 'skilldeck-assets', rule: 'bucket', required: true, hint: '3–63 位小写字母、数字、点或连字符' })}
          ${fieldHTML({ path: 'storage.minio.accessKey', label: 'Access Key', value: m.accessKey, rule: 'required', required: true })}
          ${fieldHTML({ path: 'storage.minio.secretKey', label: 'Secret Key', value: m.secretKey, rule: 'required', required: true, secret: true, revealed: state.ui.showSecret })}
          <div class="span-2">
            ${switchHTML('storage.minio.useSSL', '启用 TLS / HTTPS 加密传输', m.useSSL, '')}
            ${switchHTML('storage.minio.pathStyle', '路径风格寻址（Path-Style）', m.pathStyle, '自建 MinIO 通常保持开启')}
          </div>
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" id="test-minio-btn" data-action="test-minio">测试连接</button>
        </div>
        <div class="test-result ${testState.minio.status === 'ok' ? 'test-ok' : 'test-loading'}" id="minio-test-result"${testState.minio.html ? '' : ' hidden'}>${testState.minio.html}</div>`;
    } else {
      const l = d.storage.local;
      storageFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'storage.local.path', label: '本地存储目录', value: l.path, rule: 'path', required: true, span2: true, browse: true, placeholder: 'D:\\SkillDeck\\objects 或 /var/lib/skilldeck' })}
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" data-action="open-local-dir">打开目录</button>
        </div>`;
    }

    let metaFields = '';
    if (d.metadata.backend === 'meilisearch') {
      const m = d.metadata.meilisearch;
      const v = m.vector;
      const vd = VECTOR_DEFAULTS[v.provider] || VECTOR_DEFAULTS.ollama;
      const ratioVal = Number(v.semanticRatio ?? 0.5);
      const providerOpts = [['ollama', 'Ollama（本地 / 自建服务）'], ['openai', 'OpenAI 兼容接口（含 vLLM 等）'], ['rest', '自定义 REST API']]
        .map(([k, label]) => `<option value="${k}"${v.provider === k ? ' selected' : ''}>${label}</option>`).join('');
      const vectorBlock = `
        <div style="margin-top:26px;padding-top:20px;border-top:1px solid var(--border)">
          <label class="setting-switch-row" style="border-top:0;padding-top:0;padding-bottom:4px">
            <span class="od-field" style="--od-gap:3px">
              <span style="font-size:15px;font-weight:600;color:var(--text)">向量化检索（Embedder）</span>
              <span class="field-hint">配置模型端点，启用语义与混合搜索（对应 embedders 配置）</span>
            </span>
            <input type="checkbox" class="switch-input" data-change="vector-enabled"${v.enabled ? ' checked' : ''}>
          </label>
          ${v.enabled ? `
            <div style="margin-top:14px">
              <div class="form-fields-grid">
                <div class="field-block od-field" style="--od-gap:6px">
                  <label class="field-label" for="vector-provider">向量化服务类型</label>
                  <select class="select" id="vector-provider" data-change="vector-provider">${providerOpts}</select>
                </div>
                ${fieldHTML({ path: 'metadata.meilisearch.vector.model', label: '嵌入模型（Model）', value: v.model, placeholder: vd.model, rule: 'required', required: true })}
              </div>
              <div class="form-fields-grid" style="margin-top:16px">
                ${fieldHTML({ path: 'metadata.meilisearch.vector.endpoint', label: '向量化 Endpoint 地址', value: v.endpoint, placeholder: vd.endpoint, rule: 'url', required: true, span2: true, hint: vd.hint })}
                ${fieldHTML({ path: 'metadata.meilisearch.vector.apiKey', label: 'API Key（可选）', value: v.apiKey, rule: 'optional', secret: true, revealed: !!state.ui.vecKeyVisible, placeholder: v.provider === 'ollama' ? 'Ollama 本地通常可留空' : '填写服务端密钥' })}
                ${fieldHTML({ path: 'metadata.meilisearch.vector.dimensions', label: '向量维度（Dimensions）', value: v.dimensions, rule: 'dimensions', required: true, type: 'number', placeholder: String(vd.dimensions) })}
              </div>
              <div class="field-block od-field" style="--od-gap:6px;margin-top:16px">
                <label class="field-label" for="vector-ratio">混合检索语义权重（semanticRatio）</label>
                <div class="od-row" style="--od-gap:12px">
                  <input class="od-fill" id="vector-ratio" type="range" min="0" max="1" step="0.05" value="${ratioVal}" data-cfg="metadata.meilisearch.vector.semanticRatio" style="accent-color:var(--accent);cursor:pointer;height:20px">
                  <output class="mono od-fixed" id="vector-ratio-out" for="vector-ratio" style="font-size:13px;color:var(--accent-bright);min-width:36px;text-align:right">${ratioVal.toFixed(2)}</output>
                </div>
                <span class="field-hint">0 为纯关键词检索，1 为纯向量语义检索，推荐 0.5 均衡混合</span>
              </div>
              <div class="test-row">
                <button type="button" class="btn btn-secondary" id="test-vector-btn" data-action="test-vector">测试向量化连接</button>
              </div>
              <div class="test-result ${testState.vector.status === 'ok' ? 'test-ok' : 'test-loading'}" id="vector-test-result"${testState.vector.html ? '' : ' hidden'}>${testState.vector.html}</div>
            </div>` : ''}
        </div>`;
      metaFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'metadata.meilisearch.host', label: '服务地址 Host', value: m.host, placeholder: 'http://127.0.0.1:7700', rule: 'url', required: true })}
          ${fieldHTML({ path: 'metadata.meilisearch.index', label: '索引名称', value: m.index, placeholder: 'skills_index', rule: 'index', required: true })}
          ${fieldHTML({ path: 'metadata.meilisearch.apiKey', label: 'API Key（可选）', value: m.apiKey, rule: 'optional', required: false, secret: true, revealed: state.ui.secretMeili, span2: true, hint: '本地无鉴权模式可留空' })}
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" id="test-meili-btn" data-action="test-meili">健康检查</button>
        </div>
        <div class="test-result ${testState.meili.status === 'ok' ? 'test-ok' : 'test-loading'}" id="meili-test-result"${testState.meili.html ? '' : ' hidden'}>${testState.meili.html}</div>
        ${vectorBlock}`;
    } else {
      const l = d.metadata.local;
      metaFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'metadata.local.dir', label: '元数据目录', value: l.dir, rule: 'path', required: true, span2: true, browse: true, placeholder: 'D:\\SkillDeck\\metadata 或 /var/lib/skilldeck-meta', hint: `保存为 skills.meta.json · 上次重建 ${l.lastRebuilt}` })}
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" id="rebuild-index-btn" data-action="rebuild-local-index">重建索引</button>
          <button type="button" class="btn btn-ghost" data-action="export-local-json">导出 JSON</button>
        </div>`;
    }

    view.innerHTML = `
      <div class="settings-wrap">
        <div class="page-head">
          <div class="od-field">
            <h1 class="page-title">存储与元数据</h1>
            <p class="page-desc">全局唯一数据源的落点配置；保存并发布后在使用端生效。</p>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-ghost" data-action="open-config-preview">查看配置 JSON</button>
            <button type="button" class="btn btn-secondary" id="settings-discard-btn" data-action="discard-settings"${dirty ? '' : ' disabled'}>放弃更改</button>
            <button type="button" class="btn btn-primary" id="settings-save-btn" data-action="save-settings"${dirty ? '' : ' disabled'}>保存设置</button>
          </div>
        </div>

        <div class="notice-line" id="settings-banner"${dirty ? '' : ' hidden'} role="status">
          ${icon('alert-circle', 15)}<span>表单有未保存的修改，点击右上角「保存设置」生效到候选。</span>
        </div>
        ${adminPublishStripHTML()}

        <div class="settings-panels">
          <section class="panel-card" aria-labelledby="sec-storage">
            <div class="panel-head">
              <h2 class="panel-title" id="sec-storage">对象存储 · Storage</h2>
              <p class="panel-sub">存放 Skill 包、脚本依赖与附件资源</p>
            </div>
            <div class="panel-body">
              ${simpleSeg('set-storage-backend', [['minio', 'MinIO'], ['local', 'Local 本地目录']], d.storage.backend, '对象存储后端')}
              ${storageFields}
            </div>
          </section>

          <section class="panel-card" aria-labelledby="sec-metadata">
            <div class="panel-head">
              <h2 class="panel-title" id="sec-metadata">元数据 · Metadata</h2>
              <p class="panel-sub">存储索引信息与检索字段</p>
            </div>
            <div class="panel-body">
              ${simpleSeg('set-metadata-backend', [['meilisearch', 'Meilisearch'], ['localjson', 'Local JSON']], d.metadata.backend, '元数据后端')}
              ${metaFields}
            </div>
          </section>

          <section class="panel-card" aria-labelledby="sec-general">
            <div class="panel-head">
              <h2 class="panel-title" id="sec-general">常规偏好</h2>
            </div>
            <div class="panel-body">
              <div class="setting-switch-row" style="border-top:0;padding-top:0">
                <span class="od-field" style="--od-gap:3px">
                  <span style="font-size:15px;color:var(--text);font-weight:550">界面主题</span>
                  <span class="field-hint">立即生效</span>
                </span>
                ${simpleSeg('settings-theme', [['dark', '深色'], ['light', '浅色']], d.theme, '界面主题').replace('class="simple-seg"', 'class="simple-seg" style="margin-bottom:0"')}
              </div>
              ${switchHTML('autoSyncOnLaunch', '管理端启动时自动拉取纳入的仓库源', d.autoSyncOnLaunch, '仅同步到候选源，不会自动发布到使用端')}
            </div>
          </section>
        </div>
      </div>`;
  }

  function syncDraftFromInputs() {
    $$('#view-settings [data-cfg]').forEach((el) => setByPath(state.draftConfig, el.dataset.cfg, el.value));
    $$('#view-settings [data-cfg-check]').forEach((el) => setByPath(state.draftConfig, el.dataset.cfgCheck, el.checked));
  }

  function updateSettingsDirtyUI() {
    const dirty = isDirty();
    const banner = $('#settings-banner');
    const discardBtn = $('#settings-discard-btn');
    const saveBtn = $('#settings-save-btn');
    if (banner) banner.hidden = !dirty;
    if (discardBtn) discardBtn.disabled = !dirty;
    if (saveBtn) saveBtn.disabled = !dirty;
    $('#nav-settings-dirty').hidden = !dirty;
    const label = $('#preview-state-label');
    if (label) label.textContent = dirty ? '草稿未保存' : '当前生效';
    const pre = $('#config-preview-pre');
    if (pre) pre.textContent = JSON.stringify(state.draftConfig, null, 2);
  }

  function setFieldErrorById(inputEl, msg) {
    if (!inputEl) return;
    const err = $('#' + inputEl.dataset.errId);
    inputEl.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) {
      err.textContent = msg || '';
      err.hidden = !msg;
    }
  }

  function checkRule(value, rule, required) {
    const v = String(value ?? '').trim();
    if (!v) return required ? '此项为必填项，不能为空。' : '';
    if (rule === 'url') {
      try {
        const u = new URL(v);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('bad');
      } catch (_) {
        return '地址格式不正确，请以 http:// 或 https:// 开头并包含有效主机名。';
      }
    } else if (rule === 'bucket') {
      if (!/^[a-z0-9][a-z0-9.-]{2,62}$/.test(v)) return '桶名需为 3–63 位小写字母、数字、点或连字符，且以字母或数字开头。';
    } else if (rule === 'index') {
      if (!/^[a-zA-Z0-9_-]+$/.test(v)) return '索引名称只能包含字母、数字、下划线（_）或连字符（-）。';
    } else if (rule === 'path') {
      if (!(/^([A-Za-z]:[\\/])/.test(v) || v.startsWith('/') || v.startsWith('\\\\'))) {
        return '请输入绝对路径，例如 D:\\SkillDeck\\data 或 /var/lib/skilldeck。';
      }
    } else if (rule === 'dimensions') {
      if (!/^\d+$/.test(v) || Number(v) < 64 || Number(v) > 65536) return '向量维度需为 64–65536 之间的整数（如 768、1024、1536）。';
    }
    return '';
  }

  function validateFieldEl(el) {
    const msg = checkRule(el.value, el.dataset.rule, el.dataset.required === '1');
    setFieldErrorById(el, msg);
    return msg;
  }

  function validateScope(paths) {
    syncDraftFromInputs();
    const invalid = [];
    paths.forEach((p) => {
      const el = $(`#view-settings [data-cfg="${p}"]`);
      if (el) {
        const msg = validateFieldEl(el);
        if (msg) invalid.push({ el, msg });
      }
    });
    if (invalid.length) {
      invalid[0].el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      invalid[0].el.focus({ preventScroll: true });
      return false;
    }
    return true;
  }

  function testMinioConnection() {
    if (!validateScope(['storage.minio.endpoint', 'storage.minio.bucket', 'storage.minio.accessKey', 'storage.minio.secretKey'])) {
      showToast('MinIO 参数校验未通过', '请先修正表单中标红的配置项', 'error');
      return;
    }
    const btn = $('#test-minio-btn');
    const box = $('#minio-test-result');
    const m = state.draftConfig.storage.minio;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在连接…`;
    box.className = 'test-result test-loading';
    box.innerHTML = `正在向 <span class="mono">${esc(m.endpoint)}</span> 发起 S3 HeadBucket 请求并检查桶读写权限…`;
    box.hidden = false;
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = `${icon('server', 15)}重新测试连接`;
      const latency = 12 + Math.floor(Math.random() * 26);
      const region = m.useSSL ? 'TLS 1.3 已启用' : '明文 HTTP 连接';
      box.className = 'test-result test-ok';
      box.innerHTML = `${icon('check-circle', 18)}<div><strong>连接成功</strong> · Bucket <span class="mono">${esc(m.bucket)}</span> 存在且具备读写权限<br><span class="field-hint" style="color:var(--text-2)">往返延迟 ${latency} ms · ${esc(region)} · 寻址方式：${m.pathStyle ? 'Path-Style' : 'Virtual-Hosted'}</span></div>`;
      testState.minio = { status: 'ok', html: box.innerHTML };
      showToast('MinIO 连接测试通过', `${m.bucket} · ${latency} ms`);
    }, 900);
  }

  function testMeiliHealth() {
    if (!validateScope(['metadata.meilisearch.host', 'metadata.meilisearch.index'])) {
      showToast('Meilisearch 参数校验未通过', '请检查服务地址与索引名称格式', 'error');
      return;
    }
    const btn = $('#test-meili-btn');
    const box = $('#meili-test-result');
    const m = state.draftConfig.metadata.meilisearch;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在检查…`;
    box.className = 'test-result test-loading';
    box.textContent = `正在请求 ${m.host}/health 与 /indexes/${m.index}/stats …`;
    box.hidden = false;
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = `${icon('check-circle', 15)}重新检查健康`;
      const latency = 8 + Math.floor(Math.random() * 15);
      box.className = 'test-result test-ok';
      box.innerHTML = `${icon('check-circle', 18)}<div><strong>服务正常（status: available）</strong><br><span class="field-hint" style="color:var(--text-2)">索引 <span class="mono">${esc(m.index)}</span> 已就绪 · 管理端候选源共收录 ${candidateSkills().length} 篇文档 · 检索延迟 ${latency} ms</span></div>`;
      testState.meili = { status: 'ok', html: box.innerHTML };
      showToast('Meilisearch 健康检查通过', `索引 ${m.index} · ${latency} ms`);
    }, 850);
  }

  function testVectorConnection() {
    if (!validateScope(['metadata.meilisearch.vector.endpoint', 'metadata.meilisearch.vector.model', 'metadata.meilisearch.vector.dimensions'])) {
      showToast('向量化参数校验未通过', '请检查 Endpoint URL、模型名与向量维度', 'error');
      return;
    }
    const btn = $('#test-vector-btn');
    const box = $('#vector-test-result');
    const v = state.draftConfig.metadata.meilisearch.vector;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在推理测试…`;
    box.className = 'test-result test-loading';
    box.textContent = `正在向 ${v.endpoint} 发送测试文本（模型 ${v.model}）…`;
    box.hidden = false;
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = '重新测试向量化连接';
      const latency = 24 + Math.floor(Math.random() * 55);
      const dims = Number(v.dimensions);
      box.className = 'test-result test-ok';
      box.innerHTML = `${icon('check-circle', 18)}<div><strong>向量化连接成功</strong> · 返回向量维度 ${dims} 与配置一致<br><span class="field-hint" style="color:var(--text-2)">推理延迟 ${latency} ms · 发布统一目录时会写入 Meilisearch 的 embedders 设置</span></div>`;
      testState.vector = { status: 'ok', html: box.innerHTML };
      showToast('向量化服务测试通过', `${v.model} · ${dims} 维 · ${latency} ms`);
    }, 900);
  }

  function saveSettings() {
    syncDraftFromInputs();
    const stPaths = state.draftConfig.storage.backend === 'minio'
      ? ['storage.minio.endpoint', 'storage.minio.bucket', 'storage.minio.accessKey', 'storage.minio.secretKey']
      : ['storage.local.path'];
    const mtPaths = state.draftConfig.metadata.backend === 'meilisearch'
      ? ['metadata.meilisearch.host', 'metadata.meilisearch.index']
      : ['metadata.local.dir'];
    if (state.draftConfig.metadata.backend === 'meilisearch' && state.draftConfig.metadata.meilisearch.vector.enabled) {
      mtPaths.push('metadata.meilisearch.vector.endpoint', 'metadata.meilisearch.vector.model', 'metadata.meilisearch.vector.dimensions');
    }
    if (!validateScope(stPaths.concat(mtPaths))) {
      showToast('请先修正标红的配置项', '保存前需确保当前所选后端的必填参数格式正确', 'error');
      return;
    }
    const btn = $('#settings-save-btn');
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在写入…`;
    setTimeout(() => {
      state.savedConfig = clone(state.draftConfig);
      state.publishDirty = true;
      persist();
      renderSettings();
      renderChrome();
      showToast('管理端后端配置已保存（尚未发布）', `Storage: ${state.savedConfig.storage.backend} · Metadata: ${state.savedConfig.metadata.backend}，发布统一目录后切换使用端`);
    }, 450);
  }

  function discardSettings() {
    if (!isDirty()) return;
    askConfirm({
      title: '放弃未保存的更改？',
      bodyHtml: '<p class="confirm-copy">所有尚未保存的存储与元数据表单修改都会恢复到上次保存的值。</p>',
      okText: '放弃更改',
      danger: false,
      onOk: () => {
        state.draftConfig = clone(state.savedConfig);
        renderSettings();
        renderChrome();
        showToast('已放弃未保存的更改', '表单已恢复为上次保存的配置', 'info');
      }
    });
  }

  /* ---------- Folder Picker ---------- */
  const FOLDER_PRESETS = [
    'D:\\SkillDeck\\objects',
    'D:\\SkillDeck\\metadata',
    'D:\\dev\\skill-assets',
    '/var/lib/skilldeck/store',
    '/Users/dev/skilldeck/data',
    '/opt/skilldeck/metadata'
  ];
  function openFolderDialog(targetPath) {
    folderTargetPath = targetPath;
    folderSelectedPreset = String(getByPath(state.draftConfig, targetPath) || '');
    $('#folder-presets').innerHTML = FOLDER_PRESETS.map((p) => `<button type="button" class="folder-option${p === folderSelectedPreset ? ' is-selected' : ''}" data-action="pick-folder-preset" data-path="${esc(p)}">${icon('folder', 15)}<span class="od-truncate">${esc(p)}</span></button>`).join('');
    $('#folder-custom-input').value = folderSelectedPreset;
    $('#folder-custom-input').setAttribute('aria-invalid', 'false');
    openDialogEl($('#folder-dialog'), '#folder-custom-input');
  }
  function confirmFolderSelection() {
    const custom = $('#folder-custom-input').value.trim();
    const chosen = custom || folderSelectedPreset;
    const errMsg = checkRule(chosen, 'path', true);
    if (errMsg) {
      $('#folder-custom-input').setAttribute('aria-invalid', 'true');
      $('#folder-custom-input').focus();
      showToast('目录路径无效', errMsg, 'error');
      return;
    }
    setByPath(state.draftConfig, folderTargetPath, chosen);
    persistDraftOnlyPreview = true;
    closeDialogEl($('#folder-dialog'));
    renderSettings();
    updateSettingsDirtyUI();
    requestAnimationFrame(() => {
      const trigger = $(`#view-settings [data-browse-path="${folderTargetPath}"]`);
      if (trigger) trigger.focus();
    });
  }
  let persistDraftOnlyPreview = false;

  /* ---------- Folder / JSON export ---------- */
  function exportLocalJson() {
    const items = candidateSkills().map((s) => ({
      skill_id: s.id, name: s.title, version: s.version, group: s.group, tags: s.tags, source_repo: repoShortName(s.repoId)
    }));
    const payload = { index: state.draftConfig.metadata.local.dir, count: items.length, exportedAt: new Date().toISOString(), items };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'skills.meta.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已导出元数据 JSON 文件', `skills.meta.json（共 ${items.length} 条记录）`);
  }

  /* ---------- Global Event Delegation ---------- */
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) { setView(navBtn.dataset.nav); return; }

    if (!e.target.closest('.copy-split')) closeCopyMenu();

    const btn = e.target.closest('[data-action]');
    if (!btn) {
      const card = e.target.closest('[data-skill-card]');
      if (card && !e.target.closest('button, a, input, select, .copy-menu')) openSkillDetail(card.dataset.skillCard);
      return;
    }
    const action = btn.dataset.action;

    switch (action) {
      case 'toggle-sidebar': {
        const open = document.body.classList.toggle('sidebar-open');
        $('#sidebar-backdrop').hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        syncSidebarInert();
        break;
      }
      case 'close-sidebar': closeSidebarMobile(); break;
      case 'go-browse': setView('browse'); break;
      case 'go-repos': switchWorkspace('admin'); break;
      case 'go-admin': switchWorkspace('admin'); break;
      case 'go-settings': setView('settings'); break;
      case 'switch-workspace': switchWorkspace(btn.dataset.ws); break;
      case 'publish-catalog': publishCatalog(); break;
      case 'noop':
        showToast('使用端数据源为只读（唯一源保护）', '存储与索引引擎由管理端统一发布。如需调整，请点击侧栏底部「进入管理端工作区」。', 'info');
        break;
      case 'focus-global-search':
        setView('browse');
        requestAnimationFrame(() => {
          const inp = $('#browse-search');
          if (inp) { inp.focus(); inp.select(); }
        });
        break;
      case 'toggle-theme':
        applyTheme(state.savedConfig.theme === 'dark' ? 'light' : 'dark');
        if (state.ui.view === 'settings') updateSettingsDirtyUI();
        showToast(`已切换为${state.savedConfig.theme === 'dark' ? '深色' : '浅色'}主题`, '', 'info');
        break;
      case 'win-minimize':
        closeSidebarMobile();
        $('#app-shell').hidden = true;
        $('#minimized-bar').hidden = false;
        break;
      case 'win-restore':
      case 'win-reopen':
        $('#minimized-bar').hidden = true;
        $('#closed-screen').hidden = true;
        $('#app-shell').hidden = false;
        break;
      case 'win-maximize': {
        const windowed = document.body.classList.toggle('windowed');
        $('#win-max-btn').innerHTML = icon(windowed ? 'restore' : 'square', 13);
        $('#win-max-btn').setAttribute('aria-label', windowed ? '当前为窗口模式，点击最大化' : '当前为最大化，点击还原为窗口');
        break;
      }
      case 'win-close': openDialogEl($('#quit-dialog'), '#quit-confirm-btn'); break;
      case 'confirm-quit':
        closeDialogEl($('#quit-dialog'));
        $('#app-shell').hidden = true;
        $('#closed-screen').hidden = false;
        break;

      case 'close-dialog': closeDialogEl($('#' + btn.dataset.dialog)); break;

      /* Browse actions */
      case 'set-layout':
        state.ui.layout = btn.dataset.layout;
        $$('[data-action="set-layout"]').forEach((b) => {
          const active = b.dataset.layout === state.ui.layout;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderSkillResults();
        break;
      case 'set-group':
        state.ui.group = btn.dataset.group;
        $$('#group-chips .chip').forEach((c) => {
          const active = c.dataset.group === state.ui.group;
          c.classList.toggle('is-active', active);
          c.setAttribute('aria-pressed', String(active));
        });
        renderSkillResults();
        break;
      case 'reset-filters':
        state.ui.query = '';
        state.ui.repoFilter = 'all';
        state.ui.group = '全部';
        renderBrowse();
        requestAnimationFrame(() => { const i = $('#browse-search'); if (i) i.focus(); });
        break;
      case 'toggle-copy-menu': {
        e.stopPropagation();
        const id = btn.dataset.id;
        const next = state.ui.openMenuSkillId === id ? null : id;
        closeCopyMenu();
        if (next) {
          state.ui.openMenuSkillId = next;
          renderSkillResults();
          requestAnimationFrame(() => {
            const nb = $(`[data-action="toggle-copy-menu"][data-id="${id}"]`);
            if (nb) nb.focus();
          });
        }
        break;
      }
      case 'copy-skill-format': {
        const s = state.skills.find((x) => x.id === btn.dataset.id);
        if (!s) break;
        const fmt = btn.dataset.fmt || 'id';
        s._copyFmt = fmt;
        doCopy(COPY_FORMATS[fmt].get(s), COPY_FORMATS[fmt].label + ' ');
        const original = btn.innerHTML;
        btn.innerHTML = `${icon('check', 14)}<span>已复制</span>`;
        btn.style.borderColor = 'var(--accent)';
        btn.style.color = 'var(--accent-bright)';
        setTimeout(() => {
          if (btn.isConnected) {
            btn.innerHTML = original;
            btn.style.borderColor = '';
            btn.style.color = '';
          }
        }, 1400);
        break;
      }
      case 'pick-copy-format': {
        const s = state.skills.find((x) => x.id === btn.dataset.id);
        const fmt = btn.dataset.fmt;
        if (!s || !COPY_FORMATS[fmt]) break;
        s._copyFmt = fmt;
        closeCopyMenu();
        renderSkillResults();
        doCopy(COPY_FORMATS[fmt].get(s), COPY_FORMATS[fmt].label + ' ');
        requestAnimationFrame(() => {
          const mb = $(`[data-action="copy-skill-format"][data-id="${s.id}"]`);
          if (mb) mb.focus();
        });
        break;
      }
      case 'copy-raw':
        doCopy(btn.dataset.copyValue || '', (btn.dataset.label || '内容') + ' ');
        break;
      case 'open-skill': openSkillDetail(btn.dataset.id); break;
      case 'drawer-tab': {
        drawerState.fmt = btn.dataset.fmt;
        $$('#skill-detail-content [data-action="drawer-tab"]').forEach((t) => {
          const on = t.dataset.fmt === drawerState.fmt;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-pressed', String(on));
        });
        const s = state.skills.find((x) => x.id === drawerState.skillId);
        if (s) {
          $('#drawer-code-pre').textContent = drawerPayload(s);
          $('#drawer-code-label').textContent = drawerState.fmt === 'slash' ? '调用示例' : drawerState.fmt === 'id' ? '唯一标识' : '结构化调用参数';
        }
        break;
      }
      case 'drawer-copy': {
        const s = state.skills.find((x) => x.id === drawerState.skillId);
        if (s) doCopy(drawerPayload(s), '调用内容');
        break;
      }
      case 'copy-skill-drawer': {
        const s = state.skills.find((x) => x.id === btn.dataset.id);
        if (s) doCopy(COPY_FORMATS[btn.dataset.fmt].get(s), COPY_FORMATS[btn.dataset.fmt].label + ' ');
        break;
      }

      /* Repos actions */
      case 'open-repo-dialog': openRepoDialog(); break;
      case 'submit-repo': submitRepo(); break;
      case 'focus-repo-field': {
        const f = $('#' + btn.dataset.target);
        if (f) f.focus();
        break;
      }
      case 'sync-repo': syncRepo(btn.dataset.id); break;
      case 'sync-all-repos': syncAllRepos(); break;
      case 'remove-repo': removeRepo(btn.dataset.id); break;

      /* Settings actions */
      case 'set-storage-backend':
        if (state.draftConfig.storage.backend !== btn.dataset.val) {
          syncDraftFromInputs();
          state.draftConfig.storage.backend = btn.dataset.val;
          renderSettings();
          updateSettingsDirtyUI();
          requestAnimationFrame(() => {
            const nb = $(`#view-settings [data-action="set-storage-backend"][data-val="${btn.dataset.val}"]`);
            if (nb) nb.focus();
          });
        }
        break;
      case 'set-metadata-backend':
        if (state.draftConfig.metadata.backend !== btn.dataset.val) {
          syncDraftFromInputs();
          state.draftConfig.metadata.backend = btn.dataset.val;
          renderSettings();
          updateSettingsDirtyUI();
          requestAnimationFrame(() => {
            const nb = $(`#view-settings [data-action="set-metadata-backend"][data-val="${btn.dataset.val}"]`);
            if (nb) nb.focus();
          });
        }
        break;
      case 'settings-theme':
        applyTheme(btn.dataset.themeVal || btn.dataset.val);
        updateSettingsDirtyUI();
        break;
      case 'toggle-field-secret': {
        const inp = $('#' + btn.dataset.target);
        if (!inp) break;
        const showing = inp.type === 'text';
        inp.type = showing ? 'password' : 'text';
        if (btn.dataset.target === 'inp-storage-minio-secretKey') state.ui.showSecret = !showing;
        if (btn.dataset.target === 'inp-metadata-meilisearch-apiKey') state.ui.secretMeili = !showing;
        if (btn.dataset.target === 'inp-metadata-meilisearch-vector-apiKey') state.ui.vecKeyVisible = !showing;
        btn.innerHTML = icon(showing ? 'eye-off' : 'eye', 16);
        break;
      }
      case 'test-minio': testMinioConnection(); break;
      case 'test-meili': testMeiliHealth(); break;
      case 'test-vector': testVectorConnection(); break;
      case 'save-settings': saveSettings(); break;
      case 'discard-settings': discardSettings(); break;
      case 'copy-config-json': doCopy(JSON.stringify(state.draftConfig, null, 2), '配置 JSON '); break;
      case 'open-config-preview': {
        syncDraftFromInputs();
        $('#config-modal-pre').textContent = JSON.stringify(state.draftConfig, null, 2);
        $('#cfg-modal-sub').textContent = isDirty() ? '当前表单草稿（尚未点击保存）' : '与已保存配置一致';
        openDialogEl($('#config-preview-dialog'), '#config-preview-dialog [data-action="copy-config-json"]');
        break;
      }
      case 'open-folder': openFolderDialog(btn.dataset.path); break;
      case 'open-local-dir': {
        const p = state.draftConfig.storage.local.path;
        doCopy(p, '目录路径');
        showToast('已复制目录路径', `${p}（桌面端将调起系统文件管理器）`, 'info');
        break;
      }
      case 'pick-folder-preset':
        folderSelectedPreset = btn.dataset.path;
        $('#folder-custom-input').value = folderSelectedPreset;
        $$('#folder-presets .folder-option').forEach((el) => el.classList.toggle('is-selected', el.dataset.path === folderSelectedPreset));
        break;
      case 'confirm-folder': confirmFolderSelection(); break;
      case 'rebuild-local-index': {
        const b = $('#rebuild-index-btn');
        b.disabled = true;
        b.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在写入索引…`;
        setTimeout(() => {
          state.draftConfig.metadata.local.lastRebuilt = formatNow();
          renderSettings();
          updateSettingsDirtyUI();
          showToast('本地 JSON 候选元数据索引已重建', `${candidateSkills().length} 条候选记录已整理，发布后切换使用端`);
          const nb = $('#rebuild-index-btn');
          if (nb) nb.focus();
        }, 850);
        break;
      }
      case 'export-local-json': exportLocalJson(); break;

      default: break;
    }
  });

  /* Change events for switches / repo enable */
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-change="toggle-repo"]')) {
      const r = repoById(t.dataset.id);
      if (!r) return;
      r.enabled = t.checked;
      state.publishDirty = true;
      persist();
      renderRepos();
      renderChrome();
      showToast(t.checked ? `已将「${r.name}」纳入候选目录` : `已将「${r.name}」移出候选目录`, '点击「发布统一目录」后，使用端才会同步此变更', 'info');
      return;
    }
    if (t.matches('[data-change="vector-enabled"]')) {
      syncDraftFromInputs();
      setByPath(state.draftConfig, 'metadata.meilisearch.vector.enabled', t.checked);
      renderSettings();
      updateSettingsDirtyUI();
      requestAnimationFrame(() => { const cb = $('[data-change="vector-enabled"]'); if (cb) cb.focus(); });
      return;
    }
    if (t.matches('[data-change="vector-provider"]')) {
      const newP = t.value;
      syncDraftFromInputs();
      const vec = state.draftConfig.metadata.meilisearch.vector;
      const matchedDefaultKey = Object.keys(VECTOR_DEFAULTS).find((k) => VECTOR_DEFAULTS[k].endpoint === vec.endpoint);
      if (matchedDefaultKey && VECTOR_DEFAULTS[newP]) {
        vec.endpoint = VECTOR_DEFAULTS[newP].endpoint;
        vec.model = VECTOR_DEFAULTS[newP].model;
        vec.dimensions = VECTOR_DEFAULTS[newP].dimensions;
      }
      vec.provider = newP;
      renderSettings();
      updateSettingsDirtyUI();
      requestAnimationFrame(() => { const sel = $('#vector-provider'); if (sel) sel.focus(); });
      return;
    }
    if (t.matches('#view-settings [data-cfg-check]')) {
      setByPath(state.draftConfig, t.dataset.cfgCheck, t.checked);
      updateSettingsDirtyUI();
    }
  });

  /* Settings field input & blur validation */
  $('#view-settings').addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.cfg) {
      setByPath(state.draftConfig, el.dataset.cfg, el.type === 'range' ? Number(el.value) : el.value);
      if (el.id === 'vector-ratio') {
        const out = $('#vector-ratio-out');
        if (out) out.textContent = Number(el.value).toFixed(2);
      }
      if (el.getAttribute('aria-invalid') === 'true') setFieldErrorById(el, '');
      updateSettingsDirtyUI();
    }
  });
  $('#view-settings').addEventListener('focusout', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.cfg) validateFieldEl(el);
  });

  /* Repo dialog inline blur & Enter handlers */
  $('#repo-url').addEventListener('blur', () => {
    if ($('#repo-url').value.trim()) setRepoFieldError('repo-url', 'err-repo-url', validateGitUrl($('#repo-url').value));
  });
  $('#repo-branch').addEventListener('blur', () => {
    if ($('#repo-branch').value.trim()) setRepoFieldError('repo-branch', 'err-repo-branch', validateBranch($('#repo-branch').value));
  });
  $('#repo-url').addEventListener('input', () => { if ($('#repo-url').getAttribute('aria-invalid') === 'true') setRepoFieldError('repo-url', 'err-repo-url', ''); });
  $('#repo-branch').addEventListener('input', () => { if ($('#repo-branch').getAttribute('aria-invalid') === 'true') setRepoFieldError('repo-branch', 'err-repo-branch', ''); });
  $('#repo-dialog').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      if (!$('#repo-submit-btn').disabled) submitRepo();
    }
  });

  /* Confirm dialog OK */
  $('#confirm-ok-btn').addEventListener('click', () => {
    const fn = confirmAction;
    confirmAction = null;
    closeDialogEl($('#confirm-dialog'));
    if (typeof fn === 'function') fn();
  });

  /* Dialog backdrop close & focus return */
  $$('dialog').forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      if (e.target !== dlg) return;
      const rect = dlg.getBoundingClientRect();
      const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (!inside || dlg.classList.contains('modal-dialog')) closeDialogEl(dlg);
    });
    dlg.addEventListener('close', () => {
      const trigger = dialogTriggers.get(dlg.id);
      dialogTriggers.delete(dlg.id);
      if (trigger && trigger.isConnected && !trigger.disabled) {
        trigger.focus();
      } else {
        const fallback = $(`#view-${state.ui.view} .btn-primary:not([disabled])`) || $(`[data-nav="${state.ui.view}"]`);
        if (fallback) fallback.focus();
      }
    });
  });

  /* Global keyboard shortcuts */
  document.addEventListener('keydown', (e) => {
    // Copy menu keyboard navigation (ArrowUp / ArrowDown)
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && state.ui.openMenuSkillId) {
      const openId = state.ui.openMenuSkillId;
      const items = $$('.copy-menu-item');
      const activeEl = document.activeElement;
      const isCaret = activeEl && activeEl.matches(`[data-action="toggle-copy-menu"][data-id="${openId}"]`);
      if (items.length && (isCaret || (activeEl && activeEl.closest('.copy-menu')))) {
        e.preventDefault();
        if (isCaret && e.key === 'ArrowDown') { items[0].focus(); return; }
        if (isCaret && e.key === 'ArrowUp') { items[items.length - 1].focus(); return; }
        const idx = items.indexOf(activeEl);
        const next = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
        items[next].focus();
        return;
      }
    }

    // Radio group arrow-key navigation (settings backend & theme selectors)
    const radioTarget = e.target && e.target.closest ? e.target.closest('[role="radiogroup"] [role="radio"]') : null;
    if (radioTarget && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const group = radioTarget.closest('[role="radiogroup"]');
      const radios = $$('[role="radio"]', group);
      const idx = radios.indexOf(radioTarget);
      const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
      const next = radios[(idx + (forward ? 1 : -1) + radios.length) % radios.length];
      if (next) { next.focus(); next.click(); }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setView('browse');
      requestAnimationFrame(() => { const i = $('#browse-search'); if (i) { i.focus(); i.select(); } });
      return;
    }
    if (e.key === 'Escape') {
      if (state.ui.openMenuSkillId) {
        const openId = state.ui.openMenuSkillId;
        closeCopyMenu();
        const caret = $(`[data-action="toggle-copy-menu"][data-id="${openId}"]`);
        if (caret) caret.focus();
      }
      if (document.body.classList.contains('sidebar-open')) closeSidebarMobile(true);
      return;
    }
    const tag = (e.target && e.target.tagName) || '';
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
      e.preventDefault();
      setView('browse');
      requestAnimationFrame(() => { const i = $('#browse-search'); if (i) i.focus(); });
    }
    if (e.altKey && ['1', '2'].includes(e.key)) {
      e.preventDefault();
      if (state.workspace === 'admin') setView(e.key === '1' ? 'repos' : 'settings');
      else setView('browse');
    }
  });

  /* ---------- Init ---------- */
  loadPersisted();
  normalizeConfig(state.savedConfig);
  normalizeConfig(state.draftConfig);
  document.documentElement.dataset.theme = state.savedConfig.theme || 'dark';
  hydrateStaticIcons();
  syncSidebarInert();
  window.addEventListener('resize', syncSidebarInert);
  setView('browse');
})();

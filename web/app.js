(() => {
  'use strict';

  /* ---------- DOM & general helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const clone = (obj) => JSON.parse(JSON.stringify(obj));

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
    'folder': '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    'database': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 5c0 2.76-4.03 5-9 5s-9-2.24-9-5"/><path d="M3 5v14c0 2.76 4.03 5 9 5s9-2.24 9-5V5"/><path d="M3 12c0 2.76 4.03 5 9 5s9-2.24 9-5"/>',
    'server': '<rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6" y2="6.01"/><line x1="12" y1="6" x2="12" y2="6.01"/>',
    'terminal': '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
    'sun': '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
    'moon': '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    'alert-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    'info': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    'eye': '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
    'clock': '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    'layout-grid': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    'list': '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    'square': '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
    'restore': '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    'menu': '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'
  };
  const icon = (name, size = 16) => `<svg class="od-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="--od-icon-size:${size}px">${ICONS[name] || ICONS.layers}</svg>`;

  const VECTOR_DEFAULTS = {
    ollama: { endpoint: 'http://127.0.0.1:11434', model: 'bge-m3', dimensions: 1024, hint: 'Ollama 服务地址（如 http://127.0.0.1:11434，测试与 Meilisearch 均使用 /api/embed）' },
    openai: { endpoint: 'https://api.openai.com/v1', model: 'text-embedding-3-small', dimensions: 1536, hint: 'OpenAI 兼容根路径（如 /v1），自动请求 /embeddings，兼容 vLLM / Xinference / 硅基流动' },
    rest: { endpoint: 'http://127.0.0.1:8080/embed', model: 'custom-embedder', dimensions: 768, hint: '自定义 REST 向量化完整 URL，请求体为 {"model","input":["..."]}，兼容 OpenAI data[].embedding 返回' }
  };

  function normalizeClientConfig(cfg) {
    if (!cfg) return cfg;
    if (cfg.metadata && cfg.metadata.meilisearch) {
      const m = cfg.metadata.meilisearch;
      m.vector = Object.assign({ enabled: true, provider: 'ollama', endpoint: VECTOR_DEFAULTS.ollama.endpoint, model: VECTOR_DEFAULTS.ollama.model, apiKey: '', dimensions: 1024, semanticRatio: 0.5 }, m.vector || {});
    }
    if (typeof cfg.autoSyncOnLaunch !== 'boolean') cfg.autoSyncOnLaunch = true;
    return cfg;
  }

  /* ---------- API client ---------- */
  let authToken = new URLSearchParams(window.location.search).get('token') || sessionStorage.getItem('skilldeck.token') || '';
  if (authToken) {
    try { sessionStorage.setItem('skilldeck.token', authToken); } catch (_) {}
  }

  class ApiError extends Error {
    constructor(message, status, body) {
      super(message);
      this.status = status;
      this.body = body || {};
      this.code = (body && body.code) || 'error';
      this.fieldErrors = (body && body.fieldErrors) || [];
      this.risks = (body && body.risks) || [];
      this.diff = (body && body.diff) || null;
    }
  }

  async function rawFetch(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (options.body !== undefined && !headers['Content-Type'] && typeof options.body === 'string') {
      headers['Content-Type'] = 'application/json';
    }
    if (authToken) headers['X-SkillDeck-Token'] = authToken;
    const res = await fetch(path, Object.assign({}, options, { headers, cache: 'no-store' }));
    return res;
  }

  async function api(path, options = {}) {
    const opts = Object.assign({}, options);
    if (opts.json !== undefined) {
      opts.body = JSON.stringify(opts.json);
      delete opts.json;
    }
    let res = await rawFetch(path, opts);
    let body = {};
    try { body = await res.json(); } catch (_) { body = {}; }

    if (res.status === 401 && !opts._retried) {
      const entered = window.prompt('需要访问令牌（SKILLDECK_AUTH_TOKEN）。请输入令牌，或取消后通过 ?token=... 打开页面：', '');
      if (entered && entered.trim()) {
        authToken = entered.trim();
        try { sessionStorage.setItem('skilldeck.token', authToken); } catch (_) {}
        return api(path, Object.assign({}, options, { _retried: true }));
      }
    }
    if (!res.ok) {
      const msg = (body && (body.error || body.message)) || `请求失败（HTTP ${res.status}）`;
      throw new ApiError(msg, res.status, body);
    }
    return body;
  }

  /* ---------- App state ---------- */
  const state = {
    booted: false,
    mode: 'docker',
    capabilities: {},
    home: '',
    configPath: '',
    build: {},
    workspace: (location.pathname.startsWith('/admin') || location.hash === '#admin') ? 'admin' : 'consumer',
    publishDirty: false,
    publishing: false,
    savedConfig: null,
    draftConfig: null,
    repos: [],
    skills: [],
    published: { versionLabel: '尚未发布', versionNum: 0, commit: '-', publishedAt: '-', storageBackend: 'local', metaBackend: 'localjson', reposInfo: {}, skills: [] },
    publishJob: { running: false, stage: '空闲', detail: '', current: 0, total: 0, warnings: [] },
    publishDiff: { added: 0, removed: 0, changed: 0, candidateCount: 0, publishedCount: 0 },
    stats: { repoCount: 0, enabledCount: 0, candidateCount: 0, publishedCount: 0 },
    searchResult: { items: [], total: 0, tookMs: 0, engine: '', degraded: false, warning: '', hybrid: false, loading: false },
    ui: {
      view: 'browse',
      query: '',
      repoFilter: 'all',
      group: '全部',
      sort: 'updated',
      layout: localStorage.getItem('skilldeck.layout') || 'grid',
      openMenuSkillId: null,
      showSecret: false,
      secretMeili: false,
      vecKeyVisible: false
    }
  };

  const testState = {
    minio: { status: 'idle', html: '' },
    storageLocal: { status: 'idle', html: '' },
    meili: { status: 'idle', html: '' },
    vector: { status: 'idle', html: '' }
  };

  let drawerState = { key: '', skill: null, detail: null, fmt: 'slash', contentTab: 'frontmatter', loading: false, error: '' };
  let confirmAction = null;
  let confirmBusy = false;
  let folderTargetPath = '';
  let folderSelectedPreset = '';
  const dialogTriggers = new Map();
  const prevRepoStatus = new Map();
  let prevPublishRunning = false;
  let searchSeq = 0;
  let searchDebounceTimer = null;
  let pollTimer = null;
  let lastPublishedVersion = '';
  let lastPublishStage = '';

  /* ---------- Toast & clipboard ---------- */
  function showToast(title, detail = '', kind = 'ok') {
    const region = $('#toast-region');
    if (!region) return;
    while (region.children.length >= 4) region.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    const ic = kind === 'error' ? 'alert-circle' : kind === 'info' ? 'info' : 'check-circle';
    el.innerHTML = `<span class="toast-icon">${icon(ic, 18)}</span><div class="toast-body"><div>${esc(title)}</div>${detail ? `<span class="toast-mono">${esc(detail)}</span>` : ''}</div><button type="button" class="icon-btn" style="width:24px;height:24px" aria-label="关闭提示" data-action="dismiss-toast">${icon('x', 14)}</button>`;
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="dismiss-toast"]')) el.remove();
    });
    region.appendChild(el);
    setTimeout(() => { if (el.isConnected) el.remove(); }, kind === 'error' ? 7000 : 4200);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* fallback */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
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

  async function doCopy(text, label = '内容') {
    const ok = await copyText(text);
    if (ok) showToast(`${label}已复制`, text.length > 140 ? text.slice(0, 140) + '…' : text);
    else showToast('剪贴板受限，请手动复制', text, 'info');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Dialog helpers ---------- */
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
    okBtn.disabled = false;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    confirmAction = onOk;
    confirmBusy = false;
    openDialogEl($('#confirm-dialog'), '#confirm-cancel-btn');
  }

  /* ---------- Formatting & domain helpers ---------- */
  function shortCommit(c) {
    return c ? String(c).slice(0, 7) : '-';
  }
  function shortRepoFromUrl(url, fallback) {
    const cleaned = String(url || '').trim().replace(/\/+$/, '').replace(/\.git$/, '');
    const m = cleaned.match(/[:/]([^/:]+)\/([^/]+)$/);
    return m ? `${m[1]}/${m[2]}` : (fallback || 'local');
  }
  function repoById(id) { return state.repos.find((r) => r.id === id); }
  function pubRepoInfo(repoId) {
    const info = state.published.reposInfo && state.published.reposInfo[repoId];
    if (info) return info;
    const r = repoById(repoId);
    if (r) return { name: r.name, short: shortRepoFromUrl(r.url, r.name), url: r.url, branch: r.branch, commit: r.commit };
    return { name: '历史发布源', short: 'archived/source', url: '-', branch: '-', commit: '-' };
  }
  function repoShortName(repoId) { return pubRepoInfo(repoId).short; }
  function publishedSkills() { return state.published.skills || []; }
  function candidateSkills() {
    const ok = new Set(state.repos.filter((r) => r.enabled && r.status === 'synced').map((r) => r.id));
    return (state.skills || []).filter((s) => ok.has(s.repoId));
  }
  function allSkills() {
    const map = new Map();
    for (const s of state.skills || []) map.set(s.uid, s);
    for (const s of publishedSkills()) map.set(s.uid, s);
    return Array.from(map.values());
  }
  function findSkill(key) {
    const all = allSkills();
    return all.find((s) => s.uid === key) || all.find((s) => s.id === key) || null;
  }
  function versionText(s) {
    return s.version ? `v${s.version}` : `@${shortCommit(pubRepoInfo(s.repoId).commit)}`;
  }
  function relTime(iso) {
    if (!iso) return '';
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return '';
    const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (sec < 60) return '刚刚';
    if (sec < 3600) return `${Math.floor(sec / 60)} 分钟前`;
    if (sec < 86400) return `${Math.floor(sec / 3600)} 小时前`;
    return new Date(t).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function elapsedSec(iso) {
    if (!iso) return 0;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return 0;
    return Math.max(0, Math.floor((Date.now() - t) / 1000));
  }

  const COPY_FORMATS = {
    id: { label: 'Skill ID', short: 'ID', hint: '唯一标识符，适合脚本或配置引用', get: (s) => s.id },
    slash: { label: '调用标识', short: '调用标识', hint: '对话中的 / 命令调用形式', get: (s) => '/' + s.id },
    json: { label: 'JSON 调用对象', short: 'JSON', hint: '包含来源与版本的完整调用对象', get: (s) => JSON.stringify({ skill_id: s.id, uid: s.uid, version: s.version || null, source: repoShortName(s.repoId) }) }
  };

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
    if (!state.savedConfig || !state.draftConfig) return false;
    return JSON.stringify(state.draftConfig) !== JSON.stringify(state.savedConfig);
  }
  function hasPendingPublish() {
    return !!state.publishDirty;
  }

  /* ---------- Apply server state ---------- */
  function applySnapshot(data, { initial = false } = {}) {
    const wasDirty = !initial && isDirty();
    const prevDraftTheme = state.draftConfig ? state.draftConfig.theme : undefined;

    state.mode = data.mode || state.mode;
    state.capabilities = data.capabilities || state.capabilities;
    state.home = data.home || state.home;
    state.configPath = data.configPath || state.configPath;
    if (data.build) state.build = data.build;

    // Detect status transitions after initial load so user sees real completion/failure feedback.
    if (!initial && Array.isArray(data.repos)) {
      for (const r of data.repos) {
        const prev = prevRepoStatus.get(r.id);
        if (prev === 'syncing' && r.status === 'synced') {
          showToast(`「${r.name}」源同步完成（尚未发布）`, `提交 ${shortCommit(r.commit)} 已写入候选索引`);
        } else if (prev === 'syncing' && r.status === 'failed') {
          showToast(`「${r.name}」同步失败`, (r.error || '未知错误').slice(0, 200), 'error');
        }
      }
    }
    if (Array.isArray(data.repos)) {
      prevRepoStatus.clear();
      data.repos.forEach((r) => prevRepoStatus.set(r.id, r.status));
      state.repos = data.repos;
    }
    if (Array.isArray(data.skills)) state.skills = data.skills;
    if (data.published) {
      state.published = data.published;
      lastPublishedVersion = state.published.versionLabel || '';
    }
    state.publishDirty = !!data.publishDirty;
    if (data.publishDiff) state.publishDiff = data.publishDiff;
    if (data.stats) state.stats = data.stats;

    if (data.publishJob) {
      const pj = data.publishJob;
      state.publishJob = pj;
      const runningNow = !!pj.running;
      if (prevPublishRunning && !runningNow) {
        state.publishing = false;
        if (pj.lastError) {
          showToast('发布失败，使用端仍保持旧目录', pj.lastError.slice(0, 240), 'error');
        } else {
          showToast('统一目录已原子发布到使用端', `${pj.lastVersionLabel || ''} · ${(pj.detail || '').split(' · ').slice(0, 3).join(' · ')}`);
          if (state.ui.view === 'browse' && state.workspace === 'consumer') runBrowseSearch();
        }
      }
      prevPublishRunning = runningNow;
      state.publishing = runningNow;
    }

    if (data.savedConfig) {
      state.savedConfig = normalizeClientConfig(clone(data.savedConfig));
      if (!wasDirty || initial) {
        state.draftConfig = clone(state.savedConfig);
      } else if (state.draftConfig) {
        // Keep user's form draft, only sync theme which applies immediately.
        state.draftConfig.theme = prevDraftTheme || state.draftConfig.theme;
      }
    }
    applyTheme(state.savedConfig ? state.savedConfig.theme : 'dark', false, false);
    renderChrome();
  }

  /* ---------- Navigation & Chrome ---------- */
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
    if (mode === 'consumer') {
      setView('browse');
      showToast(`已返回使用端工作区（当前 ${state.published.versionLabel}）`, state.publishDirty ? '管理端尚有未发布的更改，不影响当前使用端目录' : '正在浏览最新发布的统一目录', 'info');
    } else {
      setView('repos');
      showToast('已进入管理端工作区', '此处管理全局仓库源与后端；点击「发布统一目录」后才会影响使用端', 'info');
    }
  }

  function goAdminRepos() {
    if (state.workspace !== 'admin') switchWorkspace('admin');
    setView('repos');
  }

  function syncSidebarInert() {
    const isNarrow = window.innerWidth <= 960;
    const isOpen = document.body.classList.contains('sidebar-open');
    const sidebar = $('#sidebar');
    if (sidebar) sidebar.inert = isNarrow && !isOpen;
  }
  function closeSidebarMobile(restoreFocusToToggle = false) {
    const focusWasInside = document.activeElement && $('#sidebar') && $('#sidebar').contains(document.activeElement);
    document.body.classList.remove('sidebar-open');
    const bd = $('#sidebar-backdrop');
    if (bd) bd.hidden = true;
    const btn = $('#sidebar-toggle-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    syncSidebarInert();
    if (focusWasInside) {
      const target = restoreFocusToToggle ? $('#sidebar-toggle-btn') : $('#main-area');
      if (target) target.focus({ preventScroll: true });
    }
  }

  function renderThemeIcon() {
    const theme = state.savedConfig ? state.savedConfig.theme : 'dark';
    $('#theme-toggle-btn').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 16);
    $('#theme-toggle-btn').title = theme === 'dark' ? '切换为浅色主题' : '切换为深色主题';
    $('#theme-toggle-btn').setAttribute('aria-label', theme === 'dark' ? '当前为深色主题，点击切换为浅色主题' : '当前为浅色主题，点击切换为深色主题');
  }

  function applyTheme(theme, persistRemote = false, rerenderSettings = true) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    if (state.savedConfig) state.savedConfig.theme = t;
    if (state.draftConfig) state.draftConfig.theme = t;
    renderThemeIcon();
    if (rerenderSettings && state.ui.view === 'settings') {
      $$('#view-settings [data-action="settings-theme"]').forEach((b) => {
        const active = (b.dataset.val || b.dataset.themeVal) === t;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-checked', String(active));
      });
    }
    if (persistRemote) {
      api('/api/config/theme', { method: 'POST', json: { theme: t } })
        .catch((e) => showToast('主题保存失败', e.message, 'error'));
    }
  }

  function renderChrome() {
    if (!state.savedConfig) return;
    const isAdmin = state.workspace === 'admin';
    $('#nav-consumer').hidden = isAdmin;
    $('#nav-admin').hidden = !isAdmin;
    $('#nav-section-title').textContent = isAdmin ? '管理端' : '使用端 · 统一目录';
    $('#nav-count-browse').textContent = String(publishedSkills().length);
    $('#nav-count-repos').textContent = String(state.repos.length);
    $('#nav-settings-dirty').hidden = !isDirty();

    const envChip = $('#titlebar-env-chip');
    const kindLabel = isAdmin ? '管理端' : '使用端';
    envChip.textContent = `${state.mode === 'tauri' ? 'Tauri v2' : 'Docker'} · ${kindLabel}`;
    envChip.classList.toggle('is-admin', isAdmin);

    $('#sidebar-storage-card').innerHTML = `
      <button type="button" class="ws-foot-link" data-action="switch-workspace" data-ws="${isAdmin ? 'consumer' : 'admin'}">
        <span>${isAdmin ? '返回使用端' : '进入管理端'}</span>
        <span aria-hidden="true">${icon(isAdmin ? 'arrow-left' : 'chevron-right', 15)}</span>
      </button>
      <button type="button" class="ws-foot-link" data-action="open-cli-help">
        <span>CLI 命令速查</span>
        <span aria-hidden="true">${icon('terminal', 15)}</span>
      </button>
      <div class="ws-foot-note">${isAdmin ? '管理全局仓库源与存储索引' : '统一目录由管理端维护 · 只读'}</div>`;

    const pubStLabel = state.published.storageBackend === 'minio' ? 'MinIO' : 'Local';
    const pubMtLabel = state.published.metaBackend === 'meilisearch' ? 'Meilisearch' : 'Local JSON';
    const hasPub = (state.published.versionNum || 0) > 0;
    const pubLabel = hasPub ? state.published.versionLabel : '尚未发布';
    if (isAdmin) {
      $('#statusbar-left').innerHTML = `<span class="status-item">${esc(pubLabel)} ${hasPub ? '运行中' : ''} · ${state.publishing ? '正在发布新目录' : (state.publishDirty ? '有待发布更改' : '已与使用端同步')}</span>`;
      $('#statusbar-right').innerHTML = `<span class="status-item">${publishedSkills().length} 个已发布 Skills</span>`;
    } else {
      $('#statusbar-left').innerHTML = `<span class="status-item">统一目录 ${esc(pubLabel)}${hasPub ? ' · ' + esc(state.published.publishedAt || '') : ''}</span>`;
      $('#statusbar-right').innerHTML = `<span class="status-item">${esc(pubStLabel)} · ${esc(pubMtLabel)} · 只读</span>`;
    }
  }

  /* ---------- Native window & folder helpers ---------- */
  async function nativeWindow(action) {
    try {
      const r = await api('/api/native/window/' + encodeURIComponent(action), { method: 'POST', json: {} });
      return r;
    } catch (e) {
      showToast('窗口操作失败', e.message, 'error');
      throw e;
    }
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

  /* ---------- Browse View ---------- */
  const BASE_GROUPS = ['全部', '文档', '开发', '数据', '运维', '效率'];
  function browseGroups() {
    const set = new Set(BASE_GROUPS);
    publishedSkills().forEach((s) => { if (s.group) set.add(s.group); });
    return Array.from(set);
  }

  function renderBrowse() {
    const view = $('#view-browse');
    const repoIdsInCatalog = new Set(publishedSkills().map((s) => s.repoId));
    if (state.ui.repoFilter !== 'all' && !state.published.reposInfo[state.ui.repoFilter]) state.ui.repoFilter = 'all';
    const repoOptsList = Object.entries(state.published.reposInfo || {}).filter(([id]) => repoIdsInCatalog.has(id));
    const reposOpts = ['<option value="all">全部来源</option>'].concat(
      repoOptsList.map(([id, info]) => `<option value="${esc(id)}"${state.ui.repoFilter === id ? ' selected' : ''}>${esc(info.name)}</option>`)
    ).join('');
    const groups = browseGroups();
    if (!groups.includes(state.ui.group)) state.ui.group = '全部';

    view.innerHTML = `
      <div class="page-head">
        <div class="od-field">
          <h1 class="page-title">Skills 浏览</h1>
          <p class="page-desc">统一目录中已发布的 Skills，点击卡片查看真实 SKILL.md 与来源，或复制调用标识。</p>
        </div>
      </div>

      <div class="filter-plain">
        <div class="filter-row-main">
          <label class="filter-inline-label" for="browse-search">搜索</label>
          <div class="search-wrap">
            <span class="search-leading">${icon('search', 15)}</span>
            <input class="input" id="browse-search" type="search" value="${esc(state.ui.query)}" placeholder="名称、ID、描述或标签…" autocomplete="off">
            <kbd class="kbd search-kbd">/</kbd>
          </div>
          <label class="filter-inline-label" for="filter-repo">来源</label>
          <select class="select" id="filter-repo">${reposOpts}</select>
          <select class="select sort-select" id="sort-select" aria-label="排序方式">
            <option value="updated"${state.ui.sort === 'updated' ? ' selected' : ''}>最近更新</option>
            <option value="name"${state.ui.sort === 'name' ? ' selected' : ''}>按名称</option>
            <option value="version"${state.ui.sort === 'version' ? ' selected' : ''}>按版本</option>
          </select>
          <div class="icon-toggle-group" role="group" aria-label="视图模式">
            <button type="button" class="icon-toggle-btn${state.ui.layout === 'grid' ? ' is-active' : ''}" data-action="set-layout" data-layout="grid" aria-pressed="${state.ui.layout === 'grid'}" aria-label="网格视图" title="网格视图">${icon('layout-grid', 15)}</button>
            <button type="button" class="icon-toggle-btn${state.ui.layout === 'list' ? ' is-active' : ''}" data-action="set-layout" data-layout="list" aria-pressed="${state.ui.layout === 'list'}" aria-label="列表视图" title="列表视图">${icon('list', 15)}</button>
          </div>
        </div>
        <div class="filter-row-sub">
          <div class="filter-chip-group" id="group-chips" role="group" aria-label="按分类筛选">
            ${groups.map((g) => `<button type="button" class="chip${state.ui.group === g ? ' is-active' : ''}" data-action="set-group" data-group="${esc(g)}" aria-pressed="${state.ui.group === g}">${esc(g)}</button>`).join('')}
          </div>
          <div class="filter-count-text" id="result-meta"></div>
        </div>
      </div>

      <div id="browse-notice"></div>
      <div id="skill-results" class="${state.ui.layout === 'grid' ? 'skills-grid' : 'skills-list'}"></div>`;

    $('#browse-search').addEventListener('input', (e) => {
      state.ui.query = e.target.value;
      clearTimeout(searchDebounceTimer);
      const meta = $('#result-meta');
      if (meta) meta.textContent = '等待输入完成…';
      searchDebounceTimer = setTimeout(() => runBrowseSearch(), 240);
    });
    $('#filter-repo').addEventListener('change', (e) => {
      state.ui.repoFilter = e.target.value;
      runBrowseSearch();
    });
    $('#sort-select').addEventListener('change', (e) => {
      state.ui.sort = e.target.value;
      runBrowseSearch();
    });
    runBrowseSearch();
  }

  async function runBrowseSearch() {
    const seq = ++searchSeq;
    state.searchResult.loading = true;
    const params = new URLSearchParams();
    params.set('scope', 'published');
    if (state.ui.query) params.set('q', state.ui.query);
    if (state.ui.repoFilter !== 'all') params.set('repoId', state.ui.repoFilter);
    if (state.ui.group !== '全部') params.set('group', state.ui.group);
    if (state.ui.sort) params.set('sort', state.ui.sort);
    params.set('limit', '200');
    try {
      const r = await api('/api/skills?' + params.toString());
      if (seq !== searchSeq) return;
      let items = Array.isArray(r.items) ? r.items.slice() : [];
      if (state.ui.sort === 'version') {
        items.sort((a, b) => String(b.version || '').localeCompare(String(a.version || ''), undefined, { numeric: true }));
      }
      state.searchResult = {
        items,
        total: r.total ?? items.length,
        tookMs: r.tookMs ?? 0,
        engine: r.engine || 'localjson',
        degraded: !!r.degraded,
        warning: r.warning || '',
        hybrid: !!r.hybrid,
        loading: false,
        loaded: true
      };
      if (state.ui.view === 'browse' && state.workspace === 'consumer') renderSkillResults();
    } catch (e) {
      if (seq !== searchSeq) return;
      state.searchResult.loading = false;
      state.searchResult.loaded = true;
      state.searchResult.error = e.message;
      if (state.ui.view === 'browse') renderSkillResults();
    }
  }

  function skillCardHTML(s) {
    const fmt = s._copyFmt || 'id';
    const fmeta = COPY_FORMATS[fmt] || COPY_FORMATS.id;
    const menuOpen = state.ui.openMenuSkillId === s.uid;
    const groupIcons = { '文档': 'file-text', '开发': 'code', '数据': 'database', '运维': 'server', '效率': 'clock' };
    const gIcon = groupIcons[s.group] || 'layers';
    const key = esc(s.uid);
    return `
      <article class="skill-card${state.ui.layout === 'list' ? ' is-list' : ''}" data-skill-card="${key}">
        <div class="skill-head">
          <span class="skill-icon-box" aria-hidden="true">${icon(gIcon, 18)}</span>
          <div class="skill-head-text">
            <button type="button" class="skill-name-btn od-truncate" data-action="open-skill" data-key="${key}" title="查看 ${esc(s.title)} 详情">${esc(s.title)}</button>
            <code class="skill-id-sub od-truncate" title="${esc(s.id)}">${esc(s.id)}</code>
          </div>
        </div>

        <p class="skill-desc od-clamp-2" title="${esc(s.desc)}">${esc(s.desc || '该 SKILL.md 未提供 description。')}</p>

        <div class="skill-card-foot">
          <span class="skill-foot-meta od-truncate" title="${esc(pubRepoInfo(s.repoId).name)}">${esc(versionText(s))} · ${esc(pubRepoInfo(s.repoId).name)}</span>
          <div class="copy-split od-fixed">
            <button type="button" class="btn btn-secondary btn-sm copy-main" data-action="copy-skill-format" data-key="${key}" data-fmt="${esc(fmt)}" title="复制${esc(fmeta.label)}：${esc(fmeta.get(s))}">${icon('copy', 14)}<span>复制${esc(fmeta.short)}</span></button>
            <button type="button" class="btn btn-secondary btn-sm copy-caret" data-action="toggle-copy-menu" data-key="${key}" aria-label="选择复制格式（当前：${esc(fmeta.label)}）" aria-expanded="${menuOpen}" title="更多复制格式">${icon('chevron-down', 14)}</button>
            ${menuOpen ? `<div class="copy-menu" role="menu" aria-label="选择复制内容">
              ${Object.entries(COPY_FORMATS).map(([keyName, m]) => `
                <button type="button" class="copy-menu-item" role="menuitem" data-action="pick-copy-format" data-key="${key}" data-fmt="${keyName}">
                  <span class="cm-title"><span>${esc(m.label)}</span>${keyName === fmt ? icon('check', 14) : ''}</span>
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
    const notice = $('#browse-notice');
    if (!wrap || !meta) return;
    const list = state.searchResult.items || [];
    const hasFilter = !!(state.ui.query || state.ui.repoFilter !== 'all' || state.ui.group !== '全部');

    if (notice) {
      if (state.searchResult.degraded && state.searchResult.warning) {
        notice.innerHTML = `<div class="notice-line" role="status" style="margin-bottom:14px">${icon('alert-circle', 16)}<span>降级检索提示：${esc(state.searchResult.warning)}</span></div>`;
      } else if (state.searchResult.error) {
        notice.innerHTML = `<div class="notice-line is-error" role="alert" style="margin-bottom:14px">${icon('alert-circle', 16)}<span>检索失败：${esc(state.searchResult.error)}</span><button type="button" class="btn btn-secondary btn-sm" data-action="retry-browse-search">重试</button></div>`;
      } else {
        notice.innerHTML = '';
      }
    }

    if (state.searchResult.loading && !list.length) {
      meta.textContent = '正在检索统一目录…';
      wrap.innerHTML = `<div class="empty-state"><h2 class="empty-title">正在检索已发布目录…</h2><p class="empty-desc">连接当前发布的元数据引擎读取真实索引。</p></div>`;
      return;
    }

    meta.innerHTML = `<span>${list.length} 个 Skill${list.length ? ` · ${Number(state.searchResult.tookMs || 0).toFixed(1)} ms` : ''}</span>${hasFilter ? `<button type="button" class="btn btn-ghost btn-sm" style="min-height:26px;padding:0 6px" data-action="reset-filters">清除筛选</button>` : ''}`;

    if (!list.length) {
      const hasAny = publishedSkills().length > 0;
      const candCount = state.stats.candidateCount || candidateSkills().length;
      const emptyTitle = hasAny ? '没有匹配的 Skills' : (candCount > 0 ? '候选已就绪，尚未发布统一目录' : '统一目录暂无已发布内容');
      const emptyDesc = hasAny
        ? '没有找到符合当前关键词、分类或来源筛选条件的 Skill，试试缩短关键词或清除筛选。'
        : (candCount > 0
          ? `候选索引中已有 ${candCount} 个 Skills。进入管理端点击「发布统一目录」后，使用端即可浏览。`
          : '使用端只读取管理端发布的统一目录。可点击「进入管理端」添加或同步 Git 仓库源，再发布统一目录。');
      wrap.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${icon(candCount > 0 && !hasAny ? 'git-branch' : 'search', 22)}</div>
          <h2 class="empty-title">${esc(emptyTitle)}</h2>
          <p class="empty-desc">${esc(emptyDesc)}</p>
          <button type="button" class="btn btn-primary" data-action="${hasAny || (hasFilter) ? 'reset-filters' : 'go-admin'}">${hasAny || hasFilter ? '清除全部筛选' : '进入管理端发布'}</button>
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

  /* ---------- Detail Drawer (reads real SKILL.md) ---------- */
  function drawerPayload(s) {
    if (!s) return '';
    const src = pubRepoInfo(s.repoId);
    if (drawerState.fmt === 'id') return s.id;
    if (drawerState.fmt === 'json') {
      return JSON.stringify({
        skill_id: s.id,
        uid: s.uid,
        version: s.version || null,
        source: { repo: src.short, branch: src.branch, commit: shortCommit(src.commit), entry: s.path }
      }, null, 2);
    }
    return `/${s.id} --input ./example.md`;
  }

  async function openSkillDetail(key) {
    const s = findSkill(key);
    const realKey = s ? s.uid : key;
    closeCopyMenu();
    drawerState = { key: realKey, skill: s, detail: null, fmt: 'slash', contentTab: 'frontmatter', loading: true, error: '' };
    renderDrawerContent();
    openDialogEl($('#skill-detail-dialog'), '#skill-detail-content [data-action="close-dialog"]');
    try {
      const detail = await api('/api/skills/' + encodeURIComponent(realKey));
      if (drawerState.key !== realKey) return;
      drawerState.detail = detail;
      drawerState.skill = detail.skill;
      drawerState.loading = false;
      renderDrawerContent();
    } catch (e) {
      if (drawerState.key !== realKey) return;
      drawerState.loading = false;
      drawerState.error = e.message;
      renderDrawerContent();
    }
  }

  function renderDrawerContent() {
    const box = $('#skill-detail-content');
    const s = drawerState.skill;
    if (!box) return;
    if (!s) {
      box.innerHTML = `<div class="drawer-body"><p class="confirm-copy">正在加载 Skill 信息…</p></div>`;
      return;
    }
    const src = drawerState.detail ? drawerState.detail.repoInfo : pubRepoInfo(s.repoId);
    const d = drawerState.detail;
    const fm = d ? (d.frontmatterRaw || '（该 SKILL.md 无 YAML Frontmatter）') : '';
    const rawContent = d ? (d.content || '') : '';
    const truncated = rawContent.length > 16000;
    const previewBody = truncated ? rawContent.slice(0, 16000) + '\n\n…（预览截断，点击「复制完整 SKILL.md」获取全部内容）' : rawContent;

    box.innerHTML = `
      <div class="drawer-head od-row">
        <div class="od-field" style="--od-gap:8px;flex:1;min-width:0">
          <div class="od-cluster" style="--od-gap:8px">
            <span class="chip chip-accent mono" style="color:var(--accent-bright)">${esc(s.id)}</span>
            <span class="chip">${esc(versionText(s))}</span>
            <span class="chip">${esc(s.group)}</span>
          </div>
          <h2 class="page-title" id="drawer-skill-title" style="font-size:20px">${esc(s.title)}</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-dialog" data-dialog="skill-detail-dialog" aria-label="关闭详情抽屉">${icon('x', 18)}</button>
      </div>
      <div class="drawer-body">
        <p class="skill-desc" style="font-size:16px;color:var(--text)">${esc(s.desc || '（该 SKILL.md 未提供 description）')}</p>

        <div>
          <div class="section-label">快速复制调用对象</div>
          <div class="seg-group" style="margin-bottom:10px" role="group" aria-label="复制格式切换">
            <button type="button" class="seg-btn${drawerState.fmt === 'slash' ? ' is-active' : ''}" aria-pressed="${drawerState.fmt === 'slash'}" data-action="drawer-tab" data-fmt="slash">调用标识</button>
            <button type="button" class="seg-btn${drawerState.fmt === 'id' ? ' is-active' : ''}" aria-pressed="${drawerState.fmt === 'id'}" data-action="drawer-tab" data-fmt="id">Skill ID</button>
            <button type="button" class="seg-btn${drawerState.fmt === 'json' ? ' is-active' : ''}" aria-pressed="${drawerState.fmt === 'json'}" data-action="drawer-tab" data-fmt="json">JSON 对象</button>
          </div>
          <div class="code-block">
            <div class="code-head"><span>${drawerState.fmt === 'slash' ? '调用示例' : drawerState.fmt === 'id' ? '唯一标识' : '结构化调用参数'}</span><button type="button" class="btn btn-secondary btn-sm" data-action="drawer-copy">${icon('copy', 13)}复制内容</button></div>
            <pre class="code-pre"><code>${esc(drawerPayload(s))}</code></pre>
          </div>
        </div>

        <div>
          <div class="section-label">元数据信息</div>
          <dl class="kv-list">
            <dt class="kv-k">来源仓库</dt><dd class="kv-v">${esc(src.name || src.short)}</dd>
            <dt class="kv-k">Git 地址</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(src.url || '-')}</dd>
            <dt class="kv-k">分支 / 提交</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(src.branch)} @ ${esc(shortCommit(src.commit))}</dd>
            <dt class="kv-k">文件位置</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(s.path)}</dd>
            <dt class="kv-k">对象存储位置</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(s.storageEntry || '尚未写入对象存储（候选或未发布）')}</dd>
            <dt class="kv-k">最近提交日期</dt><dd class="kv-v mono" style="font-size:12.5px">${esc(s.updated || '-')}</dd>
            <dt class="kv-k">标签分类</dt><dd class="kv-v">${s.tags.length ? s.tags.map((t) => `<span class="chip" style="margin-right:6px">${esc(t)}</span>`).join('') : '<span class="field-hint">无标签</span>'}</dd>
          </dl>
        </div>

        <div>
          <div class="section-label">SKILL.md 真实文件内容</div>
          ${drawerState.loading ? `<div class="test-result test-loading">${icon('refresh', 15)}正在读取 SKILL.md…</div>` : ''}
          ${drawerState.error ? `<div class="test-result test-error">${icon('alert-circle', 16)}<div>${esc(drawerState.error)}</div></div>` : ''}
          ${d ? `
            <div class="seg-group" style="margin:8px 0 10px" role="group" aria-label="文件内容切换">
              <button type="button" class="seg-btn${drawerState.contentTab === 'frontmatter' ? ' is-active' : ''}" data-action="drawer-content-tab" data-tab="frontmatter">Frontmatter</button>
              <button type="button" class="seg-btn${drawerState.contentTab === 'body' ? ' is-active' : ''}" data-action="drawer-content-tab" data-tab="body">完整正文</button>
            </div>
            ${drawerState.contentTab === 'frontmatter' ? `
              <div class="code-block">
                <div class="code-head"><span>读取自：${esc(d.contentSource)}</span><button type="button" class="btn btn-ghost btn-sm" data-action="copy-raw" data-copy-value="${esc(fm)}" data-label="Frontmatter 内容">${icon('copy', 13)}复制</button></div>
                <pre class="code-pre" style="font-size:12.5px;max-height:240px;overflow:auto">${esc(fm)}</pre>
              </div>` : `
              <div class="code-block">
                <div class="code-head"><span>SKILL.md（${rawContent.length} 字符）</span><span class="od-row" style="--od-gap:6px"><button type="button" class="btn btn-ghost btn-sm" data-action="copy-raw" data-copy-value="${esc(rawContent)}" data-label="SKILL.md 完整内容">${icon('copy', 13)}复制完整 SKILL.md</button><button type="button" class="btn btn-secondary btn-sm" data-action="download-skill-md" data-key="${esc(s.uid)}">${icon('download', 13)}下载</button></span></div>
                <pre class="code-pre markdown-preview">${esc(previewBody)}</pre>
              </div>`}
            ${s.files && s.files.length ? `<div style="margin-top:10px"><div class="field-hint" style="margin-bottom:6px">Skill 包文件（${s.files.length}）：</div><div class="file-pill-list">${s.files.slice(0, 40).map((f) => `<span class="file-pill">${esc(f)}</span>`).join('')}${s.files.length > 40 ? `<span class="file-pill">… 另 ${s.files.length - 40} 个</span>` : ''}</div></div>` : ''}
          ` : ''}
        </div>
      </div>
      <div class="drawer-foot od-row" style="justify-content:flex-end;--od-gap:8px">
        <button type="button" class="btn btn-secondary" data-action="copy-skill-drawer" data-fmt="id" data-key="${esc(s.uid)}">复制 Skill ID</button>
        <button type="button" class="btn btn-primary" data-action="copy-skill-drawer" data-fmt="slash" data-key="${esc(s.uid)}">${icon('copy', 14)}复制调用标识</button>
      </div>`;
  }

  /* ---------- Repos View ---------- */
  function repoStatusBadge(r) {
    if (!r.enabled) return `<span class="status-badge status-off">${icon('info', 12)}未纳入</span>`;
    if (r.status === 'syncing') return `<span class="status-badge status-syncing"><span class="spin" style="display:inline-flex">${icon('refresh', 12)}</span>正在同步</span>`;
    if (r.status === 'failed') return `<span class="status-badge status-err">${icon('alert-circle', 12)}同步失败</span>`;
    if (r.status === 'idle') return `<span class="status-badge status-warn">${icon('clock', 12)}待同步</span>`;
    return `<span class="status-badge status-ok">${icon('check-circle', 12)}已同步</span>`;
  }

  function repoPublishInfo(r) {
    const pub = state.published.reposInfo && state.published.reposInfo[r.id];
    const included = r.enabled && r.status === 'synced';
    if (!included) return { pubCommitText: '—' };
    if (!pub) return { pubCommitText: '未发布' };
    if (pub.commit !== r.commit) return { pubCommitText: `${shortCommit(pub.commit)}（旧）` };
    return { pubCommitText: shortCommit(pub.commit) };
  }

  function adminPublishStripHTML() {
    const job = state.publishJob || {};
    if (state.publishing || job.running) {
      const pct = job.total > 0 ? Math.min(100, Math.round((job.current / job.total) * 100)) : 15;
      const secs = elapsedSec(job.startedAt);
      return `<div class="notice-line is-publishing" role="status" style="margin-bottom:14px">
        <span class="spin" style="display:inline-flex">${icon('refresh', 16)}</span>
        <div class="od-field od-fill" style="--od-gap:4px">
          <strong>${esc(job.stage || '正在发布统一目录…')}${job.total > 1 ? `（${job.current}/${job.total}）` : ''} · 已用时 ${secs} 秒</strong>
          <span class="field-hint" style="color:var(--text-2)">${esc(job.detail || '正在准备发布任务')} — 全部完成并校验通过后才原子切换；使用端当前仍稳定运行 ${esc(state.published.versionLabel)}。</span>
        </div>
        <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
      </div>`;
    }
    const parts = [];
    if (job.lastError) {
      parts.push(`<div class="notice-line is-error" role="alert" style="margin-bottom:10px">${icon('alert-circle', 16)}<span>上次发布失败：${esc(job.lastError)}</span></div>`);
    }
    if (hasPendingPublish()) {
      const d = state.publishDiff || {};
      const diffText = (d.added || d.removed || d.changed) ? `（+${d.added || 0} 新增 / -${d.removed || 0} 移除 / ~${d.changed || 0} 更新）` : '';
      parts.push(`<div class="notice-line" role="status" style="margin-bottom:10px">${icon('alert-circle', 16)}<span>有尚未发布到使用端的更改${esc(diffText)}，当前使用端仍运行 ${esc(state.published.versionLabel)}。</span></div>`);
    }
    return parts.join('');
  }

  function renderRepos() {
    const view = $('#view-repos');
    const enabledCount = state.repos.filter((r) => r.enabled).length;
    const syncingAny = state.repos.some((r) => r.status === 'syncing');
    const candCount = state.stats.candidateCount ?? candidateSkills().length;

    const listHTML = state.repos.length ? `
      <div class="repo-table-wrap">
        <div class="repo-grid-head" aria-hidden="true">
          <span>仓库源</span><span>分支</span><span>同步状态</span><span>Skills</span><span style="text-align:right">纳入 · 操作</span>
        </div>
        ${state.repos.map((r) => {
          const count = state.skills.filter((s) => s.repoId === r.id).length;
          const pub = state.published.reposInfo && state.published.reposInfo[r.id];
          let subNote = r.lastSyncAt ? relTime(r.lastSyncAt) : (r.lastSync || '尚未同步');
          if (!r.enabled) subNote = '未纳入目录';
          else if (r.status === 'failed') subNote = '拉取失败';
          else if (r.status === 'syncing') subNote = '正在拉取远程提交…';
          else if (r.status === 'idle') subNote = '尚未拉取';
          else if (pub && pub.commit !== r.commit) subNote = `使用端为 ${shortCommit(pub.commit)}`;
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
                <span class="repo-status-sub">${esc(subNote)}</span>
              </div>
              <div class="repo-cell-mono" title="候选已扫描 ${count} 个 SKILL.md；已发布 ${pub ? publishedSkills().filter(s => s.repoId === r.id).length : 0} 个">${count}</div>
              <div class="repo-row-ops">
                <label class="switch-label" title="${r.enabled ? '已纳入统一目录候选' : '未纳入统一目录候选'}" style="margin-right:8px">
                  <input type="checkbox" class="switch-input" data-change="toggle-repo" data-id="${esc(r.id)}"${r.enabled ? ' checked' : ''} aria-label="将 ${esc(r.name)} 纳入统一目录">
                </label>
                <button type="button" class="btn btn-ghost btn-sm" data-action="sync-repo" data-id="${esc(r.id)}"${(!r.enabled || r.status === 'syncing' || state.publishing) ? ' disabled' : ''}>${r.status === 'syncing' ? `<span class="spin" style="display:inline-flex">${icon('refresh', 14)}</span>` : icon('refresh', 14)}${r.status === 'syncing' ? '同步中' : (r.status === 'failed' ? '重试' : '同步')}</button>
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
          <p class="page-desc">管理全局 Git 仓库来源；候选更改经「发布统一目录」后才更新到使用端。</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" data-action="sync-all-repos"${(!enabledCount || syncingAny || state.publishing) ? ' disabled' : ''}>${icon('refresh', 15)}全部同步</button>
          <button type="button" class="btn ${hasPendingPublish() ? 'btn-publish-ready' : 'btn-secondary'}" data-action="publish-catalog"${(state.publishing || syncingAny) ? ' disabled' : ''}>${state.publishing ? '发布中…' : '发布统一目录'}</button>
          <button type="button" class="btn btn-primary" data-action="open-repo-dialog">${icon('plus', 16)}添加仓库源</button>
        </div>
      </div>
      ${adminPublishStripHTML()}
      <div class="summary-line">共 ${state.repos.length} 个源 · 纳入 ${enabledCount} 个 · 候选 ${candCount} 个 Skills · 使用端当前 ${publishedSkills().length} 个</div>
      ${listHTML}`;
  }

  /* ---------- Polling for real async jobs ---------- */
  function needsPolling() {
    return state.repos.some((r) => r.status === 'syncing') || state.publishing || (state.publishJob && state.publishJob.running);
  }

  function schedulePolling() {
    clearTimeout(pollTimer);
    const delay = needsPolling() ? 1100 : 4500;
    pollTimer = setTimeout(pollState, delay);
  }

  async function pollState() {
    try {
      const snap = await api('/api/state');
      const publishedBefore = lastPublishedVersion;
      applySnapshot(snap, { initial: false });
      const wasView = state.ui.view;
      if (wasView === 'repos') {
        renderRepos();
      } else if (wasView === 'browse' && state.workspace === 'consumer') {
        if (publishedBefore !== lastPublishedVersion) {
          runBrowseSearch();
        }
        renderSkillResults();
      } else if (wasView === 'settings') {
        // Never clobber user's form inputs; only update chrome banner / publish strip.
        renderSettingsChromeOnly();
      }
    } catch (e) {
      // Network hiccup or server restarting: keep last known data, don't spam toasts.
      if (state.booted && e.status !== 401) {
        const st = $('#statusbar-left');
        if (st) st.innerHTML = `<span class="status-item">连接后端暂时中断，正在自动重连…（${esc(e.message.slice(0, 60))}）</span>`;
      }
    } finally {
      schedulePolling();
    }
  }

  function renderSettingsChromeOnly() {
    renderChrome();
    const strip = $('#settings-publish-strip');
    if (strip) strip.innerHTML = adminPublishStripHTML();
    updateSettingsDirtyUI();
  }

  /* ---------- Repo add / sync / remove ---------- */
  async function syncRepo(repoId) {
    try {
      await api('/api/repos/' + encodeURIComponent(repoId) + '/sync', { method: 'POST', json: {} });
      const r = repoById(repoId);
      if (r) { r.status = 'syncing'; r.error = ''; }
      if (state.ui.view === 'repos') renderRepos();
      renderChrome();
      schedulePolling();
    } catch (e) {
      showToast('触发同步失败', e.message, 'error');
    }
  }

  async function syncAllRepos() {
    try {
      const r = await api('/api/repos/sync-all', { method: 'POST', json: {} });
      if (!r.started) {
        showToast('没有需要同步的启用仓库', '可能正在同步中或所有源均未纳入', 'info');
      } else {
        showToast(`已开始后台同步 ${r.started} 个启用仓库`, '逐个拉取真实 Git 提交；完成后仍需发布才会更新使用端', 'info');
      }
      const snap = await api('/api/state');
      applySnapshot(snap, { initial: false });
      if (state.ui.view === 'repos') renderRepos();
      schedulePolling();
    } catch (e) {
      showToast('批量同步启动失败', e.message, 'error');
    }
  }

  function removeRepo(repoId) {
    const r = repoById(repoId);
    if (!r) return;
    const count = state.skills.filter((s) => s.repoId === r.id).length;
    askConfirm({
      title: `从管理端移除仓库源「${r.name}」？`,
      bodyHtml: `<p class="confirm-copy">确认后先将其移出候选源。当前已收录的 <strong>${count}</strong> 个候选 Skills 会在下次<strong>发布统一目录</strong>时才从使用端下线，在此之前使用端照常可用。</p><div class="code-block" style="margin-top:12px"><pre class="code-pre" style="font-size:12px;padding:10px 12px">${esc(r.url)}</pre></div>`,
      okText: '移出候选源',
      onOk: async () => {
        try {
          await api('/api/repos/' + encodeURIComponent(repoId), { method: 'DELETE' });
          showToast(`已将「${r.name}」移出候选源（尚未发布）`, '点击「发布统一目录」后，使用端才会同步下线对应 Skills', 'info');
          const snap = await api('/api/state');
          applySnapshot(snap, { initial: false });
          if (state.ui.view === 'repos') renderRepos();
        } catch (e) {
          showToast('移除失败', e.message, 'error');
        }
      }
    });
  }

  function openRepoDialog() {
    $('#repo-url').value = '';
    $('#repo-branch').value = 'main';
    $('#repo-alias').value = '';
    $('#repo-autosync').checked = state.savedConfig ? state.savedConfig.autoSyncOnLaunch : true;
    clearRepoFormErrors();
    $('#repo-submit-btn').disabled = false;
    $('#repo-submit-btn').textContent = '添加并同步';
    openDialogEl($('#repo-dialog'), '#repo-url');
  }

  function setRepoFieldError(inputId, errId, msg) {
    const input = $('#' + inputId);
    const err = $('#' + errId);
    if (!input || !err) return;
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

  function validateGitUrlClient(val) {
    const v = val.trim();
    if (!v) return '请输入 Git 仓库地址，不能为空。';
    if (/\s/.test(v) || v.startsWith('-')) return '地址中不能包含空格，且不能以 - 开头。';
    const isHttp = /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/.+/.test(v);
    const isSsh = /^ssh:\/\/[^\s/]+\/.+/.test(v) || /^git@[a-zA-Z0-9.-]+:[^\s:]+\/.+/.test(v);
    const isFile = /^file:\/\/.+/.test(v);
    if (!isHttp && !isSsh && !isFile) return '格式不正确：请使用 https://、ssh://、git@host:org/repo.git 或 file:// 地址。';
    return '';
  }
  function validateBranchClient(val) {
    const v = val.trim();
    if (!v) return '分支名不能为空，默认填写 main。';
    if (v.startsWith('-') || /\s|~|\^|:|\.\.|\?|\*|\[|\\/.test(v) || v.includes('@{')) return '分支名包含非法字符（空格、~、^、:、.. 或开头的 -）。';
    return '';
  }
  function normalizeRepoUrl(u) {
    return u.trim().toLowerCase().replace(/\/+$/, '').replace(/\.git$/, '');
  }

  function validateRepoForm(showSummary) {
    const url = $('#repo-url').value;
    const branch = $('#repo-branch').value;
    let urlErr = validateGitUrlClient(url);
    if (!urlErr && state.repos.some((r) => normalizeRepoUrl(r.url) === normalizeRepoUrl(url))) {
      urlErr = '该 Git 仓库已在列表中（忽略 .git 后缀与末尾斜杠差异），无需重复添加。';
    }
    const branchErr = validateBranchClient(branch);
    setRepoFieldError('repo-url', 'err-repo-url', urlErr);
    setRepoFieldError('repo-branch', 'err-repo-branch', branchErr);
    const sum = $('#repo-form-summary');
    if (showSummary && (urlErr || branchErr)) {
      sum.innerHTML = `<strong>请先修正以下信息后再添加：</strong><ul>${urlErr ? `<li>Git 仓库地址：${esc(urlErr)}</li>` : ''}${branchErr ? `<li>跟踪分支：${esc(branchErr)}</li>` : ''}</ul>`;
      sum.hidden = false;
      sum.focus();
      return false;
    }
    if (!urlErr && !branchErr) { sum.hidden = true; sum.innerHTML = ''; }
    return !(urlErr || branchErr);
  }

  async function submitRepo() {
    if (!validateRepoForm(true)) return;
    const btn = $('#repo-submit-btn');
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 14)}</span>正在验证并添加…`;
    try {
      await api('/api/repos', {
        method: 'POST',
        json: {
          url: $('#repo-url').value.trim(),
          branch: $('#repo-branch').value.trim(),
          alias: $('#repo-alias').value.trim(),
          autoSync: $('#repo-autosync').checked
        }
      });
      closeDialogEl($('#repo-dialog'));
      showToast('已添加仓库源并开始真实同步', '后台正在 git clone 并扫描 SKILL.md；完成后请点击「发布统一目录」', 'info');
      const snap = await api('/api/state');
      applySnapshot(snap, { initial: false });
      if (state.workspace !== 'admin') switchWorkspace('admin');
      setView('repos');
      schedulePolling();
    } catch (e) {
      const sum = $('#repo-form-summary');
      sum.innerHTML = `<strong>添加失败：</strong>${esc(e.message)}`;
      sum.hidden = false;
      if (e.code === 'duplicate_repo') setRepoFieldError('repo-url', 'err-repo-url', e.message);
      btn.disabled = false;
      btn.textContent = '添加并同步';
    }
  }

  /* ---------- Publish catalog flow ---------- */
  async function publishCatalog() {
    if (state.publishing) return;
    if (state.repos.some((r) => r.enabled && r.status === 'syncing')) {
      showToast('仓库正在同步中', '请等待所有启用的仓库完成同步后再发布，以保证发布内容完整', 'info');
      return;
    }
    if (isDirty()) {
      askConfirm({
        title: '检测到未保存的后端配置草稿',
        bodyHtml: '<p class="confirm-copy">你在「存储与元数据」页面还有尚未点击保存的修改。发布统一目录只会使用<strong>已保存的配置</strong>。是否先保存草稿并继续发布？</p>',
        okText: '保存草稿并继续发布',
        danger: false,
        onOk: async () => {
          const ok = await saveSettings({ forPublish: true });
          if (ok) startPublishRequest(false);
        }
      });
      return;
    }
    startPublishRequest(false);
  }

  async function startPublishRequest(confirmRisks) {
    try {
      const r = await api('/api/publish', { method: 'POST', json: { confirmRisks } });
      state.publishing = true;
      if (r && (r.stage || r.running !== undefined)) {
        state.publishJob = r;
      } else {
        state.publishJob = { running: true, stage: '正在准备发布…', detail: '', current: 0, total: 0, startedAt: new Date().toISOString(), lastError: '' };
      }
      prevPublishRunning = true;
      renderReposIfVisible();
      renderSettingsChromeOnlyIfVisible();
      renderChrome();
      showToast('已开始原子发布统一目录', '正在准备对象存储与索引；全部成功前使用端继续使用上一版目录', 'info');
      schedulePolling();
    } catch (e) {
      if (e.code === 'risk_confirmation_required') {
        const d = e.diff || state.publishDiff || {};
        const riskHtml = (e.risks || []).map((r) => `<li><strong>${esc(r.title)}</strong><br><span style="font-size:12.5px;color:var(--text-2)">${esc(r.detail)}</span></li>`).join('');
        const dangerous = (e.risks || []).some((r) => ['remove', 'storage_switch', 'metadata_switch'].includes(r.kind));
        askConfirm({
          title: '发布前确认：本次包含高风险变更',
          bodyHtml: `<p class="confirm-copy">发布是将管理端候选<strong>原子替换</strong>为使用端唯一目录（候选 ${d.candidateCount ?? 0} 个：新增 ${d.added || 0}、移除 ${d.removed || 0}、更新 ${d.changed || 0}）。</p><ul style="margin:12px 0 0;padding-left:20px;font-size:14px;line-height:1.8;color:var(--text)">${riskHtml || '<li>目录内容有更新</li>'}</ul>`,
          okText: '确认并原子发布',
          danger: dangerous,
          onOk: () => startPublishRequest(true)
        });
        return;
      }
      if (e.fieldErrors && e.fieldErrors.length) {
        showToast('发布配置校验未通过', e.fieldErrors.map((f) => f.message).join('；').slice(0, 200), 'error');
        if (state.workspace !== 'admin') switchWorkspace('admin');
        setView('settings');
        applyServerFieldErrors(e.fieldErrors);
        return;
      }
      showToast('无法开始发布', e.message, 'error');
      try {
        const snap = await api('/api/state');
        applySnapshot(snap, { initial: false });
        renderReposIfVisible();
        renderSettingsChromeOnlyIfVisible();
      } catch (_) {}
    }
  }

  function renderReposIfVisible() {
    if (state.ui.view === 'repos') renderRepos();
  }
  function renderSettingsChromeOnlyIfVisible() {
    if (state.ui.view === 'settings') renderSettingsChromeOnly();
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

  function testResultBoxHtml(ts) {
    return ts && ts.html ? ts.html : '';
  }

  function renderSettings() {
    if (!state.draftConfig) return;
    normalizeClientConfig(state.draftConfig);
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
          <button type="button" class="btn btn-secondary" id="test-minio-btn" data-action="test-minio">测试真实连接与读写</button>
        </div>
        <div class="test-result ${testState.minio.status === 'ok' ? 'test-ok' : testState.minio.status === 'err' ? 'test-error' : 'test-loading'}" id="minio-test-result"${testResultBoxHtml(testState.minio) ? '' : ' hidden'}>${testResultBoxHtml(testState.minio)}</div>`;
    } else {
      const l = d.storage.local;
      storageFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'storage.local.path', label: '本地存储目录（相对于服务运行环境）', value: l.path, rule: 'path', required: true, span2: true, browse: true, placeholder: 'D:\\SkillDeck\\objects 或 /data/objects', hint: 'Docker 镜像内请使用挂载卷内的绝对路径（如 /data/objects）；桌面端对应本机绝对路径。' })}
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" id="local-storage-test-btn" data-action="test-local-storage">测试目录读写</button>
          <button type="button" class="btn btn-secondary" data-action="open-local-dir">${state.capabilities.openPath ? '打开目录' : '复制目录路径'}</button>
        </div>
        <div class="test-result ${testState.storageLocal.status === 'ok' ? 'test-ok' : testState.storageLocal.status === 'err' ? 'test-error' : 'test-loading'}" id="local-storage-test-result"${testResultBoxHtml(testState.storageLocal) ? '' : ' hidden'}>${testResultBoxHtml(testState.storageLocal)}</div>`;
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
              <span class="field-hint">配置模型端点，启用语义与混合搜索（写入 Meilisearch embedders 配置）</span>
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
              <div class="field-hint" style="margin-top:10px">提示：Meilisearch 默认限制向私有/回环 IP 发起嵌入请求。若向量服务在本机或内网，发布任务报错时请为 Meilisearch 配置允许的 IP 网段（如启动参数 --experimental-allowed-ip-networks）。</div>
              <div class="test-row">
                <button type="button" class="btn btn-secondary" id="test-vector-btn" data-action="test-vector">测试向量化连接（与 Meili 同格式）</button>
              </div>
              <div class="test-result ${testState.vector.status === 'ok' ? 'test-ok' : testState.vector.status === 'err' ? 'test-error' : 'test-loading'}" id="vector-test-result"${testResultBoxHtml(testState.vector) ? '' : ' hidden'}>${testResultBoxHtml(testState.vector)}</div>
            </div>` : ''}
        </div>`;
      metaFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'metadata.meilisearch.host', label: '服务地址 Host', value: m.host, placeholder: 'http://127.0.0.1:7700', rule: 'url', required: true })}
          ${fieldHTML({ path: 'metadata.meilisearch.index', label: '索引名称', value: m.index, placeholder: 'skills_index', rule: 'index', required: true })}
          ${fieldHTML({ path: 'metadata.meilisearch.apiKey', label: 'API Key（可选）', value: m.apiKey, rule: 'optional', required: false, secret: true, revealed: state.ui.secretMeili, span2: true, hint: '本地无鉴权模式可留空；启用鉴权后需具备索引读写与 swap-indexes 权限' })}
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" id="test-meili-btn" data-action="test-meili">健康检查（真实 /health 与索引状态）</button>
        </div>
        <div class="test-result ${testState.meili.status === 'ok' ? 'test-ok' : testState.meili.status === 'err' ? 'test-error' : 'test-loading'}" id="meili-test-result"${testResultBoxHtml(testState.meili) ? '' : ' hidden'}>${testResultBoxHtml(testState.meili)}</div>
        ${vectorBlock}`;
    } else {
      const l = d.metadata.local;
      metaFields = `
        <div class="form-fields-grid">
          ${fieldHTML({ path: 'metadata.local.dir', label: '元数据目录', value: l.dir, rule: 'path', required: true, span2: true, browse: true, placeholder: 'D:\\SkillDeck\\metadata 或 /data/metadata', hint: `发布后写入 skills.meta.json · 上次重建候选 ${l.lastRebuilt || '尚未手动重建'}` })}
        </div>
        <div class="test-row">
          <button type="button" class="btn btn-secondary" id="rebuild-index-btn" data-action="rebuild-local-index">重建候选索引</button>
          <button type="button" class="btn btn-ghost" data-action="export-local-json">导出候选 JSON</button>
        </div>`;
    }

    view.innerHTML = `
      <div class="settings-wrap">
        <div class="page-head">
          <div class="od-field">
            <h1 class="page-title">存储与元数据</h1>
            <p class="page-desc">全局数据源落点配置；保存写入 config.toml，发布后在使用端统一目录生效。</p>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-ghost" data-action="open-config-preview">查看配置 JSON</button>
            <button type="button" class="btn btn-secondary" id="settings-discard-btn" data-action="discard-settings"${dirty ? '' : ' disabled'}>放弃更改</button>
            <button type="button" class="btn btn-primary" id="settings-save-btn" data-action="save-settings"${dirty ? '' : ' disabled'}>保存设置</button>
          </div>
        </div>

        <div class="notice-line" id="settings-banner"${dirty ? '' : ' hidden'} role="status">
          ${icon('alert-circle', 15)}<span>表单有未保存的修改，点击右上角「保存设置」写入配置文件（仍需发布后作用于使用端）。</span>
        </div>
        <div id="settings-publish-strip">${adminPublishStripHTML()}</div>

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
              ${switchHTML('autoSyncOnLaunch', '启动时自动拉取启用自动同步的仓库源', d.autoSyncOnLaunch, '仅同步到候选源，不会自动发布到使用端；保存设置后生效')}
            </div>
          </section>
        </div>
      </div>`;
  }

  function syncDraftFromInputs() {
    if (!state.draftConfig) return;
    $$('#view-settings [data-cfg]').forEach((el) => {
      let val = el.value;
      if (el.type === 'number' || el.type === 'range') {
        val = el.value === '' ? '' : Number(el.value);
      }
      setByPath(state.draftConfig, el.dataset.cfg, val);
    });
    $$('#view-settings [data-cfg-check]').forEach((el) => {
      setByPath(state.draftConfig, el.dataset.cfgCheck, !!el.checked);
    });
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
        if (!u.hostname) throw new Error('bad');
      } catch (_) {
        return '地址格式不正确，请以 http:// 或 https:// 开头并包含有效主机名。';
      }
    } else if (rule === 'bucket') {
      if (!/^[a-z0-9][a-z0-9.-]{2,62}$/.test(v) || v.includes('..')) return '桶名需为 3–63 位小写字母、数字、点或连字符，且以字母或数字开头。';
    } else if (rule === 'index') {
      if (!/^[a-zA-Z0-9_-]+$/.test(v)) return '索引名称只能包含字母、数字、下划线（_）或连字符（-）。';
    } else if (rule === 'path') {
      if (!(/^([A-Za-z]:[\\/])/.test(v) || v.startsWith('/') || v.startsWith('\\\\'))) {
        return '请输入绝对路径，例如 D:\\SkillDeck\\data、/data/objects 或 /var/lib/skilldeck。';
      }
    } else if (rule === 'dimensions') {
      if (!/^\d+$/.test(String(value).trim()) || Number(v) < 64 || Number(v) > 65536) return '向量维度需为 64–65536 之间的整数（如 768、1024、1536）。';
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

  function applyServerFieldErrors(errs) {
    (errs || []).forEach((fe) => {
      const el = $(`#view-settings [data-cfg="${fe.field}"]`);
      if (el) setFieldErrorById(el, fe.message);
    });
  }

  function renderTestResponseInto(box, ts, r) {
    const checks = Array.isArray(r.checks) && r.checks.length
      ? `<div class="test-steps">${r.checks.map((c) => `<span>· ${esc(c)}</span>`).join('')}</div>`
      : '';
    const html = `${icon(r.ok ? 'check-circle' : 'alert-circle', 18)}<div><strong>${esc(r.message)}</strong><br><span class="field-hint" style="color:var(--text-2)">${esc(r.detail || '')}</span>${checks}</div>`;
    ts.status = r.ok ? 'ok' : 'err';
    ts.html = html;
    box.className = `test-result ${r.ok ? 'test-ok' : 'test-error'}`;
    box.innerHTML = html;
    box.hidden = false;
  }

  function renderTestExceptionInto(box, ts, msg) {
    ts.status = 'err';
    ts.html = `${icon('alert-circle', 18)}<div><strong>测试未完成</strong><br><span class="field-hint" style="color:var(--text-2)">${esc(msg)}</span></div>`;
    box.className = 'test-result test-error';
    box.innerHTML = ts.html;
    box.hidden = false;
  }

  async function runSettingsTest({ paths, endpoint, body, btnId, boxId, tsKey, loadingText, doneLabel }) {
    if (!validateScope(paths)) {
      showToast('参数校验未通过', '请先修正表单中标红的配置项', 'error');
      return;
    }
    const btn = $('#' + btnId);
    const box = $('#' + boxId);
    if (!btn || !box) return;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在连接…`;
    box.className = 'test-result test-loading';
    box.textContent = loadingText;
    box.hidden = false;
    try {
      const r = await api(endpoint, { method: 'POST', json: body });
      renderTestResponseInto(box, testState[tsKey], r);
      if (state.ui.view === 'settings') {
        const freshBtn = $('#' + btnId);
        if (freshBtn) freshBtn.textContent = doneLabel;
      }
      showToast(r.ok ? r.message : '连接测试未通过', r.ok ? `${r.latencyMs || 0} ms` : r.detail.slice(0, 120), r.ok ? 'ok' : 'error');
    } catch (e) {
      if (e.fieldErrors && e.fieldErrors.length) applyServerFieldErrors(e.fieldErrors);
      renderTestExceptionInto(box, testState[tsKey], e.message);
      showToast('连接测试请求失败', e.message, 'error');
    } finally {
      const freshBtn = $('#' + btnId);
      if (freshBtn) { freshBtn.disabled = false; freshBtn.textContent = doneLabel; }
    }
  }

  async function testMinioConnection() {
    syncDraftFromInputs();
    return runSettingsTest({
      paths: ['storage.minio.endpoint', 'storage.minio.bucket', 'storage.minio.accessKey', 'storage.minio.secretKey'],
      endpoint: '/api/test/minio',
      body: clone(state.draftConfig.storage.minio),
      btnId: 'test-minio-btn',
      boxId: 'minio-test-result',
      tsKey: 'minio',
      loadingText: `正在向 ${state.draftConfig.storage.minio.endpoint} 发起 S3 HeadBucket 与临时对象读写探针…`,
      doneLabel: '重新测试连接与读写'
    });
  }

  async function testLocalStorage() {
    syncDraftFromInputs();
    return runSettingsTest({
      paths: ['storage.local.path'],
      endpoint: '/api/test/storage',
      body: clone(state.draftConfig.storage),
      btnId: 'local-storage-test-btn',
      boxId: 'local-storage-test-result',
      tsKey: 'storageLocal',
      loadingText: `正在检查目录 ${state.draftConfig.storage.local.path} 的创建与读写权限…`,
      doneLabel: '重新测试目录读写'
    });
  }

  async function testMeiliHealth() {
    syncDraftFromInputs();
    const m = state.draftConfig.metadata.meilisearch;
    return runSettingsTest({
      paths: ['metadata.meilisearch.host', 'metadata.meilisearch.index'],
      endpoint: '/api/test/meili',
      body: clone(m),
      btnId: 'test-meili-btn',
      boxId: 'meili-test-result',
      tsKey: 'meili',
      loadingText: `正在真实请求 ${m.host}/health 与 /indexes/${m.index}/stats …`,
      doneLabel: '重新检查健康'
    });
  }

  async function testVectorConnection() {
    syncDraftFromInputs();
    const v = state.draftConfig.metadata.meilisearch.vector;
    return runSettingsTest({
      paths: ['metadata.meilisearch.vector.endpoint', 'metadata.meilisearch.vector.model', 'metadata.meilisearch.vector.dimensions'],
      endpoint: '/api/test/vector',
      body: clone(v),
      btnId: 'test-vector-btn',
      boxId: 'vector-test-result',
      tsKey: 'vector',
      loadingText: `正在向向量化服务发送推理请求（模型 ${v.model}，报文格式与 Meilisearch 一致）…`,
      doneLabel: '重新测试向量化连接'
    });
  }

  async function saveSettings(opts = {}) {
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
      return false;
    }
    const btn = $('#settings-save-btn');
    if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在写入…`; }
    try {
      const r = await api('/api/config', { method: 'PUT', json: state.draftConfig });
      state.savedConfig = normalizeClientConfig(clone(r.savedConfig));
      state.draftConfig = clone(state.savedConfig);
      if (state.ui.view === 'settings') renderSettings();
      const snap = await api('/api/state');
      applySnapshot(snap, { initial: false });
      if (state.ui.view === 'settings') renderSettings();
      if (!opts.forPublish) {
        showToast('后端配置已保存到 config.toml（尚未发布）', `Storage: ${state.savedConfig.storage.backend} · Metadata: ${state.savedConfig.metadata.backend}，发布统一目录后作用于使用端`);
      }
      return true;
    } catch (e) {
      if (e.fieldErrors && e.fieldErrors.length) applyServerFieldErrors(e.fieldErrors);
      showToast('保存设置失败', e.message, 'error');
      if (btn) { btn.disabled = false; btn.textContent = '保存设置'; }
      return false;
    }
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

  /* ---------- Folder Picker / Export / Config Preview / CLI Help ---------- */
  function folderPresets() {
    const list = [
      'D:\\SkillDeck\\objects', 'D:\\SkillDeck\\metadata',
      state.home ? state.home.replace(/[\\/]+$/, '') + '\\objects' : '',
      state.home ? state.home.replace(/[\\/]+$/, '') + '\\metadata' : '',
      '/data/objects', '/data/metadata', '/var/lib/skilldeck/objects', '/var/lib/skilldeck/metadata'
    ].filter(Boolean);
    return Array.from(new Set(list));
  }

  async function openFolderDialog(targetPath) {
    syncDraftFromInputs();
    const currentVal = String(getByPath(state.draftConfig, targetPath) || '');
    if (state.capabilities.folderPicker) {
      try {
        const r = await api('/api/native/dialog/folder', { method: 'POST', json: { initialPath: currentVal } });
        if (r.path) {
          setByPath(state.draftConfig, targetPath, r.path);
          renderSettings();
          updateSettingsDirtyUI();
          showToast('已选择目录', r.path, 'info');
        }
        return;
      } catch (e) {
        showToast('系统目录选择器不可用，已切换手动输入', e.message, 'info');
      }
    }
    folderTargetPath = targetPath;
    folderSelectedPreset = currentVal;
    $('#folder-dialog-sub').textContent = state.mode === 'tauri'
      ? '输入桌面应用运行环境的绝对路径'
      : 'Docker 模式下请输入容器内可访问的绝对路径（如挂载卷 /data/...）';
    const presets = folderPresets();
    $('#folder-presets').innerHTML = presets.map((p) => `<button type="button" class="folder-option${p === folderSelectedPreset ? ' is-selected' : ''}" data-action="pick-folder-preset" data-path="${esc(p)}">${icon('folder', 15)}<span class="od-truncate">${esc(p)}</span></button>`).join('');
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
    closeDialogEl($('#folder-dialog'));
    renderSettings();
    updateSettingsDirtyUI();
  }

  async function openLocalDir() {
    syncDraftFromInputs();
    const p = state.draftConfig.storage.local.path;
    if (state.capabilities.openPath) {
      try {
        await api('/api/native/open-path', { method: 'POST', json: { path: p } });
        showToast('已在系统文件管理器中打开目录', p, 'info');
        return;
      } catch (e) {
        showToast('打开目录失败', e.message, 'error');
        return;
      }
    }
    await doCopy(p, '目录路径 ');
    showToast('已复制目录路径（Docker 容器内路径）', p, 'info');
  }

  async function exportLocalJson() {
    try {
      const res = await rawFetch('/api/metadata/export', { method: 'GET' });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try { const b = await res.json(); msg = b.error || msg; } catch (_) {}
        throw new Error(msg);
      }
      const blob = await res.blob();
      downloadBlob(blob, 'skills.meta.json');
      showToast('已导出候选元数据 JSON 文件', `skills.meta.json（${(blob.size / 1024).toFixed(1)} KB）`);
    } catch (e) {
      showToast('导出失败', e.message, 'error');
    }
  }

  function maskedConfigClone(cfg, showSecrets) {
    const c = clone(cfg);
    if (!showSecrets) {
      if (c.storage && c.storage.minio && c.storage.minio.secretKey) c.storage.minio.secretKey = '********';
      if (c.metadata && c.metadata.meilisearch) {
        if (c.metadata.meilisearch.apiKey) c.metadata.meilisearch.apiKey = '********';
        if (c.metadata.meilisearch.vector && c.metadata.meilisearch.vector.apiKey) c.metadata.meilisearch.vector.apiKey = '********';
      }
    }
    return c;
  }

  function refreshConfigPreviewModal() {
    syncDraftFromInputs();
    const show = $('#cfg-show-secrets').checked;
    $('#config-modal-pre').textContent = JSON.stringify(maskedConfigClone(state.draftConfig, show), null, 2);
    $('#cfg-modal-sub').textContent = `${isDirty() ? '当前表单草稿（尚未保存）' : '与已保存配置一致'} · ${state.configPath}（复制内容与预览一致）`;
  }

  function openCliHelp() {
    const cmds = [
      ['skills doctor', '真实检查 Git、对象存储读写与元数据引擎连通性'],
      ['skills repo list', '列出已配置的仓库源与同步状态'],
      ['skills repo add https://github.com/anthropics/skills.git --branch main', '克隆仓库并扫描 SKILL.md 到候选索引'],
      ['skills repo sync', '增量同步全部仓库源'],
      ['skills publish --yes', '将候选原子发布为使用端统一目录'],
      ['skills search pdf', '检索已发布 Skills（Meilisearch 或本地过滤）'],
      ['skills use pdf-extract --no-copy', '输出 JSON 调用对象'],
      ['skills use pdf-extract --raw --no-copy', '直接输出已发布 SKILL.md 正文，供 Agent 加载'],
      ['skills config get', '查看 TOML 配置（密钥默认脱敏）']
    ];
    $('#cli-help-sub').textContent = `配置：${state.configPath || '~/.skilldeck/config.toml'} · 内核与桌面端完全共用`;
    $('#cli-help-body').innerHTML = cmds.map(([cmd, desc]) => `
      <div class="cli-cmd-row">
        <div class="od-field" style="--od-gap:2px;min-width:0;flex:1">
          <code>${esc(cmd)}</code>
          <span class="field-hint">${esc(desc)}</span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm od-fixed" data-action="copy-raw" data-copy-value="${esc(cmd)}" data-label="命令">${icon('copy', 13)}复制</button>
      </div>`).join('') + `
      <div class="field-hint" style="margin-top:8px">
        ${state.mode === 'docker'
          ? 'Docker 模式：在宿主机执行 <span class="mono">docker exec &lt;容器名&gt; skills …</span>，CLI 与容器内 Web 服务共享 /data 数据目录。'
          : '桌面模式：MSI 安装已将安装目录加入当前用户 PATH（重开终端生效）；便携 zip 可直接运行其中的 skills.exe。'}
      </div>`;
    openDialogEl($('#cli-help-dialog'), '#cli-help-dialog [data-action="close-dialog"]');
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
    if (btn.disabled) return;
    const action = btn.dataset.action;

    switch (action) {
      case 'dismiss-toast': btn.closest('.toast')?.remove(); break;
      case 'toggle-sidebar': {
        const open = document.body.classList.toggle('sidebar-open');
        $('#sidebar-backdrop').hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        syncSidebarInert();
        break;
      }
      case 'close-sidebar': closeSidebarMobile(); break;
      case 'go-browse': if (state.workspace !== 'consumer') switchWorkspace('consumer'); else setView('browse'); break;
      case 'go-admin': goAdminRepos(); break;
      case 'switch-workspace': switchWorkspace(btn.dataset.ws); break;
      case 'open-cli-help': openCliHelp(); break;
      case 'focus-global-search':
        if (state.workspace !== 'consumer') switchWorkspace('consumer');
        setView('browse');
        requestAnimationFrame(() => { const inp = $('#browse-search'); if (inp) { inp.focus(); inp.select(); } });
        break;
      case 'toggle-theme':
        applyTheme(state.savedConfig && state.savedConfig.theme === 'dark' ? 'light' : 'dark', true);
        showToast(`已切换为${state.savedConfig.theme === 'dark' ? '深色' : '浅色'}主题`, '', 'info');
        break;
      case 'win-minimize': nativeWindow('minimize'); break;
      case 'win-maximize':
        nativeWindow('toggle-maximize').then((r) => {
          const maxed = !!r.maximized;
          $('#win-max-btn').innerHTML = icon(maxed ? 'restore' : 'square', 13);
        }).catch(() => {});
        break;
      case 'win-close': openDialogEl($('#quit-dialog'), '#quit-confirm-btn, [data-action="confirm-quit"]'); break;
      case 'confirm-quit':
        closeDialogEl($('#quit-dialog'));
        nativeWindow('close').catch(() => {});
        break;

      case 'close-dialog': closeDialogEl($('#' + btn.dataset.dialog)); break;

      /* Browse */
      case 'set-layout':
        state.ui.layout = btn.dataset.layout;
        try { localStorage.setItem('skilldeck.layout', state.ui.layout); } catch (_) {}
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
        runBrowseSearch();
        break;
      case 'reset-filters':
        state.ui.query = '';
        state.ui.repoFilter = 'all';
        state.ui.group = '全部';
        renderBrowse();
        requestAnimationFrame(() => { const i = $('#browse-search'); if (i) i.focus(); });
        break;
      case 'retry-browse-search': runBrowseSearch(); break;
      case 'toggle-copy-menu': {
        e.stopPropagation();
        const key = btn.dataset.key;
        const next = state.ui.openMenuSkillId === key ? null : key;
        closeCopyMenu();
        if (next) {
          state.ui.openMenuSkillId = next;
          renderSkillResults();
          requestAnimationFrame(() => {
            const nb = $(`[data-action="toggle-copy-menu"][data-key="${key}"]`);
            if (nb) nb.focus();
          });
        }
        break;
      }
      case 'copy-skill-format': {
        const s = findSkill(btn.dataset.key);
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
        const s = findSkill(btn.dataset.key);
        const fmt = btn.dataset.fmt;
        if (!s || !COPY_FORMATS[fmt]) break;
        s._copyFmt = fmt;
        closeCopyMenu();
        renderSkillResults();
        doCopy(COPY_FORMATS[fmt].get(s), COPY_FORMATS[fmt].label + ' ');
        break;
      }
      case 'copy-raw':
        doCopy(btn.dataset.copyValue || '', (btn.dataset.label || '内容') + ' ');
        break;
      case 'open-skill': openSkillDetail(btn.dataset.key); break;
      case 'drawer-tab':
        drawerState.fmt = btn.dataset.fmt;
        renderDrawerContent();
        break;
      case 'drawer-content-tab':
        drawerState.contentTab = btn.dataset.tab;
        renderDrawerContent();
        break;
      case 'drawer-copy':
        if (drawerState.skill) doCopy(drawerPayload(drawerState.skill), '调用内容');
        break;
      case 'copy-skill-drawer': {
        const s = findSkill(btn.dataset.key);
        if (s) doCopy(COPY_FORMATS[btn.dataset.fmt].get(s), COPY_FORMATS[btn.dataset.fmt].label + ' ');
        break;
      }
      case 'download-skill-md': {
        const s = findSkill(btn.dataset.key);
        const content = drawerState.detail ? drawerState.detail.content : '';
        if (s && content) {
          downloadBlob(new Blob([content], { type: 'text/markdown;charset=utf-8' }), `${s.id}-SKILL.md`);
          showToast('已下载 SKILL.md', `${s.id}-SKILL.md`);
        }
        break;
      }

      /* Repos */
      case 'open-repo-dialog': openRepoDialog(); break;
      case 'submit-repo': submitRepo(); break;
      case 'sync-repo': syncRepo(btn.dataset.id); break;
      case 'sync-all-repos': syncAllRepos(); break;
      case 'remove-repo': removeRepo(btn.dataset.id); break;
      case 'publish-catalog': publishCatalog(); break;

      /* Settings */
      case 'set-storage-backend':
        if (state.draftConfig.storage.backend !== btn.dataset.val) {
          syncDraftFromInputs();
          state.draftConfig.storage.backend = btn.dataset.val;
          renderSettings();
          updateSettingsDirtyUI();
        }
        break;
      case 'set-metadata-backend':
        if (state.draftConfig.metadata.backend !== btn.dataset.val) {
          syncDraftFromInputs();
          state.draftConfig.metadata.backend = btn.dataset.val;
          renderSettings();
          updateSettingsDirtyUI();
        }
        break;
      case 'settings-theme':
        applyTheme(btn.dataset.val || btn.dataset.themeVal, true);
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
      case 'test-local-storage': testLocalStorage(); break;
      case 'test-meili': testMeiliHealth(); break;
      case 'test-vector': testVectorConnection(); break;
      case 'save-settings': saveSettings(); break;
      case 'discard-settings': discardSettings(); break;
      case 'copy-config-json': doCopy($('#config-modal-pre').textContent || '', '配置 JSON '); break;
      case 'open-config-preview':
        syncDraftFromInputs();
        $('#cfg-show-secrets').checked = false;
        refreshConfigPreviewModal();
        openDialogEl($('#config-preview-dialog'), '#config-preview-dialog [data-action="copy-config-json"]');
        break;
      case 'open-folder': openFolderDialog(btn.dataset.path); break;
      case 'open-local-dir': openLocalDir(); break;
      case 'pick-folder-preset':
        folderSelectedPreset = btn.dataset.path;
        $('#folder-custom-input').value = folderSelectedPreset;
        $$('#folder-presets .folder-option').forEach((el) => el.classList.toggle('is-selected', el.dataset.path === folderSelectedPreset));
        break;
      case 'confirm-folder': confirmFolderSelection(); break;
      case 'rebuild-local-index': {
        btn.disabled = true;
        const orig = btn.innerHTML;
        btn.innerHTML = `<span class="spin" style="display:inline-flex">${icon('refresh', 15)}</span>正在写入索引…`;
        api('/api/metadata/rebuild', { method: 'POST', json: {} }).then(async (r) => {
          if (state.draftConfig) state.draftConfig.metadata.local.lastRebuilt = r.lastRebuilt || '';
          if (state.savedConfig) state.savedConfig.metadata.local.lastRebuilt = r.lastRebuilt || '';
          showToast('本地 JSON 候选元数据索引已重建', `${r.count} 条候选记录已写入 ${r.path}`);
          renderSettings();
          updateSettingsDirtyUI();
        }).catch((e) => {
          btn.disabled = false;
          btn.innerHTML = orig;
          showToast('重建索引失败', e.message, 'error');
        });
        break;
      }
      case 'export-local-json': exportLocalJson(); break;
      default: break;
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'cfg-show-secrets') {
      refreshConfigPreviewModal();
      return;
    }
    if (t.matches('[data-change="toggle-repo"]')) {
      const id = t.dataset.id;
      const nextVal = t.checked;
      api('/api/repos/' + encodeURIComponent(id), { method: 'PATCH', json: { enabled: nextVal } })
        .then(async () => {
          showToast(nextVal ? '已将仓库纳入候选目录' : '已将仓库移出候选目录', '点击「发布统一目录」后使用端才会同步此变更', 'info');
          const snap = await api('/api/state');
          applySnapshot(snap, { initial: false });
          renderRepos();
        })
        .catch((err) => {
          t.checked = !nextVal;
          showToast('更新纳入状态失败', err.message, 'error');
        });
      return;
    }
    if (t.matches('[data-change="vector-enabled"]')) {
      syncDraftFromInputs();
      setByPath(state.draftConfig, 'metadata.meilisearch.vector.enabled', t.checked);
      renderSettings();
      updateSettingsDirtyUI();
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
      } else if (VECTOR_DEFAULTS[newP] && (vec.model === VECTOR_DEFAULTS[matchedDefaultKey || 'ollama'].model)) {
        vec.model = VECTOR_DEFAULTS[newP].model;
      }
      vec.provider = newP;
      renderSettings();
      updateSettingsDirtyUI();
      return;
    }
    if (t.matches('#view-settings [data-cfg-check]')) {
      syncDraftFromInputs();
      updateSettingsDirtyUI();
    }
  });

  $('#view-settings').addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.cfg) {
      const val = (el.type === 'range' || el.type === 'number') ? (el.value === '' ? '' : Number(el.value)) : el.value;
      setByPath(state.draftConfig, el.dataset.cfg, val);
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

  $('#repo-url').addEventListener('blur', () => {
    if ($('#repo-url').value.trim()) setRepoFieldError('repo-url', 'err-repo-url', validateGitUrlClient($('#repo-url').value));
  });
  $('#repo-branch').addEventListener('blur', () => {
    if ($('#repo-branch').value.trim()) setRepoFieldError('repo-branch', 'err-repo-branch', validateBranchClient($('#repo-branch').value));
  });
  $('#repo-url').addEventListener('input', () => { if ($('#repo-url').getAttribute('aria-invalid') === 'true') setRepoFieldError('repo-url', 'err-repo-url', ''); });
  $('#repo-branch').addEventListener('input', () => { if ($('#repo-branch').getAttribute('aria-invalid') === 'true') setRepoFieldError('repo-branch', 'err-repo-branch', ''); });
  $('#repo-dialog').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      if (!$('#repo-submit-btn').disabled) submitRepo();
    }
  });

  $('#confirm-ok-btn').addEventListener('click', async () => {
    if (confirmBusy) return;
    const fn = confirmAction;
    confirmAction = null;
    confirmBusy = true;
    closeDialogEl($('#confirm-dialog'));
    try {
      if (typeof fn === 'function') await fn();
    } catch (e) {
      showToast('操作失败', e.message || String(e), 'error');
    } finally {
      confirmBusy = false;
    }
  });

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
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && state.ui.openMenuSkillId) {
      const openKey = state.ui.openMenuSkillId;
      const items = $$('.copy-menu-item');
      const activeEl = document.activeElement;
      const isCaret = activeEl && activeEl.matches(`[data-action="toggle-copy-menu"][data-key="${openKey}"]`);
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
      if (state.workspace !== 'consumer') switchWorkspace('consumer');
      setView('browse');
      requestAnimationFrame(() => { const i = $('#browse-search'); if (i) { i.focus(); i.select(); } });
      return;
    }
    if (e.key === 'Escape') {
      if (state.ui.openMenuSkillId) {
        const openKey = state.ui.openMenuSkillId;
        closeCopyMenu();
        const caret = $(`[data-action="toggle-copy-menu"][data-key="${openKey}"]`);
        if (caret) caret.focus();
      }
      if (document.body.classList.contains('sidebar-open')) closeSidebarMobile(true);
      return;
    }
    const tag = (e.target && e.target.tagName) || '';
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && !$$('dialog[open]').length) {
      e.preventDefault();
      if (state.workspace !== 'consumer') switchWorkspace('consumer');
      setView('browse');
      requestAnimationFrame(() => { const i = $('#browse-search'); if (i) i.focus(); });
    }
    if (e.altKey && ['1', '2'].includes(e.key)) {
      e.preventDefault();
      if (state.workspace === 'admin') setView(e.key === '1' ? 'repos' : 'settings');
      else setView('browse');
    }
  });

  window.addEventListener('resize', syncSidebarInert);

  /* Titlebar native dragging in Tauri mode */
  let lastDragAt = 0;
  $('#titlebar').addEventListener('mousedown', (e) => {
    if (state.mode !== 'tauri' || e.button !== 0) return;
    if (e.target.closest('button, input, select, a, .titlebar-search')) return;
    const now = Date.now();
    if (now - lastDragAt < 150) return;
    lastDragAt = now;
    api('/api/native/window/start-dragging', { method: 'POST', json: {} }).catch(() => {});
  });
  $('#titlebar').addEventListener('dblclick', (e) => {
    if (state.mode !== 'tauri') return;
    if (e.target.closest('button, input, .titlebar-search')) return;
    nativeWindow('toggle-maximize').then((r) => {
      $('#win-max-btn').innerHTML = icon(r.maximized ? 'restore' : 'square', 13);
    }).catch(() => {});
  });

  /* ---------- Init ---------- */
  async function init() {
    hydrateStaticIcons();
    syncSidebarInert();
    applyTheme('dark', false, false);
    try {
      const data = await api('/api/bootstrap');
      applySnapshot(data, { initial: true });
      state.booted = true;
      document.body.classList.toggle('is-tauri', state.mode === 'tauri');
      $('#win-controls').hidden = !state.capabilities.window;

      if (location.pathname.startsWith('/admin')) {
        state.workspace = 'admin';
        setView('repos');
      } else {
        state.workspace = 'consumer';
        setView('browse');
      }
      schedulePolling();
    } catch (e) {
      state.booted = true;
      $('#view-browse').innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${icon('alert-circle', 24)}</div>
          <h2 class="empty-title">无法连接 SkillDeck 后端服务</h2>
          <p class="empty-desc">${esc(e.message)}</p>
          <button type="button" class="btn btn-primary" data-action="reload-page">重新加载</button>
        </div>`;
    }
  }

  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-action="reload-page"]');
    if (r) window.location.reload();
  });

  init();
})();
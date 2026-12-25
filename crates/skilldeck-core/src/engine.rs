use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use chrono::{Local, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::config::*;
use crate::error::{CoreError, FieldError, Result};
use crate::git_ops::{git_version, sync_git_repo};
use crate::meili::test_meili;
use crate::metadata::*;
use crate::model::*;
use crate::paths::{path_within, Paths};
use crate::state::*;
use crate::storage::*;
use crate::vector::test_vector;

#[derive(Debug, Clone)]
pub struct EngineOptions {
    pub home: Option<PathBuf>,
    pub mode: String,
    pub seed_default_repo: bool,
    pub auto_sync_on_start: bool,
}

impl Default for EngineOptions {
    fn default() -> Self {
        Self {
            home: None,
            mode: "cli".to_string(),
            seed_default_repo: true,
            auto_sync_on_start: true,
        }
    }
}

#[derive(Clone)]
pub struct Engine {
    inner: Arc<EngineInner>,
}

struct EngineInner {
    paths: Paths,
    store: StateStore,
    http: reqwest::Client,
    mode: String,
    auto_sync_on_start: bool,
    publish_lock: Arc<Mutex<()>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorCheck {
    pub name: String,
    pub ok: bool,
    pub detail: String,
    pub latency_ms: u128,
}

#[derive(Debug, Clone)]
pub struct SyncOutcomeRow {
    pub repo: Repo,
    pub error: Option<String>,
}

impl Engine {
    pub fn new(opts: EngineOptions) -> Result<Self> {
        let paths = Paths::resolve(opts.home)?;
        let cfg = load_config(&paths)?;
        let seed = opts.seed_default_repo
            && std::env::var("SKILLDECK_NO_SEED")
                .map(|v| v != "1" && v != "true")
                .unwrap_or(true);
        let store = StateStore::init(paths.clone(), &cfg, seed)?;
        let http = reqwest::Client::builder()
            .user_agent(format!("skilldeck/{}", env!("CARGO_PKG_VERSION")))
            .redirect(reqwest::redirect::Policy::limited(5))
            .build()
            .map_err(|e| {
                CoreError::new(
                    500,
                    "http_client_error",
                    format!("初始化 HTTP 客户端失败：{}", e),
                )
            })?;
        Ok(Self {
            inner: Arc::new(EngineInner {
                paths,
                store,
                http,
                mode: opts.mode,
                auto_sync_on_start: opts.auto_sync_on_start,
                publish_lock: Arc::new(Mutex::new(())),
            }),
        })
    }

    pub fn mode(&self) -> &str {
        &self.inner.mode
    }

    pub fn home(&self) -> &Path {
        &self.inner.paths.home
    }

    pub fn paths(&self) -> &Paths {
        &self.inner.paths
    }

    pub fn spawn_startup_autosync(&self) {
        // Safe from any thread (including non-Tokio threads such as Tauri's setup callback):
        // spawn_background checks Handle::try_current() and never panics.
        if !self.inner.auto_sync_on_start {
            return;
        }
        let engine = self.clone();
        spawn_background(async move {
            engine.run_startup_autosync().await;
        });
    }

    pub async fn run_startup_autosync(&self) {
        if !self.inner.auto_sync_on_start {
            return;
        }
        if std::env::var("SKILLDECK_NO_AUTOSYNC")
            .map(|v| v == "1" || v == "true")
            .unwrap_or(false)
        {
            return;
        }
        let cfg = match load_config(&self.inner.paths) {
            Ok(c) => c,
            Err(_) => return,
        };
        if !cfg.auto_sync_on_launch {
            return;
        }
        let st = match self.inner.store.read() {
            Ok(s) => s,
            Err(_) => return,
        };
        let targets: Vec<Repo> = st
            .repos
            .into_iter()
            .filter(|r| r.enabled && r.auto_sync && r.status != "syncing")
            .collect();
        for r in targets {
            // Skip repos that are already marked syncing (e.g. user triggered manually).
            let marked = self.mark_repo_syncing(&r.id);
            if let Ok(Some(repo)) = marked {
                let _ = self.run_sync_job(repo).await;
            }
        }
    }

    pub fn get_config(&self) -> Result<Config> {
        load_config(&self.inner.paths)
    }

    pub fn save_config(&self, mut new_cfg: Config) -> Result<Config> {
        validate_config(&new_cfg).map_err(CoreError::field_errors)?;
        let old_cfg = self.get_config().unwrap_or_else(|_| new_cfg.clone());
        // Preserve lastRebuilt if the form didn't modify it to blank.
        if new_cfg.metadata.local.last_rebuilt.trim().is_empty() {
            new_cfg.metadata.local.last_rebuilt = old_cfg.metadata.local.last_rebuilt.clone();
        }
        save_config(&self.inner.paths, &new_cfg)?;
        if old_cfg.backend_fingerprint() != new_cfg.backend_fingerprint() {
            let _ = self.inner.store.update(|st| {
                st.publish_dirty = true;
                Ok(())
            });
        }
        Ok(new_cfg)
    }

    pub fn set_theme(&self, theme: &str) -> Result<Config> {
        if theme != "dark" && theme != "light" {
            return Err(CoreError::validation("主题只能是 dark 或 light"));
        }
        let mut cfg = self.get_config()?;
        cfg.theme = theme.to_string();
        save_config(&self.inner.paths, &cfg)?;
        Ok(cfg)
    }

    pub fn snapshot(&self) -> Result<StateSnapshot> {
        let st = self.inner.store.read()?;
        let cfg = self.get_config()?;
        let diff = compute_publish_diff(&st);
        let pending = has_pending_publish(&st, &cfg);
        let enabled_count = st.repos.iter().filter(|r| r.enabled).count();
        Ok(StateSnapshot {
            version: env!("CARGO_PKG_VERSION").to_string(),
            mode: self.inner.mode.clone(),
            home: self.inner.paths.home.to_string_lossy().to_string(),
            config_path: self.inner.paths.config_file().to_string_lossy().to_string(),
            repos: st.repos.clone(),
            skills: st.skills.clone(),
            stats: StateStats {
                repo_count: st.repos.len(),
                enabled_count,
                candidate_count: diff.candidate_count as usize,
                published_count: st.published.skills.len(),
            },
            published: st.published,
            publish_dirty: pending,
            publish_diff: diff,
            publish_job: st.publish_job,
            config_fingerprint: cfg.backend_fingerprint(),
        })
    }

    pub fn candidate_skills(&self) -> Result<Vec<Skill>> {
        let st = self.inner.store.read()?;
        Ok(candidate_skills(&st))
    }

    pub fn publish_risk_preview(&self) -> Result<(PublishDiff, Vec<RiskItem>, bool)> {
        let st = self.inner.store.read()?;
        let cfg = self.get_config()?;
        Ok((
            compute_publish_diff(&st),
            publish_risks(&st, &cfg),
            has_pending_publish(&st, &cfg),
        ))
    }

    pub async fn add_repo(&self, req: AddRepoRequest, start_background_sync: bool) -> Result<Repo> {
        let url = req.url.trim().to_string();
        let branch = {
            let b = req.branch.trim();
            if b.is_empty() {
                "main".to_string()
            } else {
                b.to_string()
            }
        };
        validate_git_url(&url).map_err(CoreError::validation)?;
        validate_branch(&branch).map_err(CoreError::validation)?;

        let repo = self.inner.store.update(|st| {
            if st
                .repos
                .iter()
                .any(|r| normalize_repo_url(&r.url) == normalize_repo_url(&url))
            {
                return Err(CoreError::conflict(
                    "duplicate_repo",
                    "该 Git 仓库已在列表中（忽略 .git 后缀与末尾斜杠差异），无需重复添加。",
                ));
            }
            let mut id = format!("repo-{}", &Uuid::new_v4().simple().to_string()[..10]);
            while st.repos.iter().any(|r| r.id == id) {
                id = format!("repo-{}", &Uuid::new_v4().simple().to_string()[..10]);
            }
            let alias = if req.alias.trim().is_empty() {
                repo_alias_from_url(&url)
            } else {
                req.alias.trim().chars().take(40).collect()
            };
            let r = Repo {
                id,
                name: alias,
                url: url.clone(),
                branch: branch.clone(),
                enabled: true,
                status: if start_background_sync {
                    "syncing".into()
                } else {
                    "idle".into()
                },
                commit: String::new(),
                last_sync: if start_background_sync {
                    "排队中".into()
                } else {
                    "尚未同步".into()
                },
                last_sync_at: None,
                auto_sync: req.auto_sync,
                error: String::new(),
            };
            st.repos.insert(0, r.clone());
            st.publish_dirty = true;
            Ok(r)
        })?;

        if start_background_sync {
            let engine = self.clone();
            let id = repo.id.clone();
            spawn_background(async move {
                let snapshot = {
                    match engine.inner.store.read() {
                        Ok(st) => st.repos.into_iter().find(|r| r.id == id),
                        Err(_) => None,
                    }
                };
                if let Some(r) = snapshot {
                    let _ = engine.run_sync_job(r).await;
                }
            });
        }
        Ok(repo)
    }

    pub fn mark_repo_syncing(&self, id: &str) -> Result<Option<Repo>> {
        self.inner.store.update(|st| {
            let repo = st
                .repos
                .iter_mut()
                .find(|r| r.id == id)
                .ok_or_else(|| CoreError::not_found(format!("未找到仓库 {}", id)))?;
            if repo.status == "syncing" {
                return Ok(None);
            }
            repo.status = "syncing".to_string();
            repo.error = String::new();
            Ok(Some(repo.clone()))
        })
    }

    pub async fn trigger_sync(&self, id: &str) -> Result<bool> {
        let marked = self.mark_repo_syncing(id)?;
        match marked {
            None => Ok(false),
            Some(repo) => {
                let engine = self.clone();
                spawn_background(async move {
                    let _ = engine.run_sync_job(repo).await;
                });
                Ok(true)
            }
        }
    }

    pub async fn trigger_sync_all(&self) -> Result<usize> {
        let repos: Vec<Repo> = self.inner.store.update(|st| {
            let mut selected = Vec::new();
            for r in &mut st.repos {
                if r.enabled && r.status != "syncing" {
                    r.status = "syncing".to_string();
                    r.error = String::new();
                    selected.push(r.clone());
                }
            }
            Ok(selected)
        })?;
        let count = repos.len();
        if count > 0 {
            let engine = self.clone();
            spawn_background(async move {
                for r in repos {
                    let _ = engine.run_sync_job(r).await;
                }
            });
        }
        Ok(count)
    }

    pub async fn sync_repo_now(&self, id: &str) -> Result<Repo> {
        let marked = self.mark_repo_syncing(id)?.ok_or_else(|| {
            CoreError::conflict("repo_syncing", format!("仓库 {} 正在同步中，请稍候", id))
        })?;
        self.run_sync_job(marked).await
    }

    pub async fn sync_all_now(&self, filter: Option<&str>) -> Result<Vec<SyncOutcomeRow>> {
        let f = filter.map(|s| s.to_lowercase());
        let candidates: Vec<Repo> = {
            let st = self.inner.store.read()?;
            st.repos
                .into_iter()
                .filter(|r| match &f {
                    None => true,
                    Some(q) => {
                        r.name.to_lowercase().contains(q)
                            || r.id.to_lowercase().contains(q)
                            || r.url.to_lowercase().contains(q)
                            || repo_short_from_url(&r.url, &r.name)
                                .to_lowercase()
                                .contains(q)
                    }
                })
                .collect()
        };
        if candidates.is_empty() {
            return Err(CoreError::not_found(match filter {
                Some(q) => format!("未找到名称或地址包含 \"{}\" 的仓库。", q),
                None => "当前尚未配置任何仓库，请先使用 skills repo add 添加。".to_string(),
            }));
        }
        let mut out = Vec::new();
        for r in candidates {
            match self.mark_repo_syncing(&r.id) {
                Ok(Some(marked)) => match self.run_sync_job(marked).await {
                    Ok(repo) => out.push(SyncOutcomeRow { repo, error: None }),
                    Err(e) => {
                        let repo = self
                            .inner
                            .store
                            .read()
                            .ok()
                            .and_then(|st| st.repos.into_iter().find(|x| x.id == r.id))
                            .unwrap_or(r);
                        out.push(SyncOutcomeRow {
                            repo,
                            error: Some(e.message),
                        });
                    }
                },
                Ok(None) => {
                    out.push(SyncOutcomeRow {
                        repo: r,
                        error: Some("仓库已在同步中，跳过".to_string()),
                    });
                }
                Err(e) => out.push(SyncOutcomeRow {
                    repo: r,
                    error: Some(e.message),
                }),
            }
        }
        Ok(out)
    }

    async fn run_sync_job(&self, repo: Repo) -> Result<Repo> {
        match sync_git_repo(&self.inner.paths, &repo).await {
            Ok(outcome) => {
                let updated = self.inner.store.update(|st| {
                    let idx = st
                        .repos
                        .iter()
                        .position(|r| r.id == repo.id)
                        .ok_or_else(|| {
                            CoreError::not_found(format!("仓库 {} 在同步期间已被移除", repo.name))
                        })?;
                    st.repos[idx].status = "synced".to_string();
                    st.repos[idx].commit = outcome.commit.clone();
                    st.repos[idx].last_sync = local_now_string();
                    st.repos[idx].last_sync_at = Some(Utc::now().to_rfc3339());
                    st.repos[idx].error = String::new();
                    st.skills.retain(|s| s.repo_id != repo.id);
                    st.skills.extend(outcome.skills.clone());
                    st.publish_dirty = true;
                    Ok(st.repos[idx].clone())
                })?;
                // Refresh local candidate JSON index best-effort so local metadata dir stays current.
                if let Ok(cfg) = self.get_config() {
                    if let Ok(st) = self.inner.store.read() {
                        let cands = candidate_skills(&st);
                        let _ = write_local_candidates(&cfg.metadata, &cands, &st.repos).await;
                    }
                }
                Ok(updated)
            }
            Err(e) => {
                let msg = e.message.clone();
                let _ = self.inner.store.update(|st| {
                    if let Some(r) = st.repos.iter_mut().find(|r| r.id == repo.id) {
                        r.status = "failed".to_string();
                        r.error = msg.clone();
                    }
                    Ok(())
                });
                Err(e)
            }
        }
    }

    pub async fn update_repo(&self, id: &str, patch: UpdateRepoRequest) -> Result<Repo> {
        if let Some(b) = &patch.branch {
            validate_branch(b).map_err(CoreError::validation)?;
        }
        self.inner.store.update(|st| {
            let r = st
                .repos
                .iter_mut()
                .find(|r| r.id == id)
                .ok_or_else(|| CoreError::not_found(format!("未找到仓库 {}", id)))?;
            if let Some(en) = patch.enabled {
                if r.enabled != en {
                    r.enabled = en;
                    st.publish_dirty = true;
                }
            }
            if let Some(au) = patch.auto_sync {
                r.auto_sync = au;
            }
            if let Some(b) = &patch.branch {
                let nb = b.trim();
                if r.branch != nb {
                    r.branch = nb.to_string();
                    if r.status != "syncing" {
                        r.status = "idle".to_string();
                    }
                    st.publish_dirty = true;
                }
            }
            Ok(r.clone())
        })
    }

    pub async fn remove_repo(&self, id_or_url: &str) -> Result<Repo> {
        let removed = self.inner.store.update(|st| {
            let idx = st
                .repos
                .iter()
                .position(|r| {
                    r.id == id_or_url
                        || normalize_repo_url(&r.url) == normalize_repo_url(id_or_url)
                        || repo_short_from_url(&r.url, &r.name).eq_ignore_ascii_case(id_or_url)
                })
                .ok_or_else(|| CoreError::not_found(format!("未找到仓库源 \"{}\"", id_or_url)))?;
            let r = st.repos.remove(idx);
            st.skills.retain(|s| s.repo_id != r.id);
            st.publish_dirty = true;
            Ok(r)
        })?;
        // Clean managed git cache directory; published snapshot lives in storage and is untouched.
        let cache = self.inner.paths.repo_cache_dir(&removed.id);
        if cache.exists() {
            let _ = std::fs::remove_dir_all(&cache);
        }
        Ok(removed)
    }

    pub async fn find_repo(&self, key: &str) -> Result<Repo> {
        let st = self.inner.store.read()?;
        st.repos
            .into_iter()
            .find(|r| {
                r.id == key
                    || normalize_repo_url(&r.url) == normalize_repo_url(key)
                    || r.name.eq_ignore_ascii_case(key)
                    || repo_short_from_url(&r.url, &r.name).eq_ignore_ascii_case(key)
            })
            .ok_or_else(|| CoreError::not_found(format!("未找到仓库 \"{}\"", key)))
    }

    pub async fn start_publish(&self, confirm_risks: bool) -> Result<PublishJob> {
        // Serialize preflight + running flag so two HTTP callers cannot start parallel publishes.
        let guard = self
            .inner
            .publish_lock
            .clone()
            .try_lock_owned()
            .map_err(|_| {
                CoreError::conflict(
                    "publish_in_progress",
                    "统一目录正在发布中，请等待当前任务完成",
                )
            })?;
        let cfg = self.prepare_publish_preflight(confirm_risks)?;
        let initial_job = self.mark_publish_started(&cfg)?;
        drop(guard);

        let engine = self.clone();
        spawn_background(async move {
            let _lock = engine.inner.publish_lock.clone().lock_owned().await;
            match engine.execute_publish_steps(&cfg).await {
                Ok(cat) => {
                    tracing::info!(
                        "published catalog {} with {} skills",
                        cat.version_label,
                        cat.skills.len()
                    );
                }
                Err(e) => {
                    tracing::error!("publish failed: {}", e.message);
                }
            }
        });
        Ok(initial_job)
    }

    pub async fn publish_blocking(&self, confirm_risks: bool) -> Result<PublishedCatalog> {
        let _lock = self.inner.publish_lock.clone().lock_owned().await;
        let cfg = self.prepare_publish_preflight(confirm_risks)?;
        self.mark_publish_started(&cfg)?;
        self.execute_publish_steps(&cfg).await
    }

    fn prepare_publish_preflight(&self, confirm_risks: bool) -> Result<Config> {
        let st = self.inner.store.read()?;
        if st.publish_job.running {
            return Err(CoreError::conflict(
                "publish_in_progress",
                "统一目录正在发布中，请稍候",
            ));
        }
        let syncing_names: Vec<&str> = st
            .repos
            .iter()
            .filter(|r| r.enabled && r.status == "syncing")
            .map(|r| r.name.as_str())
            .collect();
        if !syncing_names.is_empty() {
            return Err(CoreError::conflict(
                "sync_in_progress",
                format!(
                    "启用的仓库正在同步中（{}），请等待同步完成后再发布",
                    syncing_names.join("、")
                ),
            ));
        }
        let cfg = self.get_config()?;
        validate_config(&cfg).map_err(CoreError::field_errors)?;
        // Surface backend config completeness clearly before doing expensive uploads.
        if cfg.storage.backend == "minio" {
            let test_err = validate_minio_only(&cfg.storage.minio).err();
            if let Some(e) = test_err {
                return Err(CoreError::field_errors(e));
            }
        }
        let risks = publish_risks(&st, &cfg);
        if !risks.is_empty() && !confirm_risks {
            let diff = compute_publish_diff(&st);
            return Err(CoreError::conflict(
                "risk_confirmation_required",
                "本次发布包含需要确认的高风险变更",
            )
            .with_extra(json!({ "diff": diff, "risks": risks })));
        }
        Ok(cfg)
    }

    fn mark_publish_started(&self, cfg: &Config) -> Result<PublishJob> {
        self.inner.store.update(|st| {
            let total = candidate_skills(st).len() as u64;
            st.publish_job = PublishJob {
                running: true,
                stage: "正在检查对象存储".to_string(),
                detail: format!("目标后端：{}", backend_label(&cfg.storage.backend)),
                current: 0,
                total,
                started_at: Some(Utc::now().to_rfc3339()),
                finished_at: None,
                last_error: String::new(),
                last_version_label: st.published.version_label.clone(),
                warnings: Vec::new(),
            };
            Ok(st.publish_job.clone())
        })
    }

    fn set_stage(&self, stage: &str, detail: &str, current: u64, total: u64) -> Result<()> {
        self.inner.store.update(|st| {
            st.publish_job.stage = stage.to_string();
            st.publish_job.detail = detail.to_string();
            st.publish_job.current = current;
            st.publish_job.total = total;
            Ok(())
        })
    }

    async fn execute_publish_steps(&self, cfg: &Config) -> Result<PublishedCatalog> {
        match self.execute_publish_steps_inner(cfg).await {
            Ok(cat) => Ok(cat),
            Err(e) => {
                let msg = e.message.clone();
                let _ = self.inner.store.update(|st| {
                    st.publish_job.running = false;
                    st.publish_job.stage = "发布失败（使用端保持旧目录）".to_string();
                    st.publish_job.detail = msg.clone();
                    st.publish_job.last_error = msg.clone();
                    st.publish_job.finished_at = Some(Utc::now().to_rfc3339());
                    st.publish_dirty = true;
                    Ok(())
                });
                Err(e)
            }
        }
    }

    async fn execute_publish_steps_inner(&self, cfg: &Config) -> Result<PublishedCatalog> {
        let st0 = self.inner.store.read()?;
        let cands = candidate_skills(&st0);
        let total = cands.len() as u64;
        let version_num = st0.published.version_num.saturating_add(1).max(1);
        let date_str = Local::now().format("%Y%m%d").to_string();
        let version_label = format!("rel-{}.{}", date_str, version_num);
        let storage_prefix = format!("releases/{}", version_label);
        let published_at = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

        let storage_desc = match cfg.storage.backend.as_str() {
            "minio" => format!(
                "MinIO {} / bucket={}",
                cfg.storage.minio.endpoint, cfg.storage.minio.bucket
            ),
            _ => format!("本地目录 {}", cfg.storage.local.path),
        };
        self.set_stage("正在检查对象存储", &storage_desc, 0, total)?;
        prepare_storage(&cfg.storage, &self.inner.http).await?;

        let mut published_skills: Vec<Skill> = Vec::with_capacity(cands.len());
        let mut total_files = 0usize;
        let mut total_bytes = 0u64;
        let mut warnings: Vec<String> = Vec::new();

        for (idx, skill) in cands.iter().enumerate() {
            let stage = format!("正在写入 Skill 包 ({}/{})", idx + 1, total);
            let detail = format!("{} ({}) → {}", skill.title, skill.id, storage_prefix);
            self.set_stage(&stage, &detail, (idx + 1) as u64, total)?;
            let out = upload_skill_package(
                &cfg.storage,
                &storage_prefix,
                &self.inner.paths.repos_dir(),
                skill,
                &self.inner.http,
            )
            .await?;
            total_files += out.file_count;
            total_bytes += out.byte_count;
            warnings.extend(out.warnings);
            published_skills.push(out.skill);
        }

        let mut repos_info: HashMap<String, RepoInfo> = HashMap::new();
        for r in &st0.repos {
            if r.enabled && r.status == "synced" {
                repos_info.insert(
                    r.id.clone(),
                    RepoInfo {
                        name: r.name.clone(),
                        short: repo_short_from_url(&r.url, &r.name),
                        url: r.url.clone(),
                        branch: r.branch.clone(),
                        commit: r.commit.clone(),
                    },
                );
            }
        }

        let meta_backend = cfg.metadata.backend.clone();
        let mut catalog = PublishedCatalog {
            version_label: version_label.clone(),
            version_num,
            commit: String::new(),
            published_at: published_at.clone(),
            storage_backend: cfg.storage.backend.clone(),
            meta_backend: meta_backend.clone(),
            storage_prefix: storage_prefix.clone(),
            meta_index_uid: String::new(),
            config_fingerprint: cfg.backend_fingerprint(),
            repos_info: repos_info.clone(),
            skills: published_skills.clone(),
        };

        // Content hash from canonical catalog snapshot (deterministic, not random).
        let hash_payload = serde_json::to_vec(&json!({
            "versionLabel": version_label,
            "versionNum": version_num,
            "storageBackend": catalog.storage_backend,
            "metaBackend": catalog.meta_backend,
            "reposInfo": repos_info,
            "skills": catalog.skills.iter().map(|s| json!({
                "uid": s.uid,
                "id": s.id,
                "title": s.title,
                "version": s.version,
                "path": s.path,
                "updated": s.updated,
                "desc": s.desc,
                "tags": s.tags,
                "group": s.group,
                "storageEntry": s.storage_entry,
                "files": s.files,
            })).collect::<Vec<_>>(),
        }))?;
        catalog.commit = sha256_hex(&hash_payload)[..12].to_string();

        if meta_backend == "meilisearch" {
            self.set_stage(
                "正在构建 Meilisearch 索引并原子切换",
                &format!(
                    "目标索引 {} · 创建临时索引写入文档 → 轮询任务完成 → swap-indexes 原子切换（{} 个 Skills）",
                    cfg.metadata.meilisearch.index, total
                ),
                total,
                total,
            )?;
            let out = publish_meili_atomic(
                &cfg.metadata.meilisearch,
                &published_skills,
                &repos_info,
                version_num,
                &self.inner.http,
            )
            .await?;
            catalog.meta_index_uid = out.target_index;
            warnings.extend(out.warnings);
            self.set_stage(
                "正在写入目录清单",
                "Meilisearch 已原子切换，正在写入对象存储 catalog.json",
                total,
                total,
            )?;
            write_storage_manifest(
                &cfg.storage,
                &storage_prefix,
                &manifest_json(&catalog),
                &self.inner.http,
            )
            .await?;
        } else {
            catalog.meta_index_uid = "skills.meta.json".to_string();
            self.set_stage(
                "正在写入 Local JSON 元数据索引",
                &cfg.metadata.local.dir,
                total,
                total,
            )?;
            write_local_published(&cfg.metadata, &catalog).await?;
            write_storage_manifest(
                &cfg.storage,
                &storage_prefix,
                &manifest_json(&catalog),
                &self.inner.http,
            )
            .await?;
        }

        let summary_detail = format!(
            "{} · {} 个 Skills · {} 个文件 / {:.2} MB · commit {}",
            version_label,
            total,
            total_files,
            total_bytes as f64 / 1024.0 / 1024.0,
            catalog.commit
        );
        let committed = self.inner.store.update(|st| {
            st.published = catalog.clone();
            st.publish_dirty = false;
            prune_stale_skills(st);
            st.publish_job.running = false;
            st.publish_job.stage = "统一目录已原子发布到使用端".to_string();
            st.publish_job.detail = summary_detail.clone();
            st.publish_job.current = total;
            st.publish_job.total = total;
            st.publish_job.finished_at = Some(Utc::now().to_rfc3339());
            st.publish_job.last_error = String::new();
            st.publish_job.last_version_label = version_label.clone();
            st.publish_job.warnings = warnings.clone();
            Ok(st.published.clone())
        })?;
        Ok(committed)
    }

    pub async fn search_published(&self, q: &SkillQuery) -> Result<SearchResponse> {
        let st = self.inner.store.read()?;
        let cfg = self.get_config()?;
        let scope = q.scope.as_deref().unwrap_or("published");
        if scope == "candidate" {
            let start = std::time::Instant::now();
            let limit = q.limit.unwrap_or(200).clamp(1, 1000);
            let cands = candidate_skills(&st);
            let items = filter_local_skills(
                &cands,
                q.q.as_deref().unwrap_or(""),
                q.repo_id.as_deref(),
                q.group.as_deref(),
                q.sort.as_deref().unwrap_or("updated"),
                limit,
            );
            let total = filter_local_skills(
                &cands,
                q.q.as_deref().unwrap_or(""),
                q.repo_id.as_deref(),
                q.group.as_deref(),
                q.sort.as_deref().unwrap_or("updated"),
                1_000_000,
            )
            .len() as u64;
            return Ok(SearchResponse {
                items,
                total,
                took_ms: start.elapsed().as_secs_f64() * 1000.0,
                engine: "candidate-local".to_string(),
                degraded: false,
                warning: String::new(),
                hybrid: false,
            });
        }
        Ok(search_published(
            &st.published,
            &cfg,
            q.q.as_deref().unwrap_or(""),
            q.repo_id.as_deref(),
            q.group.as_deref(),
            q.sort.as_deref().unwrap_or("updated"),
            q.limit.unwrap_or(120),
            &self.inner.http,
        )
        .await)
    }

    pub fn find_skill_any(
        &self,
        key: &str,
        published_only: bool,
    ) -> Result<(Skill, bool, HashMap<String, RepoInfo>)> {
        let st = self.inner.store.read()?;
        let mut pub_by_uid: Vec<&Skill> = st
            .published
            .skills
            .iter()
            .filter(|s| s.uid == key)
            .collect();
        let mut pub_by_id: Vec<&Skill> =
            st.published.skills.iter().filter(|s| s.id == key).collect();
        if pub_by_uid.len() == 1 {
            return Ok((
                pub_by_uid.remove(0).clone(),
                true,
                st.published.repos_info.clone(),
            ));
        }
        if pub_by_id.len() == 1 {
            return Ok((
                pub_by_id.remove(0).clone(),
                true,
                st.published.repos_info.clone(),
            ));
        }
        if pub_by_id.len() > 1 {
            let keys: Vec<String> = pub_by_id.iter().map(|s| s.uid.clone()).collect();
            return Err(CoreError::conflict(
                "ambiguous_skill_id",
                format!(
                    "ID \"{}\" 对应多个已发布 Skill，请改用 UID：{}",
                    key,
                    keys.join(", ")
                ),
            ));
        }
        if published_only {
            return Err(CoreError::not_found(format!(
                "统一目录中未找到已发布的 Skill \"{}\"（可用 skills list 查看已发布内容，skills search 搜索）。",
                key
            )));
        }
        let cand_by_uid: Vec<&Skill> = st.skills.iter().filter(|s| s.uid == key).collect();
        if cand_by_uid.len() == 1 {
            return Ok((
                cand_by_uid[0].clone(),
                false,
                st.published.repos_info.clone(),
            ));
        }
        let cand_by_id: Vec<&Skill> = st.skills.iter().filter(|s| s.id == key).collect();
        if cand_by_id.len() == 1 {
            return Ok((
                cand_by_id[0].clone(),
                false,
                st.published.repos_info.clone(),
            ));
        }
        if cand_by_id.len() > 1 {
            let keys: Vec<String> = cand_by_id.iter().map(|s| s.uid.clone()).collect();
            return Err(CoreError::conflict(
                "ambiguous_skill_id",
                format!(
                    "候选索引中 ID \"{}\" 不唯一，请使用 UID：{}",
                    key,
                    keys.join(", ")
                ),
            ));
        }
        Err(CoreError::not_found(format!(
            "未找到 ID 为 \"{}\" 的 Skill",
            key
        )))
    }

    fn repo_info_for(
        &self,
        repo_id: &str,
        pub_map: &HashMap<String, RepoInfo>,
        published: bool,
    ) -> RepoInfo {
        if published {
            if let Some(info) = pub_map.get(repo_id) {
                return info.clone();
            }
        }
        if let Ok(st) = self.inner.store.read() {
            if let Some(r) = st.repos.iter().find(|r| r.id == repo_id) {
                return RepoInfo {
                    name: r.name.clone(),
                    short: repo_short_from_url(&r.url, &r.name),
                    url: r.url.clone(),
                    branch: r.branch.clone(),
                    commit: r.commit.clone(),
                };
            }
        }
        if let Some(info) = pub_map.get(repo_id) {
            return info.clone();
        }
        RepoInfo {
            name: repo_id.to_string(),
            short: repo_id.to_string(),
            url: "-".to_string(),
            branch: "-".to_string(),
            commit: "-".to_string(),
        }
    }

    pub async fn skill_detail(&self, key: &str) -> Result<SkillDetail> {
        let (skill, is_pub, pub_map) = self.find_skill_any(key, false)?;
        let cfg = self.get_config()?;
        let repo_info = self.repo_info_for(&skill.repo_id, &pub_map, is_pub);
        let mut content_source = String::new();
        let mut content_opt: Option<String> = None;
        let mut storage_err: Option<String> = None;

        if is_pub && !skill.storage_entry.is_empty() {
            // Use saved storage config when backend matches published storage backend.
            match read_published_file(&cfg.storage, &skill, "SKILL.md", &self.inner.http).await {
                Ok(bytes) => {
                    content_opt = Some(String::from_utf8_lossy(&bytes).to_string());
                    content_source = match cfg.storage.backend.as_str() {
                        "minio" => format!(
                            "MinIO bucket={} · {}",
                            cfg.storage.minio.bucket, skill.storage_entry
                        ),
                        _ => format!("Local 对象存储 · {}", skill.storage_entry),
                    };
                }
                Err(e) => storage_err = Some(e.message),
            }
        }

        if content_opt.is_none() {
            let local_path = PathBuf::from(&skill.source_dir).join("SKILL.md");
            if local_path.exists() && path_within(&self.inner.paths.repos_dir(), &local_path) {
                match std::fs::read_to_string(&local_path) {
                    Ok(s) => {
                        content_opt = Some(s);
                        content_source = if storage_err.is_some() {
                            format!(
                                "本地仓库缓存（对象存储读取回退：{}）",
                                storage_err.clone().unwrap_or_default()
                            )
                        } else {
                            "本地仓库缓存（尚未发布到对象存储）".to_string()
                        };
                    }
                    Err(e) => {
                        return Err(CoreError::storage(format!("读取本地 SKILL.md 失败：{}", e)));
                    }
                }
            }
        }

        let content = content_opt.ok_or_else(|| {
            CoreError::storage(format!(
                "无法读取 Skill {} 的 SKILL.md（对象存储错误：{}，本地缓存亦不存在）",
                skill.id,
                storage_err.unwrap_or_else(|| "未尝试".to_string())
            ))
        })?;
        let (fm, _) = crate::git_ops::frontmatter_parts(&content);
        Ok(SkillDetail {
            skill,
            repo_info,
            content,
            frontmatter_raw: fm,
            content_source,
            published: is_pub,
        })
    }

    pub async fn invoke(&self, key: &str, format: &str) -> Result<(String, Value)> {
        let (skill, _, pub_map) = self.find_skill_any(key, true)?;
        let repo_info = self.repo_info_for(&skill.repo_id, &pub_map, true);
        match format {
            "id" => {
                let s = Value::String(skill.id.clone());
                Ok((skill.id.clone(), s))
            }
            "slash" => {
                let slash = format!("/{}", skill.id);
                Ok((slash.clone(), Value::String(slash)))
            }
            _ => {
                let st = self.inner.store.read()?;
                let ver: Value = if skill.version.is_empty() {
                    Value::Null
                } else {
                    Value::String(skill.version.clone())
                };
                let obj = json!({
                    "skill_id": skill.id,
                    "uid": skill.uid,
                    "version": ver,
                    "invoke": format!("/{}", skill.id),
                    "source": {
                        "repo": repo_info.short,
                        "repo_name": repo_info.name,
                        "commit": repo_info.commit,
                        "entry": skill.path,
                    },
                    "catalog_version": st.published.version_label,
                    "storage_backend": st.published.storage_backend,
                });
                Ok((serde_json::to_string_pretty(&obj)?, obj))
            }
        }
    }

    pub async fn test_minio(&self, cfg: &MinioConfig) -> Result<TestResponse> {
        validate_minio_only(cfg).map_err(CoreError::field_errors)?;
        Ok(test_storage_minio(cfg, &self.inner.http).await)
    }

    pub async fn test_storage_cfg(&self, cfg: &StorageConfig) -> Result<TestResponse> {
        if cfg.backend == "minio" {
            validate_minio_only(&cfg.minio).map_err(CoreError::field_errors)?;
        } else if cfg.backend == "local" {
            if let Some(m) = path_rule_error(&cfg.local.path) {
                return Err(CoreError::validation(m));
            }
        }
        Ok(test_storage(cfg, &self.inner.http).await)
    }

    pub async fn test_meili_cfg(&self, cfg: &MeiliConfig) -> Result<TestResponse> {
        validate_meili_only(cfg).map_err(CoreError::field_errors)?;
        Ok(test_meili(cfg, &self.inner.http).await)
    }

    pub async fn test_vector_cfg(&self, v: &VectorConfig) -> Result<TestResponse> {
        validate_vector_only(v).map_err(CoreError::field_errors)?;
        Ok(test_vector(v, &self.inner.http).await)
    }

    pub async fn rebuild_local_index(&self) -> Result<Value> {
        let cfg = self.get_config()?;
        let dir = cfg.metadata.local.dir.trim().to_string();
        if let Some(m) = path_rule_error(&dir) {
            return Err(CoreError::validation(m));
        }
        let st = self.inner.store.read()?;
        let cands = candidate_skills(&st);
        let path = write_local_candidates(&cfg.metadata, &cands, &st.repos).await?;
        let now_str = local_now_string();
        let mut new_cfg = cfg.clone();
        new_cfg.metadata.local.last_rebuilt = now_str.clone();
        save_config(&self.inner.paths, &new_cfg)?;
        Ok(json!({
            "ok": true,
            "count": cands.len(),
            "path": path,
            "lastRebuilt": now_str,
        }))
    }

    pub async fn export_local_json(&self) -> Result<String> {
        let cfg = self.get_config()?;
        let st = self.inner.store.read()?;
        let cands = candidate_skills(&st);
        Ok(export_candidates_json(&cfg.metadata, &cands, &st.repos))
    }

    pub fn set_config_value(&self, key: &str, value: &str) -> Result<Config> {
        let mut cfg = self.get_config()?;
        crate::config::set_config_value(&mut cfg, key, value)?;
        // Validate field-level syntax while allowing incremental setup of credentials.
        let mut field_errs: Vec<FieldError> = Vec::new();
        if key == "storage.backend" || key == "storage" {
            if cfg.storage.backend != "minio" && cfg.storage.backend != "local" {
                field_errs.push(FieldError {
                    field: "storage.backend".into(),
                    message: "只能取 minio 或 local".into(),
                });
            }
        }
        if key == "metadata.backend" || key == "metadata" {
            if cfg.metadata.backend != "meilisearch" && cfg.metadata.backend != "localjson" {
                field_errs.push(FieldError {
                    field: "metadata.backend".into(),
                    message: "只能取 meilisearch 或 localjson".into(),
                });
            }
        }
        if !field_errs.is_empty() {
            return Err(CoreError::field_errors(field_errs));
        }
        save_config(&self.inner.paths, &cfg)?;
        if key.starts_with("storage") || key.starts_with("metadata") {
            let _ = self.inner.store.update(|st| {
                st.publish_dirty = true;
                Ok(())
            });
        }
        Ok(cfg)
    }

    pub async fn doctor(&self) -> Vec<DoctorCheck> {
        let mut out = Vec::new();

        // 1. Home directory
        {
            let t = std::time::Instant::now();
            let home = self.inner.paths.home.clone();
            let probe = home.join(format!(".doctor-probe-{}.tmp", Uuid::new_v4().simple()));
            let ok = std::fs::write(&probe, b"ok").is_ok()
                && std::fs::read(&probe).map(|b| b == b"ok").unwrap_or(false);
            let _ = std::fs::remove_file(&probe);
            out.push(DoctorCheck {
                name: "SkillDeck Home".to_string(),
                ok,
                detail: if ok {
                    format!("可读写 · {}", home.display())
                } else {
                    format!("不可写 · {}", home.display())
                },
                latency_ms: t.elapsed().as_millis(),
            });
        }

        // 2. Git CLI
        {
            let t = std::time::Instant::now();
            match git_version().await {
                Ok(v) => out.push(DoctorCheck {
                    name: "Git CLI".to_string(),
                    ok: true,
                    detail: v,
                    latency_ms: t.elapsed().as_millis(),
                }),
                Err(e) => out.push(DoctorCheck {
                    name: "Git CLI".to_string(),
                    ok: false,
                    detail: e.message,
                    latency_ms: t.elapsed().as_millis(),
                }),
            }
        }

        // 3. Storage
        {
            let cfg = self.get_config();
            match cfg {
                Ok(c) => {
                    let name = format!("Storage ({})", backend_label(&c.storage.backend));
                    let r = test_storage(&c.storage, &self.inner.http).await;
                    out.push(DoctorCheck {
                        name,
                        ok: r.ok,
                        detail: format!("{} — {}", r.message, r.detail),
                        latency_ms: r.latency_ms as u128,
                    });
                }
                Err(e) => out.push(DoctorCheck {
                    name: "Storage".to_string(),
                    ok: false,
                    detail: e.message,
                    latency_ms: 0,
                }),
            }
        }

        // 4. Metadata
        match self.get_config() {
            Ok(c) if c.metadata.backend == "meilisearch" => {
                let r = test_meili(&c.metadata.meilisearch, &self.inner.http).await;
                out.push(DoctorCheck {
                    name: format!("Metadata ({})", backend_label("meilisearch")),
                    ok: r.ok,
                    detail: format!("{} — {}", r.message, r.detail),
                    latency_ms: r.latency_ms as u128,
                });
            }
            Ok(c) => {
                let t = std::time::Instant::now();
                let dir = PathBuf::from(c.metadata.local.dir.trim());
                let ok_dir = std::fs::create_dir_all(&dir).is_ok();
                let meta_file = dir.join("skills.meta.json");
                let meta_note = if meta_file.exists() {
                    match std::fs::read_to_string(&meta_file)
                        .ok()
                        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                    {
                        Some(v) => format!(
                            "文件可读 · 已发布条目 {}",
                            v.get("count").and_then(|n| n.as_u64()).unwrap_or(0)
                        ),
                        None => "skills.meta.json 存在但 JSON 解析失败".to_string(),
                    }
                } else {
                    format!(
                        "目录可写 · 尚未生成 skills.meta.json（首次发布后生成）· {}",
                        dir.display()
                    )
                };
                out.push(DoctorCheck {
                    name: "Metadata (Local JSON)".to_string(),
                    ok: ok_dir
                        && (!meta_file.exists()
                            || !meta_note.starts_with("skills.meta.json 存在但")),
                    detail: meta_note,
                    latency_ms: t.elapsed().as_millis(),
                });
            }
            Err(e) => out.push(DoctorCheck {
                name: "Metadata".to_string(),
                ok: false,
                detail: e.message,
                latency_ms: 0,
            }),
        }

        out
    }
}

fn manifest_json(catalog: &PublishedCatalog) -> String {
    let mut v = serde_json::to_value(catalog).unwrap_or_else(|_| json!({}));
    if let Some(skills) = v.get_mut("skills").and_then(|s| s.as_array_mut()) {
        for s in skills {
            if let Some(obj) = s.as_object_mut() {
                obj.remove("sourceDir");
            }
        }
    }
    serde_json::to_string_pretty(&v).unwrap_or_else(|_| "{}".to_string())
}

async fn test_storage_minio(cfg: &MinioConfig, http: &reqwest::Client) -> TestResponse {
    let sc = StorageConfig {
        backend: "minio".to_string(),
        minio: cfg.clone(),
        local: LocalStorageConfig {
            path: String::new(),
        },
    };
    test_storage(&sc, http).await
}

fn spawn_background<F>(fut: F)
where
    F: std::future::Future<Output = ()> + Send + 'static,
{
    match tokio::runtime::Handle::try_current() {
        Ok(handle) => {
            handle.spawn(fut);
        }
        Err(_) => {
            tracing::warn!(
                "no Tokio runtime context on current thread; skipped spawning background task"
            );
        }
    }
}

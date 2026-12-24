use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs::OpenOptions;
use std::path::Path;

use chrono::{Local, Utc};

use crate::config::write_atomic;
use crate::error::{CoreError, Result};
use crate::model::*;
use crate::paths::Paths;

pub struct FileLockGuard {
    file: std::fs::File,
}

impl Drop for FileLockGuard {
    fn drop(&mut self) {
        use fs2::FileExt;
        let _ = self.file.unlock();
    }
}

fn lock_exclusive(path: &Path) -> Result<FileLockGuard> {
    use fs2::FileExt;
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(path)?;
    file.lock_exclusive().map_err(|e| {
        CoreError::new(
            500,
            "state_lock_error",
            format!("无法获取状态文件锁：{}", e),
        )
    })?;
    Ok(FileLockGuard { file })
}

#[derive(Clone)]
pub struct StateStore {
    paths: Paths,
}

impl StateStore {
    pub fn init(paths: Paths, config: &Config, seed_default_repo: bool) -> Result<Self> {
        let store = Self { paths };
        let guard = lock_exclusive(&store.paths.lock_file())?;
        if !store.paths.state_file().exists() {
            let st = PersistedState::fresh(config, seed_default_repo);
            write_atomic(
                &store.paths.state_file(),
                serde_json::to_vec_pretty(&st)?.as_slice(),
            )?;
        }
        drop(guard);
        store.recover_interrupted()?;
        Ok(store)
    }

    pub fn recover_interrupted(&self) -> Result<()> {
        self.update(|st| {
            for r in &mut st.repos {
                if r.status == "syncing" {
                    r.status = "failed".to_string();
                    r.error = "上次同步在进程退出时中断，请点击「重试」重新同步。".to_string();
                }
            }
            if st.publish_job.running {
                st.publish_job.running = false;
                st.publish_job.stage = "上次发布已中断".to_string();
                st.publish_job.last_error =
                    "服务进程上次退出时发布尚未完成，使用端仍保持旧目录，请重新发布。".to_string();
                st.publish_job.finished_at = Some(Utc::now().to_rfc3339());
                st.publish_dirty = true;
            }
            Ok(())
        })
    }

    pub fn read(&self) -> Result<PersistedState> {
        let _guard = lock_exclusive(&self.paths.lock_file())?;
        self.read_unlocked()
    }

    fn read_unlocked(&self) -> Result<PersistedState> {
        let path = self.paths.state_file();
        if !path.exists() {
            return Err(CoreError::new(500, "state_missing", "state.json 不存在"));
        }
        let bytes = std::fs::read(&path)?;
        let st: PersistedState = serde_json::from_slice(&bytes).map_err(|e| {
            CoreError::new(
                500,
                "state_corrupt",
                format!("state.json 解析失败（{}）：{}", path.display(), e),
            )
        })?;
        Ok(st)
    }

    pub fn update<T, F>(&self, f: F) -> Result<T>
    where
        F: FnOnce(&mut PersistedState) -> Result<T>,
    {
        let _guard = lock_exclusive(&self.paths.lock_file())?;
        let mut st = self.read_unlocked()?;
        let out = f(&mut st)?;
        write_atomic(
            &self.paths.state_file(),
            serde_json::to_vec_pretty(&st)?.as_slice(),
        )?;
        Ok(out)
    }

    pub fn save(&self, st: &PersistedState) -> Result<()> {
        let _guard = lock_exclusive(&self.paths.lock_file())?;
        write_atomic(
            &self.paths.state_file(),
            serde_json::to_vec_pretty(st)?.as_slice(),
        )
    }
}

pub fn local_now_string() -> String {
    Local::now().format("%Y-%m-%d %H:%M").to_string()
}

pub fn candidate_skills(st: &PersistedState) -> Vec<Skill> {
    let ok_repos: HashSet<&str> = st
        .repos
        .iter()
        .filter(|r| r.enabled && r.status == "synced")
        .map(|r| r.id.as_str())
        .collect();
    let mut out: Vec<Skill> = st
        .skills
        .iter()
        .filter(|s| ok_repos.contains(s.repo_id.as_str()))
        .cloned()
        .collect();
    sort_skills(&mut out, "updated");
    out
}

pub fn sort_skills(list: &mut [Skill], sort: &str) {
    match sort {
        "name" => list.sort_by(|a, b| {
            a.id.to_lowercase()
                .cmp(&b.id.to_lowercase())
                .then(a.uid.cmp(&b.uid))
        }),
        "version" => list.sort_by(|a, b| natural_cmp(&b.version, &a.version).then(a.id.cmp(&b.id))),
        _ => list.sort_by(|a, b| b.updated.cmp(&a.updated).then(a.id.cmp(&b.id))),
    }
}

fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let re = regex::Regex::new(r"(\d+|\D+)").unwrap();
    let ta: Vec<&str> = re.find_iter(a).map(|m| m.as_str()).collect();
    let tb: Vec<&str> = re.find_iter(b).map(|m| m.as_str()).collect();
    for (x, y) in ta.iter().zip(tb.iter()) {
        let ord = match (x.parse::<u64>(), y.parse::<u64>()) {
            (Ok(nx), Ok(ny)) => nx.cmp(&ny),
            _ => x.cmp(y),
        };
        if ord != std::cmp::Ordering::Equal {
            return ord;
        }
    }
    a.cmp(b)
}

pub fn compute_publish_diff(st: &PersistedState) -> PublishDiff {
    let cands = candidate_skills(st);
    let cand_map: HashMap<&str, &Skill> = cands.iter().map(|s| (s.uid.as_str(), s)).collect();
    let pub_map: HashMap<&str, &Skill> = st
        .published
        .skills
        .iter()
        .map(|s| (s.uid.as_str(), s))
        .collect();

    let mut added_ids = Vec::new();
    let mut removed_ids = Vec::new();
    let mut changed = 0u64;

    for s in &cands {
        match pub_map.get(s.uid.as_str()) {
            None => added_ids.push(s.id.clone()),
            Some(p) => {
                if p.path != s.path
                    || p.version != s.version
                    || p.desc != s.desc
                    || p.tags != s.tags
                    || p.title != s.title
                {
                    changed += 1;
                }
            }
        }
    }
    for s in &st.published.skills {
        if !cand_map.contains_key(s.uid.as_str()) {
            removed_ids.push(s.id.clone());
        }
    }
    added_ids.sort();
    removed_ids.sort();

    PublishDiff {
        added: added_ids.len() as u64,
        removed: removed_ids.len() as u64,
        changed,
        candidate_count: cands.len() as u64,
        published_count: st.published.skills.len() as u64,
        added_ids: added_ids.into_iter().take(30).collect(),
        removed_ids: removed_ids.into_iter().take(30).collect(),
    }
}

pub fn has_pending_publish(st: &PersistedState, cfg: &Config) -> bool {
    let diff = compute_publish_diff(st);
    st.publish_dirty
        || diff.added > 0
        || diff.removed > 0
        || diff.changed > 0
        || (st.published.version_num == 0 && diff.candidate_count > 0)
        || (st.published.version_num > 0
            && st.published.config_fingerprint != cfg.backend_fingerprint())
}

pub fn backend_label(kind: &str) -> &'static str {
    match kind {
        "minio" => "MinIO",
        "local" => "Local 本地目录",
        "meilisearch" => "Meilisearch",
        "localjson" => "Local JSON",
        _ => "未知",
    }
}

pub fn publish_risks(st: &PersistedState, cfg: &Config) -> Vec<RiskItem> {
    let diff = compute_publish_diff(st);
    let mut risks = Vec::new();
    if diff.removed > 0 {
        risks.push(RiskItem {
            kind: "remove".to_string(),
            title: format!("将从使用端下线 {} 个 Skills", diff.removed),
            detail: format!(
                "{}{}",
                diff.removed_ids
                    .iter()
                    .take(6)
                    .cloned()
                    .collect::<Vec<_>>()
                    .join(", "),
                if diff.removed as usize > diff.removed_ids.iter().take(6).count() {
                    " 等"
                } else {
                    ""
                }
            ),
        });
    }
    if st.published.version_num > 0 && st.published.storage_backend != cfg.storage.backend {
        risks.push(RiskItem {
            kind: "storage_switch".to_string(),
            title: "存储后端切换".to_string(),
            detail: format!(
                "{} → {}（发布后使用端重连新存储，已确认对象数据就绪）",
                backend_label(&st.published.storage_backend),
                backend_label(&cfg.storage.backend)
            ),
        });
    }
    if st.published.version_num > 0 && st.published.meta_backend != cfg.metadata.backend {
        risks.push(RiskItem {
            kind: "metadata_switch".to_string(),
            title: "元数据引擎切换".to_string(),
            detail: format!(
                "{} → {}（检索查询入口将原子切换到新引擎）",
                backend_label(&st.published.meta_backend),
                backend_label(&cfg.metadata.backend)
            ),
        });
    }
    risks
}

pub fn prune_stale_skills(st: &mut PersistedState) {
    let live: HashSet<&str> = st.repos.iter().map(|r| r.id.as_str()).collect();
    st.skills.retain(|s| live.contains(s.repo_id.as_str()));
}

pub fn dedup_tags(tags: Vec<String>) -> Vec<String> {
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    for t in tags {
        let t = t.trim().to_string();
        if !t.is_empty() && seen.insert(t.to_lowercase()) {
            out.push(t);
        }
    }
    out
}

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::paths::Paths;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub theme: String,
    pub auto_sync_on_launch: bool,
    pub storage: StorageConfig,
    pub metadata: MetadataConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StorageConfig {
    pub backend: String,
    pub minio: MinioConfig,
    pub local: LocalStorageConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MinioConfig {
    pub endpoint: String,
    pub bucket: String,
    pub access_key: String,
    pub secret_key: String,
    #[serde(rename = "useSSL", alias = "useSsl")]
    pub use_ssl: bool,
    pub path_style: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LocalStorageConfig {
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MetadataConfig {
    pub backend: String,
    pub meilisearch: MeiliConfig,
    pub local: LocalMetaConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeiliConfig {
    pub host: String,
    #[serde(default)]
    pub api_key: String,
    pub index: String,
    pub vector: VectorConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VectorConfig {
    pub enabled: bool,
    pub provider: String,
    pub endpoint: String,
    pub model: String,
    #[serde(default)]
    pub api_key: String,
    pub dimensions: u32,
    pub semantic_ratio: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LocalMetaConfig {
    pub dir: String,
    pub last_rebuilt: String,
}

impl Config {
    pub fn defaults_for_paths(paths: &Paths) -> Self {
        let env_or = |keys: &[&str], default: &str| -> String {
            for k in keys {
                if let Ok(v) = std::env::var(k) {
                    if !v.trim().is_empty() {
                        return v;
                    }
                }
            }
            default.to_string()
        };
        Self {
            theme: "dark".to_string(),
            auto_sync_on_launch: true,
            storage: StorageConfig {
                backend: env_or(&["SKILLDECK_STORAGE_BACKEND"], "local"),
                minio: MinioConfig {
                    endpoint: env_or(&["MINIO_ENDPOINT"], "http://127.0.0.1:9000"),
                    bucket: env_or(
                        &["MINIO_BUCKET", "SKILLDECK_MINIO_BUCKET"],
                        "skilldeck-assets",
                    ),
                    access_key: env_or(&["MINIO_ACCESS_KEY", "AWS_ACCESS_KEY_ID"], ""),
                    secret_key: env_or(&["MINIO_SECRET_KEY", "AWS_SECRET_ACCESS_KEY"], ""),
                    use_ssl: false,
                    path_style: true,
                },
                local: LocalStorageConfig {
                    path: paths.default_objects_dir().to_string_lossy().to_string(),
                },
            },
            metadata: MetadataConfig {
                backend: env_or(&["SKILLDECK_METADATA_BACKEND"], "localjson"),
                meilisearch: MeiliConfig {
                    host: env_or(&["MEILI_HOST", "MEILISEARCH_HOST"], "http://127.0.0.1:7700"),
                    api_key: env_or(&["MEILI_MASTER_KEY", "MEILI_API_KEY"], ""),
                    index: env_or(&["MEILI_INDEX"], "skills_index"),
                    vector: VectorConfig {
                        enabled: true,
                        provider: "ollama".to_string(),
                        endpoint: "http://127.0.0.1:11434".to_string(),
                        model: "bge-m3".to_string(),
                        api_key: String::new(),
                        dimensions: 1024,
                        semantic_ratio: 0.5,
                    },
                },
                local: LocalMetaConfig {
                    dir: paths.default_metadata_dir().to_string_lossy().to_string(),
                    last_rebuilt: String::new(),
                },
            },
        }
    }

    /// Fingerprint of backend settings that affect the published consumer catalog.
    pub fn backend_fingerprint(&self) -> String {
        let v = serde_json::json!({
            "storage": self.storage,
            "metadata": self.metadata,
        });
        sha256_hex(v.to_string().as_bytes())[..16].to_string()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Repo {
    pub id: String,
    pub name: String,
    pub url: String,
    pub branch: String,
    pub enabled: bool,
    pub status: String,
    pub commit: String,
    pub last_sync: String,
    #[serde(default)]
    pub last_sync_at: Option<String>,
    pub auto_sync: bool,
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Skill {
    pub uid: String,
    pub id: String,
    pub title: String,
    pub version: String,
    pub repo_id: String,
    pub group: String,
    pub tags: Vec<String>,
    pub path: String,
    pub updated: String,
    pub desc: String,
    pub storage_entry: String,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default)]
    pub source_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    pub name: String,
    pub short: String,
    pub url: String,
    pub branch: String,
    pub commit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedCatalog {
    pub version_label: String,
    pub version_num: u64,
    pub commit: String,
    pub published_at: String,
    pub storage_backend: String,
    pub meta_backend: String,
    pub storage_prefix: String,
    pub meta_index_uid: String,
    pub config_fingerprint: String,
    pub repos_info: HashMap<String, RepoInfo>,
    pub skills: Vec<Skill>,
}

impl Default for PublishedCatalog {
    fn default() -> Self {
        Self {
            version_label: "尚未发布".to_string(),
            version_num: 0,
            commit: "-".to_string(),
            published_at: "-".to_string(),
            storage_backend: "local".to_string(),
            meta_backend: "localjson".to_string(),
            storage_prefix: String::new(),
            meta_index_uid: String::new(),
            config_fingerprint: String::new(),
            repos_info: HashMap::new(),
            skills: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishJob {
    pub running: bool,
    pub stage: String,
    pub detail: String,
    pub current: u64,
    pub total: u64,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub last_error: String,
    pub last_version_label: String,
    pub warnings: Vec<String>,
}

impl Default for PublishJob {
    fn default() -> Self {
        Self {
            running: false,
            stage: "空闲".to_string(),
            detail: String::new(),
            current: 0,
            total: 0,
            started_at: None,
            finished_at: None,
            last_error: String::new(),
            last_version_label: String::new(),
            warnings: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedState {
    pub repos: Vec<Repo>,
    pub skills: Vec<Skill>,
    pub published: PublishedCatalog,
    pub publish_dirty: bool,
    pub publish_job: PublishJob,
}

impl PersistedState {
    pub fn fresh(config: &Config, seed_default_repo: bool) -> Self {
        let repos = if seed_default_repo {
            vec![Repo {
                id: "repo-anthropic-official".to_string(),
                name: "Anthropic 官方 Skills".to_string(),
                url: "https://github.com/anthropics/skills.git".to_string(),
                branch: "main".to_string(),
                enabled: true,
                status: "idle".to_string(),
                commit: String::new(),
                last_sync: "尚未同步".to_string(),
                last_sync_at: None,
                auto_sync: true,
                error: String::new(),
            }]
        } else {
            Vec::new()
        };
        let mut published = PublishedCatalog::default();
        published.storage_backend = config.storage.backend.clone();
        published.meta_backend = config.metadata.backend.clone();
        Self {
            repos,
            skills: Vec::new(),
            published,
            publish_dirty: false,
            publish_job: PublishJob::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PublishDiff {
    pub added: u64,
    pub removed: u64,
    pub changed: u64,
    pub candidate_count: u64,
    pub published_count: u64,
    pub added_ids: Vec<String>,
    pub removed_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskItem {
    pub kind: String,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StateStats {
    pub repo_count: usize,
    pub enabled_count: usize,
    pub candidate_count: usize,
    pub published_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StateSnapshot {
    pub version: String,
    pub mode: String,
    pub home: String,
    pub config_path: String,
    pub repos: Vec<Repo>,
    pub skills: Vec<Skill>,
    pub published: PublishedCatalog,
    pub publish_dirty: bool,
    pub publish_diff: PublishDiff,
    pub publish_job: PublishJob,
    pub config_fingerprint: String,
    pub stats: StateStats,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub items: Vec<Skill>,
    pub total: u64,
    pub took_ms: f64,
    pub engine: String,
    pub degraded: bool,
    pub warning: String,
    pub hybrid: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestResponse {
    pub ok: bool,
    pub message: String,
    pub detail: String,
    pub latency_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dimensions: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expected_dimensions: Option<u32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub checks: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddRepoRequest {
    pub url: String,
    pub branch: String,
    #[serde(default)]
    pub alias: String,
    #[serde(default = "default_true")]
    pub auto_sync: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateRepoRequest {
    pub enabled: Option<bool>,
    pub auto_sync: Option<bool>,
    pub branch: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PublishRequest {
    #[serde(default)]
    pub confirm_risks: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillQuery {
    pub scope: Option<String>,
    pub q: Option<String>,
    #[serde(default, rename = "repoId")]
    pub repo_id: Option<String>,
    pub group: Option<String>,
    pub sort: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillDetail {
    pub skill: Skill,
    pub repo_info: RepoInfo,
    pub content: String,
    pub frontmatter_raw: String,
    pub content_source: String,
    pub published: bool,
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

pub fn slugify(raw: &str) -> String {
    let mut out = String::new();
    let mut last_dash = false;
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
            last_dash = false;
        } else if ch.is_whitespace() || ch == '.' || ch == '/' || ch == ':' {
            if !last_dash && !out.is_empty() {
                out.push('-');
                last_dash = true;
            }
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    while out.starts_with('-') {
        out.remove(0);
    }
    if out.is_empty() {
        out = "skill".to_string();
    }
    if out.len() > 80 {
        out.truncate(80);
        while out.ends_with('-') {
            out.pop();
        }
    }
    out
}

pub fn redact_url_credentials(input: &str) -> String {
    let re = regex::Regex::new(r"(https?://)([^/@\s]+):([^/@\s]+)@").unwrap();
    re.replace_all(input, "${1}***:***@").to_string()
}

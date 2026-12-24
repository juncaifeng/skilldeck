use regex::Regex;
use url::Url;

use crate::error::{CoreError, FieldError, Result};
use crate::model::*;
use crate::paths::{path_is_absolute_any_platform, Paths};
use std::sync::OnceLock;

fn url_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"^https?://[A-Za-z0-9.-]+(:[0-9]+)?(/.*)?$").unwrap())
}

fn git_http_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"^https?://[A-Za-z0-9.-]+(:[0-9]+)?/.+").unwrap())
}

fn bucket_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"^[a-z0-9][a-z0-9.-]{2,62}$").unwrap())
}

fn index_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"^[a-zA-Z0-9_-]+$").unwrap())
}

pub fn http_url_error(v: &str) -> Option<String> {
    let s = v.trim();
    if s.is_empty() {
        return Some("此项为必填项，不能为空。".to_string());
    }
    if !url_re().is_match(s) {
        return Some("地址格式不正确，请以 http:// 或 https:// 开头并包含有效主机名。".to_string());
    }
    match Url::parse(s) {
        Ok(u) if u.host_str().is_some() => None,
        _ => Some("地址格式不正确，请检查主机名与端口。".to_string()),
    }
}

pub fn validate_git_url(value: &str) -> std::result::Result<(), String> {
    let v = value.trim();
    if v.is_empty() {
        return Err("请输入 Git 仓库地址，不能为空。".to_string());
    }
    if v.starts_with('-') || v.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("地址不能为空格开头、以 - 开头或包含空白字符。".to_string());
    }
    if git_http_re().is_match(v) || v.starts_with("ssh://") {
        let u = Url::parse(v).map_err(|_| "Git URL 解析失败。".to_string())?;
        if u.host_str().is_none() || u.path().trim_matches('/').is_empty() {
            return Err("Git URL 必须包含主机名与仓库路径。".to_string());
        }
        return Ok(());
    }
    let ssh_re = Regex::new(r"^git@[A-Za-z0-9.-]+:[^\s:/]+/.+$").unwrap();
    if ssh_re.is_match(v) {
        return Ok(());
    }
    if let Some(rest) = v.strip_prefix("file://") {
        if rest.trim_matches('/').is_empty() {
            return Err("file:// 地址必须包含目录路径。".to_string());
        }
        return Ok(());
    }
    Err("格式不正确：请使用 https://、ssh://、git@host:org/repo.git 或 file:// 地址。".to_string())
}

pub fn validate_branch(value: &str) -> std::result::Result<(), String> {
    let v = value.trim();
    if v.is_empty() {
        return Err("分支名不能为空，默认填写 main。".to_string());
    }
    if v.starts_with('-') {
        return Err("分支名不能以 - 开头。".to_string());
    }
    if v.chars().any(|c| {
        c.is_whitespace() || matches!(c, '~' | '^' | ':' | '?' | '*' | '[' | '\\' | '\0' | '\x07')
    }) || v.contains("..")
        || v.contains("@{")
        || v.starts_with('/')
        || v.ends_with('/')
        || v.starts_with('.')
        || v.ends_with('.')
        || v.ends_with(".lock")
    {
        return Err("分支名包含非法字符（空格、~、^、:、.. 等）。".to_string());
    }
    Ok(())
}

pub fn normalize_repo_url(u: &str) -> String {
    u.trim()
        .to_lowercase()
        .trim_end_matches('/')
        .trim_end_matches(".git")
        .to_string()
}

pub fn repo_short_from_url(url: &str, fallback: &str) -> String {
    let cleaned = url.trim().trim_end_matches('/').trim_end_matches(".git");
    let parts: Vec<&str> = cleaned
        .rsplit(['/', ':'])
        .filter(|s| !s.is_empty())
        .take(2)
        .collect();
    if parts.len() == 2 {
        format!("{}/{}", parts[1], parts[0])
    } else if !cleaned.is_empty() {
        cleaned
            .rsplit(['/', ':'])
            .next()
            .unwrap_or(fallback)
            .to_string()
    } else {
        fallback.to_string()
    }
}

pub fn repo_alias_from_url(url: &str) -> String {
    let cleaned = url.trim().trim_end_matches('/').trim_end_matches(".git");
    let last = cleaned
        .rsplit(['/', ':'])
        .next()
        .unwrap_or("custom")
        .to_string();
    let pretty = last.replace(['-', '_'], " ");
    let mut chars = pretty.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => "自定义仓库".to_string(),
    }
}

pub fn bucket_name_error(v: &str) -> Option<String> {
    let s = v.trim();
    if !bucket_re().is_match(s) || s.contains("..") || s.contains(".-") || s.contains("-.") {
        return Some(
            "桶名需为 3–63 位小写字母、数字、点或连字符，且以字母或数字开头。".to_string(),
        );
    }
    None
}

pub fn path_rule_error(v: &str) -> Option<String> {
    if !path_is_absolute_any_platform(v.trim()) {
        return Some(
            "请输入绝对路径，例如 D:\\SkillDeck\\data、/var/lib/skilldeck 或 /data/objects。"
                .to_string(),
        );
    }
    None
}

fn index_rule(v: &str) -> Option<String> {
    if !index_re().is_match(v.trim()) {
        Some("索引名称只能包含字母、数字、下划线（_）或连字符（-）。".to_string())
    } else {
        None
    }
}

pub fn validate_config(cfg: &Config) -> std::result::Result<(), Vec<FieldError>> {
    let mut errs = Vec::new();
    let mut check = |field: &str, msg: Option<String>| {
        if let Some(m) = msg {
            errs.push(FieldError {
                field: field.to_string(),
                message: m,
            });
        }
    };

    if cfg.theme != "dark" && cfg.theme != "light" {
        check("theme", Some("主题只能是 dark 或 light。".to_string()));
    }
    match cfg.storage.backend.as_str() {
        "minio" => {
            check(
                "storage.minio.endpoint",
                http_url_error(&cfg.storage.minio.endpoint),
            );
            check(
                "storage.minio.bucket",
                bucket_name_error(&cfg.storage.minio.bucket),
            );
            if cfg.storage.minio.access_key.trim().is_empty() {
                check(
                    "storage.minio.accessKey",
                    Some("Access Key 不能为空。".to_string()),
                );
            }
            if cfg.storage.minio.secret_key.trim().is_empty() {
                check(
                    "storage.minio.secretKey",
                    Some("Secret Key 不能为空。".to_string()),
                );
            }
        }
        "local" => {
            check(
                "storage.local.path",
                path_rule_error(&cfg.storage.local.path),
            );
        }
        _ => check(
            "storage.backend",
            Some("存储后端只能是 minio 或 local。".to_string()),
        ),
    }

    match cfg.metadata.backend.as_str() {
        "meilisearch" => {
            check(
                "metadata.meilisearch.host",
                http_url_error(&cfg.metadata.meilisearch.host),
            );
            check(
                "metadata.meilisearch.index",
                index_rule(&cfg.metadata.meilisearch.index),
            );
            let v = &cfg.metadata.meilisearch.vector;
            if v.enabled {
                check(
                    "metadata.meilisearch.vector.endpoint",
                    http_url_error(&v.endpoint),
                );
                if v.model.trim().is_empty() {
                    check(
                        "metadata.meilisearch.vector.model",
                        Some("嵌入模型不能为空。".to_string()),
                    );
                }
                if !(64..=65536).contains(&v.dimensions) {
                    check(
                        "metadata.meilisearch.vector.dimensions",
                        Some(
                            "向量维度需为 64–65536 之间的整数（如 768、1024、1536）。".to_string(),
                        ),
                    );
                }
                if !matches!(v.provider.as_str(), "ollama" | "openai" | "rest") {
                    check(
                        "metadata.meilisearch.vector.provider",
                        Some("不支持的服务类型。".to_string()),
                    );
                }
                if !(0.0..=1.0).contains(&v.semantic_ratio) || !v.semantic_ratio.is_finite() {
                    check(
                        "metadata.meilisearch.vector.semanticRatio",
                        Some("semanticRatio 必须在 0 到 1 之间。".to_string()),
                    );
                }
            }
        }
        "localjson" => {
            check(
                "metadata.local.dir",
                path_rule_error(&cfg.metadata.local.dir),
            );
        }
        _ => check(
            "metadata.backend",
            Some("元数据后端只能是 meilisearch 或 localjson。".to_string()),
        ),
    }

    if errs.is_empty() {
        Ok(())
    } else {
        Err(errs)
    }
}

pub fn validate_minio_only(cfg: &MinioConfig) -> std::result::Result<(), Vec<FieldError>> {
    let mut errs = Vec::new();
    if let Some(m) = http_url_error(&cfg.endpoint) {
        errs.push(FieldError {
            field: "storage.minio.endpoint".into(),
            message: m,
        });
    }
    if let Some(m) = bucket_name_error(&cfg.bucket) {
        errs.push(FieldError {
            field: "storage.minio.bucket".into(),
            message: m,
        });
    }
    if cfg.access_key.trim().is_empty() {
        errs.push(FieldError {
            field: "storage.minio.accessKey".into(),
            message: "Access Key 不能为空。".into(),
        });
    }
    if cfg.secret_key.trim().is_empty() {
        errs.push(FieldError {
            field: "storage.minio.secretKey".into(),
            message: "Secret Key 不能为空。".into(),
        });
    }
    if errs.is_empty() {
        Ok(())
    } else {
        Err(errs)
    }
}

pub fn validate_meili_only(cfg: &MeiliConfig) -> std::result::Result<(), Vec<FieldError>> {
    let mut errs = Vec::new();
    if let Some(m) = http_url_error(&cfg.host) {
        errs.push(FieldError {
            field: "metadata.meilisearch.host".into(),
            message: m,
        });
    }
    if let Some(m) = index_rule(&cfg.index) {
        errs.push(FieldError {
            field: "metadata.meilisearch.index".into(),
            message: m,
        });
    }
    if errs.is_empty() {
        Ok(())
    } else {
        Err(errs)
    }
}

pub fn validate_vector_only(v: &VectorConfig) -> std::result::Result<(), Vec<FieldError>> {
    let mut errs = Vec::new();
    if let Some(m) = http_url_error(&v.endpoint) {
        errs.push(FieldError {
            field: "metadata.meilisearch.vector.endpoint".into(),
            message: m,
        });
    }
    if v.model.trim().is_empty() {
        errs.push(FieldError {
            field: "metadata.meilisearch.vector.model".into(),
            message: "嵌入模型不能为空。".into(),
        });
    }
    if !(64..=65536).contains(&v.dimensions) {
        errs.push(FieldError {
            field: "metadata.meilisearch.vector.dimensions".into(),
            message: "向量维度需为 64–65536 之间的整数。".into(),
        });
    }
    if errs.is_empty() {
        Ok(())
    } else {
        Err(errs)
    }
}

pub fn load_config(paths: &Paths) -> Result<Config> {
    let file = paths.config_file();
    if file.exists() {
        let text = std::fs::read_to_string(&file)?;
        let mut cfg: Config = toml::from_str(&text).map_err(|e| {
            CoreError::new(
                500,
                "config_invalid_toml",
                format!("配置文件 {} 格式错误：{}", file.display(), e),
            )
        })?;
        fill_config_defaults(&mut cfg, paths);
        return Ok(cfg);
    }
    let cfg = Config::defaults_for_paths(paths);
    save_config(paths, &cfg)?;
    Ok(cfg)
}

fn fill_config_defaults(cfg: &mut Config, paths: &Paths) {
    let d = Config::defaults_for_paths(paths);
    if cfg.storage.minio.endpoint.is_empty() {
        cfg.storage.minio.endpoint = d.storage.minio.endpoint.clone();
    }
    if cfg.storage.minio.bucket.is_empty() {
        cfg.storage.minio.bucket = d.storage.minio.bucket.clone();
    }
    if cfg.storage.local.path.is_empty() {
        cfg.storage.local.path = paths.default_objects_dir().to_string_lossy().to_string();
    }
    if cfg.metadata.meilisearch.host.is_empty() {
        cfg.metadata.meilisearch.host = d.metadata.meilisearch.host.clone();
    }
    if cfg.metadata.meilisearch.index.is_empty() {
        cfg.metadata.meilisearch.index = "skills_index".to_string();
    }
    if cfg.metadata.local.dir.is_empty() {
        cfg.metadata.local.dir = paths.default_metadata_dir().to_string_lossy().to_string();
    }
    if cfg.metadata.meilisearch.vector.endpoint.is_empty() {
        cfg.metadata.meilisearch.vector.endpoint = d.metadata.meilisearch.vector.endpoint;
        cfg.metadata.meilisearch.vector.model = d.metadata.meilisearch.vector.model;
        cfg.metadata.meilisearch.vector.dimensions = d.metadata.meilisearch.vector.dimensions;
    }
    if cfg.metadata.meilisearch.vector.dimensions == 0 {
        cfg.metadata.meilisearch.vector.dimensions = 1024;
    }
}

pub fn save_config(paths: &Paths, cfg: &Config) -> Result<()> {
    let text = toml::to_string_pretty(cfg)?;
    write_atomic(&paths.config_file(), text.as_bytes())
}

pub fn write_atomic(path: &std::path::Path, bytes: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default()
    ));
    {
        use std::io::Write;
        let mut f = std::fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all().ok();
    }
    if std::fs::rename(&tmp, path).is_err() {
        // Windows fallback when target cannot be replaced in one step
        let _ = std::fs::remove_file(path);
        std::fs::rename(&tmp, path)?;
    }
    Ok(())
}

pub fn set_config_value(cfg: &mut Config, key: &str, raw: &str) -> Result<()> {
    let v = raw.trim();
    match key {
        "theme" => cfg.theme = v.to_string(),
        "autoSyncOnLaunch" | "auto_sync_on_launch" => cfg.auto_sync_on_launch = parse_bool(v)?,
        "storage.backend" | "storage" => cfg.storage.backend = v.to_lowercase(),
        "storage.minio.endpoint" => cfg.storage.minio.endpoint = v.to_string(),
        "storage.minio.bucket" => cfg.storage.minio.bucket = v.to_string(),
        "storage.minio.accessKey" | "storage.minio.access_key" => {
            cfg.storage.minio.access_key = v.to_string()
        }
        "storage.minio.secretKey" | "storage.minio.secret_key" => {
            cfg.storage.minio.secret_key = v.to_string()
        }
        "storage.minio.useSSL" | "storage.minio.use_ssl" => {
            cfg.storage.minio.use_ssl = parse_bool(v)?
        }
        "storage.minio.pathStyle" | "storage.minio.path_style" => {
            cfg.storage.minio.path_style = parse_bool(v)?
        }
        "storage.local.path" => cfg.storage.local.path = v.to_string(),
        "metadata.backend" | "metadata" => cfg.metadata.backend = v.to_lowercase(),
        "metadata.meilisearch.host" => cfg.metadata.meilisearch.host = v.to_string(),
        "metadata.meilisearch.apiKey" | "metadata.meilisearch.api_key" => {
            cfg.metadata.meilisearch.api_key = v.to_string()
        }
        "metadata.meilisearch.index" => cfg.metadata.meilisearch.index = v.to_string(),
        "metadata.meilisearch.vector.enabled" => {
            cfg.metadata.meilisearch.vector.enabled = parse_bool(v)?
        }
        "metadata.meilisearch.vector.provider" => {
            cfg.metadata.meilisearch.vector.provider = v.to_lowercase()
        }
        "metadata.meilisearch.vector.endpoint" => {
            cfg.metadata.meilisearch.vector.endpoint = v.to_string()
        }
        "metadata.meilisearch.vector.model" => {
            cfg.metadata.meilisearch.vector.model = v.to_string()
        }
        "metadata.meilisearch.vector.apiKey" => {
            cfg.metadata.meilisearch.vector.api_key = v.to_string()
        }
        "metadata.meilisearch.vector.dimensions" => {
            cfg.metadata.meilisearch.vector.dimensions = v
                .parse::<u32>()
                .map_err(|_| CoreError::validation("dimensions 必须为整数"))?
        }
        "metadata.meilisearch.vector.semanticRatio" => {
            cfg.metadata.meilisearch.vector.semantic_ratio = v
                .parse::<f64>()
                .map_err(|_| CoreError::validation("semanticRatio 必须为 0–1 数字"))?
        }
        "metadata.local.dir" => cfg.metadata.local.dir = v.to_string(),
        _ => return Err(CoreError::validation(format!("不支持的配置键：{}", key))),
    }
    Ok(())
}

fn parse_bool(v: &str) -> Result<bool> {
    match v.to_lowercase().as_str() {
        "true" | "1" | "yes" | "on" => Ok(true),
        "false" | "0" | "no" | "off" => Ok(false),
        _ => Err(CoreError::validation(format!("布尔值无效：{}", v))),
    }
}

pub fn config_to_safe_toml(cfg: &Config, show_secrets: bool) -> String {
    let mut clone = cfg.clone();
    if !show_secrets {
        if !clone.storage.minio.secret_key.is_empty() {
            clone.storage.minio.secret_key = "********".to_string();
        }
        if !clone.metadata.meilisearch.api_key.is_empty() {
            clone.metadata.meilisearch.api_key = "********".to_string();
        }
        if !clone.metadata.meilisearch.vector.api_key.is_empty() {
            clone.metadata.meilisearch.vector.api_key = "********".to_string();
        }
    }
    toml::to_string_pretty(&clone).unwrap_or_else(|_| "# 序列化失败".to_string())
}

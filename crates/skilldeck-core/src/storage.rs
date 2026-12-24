use std::path::{Path, PathBuf};
use std::time::Instant;

use uuid::Uuid;
use walkdir::WalkDir;

use crate::config::write_atomic;
use crate::error::{CoreError, Result};
use crate::model::*;
use crate::paths::path_within;
use crate::s3::S3Client;

pub fn s3_client(cfg: &MinioConfig, http: &reqwest::Client) -> Result<S3Client> {
    S3Client::new(cfg, http.clone())
}

fn content_type_for(rel: &str) -> String {
    let base = mime_guess::from_path(rel)
        .first_or_octet_stream()
        .to_string();
    if base.starts_with("text/")
        || base == "application/json"
        || base == "application/yaml"
        || rel.ends_with(".md")
    {
        if base.starts_with("text/plain") {
            return "text/markdown; charset=utf-8".to_string();
        }
        if !base.contains("charset") {
            return format!("{}; charset=utf-8", base);
        }
    }
    base
}

pub async fn test_storage(cfg: &StorageConfig, http: &reqwest::Client) -> TestResponse {
    match cfg.backend.as_str() {
        "minio" => test_minio(&cfg.minio, http).await,
        "local" => test_local(&cfg.local.path),
        _ => TestResponse {
            ok: false,
            message: "不支持的存储后端".to_string(),
            detail: cfg.backend.clone(),
            latency_ms: 0,
            dimensions: None,
            expected_dimensions: None,
            checks: Vec::new(),
        },
    }
}

async fn test_minio(cfg: &MinioConfig, http: &reqwest::Client) -> TestResponse {
    let start = Instant::now();
    let s3 = match S3Client::new(cfg, http.clone()) {
        Ok(c) => c,
        Err(e) => {
            return fail_test(
                "Endpoint 无效",
                e.message,
                start.elapsed().as_millis() as u64,
            )
        }
    };
    let mut checks = Vec::new();
    let t0 = Instant::now();
    let head = match s3.head_bucket_status().await {
        Ok(s) => s,
        Err(e) => {
            return fail_test(
                "HeadBucket 请求失败",
                e.message,
                start.elapsed().as_millis() as u64,
            )
        }
    };
    let head_ms = t0.elapsed().as_millis();
    if head == 404 {
        checks.push(format!("HeadBucket 404（{} ms）", head_ms));
        let mut r = fail_test(
            &format!("Bucket {} 不存在", cfg.bucket),
            "HeadBucket 返回 404。请先在 MinIO 创建该桶，或在具备创建桶权限时点击「发布统一目录」自动创建。".to_string(),
            start.elapsed().as_millis() as u64,
        );
        r.checks = checks;
        return r;
    }
    if head != 200 {
        checks.push(format!("HeadBucket HTTP {}（{} ms）", head, head_ms));
        let mut r = fail_test(
            "HeadBucket 未通过",
            format!("MinIO 返回 HTTP {}。401/403 表示 Access Key 无效或无读取权限；也可能是 TLS / Endpoint 配置不匹配。", head),
            start.elapsed().as_millis() as u64,
        );
        r.checks = checks;
        return r;
    }
    checks.push(format!("HeadBucket 200（{} ms）", head_ms));

    let probe_key = format!(".skilldeck-probes/{}-probe.txt", Uuid::new_v4().simple());
    let payload = b"skilldeck read/write probe".to_vec();
    if let Err(e) = s3
        .put_object(&probe_key, payload.clone(), "text/plain")
        .await
    {
        let mut r = fail_test(
            "桶存在，但写入探针失败",
            e.message,
            start.elapsed().as_millis() as u64,
        );
        r.checks = checks;
        return r;
    }
    checks.push("PutObject 写入探针成功".to_string());

    match s3.get_object(&probe_key).await {
        Ok(bytes) if bytes == payload => {
            checks.push("GetObject 读回内容一致".to_string());
        }
        Ok(_) => {
            let _ = s3.delete_object(&probe_key).await;
            let mut r = fail_test(
                "读写探针校验不一致",
                "GetObject 返回字节与写入内容不同".to_string(),
                start.elapsed().as_millis() as u64,
            );
            r.checks = checks;
            return r;
        }
        Err(e) => {
            let _ = s3.delete_object(&probe_key).await;
            let mut r = fail_test(
                "桶可写，但读取探针失败",
                e.message,
                start.elapsed().as_millis() as u64,
            );
            r.checks = checks;
            return r;
        }
    }

    match s3.delete_object(&probe_key).await {
        Ok(_) => checks.push("DeleteObject 探针已清理".to_string()),
        Err(e) => checks.push(format!("警告：探针对象清理失败（{}）", e.message)),
    }

    let latency = start.elapsed().as_millis() as u64;
    TestResponse {
        ok: true,
        message: format!("连接成功 · Bucket {} 具备读写权限", cfg.bucket),
        detail: format!(
            "往返与读写总耗时 {} ms · {} · 寻址方式：{}",
            latency,
            if cfg.use_ssl {
                "TLS/HTTPS 传输"
            } else {
                "HTTP 传输"
            },
            if cfg.path_style {
                "Path-Style"
            } else {
                "Virtual-Hosted"
            }
        ),
        latency_ms: latency,
        dimensions: None,
        expected_dimensions: None,
        checks,
    }
}

fn test_local(dir: &str) -> TestResponse {
    let start = Instant::now();
    if let Some(msg) = crate::config::path_rule_error(dir) {
        return fail_test("目录路径无效", msg, 0);
    }
    let path = PathBuf::from(dir.trim());
    if let Err(e) = std::fs::create_dir_all(&path) {
        return fail_test(
            "目录不可创建",
            format!("{}：{}", path.display(), e),
            start.elapsed().as_millis() as u64,
        );
    }
    let probe = path.join(format!(".skilldeck-probe-{}.tmp", Uuid::new_v4().simple()));
    let mut checks = Vec::new();
    if let Err(e) = std::fs::write(&probe, b"skilldeck-probe") {
        return fail_test(
            "目录不可写",
            format!("{}：{}", path.display(), e),
            start.elapsed().as_millis() as u64,
        );
    }
    checks.push("写入临时探针成功".to_string());
    let ok_read = std::fs::read(&probe)
        .map(|b| b == b"skilldeck-probe")
        .unwrap_or(false);
    let _ = std::fs::remove_file(&probe);
    if !ok_read {
        return fail_test(
            "读取探针失败",
            "写入后读回内容不一致".to_string(),
            start.elapsed().as_millis() as u64,
        );
    }
    checks.push("读取并清理探针成功".to_string());
    let free_str = fs2::available_space(&path)
        .map(|b| format!("可用空间 {:.1} GB", b as f64 / 1024.0 / 1024.0 / 1024.0))
        .unwrap_or_else(|_| "可用空间未知".to_string());
    let latency = start.elapsed().as_millis() as u64;
    TestResponse {
        ok: true,
        message: format!("目录可读写 · {}", dir.trim()),
        detail: format!("检查耗时 {} ms · {}", latency, free_str),
        latency_ms: latency,
        dimensions: None,
        expected_dimensions: None,
        checks,
    }
}

fn fail_test(message: &str, detail: impl Into<String>, ms: u64) -> TestResponse {
    TestResponse {
        ok: false,
        message: message.to_string(),
        detail: detail.into(),
        latency_ms: ms,
        dimensions: None,
        expected_dimensions: None,
        checks: Vec::new(),
    }
}

pub async fn prepare_storage(storage: &StorageConfig, http: &reqwest::Client) -> Result<()> {
    match storage.backend.as_str() {
        "minio" => {
            let s3 = S3Client::new(&storage.minio, http.clone())?;
            s3.ensure_bucket().await
        }
        "local" => {
            let p = PathBuf::from(storage.local.path.trim());
            std::fs::create_dir_all(&p)?;
            let probe = p.join(format!(".skilldeck-init-{}.tmp", Uuid::new_v4().simple()));
            std::fs::write(&probe, b"ok")?;
            std::fs::remove_file(&probe)?;
            Ok(())
        }
        other => Err(CoreError::validation(format!("未知存储后端：{}", other))),
    }
}

pub struct UploadOutcome {
    pub skill: Skill,
    pub file_count: usize,
    pub byte_count: u64,
    pub warnings: Vec<String>,
}

pub async fn upload_skill_package(
    storage: &StorageConfig,
    storage_prefix: &str,
    allowed_cache_root: &Path,
    skill: &Skill,
    http: &reqwest::Client,
) -> Result<UploadOutcome> {
    let src_dir = PathBuf::from(&skill.source_dir);
    if !src_dir.exists() || !path_within(allowed_cache_root, &src_dir) {
        return Err(CoreError::storage(format!(
            "Skill {} 的源目录不在受管仓库缓存中或已不存在：{}",
            skill.id, skill.source_dir
        )));
    }
    let entry_folder = format!(
        "{}-{}",
        slugify(&skill.id),
        &sha256_hex(skill.uid.as_bytes())[..8]
    );
    let storage_entry = format!("{}/{}", storage_prefix.trim_matches('/'), entry_folder);

    let mut rel_files: Vec<String> = if skill.files.is_empty() {
        vec!["SKILL.md".to_string()]
    } else {
        skill.files.clone()
    };
    if !rel_files.iter().any(|r| r == "SKILL.md") {
        rel_files.insert(0, "SKILL.md".to_string());
    }

    let s3 = if storage.backend == "minio" {
        Some(S3Client::new(&storage.minio, http.clone())?)
    } else {
        None
    };

    let mut uploaded_files = Vec::new();
    let mut warnings = Vec::new();
    let mut bytes_total = 0u64;
    let base_local = PathBuf::from(&storage.local.path);

    for rel in rel_files {
        if rel.starts_with('/') || rel.contains("..") {
            warnings.push(format!("跳过非法相对路径：{}", rel));
            continue;
        }
        let src = src_dir.join(&rel);
        if !path_within(&src_dir, &src) {
            warnings.push(format!("跳过符号链接或越界路径：{}", rel));
            continue;
        }
        if !src.is_file() {
            continue;
        }
        let meta = std::fs::metadata(&src)?;
        if meta.len() > 50 * 1024 * 1024 {
            warnings.push(format!("跳过超过 50 MB 的文件：{}/{}", skill.id, rel));
            continue;
        }
        let bytes = std::fs::read(&src)?;
        if let Some(client) = &s3 {
            let key = format!("{}/{}", storage_entry, rel);
            client
                .put_object(&key, bytes.clone(), &content_type_for(&rel))
                .await?;
        } else {
            let dst = base_local.join(&storage_entry).join(&rel);
            if !path_within(&base_local, &dst.parent().unwrap_or(&base_local))
                && dst.parent().map(|p| p.exists()).unwrap_or(false)
            {
                return Err(CoreError::storage(format!(
                    "目标路径越界：{}",
                    dst.display()
                )));
            }
            write_atomic(&dst, &bytes)?;
        }
        bytes_total += bytes.len() as u64;
        uploaded_files.push(rel);
    }

    if !uploaded_files.iter().any(|f| f == "SKILL.md") {
        return Err(CoreError::storage(format!(
            "{} 包内缺少 SKILL.md，拒绝发布不完整包",
            skill.id
        )));
    }

    let mut updated = skill.clone();
    updated.storage_entry = storage_entry;
    updated.files = uploaded_files.clone();
    Ok(UploadOutcome {
        skill: updated,
        file_count: uploaded_files.len(),
        byte_count: bytes_total,
        warnings,
    })
}

pub async fn write_storage_manifest(
    storage: &StorageConfig,
    storage_prefix: &str,
    content: &str,
    http: &reqwest::Client,
) -> Result<()> {
    if storage.backend == "minio" {
        let s3 = S3Client::new(&storage.minio, http.clone())?;
        let key = format!("{}/catalog.json", storage_prefix.trim_matches('/'));
        s3.put_object(
            &key,
            content.as_bytes().to_vec(),
            "application/json; charset=utf-8",
        )
        .await?;
    } else {
        let path = Path::new(storage.local.path.trim())
            .join(storage_prefix)
            .join("catalog.json");
        write_atomic(&path, content.as_bytes())?;
    }
    Ok(())
}

pub async fn read_published_file(
    storage: &StorageConfig,
    skill: &Skill,
    rel: &str,
    http: &reqwest::Client,
) -> Result<Vec<u8>> {
    if skill.storage_entry.is_empty() {
        return Err(CoreError::not_found(format!(
            "Skill {} 尚未发布到对象存储",
            skill.id
        )));
    }
    if storage.backend == "minio" {
        let s3 = S3Client::new(&storage.minio, http.clone())?;
        s3.get_object(&format!("{}/{}", skill.storage_entry, rel))
            .await
    } else {
        let base = PathBuf::from(storage.local.path.trim());
        let path = base.join(&skill.storage_entry).join(rel);
        if !path_within(&base, &path) {
            return Err(CoreError::forbidden("非法文件路径"));
        }
        std::fs::read(&path)
            .map_err(|e| CoreError::storage(format!("从本地存储读取 {} 失败：{}", rel, e)))
    }
}

pub fn collect_skill_rel_files(dir: &Path) -> Vec<String> {
    let mut files = Vec::new();
    for e in WalkDir::new(dir)
        .follow_links(false)
        .max_depth(6)
        .into_iter()
        .filter_entry(|e| e.file_name() != ".git")
        .flatten()
    {
        if e.file_type().is_file() {
            let rel = e.path().strip_prefix(dir).unwrap_or(e.path());
            let s = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().to_string())
                .collect::<Vec<_>>()
                .join("/");
            if !s.starts_with("..") {
                files.push(s);
            }
        }
    }
    files.sort();
    files
}

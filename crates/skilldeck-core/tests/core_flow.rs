use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Router;
use skilldeck_core::config::{validate_branch, validate_git_url};
use skilldeck_core::git_ops::frontmatter_parts;
use skilldeck_core::model::*;
use skilldeck_core::{Engine, EngineOptions};

struct TempDir(PathBuf);
impl TempDir {
    fn new(label: &str) -> Self {
        let p = std::env::temp_dir().join(format!(
            "skilldeck-{label}-{}",
            uuid::Uuid::new_v4().simple()
        ));
        std::fs::create_dir_all(&p).unwrap();
        Self(p)
    }
    fn path(&self) -> &Path {
        &self.0
    }
}
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn run_git(args: &[&str], cwd: &Path) {
    let out = std::process::Command::new("git")
        .args(args)
        .current_dir(cwd)
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .expect("git spawn");
    assert!(
        out.status.success(),
        "git {:?} failed: {}",
        args,
        String::from_utf8_lossy(&out.stderr)
    );
}

fn make_fixture_repo(dir: &Path) {
    std::fs::create_dir_all(dir.join("skills/pdf-extract")).unwrap();
    std::fs::create_dir_all(dir.join("skills/code-review")).unwrap();
    std::fs::write(
        dir.join("skills/pdf-extract/SKILL.md"),
        "---\nname: pdf-extract\ndescription: Extract tables from PDF files.\nversion: 2.1.0\ntags: [pdf, parser]\n---\n# PDF Extract\nReal body instructions.\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("skills/pdf-extract/helper.py"),
        "print('helper')\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("skills/code-review/SKILL.md"),
        "---\nname: code-review\ndescription: Review git diffs for bugs.\ntags: git, review\n---\n# Code Review\n",
    )
    .unwrap();
    run_git(&["init", "-b", "main"], dir);
    run_git(&["config", "user.name", "Test"], dir);
    run_git(&["config", "user.email", "test@skilldeck.local"], dir);
    run_git(&["add", "."], dir);
    run_git(&["commit", "-m", "init"], dir);
}

#[test]
fn validation_and_frontmatter_rules() {
    assert!(validate_git_url("https://github.com/org/repo.git").is_ok());
    assert!(validate_git_url("git@github.com:org/repo.git").is_ok());
    assert!(validate_git_url("file:///E:/skills/repo").is_ok());
    assert!(validate_git_url("-u http://evil").is_err());
    assert!(validate_git_url("ftp://example.com/repo").is_err());

    assert!(validate_branch("main").is_ok());
    assert!(validate_branch("release/2.4").is_ok());
    assert!(validate_branch("--upload-pack=evil").is_err());
    assert!(validate_branch("bad..name").is_err());

    let (fm, body) =
        frontmatter_parts("\u{feff}---\r\nname: demo\r\nversion: 1.2\r\n---\r\n# Body\r\ntext\r\n");
    assert!(fm.contains("name: demo"), "fm={fm}");
    assert!(body.contains("# Body"), "body={body}");

    let s = skilldeck_core::git_ops::parse_skill_md(
        "---\nname: pdf-extract\nversion: 1.2\ntags: pdf, 文档\n---\n# Hi\n",
        "repo-1",
        "skills/pdf-extract/SKILL.md",
        Path::new("/nonexistent/skill_dir_should_not_panic"),
        "2026-12-24",
    );
    assert_eq!(s.id, "pdf-extract");
    assert_eq!(s.version, "1.2");
    assert_eq!(s.title, "PDF Extract");
    assert_eq!(s.tags, vec!["pdf".to_string(), "文档".to_string()]);
    assert!(s.uid.starts_with("pdf-extract-"));
}

async fn spawn_fake_s3() -> (String, tokio::task::JoinHandle<()>) {
    #[derive(Clone, Default)]
    struct Store {
        objects: Arc<Mutex<HashMap<String, Vec<u8>>>>,
        requests: Arc<Mutex<Vec<String>>>,
    }
    async fn handler(State(st): State<Store>, req: Request) -> Response {
        let method = req.method().to_string();
        let uri = req.uri().to_string();
        let auth = req
            .headers()
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        st.requests
            .lock()
            .unwrap()
            .push(format!("{method} {uri} auth={auth}"));
        let path = req.uri().path().to_string();
        let body = axum::body::to_bytes(req.into_body(), 10 * 1024 * 1024)
            .await
            .unwrap_or_default()
            .to_vec();
        let key = path.trim_start_matches('/').to_string();
        match method.as_str() {
            "HEAD" => StatusCode::OK.into_response(),
            "PUT" => {
                assert!(
                    auth.starts_with("AWS4-HMAC-SHA256 Credential="),
                    "missing SigV4 header: {auth}"
                );
                st.objects.lock().unwrap().insert(key, body);
                StatusCode::OK.into_response()
            }
            "GET" => {
                if let Some(v) = st.objects.lock().unwrap().get(&key) {
                    return (StatusCode::OK, v.clone()).into_response();
                }
                StatusCode::NOT_FOUND.into_response()
            }
            "DELETE" => {
                st.objects.lock().unwrap().remove(&key);
                StatusCode::NO_CONTENT.into_response()
            }
            _ => StatusCode::METHOD_NOT_ALLOWED.into_response(),
        }
    }
    let app = Router::new()
        .fallback(axum::routing::any(handler))
        .with_state(Store::default());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (format!("http://{}", addr), handle)
}

#[tokio::test]
async fn s3_sigv4_protocol_against_local_http_endpoint() {
    let (url, handle) = spawn_fake_s3().await;
    let cfg = StorageConfig {
        backend: "minio".to_string(),
        minio: MinioConfig {
            endpoint: url,
            bucket: "skilldeck-assets".to_string(),
            access_key: "test_ak".to_string(),
            secret_key: "test_sk".to_string(),
            use_ssl: false,
            path_style: true,
        },
        local: LocalStorageConfig {
            path: String::new(),
        },
    };
    let http = reqwest::Client::new();
    let r = skilldeck_core::storage::test_storage(&cfg, &http).await;
    assert!(r.ok, "test_storage failed: {} — {}", r.message, r.detail);
    assert!(
        r.checks.iter().any(|c| c.contains("DeleteObject")),
        "{:?}",
        r.checks
    );
    handle.abort();
}

#[tokio::test]
async fn engine_sync_publish_and_snapshot_isolation_flow() {
    let tmp = TempDir::new("engine");
    let repo_dir = tmp.path().join("fixture");
    make_fixture_repo(&repo_dir);

    let engine = Engine::new(EngineOptions {
        home: Some(tmp.path().join("home")),
        mode: "test".to_string(),
        seed_default_repo: false,
        auto_sync_on_start: false,
    })
    .unwrap();

    let added = engine
        .add_repo(
            AddRepoRequest {
                url: url::Url::from_file_path(&repo_dir).unwrap().to_string(),
                branch: "main".to_string(),
                alias: "Fixture".to_string(),
                auto_sync: false,
            },
            false,
        )
        .await
        .unwrap();

    // Duplicate URL rejected (even differing trailing slash / .git)
    let dup = engine
        .add_repo(
            AddRepoRequest {
                url: format!("{}/", added.url),
                branch: "main".to_string(),
                alias: String::new(),
                auto_sync: false,
            },
            false,
        )
        .await;
    assert!(dup.is_err());

    engine.sync_repo_now(&added.id).await.unwrap();
    let snap1 = engine.snapshot().unwrap();
    assert_eq!(snap1.stats.candidate_count, 2);
    assert_eq!(snap1.published.skills.len(), 0);

    let cat1 = engine.publish_blocking(true).await.unwrap();
    assert_eq!(cat1.skills.len(), 2);
    assert_eq!(cat1.version_num, 1);
    assert!(cat1.version_label.starts_with("rel-"));
    assert_eq!(cat1.commit.len(), 12);

    let detail = engine.skill_detail("pdf-extract").await.unwrap();
    assert!(detail.published);
    assert!(detail.content.contains("Real body instructions."));
    assert!(detail.frontmatter_raw.contains("pdf-extract"));
    assert!(detail.content_source.contains("Local 对象存储"));

    let (id_txt, _) = engine.invoke("pdf-extract", "id").await.unwrap();
    assert_eq!(id_txt, "pdf-extract");
    let (slash_txt, _) = engine.invoke("pdf-extract", "slash").await.unwrap();
    assert_eq!(slash_txt, "/pdf-extract");
    let (json_txt, val) = engine.invoke("pdf-extract", "json").await.unwrap();
    assert!(json_txt.contains("pdf-extract"));
    assert_eq!(val["skill_id"], "pdf-extract");

    // Search via localjson
    let sr = engine
        .search_published(&SkillQuery {
            scope: Some("published".into()),
            q: Some("pdf".into()),
            repo_id: None,
            group: None,
            sort: Some("updated".into()),
            limit: Some(20),
        })
        .await
        .unwrap();
    assert!(!sr.degraded);
    assert!(sr.items.iter().any(|s| s.id == "pdf-extract"));

    // Adding new file to repo and syncing updates candidates only, not published snapshot
    std::fs::create_dir_all(repo_dir.join("skills/new-tool")).unwrap();
    std::fs::write(
        repo_dir.join("skills/new-tool/SKILL.md"),
        "---\nname: new-tool\ndescription: Brand new candidate tool.\n---\n# New Tool\n",
    )
    .unwrap();
    run_git(&["add", "."], &repo_dir);
    run_git(&["commit", "-m", "add new-tool"], &repo_dir);

    engine.sync_all_now(Some("Fixture")).await.unwrap();
    assert_eq!(engine.snapshot().unwrap().stats.candidate_count, 3);
    assert_eq!(engine.snapshot().unwrap().published.skills.len(), 2);

    // Risk gate on removal
    engine.remove_repo(&added.id).await.unwrap();
    assert_eq!(engine.snapshot().unwrap().published.skills.len(), 2);
    let unconfirmed = engine.publish_blocking(false).await;
    assert!(unconfirmed.is_err());
    assert_eq!(
        unconfirmed.err().unwrap().code,
        "risk_confirmation_required"
    );
    assert_eq!(engine.snapshot().unwrap().published.skills.len(), 2);

    let after = engine.publish_blocking(true).await.unwrap();
    assert_eq!(after.skills.len(), 0);
    assert_eq!(after.version_num, 2);

    // Invalid minio config rejected with field errors
    let mut bad = engine.get_config().unwrap();
    bad.storage.backend = "minio".to_string();
    bad.storage.minio.access_key = String::new();
    let save_err = engine.save_config(bad).err();
    assert!(save_err.is_some());
    assert!(!save_err.unwrap().field_errors.is_empty());

    let doc = engine.doctor().await;
    assert!(doc.iter().all(|c| c.ok), "doctor failed: {:?}", doc);
}

#[test]
fn spawn_startup_autosync_outside_tokio_context_does_not_panic() {
    // Regression test for flash-close crash: Tauri's setup callback runs on main thread without
    // entering a Tokio task context. Calling spawn_startup_autosync() there must never panic.
    let tmp = TempDir::new("non-tokio-autosync");
    let engine = Engine::new(EngineOptions {
        home: Some(tmp.path().join("home")),
        mode: "tauri".to_string(),
        seed_default_repo: true,
        auto_sync_on_start: true,
    })
    .unwrap();
    assert!(
        engine.snapshot().unwrap().repos.len() >= 1,
        "seed repo present"
    );
    engine.spawn_startup_autosync();
    // If a task was spawned or skipped due to missing runtime, neither may panic.
}

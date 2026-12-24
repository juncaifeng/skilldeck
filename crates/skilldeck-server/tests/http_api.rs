use std::path::{Path, PathBuf};
use std::time::Duration;

use axum::body::{to_bytes, Body};
use axum::http::{Request, StatusCode};
use serde_json::{json, Value};
use tower::ServiceExt;

use skilldeck_core::{Engine, EngineOptions};
use skilldeck_server::{build_router, NativeHooks, ServerState};

struct TempDir(PathBuf);
impl TempDir {
    fn new(label: &str) -> Self {
        let p = std::env::temp_dir().join(format!(
            "skilldeck-http-{label}-{}",
            uuid::Uuid::new_v4().simple()
        ));
        std::fs::create_dir_all(&p).unwrap();
        Self(p)
    }
}
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn git(args: &[&str], cwd: &Path) {
    let out = std::process::Command::new("git")
        .args(args)
        .current_dir(cwd)
        .output()
        .unwrap();
    assert!(out.status.success(), "git {:?} failed", args);
}

async fn call(
    app: axum::Router,
    method: &str,
    uri: &str,
    body: Option<Value>,
    token: Option<&str>,
    origin: Option<&str>,
) -> (StatusCode, axum::http::HeaderMap, Vec<u8>) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header("x-skilldeck-token", t);
    }
    if let Some(o) = origin {
        builder = builder.header("origin", o);
    }
    let req = if let Some(b) = body {
        builder = builder.header("content-type", "application/json");
        builder.body(Body::from(b.to_string())).unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    let resp = app.oneshot(req).await.unwrap();
    let status = resp.status();
    let headers = resp.headers().clone();
    let bytes = to_bytes(resp.into_body(), 10 * 1024 * 1024)
        .await
        .unwrap()
        .to_vec();
    (status, headers, bytes)
}

#[tokio::test]
async fn http_api_auth_csrf_and_publish_flow() {
    let tmp = TempDir::new("e2e");
    let repo_dir = tmp.0.join("fixture-repo");
    std::fs::create_dir_all(repo_dir.join("pdf-skill")).unwrap();
    std::fs::write(
        repo_dir.join("pdf-skill/SKILL.md"),
        "---\nname: pdf-skill\ndescription: Extract PDF text over HTTP.\nversion: 0.3.0\n---\n# HTTP PDF Skill\n",
    )
    .unwrap();
    git(&["init", "-b", "main"], &repo_dir);
    git(&["config", "user.name", "HTTP Test"], &repo_dir);
    git(&["config", "user.email", "http@skilldeck.local"], &repo_dir);
    git(&["add", "."], &repo_dir);
    git(&["commit", "-m", "init"], &repo_dir);

    let engine = Engine::new(EngineOptions {
        home: Some(tmp.0.join("home")),
        mode: "docker".to_string(),
        seed_default_repo: false,
        auto_sync_on_start: false,
    })
    .unwrap();
    let router = build_router(ServerState {
        engine,
        mode: "docker".to_string(),
        auth_token: Some("test-token".to_string()),
        native: NativeHooks::default(),
    });

    // Static UI
    let (st, headers, html) = call(router.clone(), "GET", "/", None, None, None).await;
    assert_eq!(st, StatusCode::OK);
    assert!(headers.get("content-security-policy").is_some());
    assert!(String::from_utf8_lossy(&html).contains("SkillDeck"));

    // Auth required on /api/state
    let (st, _, _) = call(router.clone(), "GET", "/api/state", None, None, None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);

    // CSRF Origin mismatch rejected
    let (st, _, _) = call(
        router.clone(),
        "POST",
        "/api/repos/sync-all",
        Some(json!({})),
        Some("test-token"),
        Some("http://evil.example"),
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // Add repo via HTTP
    let file_url = url_crate_file_url(&repo_dir);
    let (st, _, body) = call(
        router.clone(),
        "POST",
        "/api/repos",
        Some(
            json!({"url": file_url, "branch": "main", "alias": "HTTP Fixture", "autoSync": false}),
        ),
        Some("test-token"),
        None,
    )
    .await;
    assert_eq!(
        st,
        StatusCode::ACCEPTED,
        "{}",
        String::from_utf8_lossy(&body)
    );

    // Poll until real git sync completes
    let mut repo_id = String::new();
    for _ in 0..100 {
        let (_, _, b) = call(
            router.clone(),
            "GET",
            "/api/state",
            None,
            Some("test-token"),
            None,
        )
        .await;
        let v: Value = serde_json::from_slice(&b).unwrap();
        let repos = v["repos"].as_array().unwrap();
        let r = &repos[0];
        repo_id = r["id"].as_str().unwrap().to_string();
        let status = r["status"].as_str().unwrap();
        if status == "synced" {
            break;
        }
        if status == "failed" {
            panic!("repo sync failed: {}", r["error"]);
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert!(!repo_id.is_empty());

    // Publish via HTTP
    let (st, _, _) = call(
        router.clone(),
        "POST",
        "/api/publish",
        Some(json!({"confirmRisks": false})),
        Some("test-token"),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::ACCEPTED);
    let mut pub_count = 0usize;
    for _ in 0..100 {
        let (_, _, b) = call(
            router.clone(),
            "GET",
            "/api/state",
            None,
            Some("test-token"),
            None,
        )
        .await;
        let v: Value = serde_json::from_slice(&b).unwrap();
        if !v["publishJob"]["running"].as_bool().unwrap_or(false) {
            pub_count = v["published"]["skills"].as_array().unwrap().len();
            assert_eq!(v["publishJob"]["lastError"].as_str().unwrap_or(""), "");
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert_eq!(pub_count, 1);

    let (_, _, b) = call(
        router.clone(),
        "GET",
        "/api/skills?q=pdf",
        None,
        Some("test-token"),
        None,
    )
    .await;
    let sv: Value = serde_json::from_slice(&b).unwrap();
    assert_eq!(sv["items"].as_array().unwrap().len(), 1);
    let uid = sv["items"][0]["uid"].as_str().unwrap();

    let (st, _, detail_bytes) = call(
        router.clone(),
        "GET",
        &format!("/api/skills/{}", uid),
        None,
        Some("test-token"),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let detail: Value = serde_json::from_slice(&detail_bytes).unwrap();
    assert!(detail["content"]
        .as_str()
        .unwrap()
        .contains("# HTTP PDF Skill"));

    // Invalid config -> 400 + fieldErrors
    let mut cfg: Value = serde_json::from_slice(
        &call(
            router.clone(),
            "GET",
            "/api/config",
            None,
            Some("test-token"),
            None,
        )
        .await
        .2,
    )
    .unwrap();
    cfg = cfg["savedConfig"].clone();
    cfg["storage"]["backend"] = json!("local");
    cfg["storage"]["local"]["path"] = json!("relative/not/absolute");
    let (st, _, eb) = call(
        router.clone(),
        "PUT",
        "/api/config",
        Some(cfg),
        Some("test-token"),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    let ev: Value = serde_json::from_slice(&eb).unwrap();
    assert!(ev["fieldErrors"].as_array().unwrap().len() >= 1);

    // Metadata export has attachment disposition
    let (st, h, _) = call(
        router.clone(),
        "GET",
        "/api/metadata/export",
        None,
        Some("test-token"),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert!(h.get("content-disposition").is_some());
}

fn url_crate_file_url(p: &Path) -> String {
    // Build a standards-compliant file:/// URL without extra crate imports in the test.
    let s = p.to_string_lossy().replace('\\', "/");
    if s.starts_with('/') {
        format!("file://{}", s)
    } else {
        format!("file:///{}", s)
    }
}

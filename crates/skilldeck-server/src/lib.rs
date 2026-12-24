use std::net::SocketAddr;
use std::pin::Pin;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Path, Query, Request, State};
use axum::http::header::{AUTHORIZATION, CONTENT_DISPOSITION, CONTENT_TYPE, HOST};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::{from_fn_with_state, Next};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, patch, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use tokio::net::TcpListener;
use tokio::sync::watch;

use skilldeck_core::error::{CoreError, Result};
use skilldeck_core::model::*;
use skilldeck_core::Engine;

const INDEX_HTML: &str = include_str!("../../../web/index.html");
const STYLES_CSS: &str = include_str!("../../../web/styles.css");
const APP_JS: &str = include_str!("../../../web/app.js");
const FAVICON_SVG: &str = include_str!("../../../web/favicon.svg");

pub type NativeWindowFn = Arc<dyn Fn(&str) -> std::result::Result<Value, String> + Send + Sync>;
pub type NativeFolderFn =
    Arc<dyn Fn(Option<String>) -> std::result::Result<Option<String>, String> + Send + Sync>;
pub type NativeOpenFn = Arc<dyn Fn(&str) -> std::result::Result<(), String> + Send + Sync>;

#[derive(Clone, Default)]
pub struct NativeHooks {
    pub window_action: Option<NativeWindowFn>,
    pub pick_folder: Option<NativeFolderFn>,
    pub open_path: Option<NativeOpenFn>,
}

#[derive(Clone)]
pub struct ServerState {
    pub engine: Engine,
    pub mode: String,
    pub auth_token: Option<String>,
    pub native: NativeHooks,
}

#[derive(Clone)]
pub struct ServeOptions {
    pub mode: String,
    pub auth_token: Option<String>,
    pub native: NativeHooks,
}

struct ApiError(CoreError);

impl From<CoreError> for ApiError {
    fn from(e: CoreError) -> Self {
        Self(e)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status =
            StatusCode::from_u16(self.0.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
        (status, Json(self.0.body())).into_response()
    }
}

type ApiResult = std::result::Result<Response, ApiError>;

fn json_value_ok(mut v: Value) -> Value {
    if let Value::Object(ref mut map) = v {
        map.entry("ok".to_string()).or_insert(Value::Bool(true));
    }
    v
}

fn ok_json<T: serde::Serialize>(val: &T) -> ApiResult {
    let v = serde_json::to_value(val).map_err(|e| CoreError::from(e))?;
    Ok(Json(json_value_ok(v)).into_response())
}

fn ok_obj(map: Map<String, Value>) -> ApiResult {
    let mut m = map;
    m.insert("ok".to_string(), Value::Bool(true));
    Ok(Json(Value::Object(m)).into_response())
}

pub fn build_router(state: ServerState) -> Router {
    Router::new()
        .route("/", get(index_handler))
        .route("/index.html", get(index_handler))
        .route("/admin", get(index_handler))
        .route("/consumer", get(index_handler))
        .route("/styles.css", get(css_handler))
        .route("/app.js", get(js_handler))
        .route("/favicon.svg", get(favicon_handler))
        .route("/api/health", get(health_handler))
        .route("/api/bootstrap", get(bootstrap_handler))
        .route("/api/state", get(state_handler))
        .route(
            "/api/config",
            get(get_config_handler).put(put_config_handler),
        )
        .route("/api/config/theme", post(theme_handler))
        .route("/api/config/set", post(config_set_handler))
        .route("/api/repos", get(repos_list_handler).post(repo_add_handler))
        .route("/api/repos/sync-all", post(repo_sync_all_handler))
        .route(
            "/api/repos/:id",
            patch(repo_patch_handler).delete(repo_delete_handler),
        )
        .route("/api/repos/:id/sync", post(repo_sync_handler))
        .route("/api/publish", post(publish_handler))
        .route("/api/publish/preview", get(publish_preview_handler))
        .route("/api/skills", get(skills_query_handler))
        .route("/api/skills/:uid", get(skill_detail_handler))
        .route("/api/skills/:uid/invoke", get(skill_invoke_handler))
        .route("/api/test/storage", post(test_storage_handler))
        .route("/api/test/minio", post(test_minio_handler))
        .route("/api/test/meili", post(test_meili_handler))
        .route("/api/test/vector", post(test_vector_handler))
        .route("/api/metadata/rebuild", post(metadata_rebuild_handler))
        .route("/api/metadata/export", get(metadata_export_handler))
        .route("/api/native/window/:action", post(native_window_handler))
        .route("/api/native/dialog/folder", post(native_folder_handler))
        .route("/api/native/open-path", post(native_open_path_handler))
        .with_state(state.clone())
        .layer(from_fn_with_state(state, security_mw))
}

async fn index_handler() -> Html<&'static str> {
    Html(INDEX_HTML)
}

async fn css_handler() -> impl IntoResponse {
    ([(CONTENT_TYPE, "text/css; charset=utf-8")], STYLES_CSS)
}

async fn js_handler() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8")],
        APP_JS,
    )
}

async fn favicon_handler() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/svg+xml")], FAVICON_SVG)
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

async fn security_mw(State(st): State<ServerState>, req: Request<Body>, next: Next) -> Response {
    let path = req.uri().path().to_string();
    let method = req.method().clone();

    // CSRF / DNS-rebinding protection: reject cross-origin state-changing requests from browsers.
    if matches!(
        method,
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    ) {
        let sec_fetch_cross_site = req
            .headers()
            .get("sec-fetch-site")
            .and_then(|v| v.to_str().ok())
            .map(|v| v.eq_ignore_ascii_case("cross-site"))
            .unwrap_or(false);
        if sec_fetch_cross_site {
            return (
                StatusCode::FORBIDDEN,
                Json(json!({"ok": false, "code": "cross_site_blocked", "error": "已阻止跨站请求（Sec-Fetch-Site: cross-site）"})),
            )
                .into_response();
        }
        if let Some(origin) = req.headers().get("origin").and_then(|v| v.to_str().ok()) {
            let host_hdr = req
                .headers()
                .get(HOST)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("");
            let ok_origin = match url::Url::parse(origin) {
                Ok(u) => {
                    let o_host = match u.port() {
                        Some(p) => format!("{}:{}", u.host_str().unwrap_or(""), p),
                        None => u.host_str().unwrap_or("").to_string(),
                    };
                    o_host.eq_ignore_ascii_case(host_hdr)
                }
                Err(_) => false,
            };
            if !ok_origin {
                return (
                    StatusCode::FORBIDDEN,
                    Json(json!({"ok": false, "code": "origin_mismatch", "error": format!("请求来源 Origin ({}) 与 Host ({}) 不一致", origin, host_hdr)})),
                )
                    .into_response();
            }
        }
    }

    let needs_auth = path.starts_with("/api/") && path != "/api/health";
    if needs_auth {
        if let Some(expected) = st.auth_token.as_deref().filter(|t| !t.is_empty()) {
            let header_tok = req
                .headers()
                .get("x-skilldeck-token")
                .and_then(|v| v.to_str().ok());
            let bearer_tok = req
                .headers()
                .get(AUTHORIZATION)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.strip_prefix("Bearer "));
            let ok = header_tok
                .map(|t| constant_time_eq(t, expected))
                .unwrap_or(false)
                || bearer_tok
                    .map(|t| constant_time_eq(t, expected))
                    .unwrap_or(false);
            if !ok {
                return (
                    StatusCode::UNAUTHORIZED,
                    Json(json!({
                        "ok": false,
                        "code": "unauthorized",
                        "error": "需要访问令牌：请通过 ?token=<令牌> 打开页面，或携带 X-SkillDeck-Token / Bearer 请求头"
                    })),
                )
                    .into_response();
            }
        }
    }

    let mut resp = next.run(req).await;
    let headers = resp.headers_mut();
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "content-security-policy",
        HeaderValue::from_static(
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        ),
    );
    if path.starts_with("/api/") {
        headers.insert("cache-control", HeaderValue::from_static("no-store"));
    } else {
        headers.insert("cache-control", HeaderValue::from_static("no-cache"));
    }
    resp
}

pub fn build_info() -> Value {
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "commit": option_env!("SKILLDECK_GIT_COMMIT").unwrap_or("unknown"),
        "builtAt": option_env!("SKILLDECK_BUILD_DATE").unwrap_or("unknown"),
        "arch": std::env::consts::ARCH,
        "os": std::env::consts::OS,
    })
}

async fn health_handler(State(st): State<ServerState>) -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "service": "skilldeck",
        "version": env!("CARGO_PKG_VERSION"),
        "mode": st.mode,
        "build": build_info(),
        "time": chrono_now(),
    }))
}

fn chrono_now() -> String {
    skilldeck_core::state::local_now_string()
}

async fn bootstrap_handler(State(st): State<ServerState>) -> ApiResult {
    let snap = st.engine.snapshot().map_err(ApiError::from)?;
    let cfg = st.engine.get_config().map_err(ApiError::from)?;
    let mut v = serde_json::to_value(snap)
        .map_err(CoreError::from)
        .map_err(ApiError::from)?;
    if let Some(map) = v.as_object_mut() {
        map.insert("ok".to_string(), Value::Bool(true));
        map.insert(
            "savedConfig".to_string(),
            serde_json::to_value(cfg)
                .map_err(CoreError::from)
                .map_err(ApiError::from)?,
        );
        map.insert("build".to_string(), build_info());
        map.insert(
            "capabilities".to_string(),
            json!({
                "window": st.native.window_action.is_some(),
                "folderPicker": st.native.pick_folder.is_some(),
                "openPath": st.native.open_path.is_some(),
                "nativeWindowControls": st.native.window_action.is_some(),
            }),
        );
    }
    Ok(Json(v).into_response())
}

async fn state_handler(State(st): State<ServerState>) -> ApiResult {
    let snap = st.engine.snapshot().map_err(ApiError::from)?;
    ok_json(&snap)
}

async fn get_config_handler(State(st): State<ServerState>) -> ApiResult {
    let cfg = st.engine.get_config().map_err(ApiError::from)?;
    ok_obj({
        let mut m = Map::new();
        m.insert(
            "savedConfig".into(),
            serde_json::to_value(cfg)
                .map_err(CoreError::from)
                .map_err(ApiError::from)?,
        );
        m
    })
}

async fn put_config_handler(State(st): State<ServerState>, Json(cfg): Json<Config>) -> ApiResult {
    let saved = st.engine.save_config(cfg).map_err(ApiError::from)?;
    ok_obj({
        let mut m = Map::new();
        m.insert(
            "savedConfig".into(),
            serde_json::to_value(saved)
                .map_err(CoreError::from)
                .map_err(ApiError::from)?,
        );
        m
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThemeBody {
    theme: String,
}

async fn theme_handler(State(st): State<ServerState>, Json(body): Json<ThemeBody>) -> ApiResult {
    let cfg = st.engine.set_theme(&body.theme).map_err(ApiError::from)?;
    ok_obj({
        let mut m = Map::new();
        m.insert("theme".into(), Value::String(cfg.theme));
        m
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConfigSetBody {
    key: String,
    value: String,
}

async fn config_set_handler(
    State(st): State<ServerState>,
    Json(body): Json<ConfigSetBody>,
) -> ApiResult {
    let cfg = st
        .engine
        .set_config_value(&body.key, &body.value)
        .map_err(ApiError::from)?;
    ok_obj({
        let mut m = Map::new();
        m.insert(
            "savedConfig".into(),
            serde_json::to_value(cfg)
                .map_err(CoreError::from)
                .map_err(ApiError::from)?,
        );
        m
    })
}

async fn repos_list_handler(State(st): State<ServerState>) -> ApiResult {
    let snap = st.engine.snapshot().map_err(ApiError::from)?;
    ok_json(&json!({"repos": snap.repos, "count": snap.repos.len()}))
}

async fn repo_add_handler(
    State(st): State<ServerState>,
    Json(req): Json<AddRepoRequest>,
) -> ApiResult {
    let repo = st
        .engine
        .add_repo(req, true)
        .await
        .map_err(ApiError::from)?;
    Ok((
        StatusCode::ACCEPTED,
        Json(json_value_ok(
            serde_json::to_value(json!({"repo": repo}))
                .map_err(CoreError::from)
                .map_err(ApiError::from)?,
        )),
    )
        .into_response())
}

async fn repo_patch_handler(
    State(st): State<ServerState>,
    Path(id): Path<String>,
    Json(req): Json<UpdateRepoRequest>,
) -> ApiResult {
    let repo = st
        .engine
        .update_repo(&id, req)
        .await
        .map_err(ApiError::from)?;
    ok_json(&json!({"repo": repo}))
}

async fn repo_delete_handler(State(st): State<ServerState>, Path(id): Path<String>) -> ApiResult {
    let removed = st.engine.remove_repo(&id).await.map_err(ApiError::from)?;
    ok_json(&json!({"removed": removed}))
}

async fn repo_sync_handler(State(st): State<ServerState>, Path(id): Path<String>) -> ApiResult {
    let started = st.engine.trigger_sync(&id).await.map_err(ApiError::from)?;
    ok_json(&json!({"started": started}))
}

async fn repo_sync_all_handler(State(st): State<ServerState>) -> ApiResult {
    let started = st.engine.trigger_sync_all().await.map_err(ApiError::from)?;
    ok_json(&json!({"started": started}))
}

async fn publish_handler(
    State(st): State<ServerState>,
    body: std::result::Result<Json<PublishRequest>, axum::extract::rejection::JsonRejection>,
) -> ApiResult {
    let req = match body {
        Ok(Json(r)) => r,
        Err(_) => PublishRequest {
            confirm_risks: false,
        },
    };
    let job = st
        .engine
        .start_publish(req.confirm_risks)
        .await
        .map_err(ApiError::from)?;
    Ok((
        StatusCode::ACCEPTED,
        Json(json_value_ok(
            serde_json::to_value(job)
                .map_err(CoreError::from)
                .map_err(ApiError::from)?,
        )),
    )
        .into_response())
}

async fn publish_preview_handler(State(st): State<ServerState>) -> ApiResult {
    let (diff, risks, pending) = st.engine.publish_risk_preview().map_err(ApiError::from)?;
    ok_json(&json!({"diff": diff, "risks": risks, "pending": pending}))
}

async fn skills_query_handler(
    State(st): State<ServerState>,
    Query(q): Query<SkillQuery>,
) -> ApiResult {
    let res = st
        .engine
        .search_published(&q)
        .await
        .map_err(ApiError::from)?;
    ok_json(&res)
}

async fn skill_detail_handler(State(st): State<ServerState>, Path(uid): Path<String>) -> ApiResult {
    let detail = st.engine.skill_detail(&uid).await.map_err(ApiError::from)?;
    ok_json(&detail)
}

#[derive(Deserialize)]
struct InvokeQuery {
    format: Option<String>,
}

async fn skill_invoke_handler(
    State(st): State<ServerState>,
    Path(uid): Path<String>,
    Query(q): Query<InvokeQuery>,
) -> ApiResult {
    let (text, value) = st
        .engine
        .invoke(&uid, q.format.as_deref().unwrap_or("json"))
        .await
        .map_err(ApiError::from)?;
    ok_json(&json!({"text": text, "value": value}))
}

async fn test_storage_handler(
    State(st): State<ServerState>,
    Json(cfg): Json<StorageConfig>,
) -> ApiResult {
    let r = st
        .engine
        .test_storage_cfg(&cfg)
        .await
        .map_err(ApiError::from)?;
    Ok(Json(
        serde_json::to_value(r)
            .map_err(CoreError::from)
            .map_err(ApiError::from)?,
    )
    .into_response())
}

async fn test_minio_handler(
    State(st): State<ServerState>,
    Json(cfg): Json<MinioConfig>,
) -> ApiResult {
    let r = st.engine.test_minio(&cfg).await.map_err(ApiError::from)?;
    Ok(Json(
        serde_json::to_value(r)
            .map_err(CoreError::from)
            .map_err(ApiError::from)?,
    )
    .into_response())
}

async fn test_meili_handler(
    State(st): State<ServerState>,
    Json(cfg): Json<MeiliConfig>,
) -> ApiResult {
    let r = st
        .engine
        .test_meili_cfg(&cfg)
        .await
        .map_err(ApiError::from)?;
    Ok(Json(
        serde_json::to_value(r)
            .map_err(CoreError::from)
            .map_err(ApiError::from)?,
    )
    .into_response())
}

async fn test_vector_handler(
    State(st): State<ServerState>,
    Json(cfg): Json<VectorConfig>,
) -> ApiResult {
    let r = st
        .engine
        .test_vector_cfg(&cfg)
        .await
        .map_err(ApiError::from)?;
    Ok(Json(
        serde_json::to_value(r)
            .map_err(CoreError::from)
            .map_err(ApiError::from)?,
    )
    .into_response())
}

async fn metadata_rebuild_handler(State(st): State<ServerState>) -> ApiResult {
    let r = st
        .engine
        .rebuild_local_index()
        .await
        .map_err(ApiError::from)?;
    Ok(Json(r).into_response())
}

async fn metadata_export_handler(State(st): State<ServerState>) -> ApiResult {
    let text = st
        .engine
        .export_local_json()
        .await
        .map_err(ApiError::from)?;
    Ok((
        [
            (CONTENT_TYPE, "application/json; charset=utf-8"),
            (
                CONTENT_DISPOSITION,
                "attachment; filename=\"skills.meta.json\"",
            ),
        ],
        text,
    )
        .into_response())
}

async fn native_window_handler(
    State(st): State<ServerState>,
    Path(action): Path<String>,
) -> ApiResult {
    let allowed = [
        "minimize",
        "maximize",
        "unmaximize",
        "toggle-maximize",
        "close",
        "start-dragging",
        "is-maximized",
    ];
    if !allowed.contains(&action.as_str()) {
        return Err(ApiError::from(CoreError::validation(format!(
            "不支持的窗口操作：{}",
            action
        ))));
    }
    let cb = st.native.window_action.clone().ok_or_else(|| {
        ApiError::from(CoreError::new(
            400,
            "native_unavailable",
            "当前运行模式没有桌面窗口句柄（Docker 浏览器模式请直接关闭标签页）",
        ))
    })?;
    let action_clone = action.clone();
    let res = tokio::task::spawn_blocking(move || cb(&action_clone))
        .await
        .map_err(|e| {
            ApiError::from(CoreError::new(
                500,
                "native_task_error",
                format!("原生窗口任务失败：{}", e),
            ))
        })?;
    let val = res.map_err(|e| ApiError::from(CoreError::new(500, "native_error", e)))?;
    Ok(Json(json_value_ok(val)).into_response())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FolderBody {
    initial_path: Option<String>,
}

async fn native_folder_handler(
    State(st): State<ServerState>,
    body: std::result::Result<Json<FolderBody>, axum::extract::rejection::JsonRejection>,
) -> ApiResult {
    let initial = body.ok().and_then(|Json(b)| b.initial_path);
    let cb = st.native.pick_folder.clone().ok_or_else(|| {
        ApiError::from(CoreError::new(
            400,
            "native_unavailable",
            "当前运行模式无系统目录选择器",
        ))
    })?;
    let res = tokio::task::spawn_blocking(move || cb(initial))
        .await
        .map_err(|e| {
            ApiError::from(CoreError::new(
                500,
                "native_task_error",
                format!("目录选择任务失败：{}", e),
            ))
        })?;
    let path = res.map_err(|e| ApiError::from(CoreError::new(500, "native_error", e)))?;
    ok_json(&json!({"path": path}))
}

#[derive(Deserialize)]
struct OpenPathBody {
    path: String,
}

async fn native_open_path_handler(
    State(st): State<ServerState>,
    Json(body): Json<OpenPathBody>,
) -> ApiResult {
    if body.path.trim().is_empty() {
        return Err(ApiError::from(CoreError::validation("路径不能为空")));
    }
    let cb = st.native.open_path.clone().ok_or_else(|| {
        ApiError::from(CoreError::new(
            400,
            "native_unavailable",
            "当前运行模式不支持打开系统文件管理器",
        ))
    })?;
    let p = body.path.clone();
    let res = tokio::task::spawn_blocking(move || cb(&p))
        .await
        .map_err(|e| {
            ApiError::from(CoreError::new(
                500,
                "native_task_error",
                format!("打开目录任务失败：{}", e),
            ))
        })?;
    res.map_err(|e| ApiError::from(CoreError::new(500, "native_error", e)))?;
    ok_json(&json!({"path": body.path}))
}

pub async fn bind_listener(bind: &str) -> Result<(TcpListener, SocketAddr)> {
    let listener = TcpListener::bind(bind).await.map_err(|e| {
        CoreError::new(
            500,
            "bind_error",
            format!("绑定监听地址 {} 失败：{}", bind, e),
        )
    })?;
    let addr = listener.local_addr()?;
    Ok((listener, addr))
}

pub async fn serve_on_listener(
    engine: Engine,
    listener: TcpListener,
    opts: ServeOptions,
    shutdown_rx: Option<watch::Receiver<bool>>,
) -> Result<()> {
    let mode = opts.mode.clone();
    let state = ServerState {
        engine,
        mode: mode.clone(),
        auth_token: opts.auth_token,
        native: opts.native,
    };
    let app = build_router(state);
    let shutdown: Pin<Box<dyn std::future::Future<Output = ()> + Send>> = match shutdown_rx {
        Some(mut rx) => Box::pin(async move {
            while rx.changed().await.is_ok() {
                if *rx.borrow() {
                    break;
                }
            }
        }),
        None => Box::pin(async move {
            std::future::pending::<()>().await;
        }),
    };
    tracing::info!("SkillDeck server listening on {}", listener.local_addr()?);
    axum::serve(listener, app.into_make_service())
        .with_graceful_shutdown(shutdown)
        .await
        .map_err(|e| CoreError::new(500, "server_error", format!("HTTP 服务运行错误：{}", e)))
}

pub async fn serve_tcp(
    engine: Engine,
    bind: &str,
    opts: ServeOptions,
    ready_tx: Option<tokio::sync::oneshot::Sender<SocketAddr>>,
    shutdown_rx: Option<watch::Receiver<bool>>,
) -> Result<()> {
    let (listener, addr) = bind_listener(bind).await?;
    if let Some(tx) = ready_tx {
        let _ = tx.send(addr);
    }
    serve_on_listener(engine, listener, opts, shutdown_rx).await
}

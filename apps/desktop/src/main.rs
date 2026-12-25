#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{Manager, RunEvent};
use tokio::process::Command;
use tokio::sync::watch;
use uuid::Uuid;

use skilldeck_core::model::AddRepoRequest;
use skilldeck_core::{Engine, EngineOptions};
use skilldeck_server::{bind_listener, serve_on_listener, NativeHooks, ServeOptions};

struct ShutdownSender(std::sync::Mutex<Option<watch::Sender<bool>>>);

#[cfg(windows)]
fn attach_parent_console() {
    #[link(name = "kernel32")]
    extern "system" {
        fn AttachConsole(dwProcessId: u32) -> i32;
    }
    unsafe {
        // ATTACH_PARENT_PROCESS = (DWORD)-1
        let _ = AttachConsole(u32::MAX);
    }
}

#[cfg(not(windows))]
fn attach_parent_console() {}

fn version_string() -> String {
    format!(
        "skilldeck {} (commit {}, build {}, {}-{})",
        env!("CARGO_PKG_VERSION"),
        option_env!("SKILLDECK_GIT_COMMIT").unwrap_or("unknown"),
        option_env!("SKILLDECK_BUILD_DATE").unwrap_or("unknown"),
        std::env::consts::OS,
        std::env::consts::ARCH
    )
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--version" || a == "-V") {
        attach_parent_console();
        println!("{}", version_string());
        std::process::exit(0);
    }
    if args.iter().any(|a| a == "--smoke") {
        let code = run_smoke_cli(&args);
        std::process::exit(code);
    }

    // Release GUI builds have no console: persist panics to <home>/skilldeck-crash.log for diagnosis.
    std::panic::set_hook(Box::new(|info| {
        let home = std::env::var("SKILLDECK_HOME")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                let user_home = std::env::var("USERPROFILE")
                    .or_else(|_| std::env::var("HOME"))
                    .unwrap_or_else(|_| ".".to_string());
                PathBuf::from(user_home).join(".skilldeck")
            });
        let _ = std::fs::create_dir_all(&home);
        let text = format!(
            "[{}] panic: {}\nbacktrace:\n{}\n\n",
            chrono_now_string(),
            info,
            std::backtrace::Backtrace::force_capture()
        );
        use std::io::Write as _;
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(home.join("skilldeck-crash.log"))
        {
            let _ = f.write_all(text.as_bytes());
        }
        eprintln!("{}", text);
    }));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info,skilldeck=debug")),
        )
        .try_init();

    let builder = tauri::Builder::default().setup(|app| {
        let engine = Engine::new(EngineOptions {
            home: std::env::var("SKILLDECK_HOME").ok().map(PathBuf::from),
            mode: "tauri".to_string(),
            seed_default_repo: true,
            auto_sync_on_start: true,
        })
        .map_err(|e| format!("初始化 SkillDeck 核心失败：{}", e.message))?;

        let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let (listener, local_addr) = tauri::async_runtime::block_on(bind_listener("127.0.0.1:0"))
            .map_err(|e| format!("绑定本地服务端口失败：{}", e.message))?;

        let (shutdown_tx, shutdown_rx) = watch::channel(false);
        let hooks = build_native_hooks(app.handle().clone(), shutdown_tx.clone());
        let engine_for_server = engine.clone();
        let token_for_server = token.clone();
        tauri::async_runtime::spawn(async move {
            let _ = serve_on_listener(
                engine_for_server,
                listener,
                ServeOptions {
                    mode: "tauri".to_string(),
                    auth_token: Some(token_for_server),
                    native: hooks,
                },
                Some(shutdown_rx),
            )
            .await;
        });

        let url = tauri::Url::parse(&format!(
            "http://127.0.0.1:{}/?token={}",
            local_addr.port(),
            token
        ))
        .map_err(|e| format!("构造窗口 URL 失败：{}", e))?;

        let window =
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::External(url))
                .title("SkillDeck")
                .inner_size(1360.0, 880.0)
                .min_inner_size(960.0, 640.0)
                .decorations(false)
                .resizable(true)
                .build()?;
        let _ = window.center();

        // Must use Tauri's async runtime handle: Tauri's setup callback runs on the main thread
        // outside a Tokio task context, where bare tokio::spawn would panic.
        let engine_for_autosync = engine.clone();
        tauri::async_runtime::spawn(async move {
            engine_for_autosync.run_startup_autosync().await;
        });
        app.manage(ShutdownSender(std::sync::Mutex::new(Some(shutdown_tx))));
        Ok(())
    });

    let app = builder
        .build(tauri::generate_context!())
        .expect("failed to build SkillDeck Tauri application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
            if let Some(state) = app_handle.try_state::<ShutdownSender>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(tx) = guard.take() {
                        let _ = tx.send(true);
                    }
                }
            }
        }
    });
}

fn build_native_hooks(app: tauri::AppHandle, shutdown_tx: watch::Sender<bool>) -> NativeHooks {
    let app_for_window = app.clone();
    let window_action = Arc::new(move |action: &str| -> std::result::Result<Value, String> {
        let action_owned = action.to_string();
        if action_owned == "start-dragging" {
            let app2 = app_for_window.clone();
            app_for_window
                .run_on_main_thread(move || {
                    if let Some(w) = app2.get_webview_window("main") {
                        let _ = w.start_dragging();
                    }
                })
                .map_err(|e| e.to_string())?;
            return Ok(json!({"ok": true}));
        }
        if action_owned == "close" {
            // Return HTTP response first, then close window on main thread after a short delay.
            let app2 = app_for_window.clone();
            let stx = shutdown_tx.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(200));
                let app3 = app2.clone();
                let _ = app2.run_on_main_thread(move || {
                    let _ = stx.send(true);
                    if let Some(w) = app3.get_webview_window("main") {
                        let _ = w.close();
                    } else {
                        app3.exit(0);
                    }
                });
            });
            return Ok(json!({"ok": true, "closing": true}));
        }

        let (tx, rx) = std::sync::mpsc::channel::<std::result::Result<Value, String>>();
        let app2 = app_for_window.clone();
        app_for_window
            .run_on_main_thread(move || {
                let res: std::result::Result<Value, String> = (|| {
                    let w = app2
                        .get_webview_window("main")
                        .ok_or_else(|| "main window not found".to_string())?;
                    match action_owned.as_str() {
                        "minimize" => w.minimize().map_err(|e| e.to_string())?,
                        "maximize" => w.maximize().map_err(|e| e.to_string())?,
                        "unmaximize" => w.unmaximize().map_err(|e| e.to_string())?,
                        "toggle-maximize" => {
                            let maxed = w.is_maximized().map_err(|e| e.to_string())?;
                            if maxed {
                                w.unmaximize().map_err(|e| e.to_string())?;
                            } else {
                                w.maximize().map_err(|e| e.to_string())?;
                            }
                            let now_maxed = w.is_maximized().unwrap_or(!maxed);
                            return Ok(json!({"ok": true, "maximized": now_maxed}));
                        }
                        "is-maximized" => {
                            let m = w.is_maximized().map_err(|e| e.to_string())?;
                            return Ok(json!({"ok": true, "maximized": m}));
                        }
                        other => return Err(format!("unsupported action {}", other)),
                    }
                    Ok(json!({"ok": true}))
                })();
                let _ = tx.send(res);
            })
            .map_err(|e| e.to_string())?;

        rx.recv_timeout(Duration::from_secs(5))
            .map_err(|e| format!("窗口操作超时或失败：{}", e))?
    });

    #[cfg(windows)]
    let pick_folder = {
        Some(Arc::new(
            move |initial: Option<String>| -> std::result::Result<Option<String>, String> {
                let mut dlg = rfd::FileDialog::new().set_title("选择 SkillDeck 目录");
                if let Some(p) = initial.filter(|s| !s.trim().is_empty()) {
                    if Path::new(&p).exists() {
                        dlg = dlg.set_directory(p);
                    }
                }
                Ok(dlg.pick_folder().map(|p| p.to_string_lossy().to_string()))
            },
        ) as skilldeck_server::NativeFolderFn)
    };
    #[cfg(not(windows))]
    let pick_folder: Option<skilldeck_server::NativeFolderFn> = None;

    let open_path = Arc::new(move |raw: &str| -> std::result::Result<(), String> {
        let p = Path::new(raw);
        if !p.exists() {
            return Err(format!("目录不存在：{}", raw));
        }
        let spawn_res = {
            #[cfg(target_os = "windows")]
            {
                std::process::Command::new("explorer.exe").arg(raw).spawn()
            }
            #[cfg(target_os = "macos")]
            {
                std::process::Command::new("open").arg(raw).spawn()
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                std::process::Command::new("xdg-open").arg(raw).spawn()
            }
        };
        spawn_res
            .map(|_| ())
            .map_err(|e| format!("打开系统文件管理器失败：{}", e))
    });

    NativeHooks {
        window_action: Some(window_action),
        pick_folder,
        open_path: Some(open_path),
    }
}

fn run_smoke_cli(args: &[String]) -> i32 {
    let get_val = |flag: &str| -> Option<String> {
        args.iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let out_path = get_val("--smoke-out")
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("skilldeck-gui-smoke.json"));
    let home = get_val("--smoke-home")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::temp_dir().join(format!("skilldeck-smoke-home-{}", Uuid::new_v4().simple()))
        });

    let rt = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(r) => r,
        Err(e) => {
            let _ = write_smoke_json(
                &out_path,
                &json!({"ok": false, "error": format!("runtime init failed: {}", e)}),
            );
            return 1;
        }
    };
    let result = rt.block_on(smoke_async(home.clone()));
    match result {
        Ok(mut v) => {
            if let Some(m) = v.as_object_mut() {
                m.insert(
                    "version".into(),
                    Value::String(env!("CARGO_PKG_VERSION").to_string()),
                );
                m.insert(
                    "commit".into(),
                    Value::String(
                        option_env!("SKILLDECK_GIT_COMMIT")
                            .unwrap_or("unknown")
                            .to_string(),
                    ),
                );
                m.insert(
                    "builtAt".into(),
                    Value::String(
                        option_env!("SKILLDECK_BUILD_DATE")
                            .unwrap_or("unknown")
                            .to_string(),
                    ),
                );
                m.insert(
                    "home".into(),
                    Value::String(home.to_string_lossy().to_string()),
                );
            }
            if let Err(e) = write_smoke_json(&out_path, &v) {
                eprintln!("failed to write smoke out: {}", e);
                return 1;
            }
            std::process::exit(0);
        }
        Err(msg) => {
            let _ = write_smoke_json(
                &out_path,
                &json!({
                    "ok": false,
                    "error": msg,
                    "version": env!("CARGO_PKG_VERSION"),
                    "commit": option_env!("SKILLDECK_GIT_COMMIT").unwrap_or("unknown"),
                }),
            );
            eprintln!("SkillDeck smoke failed: {}", msg);
            1
        }
    }
}

fn write_smoke_json(path: &Path, v: &Value) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(
        path,
        serde_json::to_string_pretty(v).unwrap_or_else(|_| "{}".into()),
    )
}

async fn smoke_git(args: &[&str], cwd: &Path) -> std::result::Result<(), String> {
    let out = Command::new("git")
        .args(args)
        .current_dir(cwd)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(|e| format!("git spawn failed: {}", e))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!(
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        ))
    }
}

async fn smoke_async(home: PathBuf) -> std::result::Result<Value, String> {
    std::fs::create_dir_all(&home).map_err(|e| e.to_string())?;
    let fixture = home.join("fixture-src");
    for (rel, fm) in [
        (
            "skills/pdf-extract/SKILL.md",
            "---\nname: pdf-extract\ndescription: Extract tables and structured text from PDF documents.\nversion: 1.2.0\ntags: [pdf, parser]\ngroup: 文档\n---\n\n# PDF Extract\n\nSmoke fixture skill body.\n",
        ),
        (
            "skills/code-review-pro/SKILL.md",
            "---\nname: code-review-pro\ndescription: Review patches for concurrency and edge cases.\nversion: 2.0.1\ntags: [git, review]\ngroup: 开发\n---\n\n# Code Review Pro\n",
        ),
    ] {
        let p = fixture.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
        std::fs::write(&p, fm).map_err(|e| e.to_string())?;
    }
    std::fs::create_dir_all(&fixture).map_err(|e| e.to_string())?;
    smoke_git(&["init", "-b", "main"], &fixture).await?;
    smoke_git(&["config", "user.name", "Smoke Fixture"], &fixture).await?;
    smoke_git(&["config", "user.email", "smoke@skilldeck.local"], &fixture).await?;
    smoke_git(&["add", "."], &fixture).await?;
    smoke_git(&["commit", "-m", "fixture"], &fixture).await?;

    let file_url = url::Url::from_file_path(&fixture)
        .map_err(|_| "cannot build file url".to_string())?
        .to_string();

    let engine = Engine::new(EngineOptions {
        home: Some(home.join("engine-home")),
        mode: "tauri-smoke".to_string(),
        seed_default_repo: false,
        auto_sync_on_start: false,
    })
    .map_err(|e| e.message)?;
    engine
        .add_repo(
            AddRepoRequest {
                url: file_url,
                branch: "main".to_string(),
                alias: "Smoke Fixture".to_string(),
                auto_sync: false,
            },
            false,
        )
        .await
        .map_err(|e| e.message)?;
    let snap = engine.snapshot().map_err(|e| e.message)?;
    let repo_id = snap.repos[0].id.clone();
    engine
        .sync_repo_now(&repo_id)
        .await
        .map_err(|e| e.message)?;

    let token = format!("smoke-{}", Uuid::new_v4().simple());
    let (listener, addr) = bind_listener("127.0.0.1:0").await.map_err(|e| e.message)?;
    let base = format!("http://{}", addr);
    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let eng2 = engine.clone();
    let tok2 = token.clone();
    let server_task = tokio::spawn(async move {
        serve_on_listener(
            eng2,
            listener,
            ServeOptions {
                mode: "tauri-smoke".to_string(),
                auth_token: Some(tok2),
                native: NativeHooks::default(),
            },
            Some(shutdown_rx),
        )
        .await
    });

    let http = reqwest::Client::new();
    let health = http
        .get(format!("{}/api/health", base))
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| format!("health request failed: {}", e))?;
    if !health.status().is_success() {
        return Err(format!("health status {}", health.status()));
    }

    let html = http
        .get(format!("{}/", base))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    if !html.contains("SkillDeck") {
        return Err("embedded index.html does not contain SkillDeck brand".to_string());
    }

    let pub_resp = http
        .post(format!("{}/api/publish", base))
        .header("x-skilldeck-token", &token)
        .json(&json!({"confirmRisks": true}))
        .send()
        .await
        .map_err(|e| format!("publish request failed: {}", e))?;
    if pub_resp.status() != 202 {
        let st = pub_resp.status();
        let body = pub_resp.text().await.unwrap_or_default();
        return Err(format!("publish status {}: {}", st, body));
    }

    let deadline = std::time::Instant::now() + Duration::from_secs(60);
    let final_state = loop {
        let st = http
            .get(format!("{}/api/state", base))
            .header("x-skilldeck-token", &token)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json::<Value>()
            .await
            .map_err(|e| e.to_string())?;
        if !st["publishJob"]["running"].as_bool().unwrap_or(false) {
            break st;
        }
        if std::time::Instant::now() > deadline {
            return Err("publish timed out".to_string());
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    };

    let published_count = final_state["published"]["skills"]
        .as_array()
        .map(|a| a.len())
        .unwrap_or(0);
    let last_error = final_state["publishJob"]["lastError"]
        .as_str()
        .unwrap_or("")
        .to_string();
    if published_count < 2 || !last_error.is_empty() {
        return Err(format!(
            "publish did not yield expected skills: count={} err={}",
            published_count, last_error
        ));
    }

    let search = http
        .get(format!("{}/api/skills?q=pdf", base))
        .header("x-skilldeck-token", &token)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json::<Value>()
        .await
        .map_err(|e| e.to_string())?;
    let hits = search["items"].as_array().map(|a| a.len()).unwrap_or(0);
    if hits < 1 {
        return Err("expected search to find pdf-extract after publish".to_string());
    }

    let _ = shutdown_tx.send(true);
    let _ = tokio::time::timeout(Duration::from_secs(5), server_task).await;

    Ok(json!({
        "ok": true,
        "http_ok": true,
        "embedded_frontend_ok": true,
        "published_skills": published_count,
        "search_hits": hits,
        "catalog_version": final_state["published"]["versionLabel"],
        "catalog_commit": final_state["published"]["commit"],
    }))
}

fn chrono_now_string() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| format!("{}s unix", d.as_secs()))
        .unwrap_or_else(|_| "unknown".to_string())
}

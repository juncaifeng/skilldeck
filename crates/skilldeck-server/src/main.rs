use std::path::PathBuf;

use clap::Parser;
use skilldeck_core::{Engine, EngineOptions};
use skilldeck_server::{serve_tcp, NativeHooks, ServeOptions};

#[derive(Parser, Debug)]
#[command(
    name = "skilldeck-server",
    version,
    about = "SkillDeck HTTP server with built-in admin & consumer UI"
)]
struct Args {
    /// Bind host (Docker default 0.0.0.0)
    #[arg(long, default_value = "0.0.0.0")]
    host: String,
    /// Bind port
    #[arg(long, default_value_t = 8080)]
    port: u16,
    /// SkillDeck data home directory (overrides SKILLDECK_HOME)
    #[arg(long)]
    home: Option<PathBuf>,
    /// Optional auth token for /api endpoints (defaults to SKILLDECK_AUTH_TOKEN)
    #[arg(long)]
    auth_token: Option<String>,
    /// Run local self-check and exit (prints JSON)
    #[arg(long)]
    self_check: bool,
    /// Do not auto-sync configured repos at startup
    #[arg(long)]
    no_auto_sync: bool,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let args = Args::parse();
    let token = args
        .auth_token
        .or_else(|| std::env::var("SKILLDECK_AUTH_TOKEN").ok())
        .filter(|s| !s.trim().is_empty());
    let mode = std::env::var("SKILLDECK_MODE").unwrap_or_else(|_| "docker".to_string());

    let engine = match Engine::new(EngineOptions {
        home: args.home,
        mode: mode.clone(),
        seed_default_repo: true,
        auto_sync_on_start: !args.no_auto_sync,
    }) {
        Ok(e) => e,
        Err(e) => {
            eprintln!("启动失败：{}", e.message);
            std::process::exit(1);
        }
    };

    if args.self_check {
        let checks = engine.doctor().await;
        let all_ok = checks.iter().all(|c| c.ok);
        let out = serde_json::json!({
            "ok": all_ok,
            "version": env!("CARGO_PKG_VERSION"),
            "home": engine.home().to_string_lossy(),
            "checks": checks,
        });
        println!("{}", serde_json::to_string_pretty(&out).unwrap_or_default());
        std::process::exit(if all_ok { 0 } else { 1 });
    }

    if mode == "docker" && token.is_none() {
        tracing::warn!("SKILLDECK_AUTH_TOKEN 未设置：管理端 API 无令牌保护。仅建议在可信内网或本机映射端口使用。");
    }

    engine.spawn_startup_autosync();
    let bind = format!("{}:{}", args.host, args.port);
    if let Err(e) = serve_tcp(
        engine,
        &bind,
        ServeOptions {
            mode,
            auth_token: token,
            native: NativeHooks::default(),
        },
        None,
        None,
    )
    .await
    {
        eprintln!("服务退出：{}", e.message);
        std::process::exit(1);
    }
}

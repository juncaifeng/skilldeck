use clap::Parser;
use skilldeck_cli::Cli;

#[tokio::main]
async fn main() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("warn")),
        )
        .try_init();
    let cli = Cli::parse();
    let code = skilldeck_cli::execute(cli, &mut std::io::stdout(), &mut std::io::stderr()).await;
    std::process::exit(code);
}

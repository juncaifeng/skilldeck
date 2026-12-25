use std::path::PathBuf;

use clap::Parser;
use skilldeck_cli::Cli;

struct TempDir(PathBuf);
impl TempDir {
    fn new(label: &str) -> Self {
        let p = std::env::temp_dir().join(format!(
            "skilldeck-cli-{label}-{}",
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

async fn run(args: &[&str]) -> (i32, String, String) {
    let cli = Cli::try_parse_from(std::iter::once("skills").chain(args.iter().copied())).unwrap();
    let mut out = Vec::new();
    let mut err = Vec::new();
    let code = skilldeck_cli::execute(cli, &mut out, &mut err).await;
    (
        code,
        String::from_utf8_lossy(&out).to_string(),
        String::from_utf8_lossy(&err).to_string(),
    )
}

#[tokio::test]
async fn cli_end_to_end_against_local_fixture() {
    let tmp = TempDir::new("flow");
    let home_str = tmp.0.join("home").to_string_lossy().to_string();
    let repo = tmp.0.join("repo");
    std::fs::create_dir_all(repo.join("pdf-extract")).unwrap();
    std::fs::write(
        repo.join("pdf-extract/SKILL.md"),
        "---\nname: cli-pdf-extract\ndescription: CLI fixture pdf skill.\nversion: 3.1.4\ntags: [pdf]\n---\n# CLI PDF Skill\nUse pdf tool.\n",
    )
    .unwrap();
    for args in [
        vec!["init", "-b", "main"],
        vec!["config", "user.name", "CLI Test"],
        vec!["config", "user.email", "cli@skilldeck.local"],
        vec!["add", "."],
        vec!["commit", "-m", "init"],
    ] {
        let st = std::process::Command::new("git")
            .args(&args)
            .current_dir(&repo)
            .status()
            .unwrap();
        assert!(st.success());
    }
    let path_s = repo.to_string_lossy().replace('\\', "/");
    let url = if path_s.starts_with('/') {
        format!("file://{}", path_s)
    } else {
        format!("file:///{}", path_s)
    };

    let (c, vout, _) = run(&["--version"]).await;
    assert_eq!(c, 0);
    assert!(vout.contains(&format!("skills {}", env!("CARGO_PKG_VERSION"))));

    let (c, dout, derr) = run(&["--home", &home_str, "doctor"]).await;
    assert_eq!(c, 0, "doctor failed: {dout}\n{derr}");

    let (c, _, aerr) = run(&[
        "--home",
        &home_str,
        "repo",
        "add",
        &url,
        "--branch",
        "main",
        "--alias",
        "CliFixture",
    ])
    .await;
    assert_eq!(c, 0, "repo add failed: {aerr}");

    // Use specific filter so seeded idle official repo is never touched.
    let (c, _, serr) = run(&["--home", &home_str, "repo", "sync", "CliFixture"]).await;
    assert_eq!(c, 0, "repo sync failed: {serr}");

    let (c, pout, perr) = run(&["--home", &home_str, "publish", "--yes"]).await;
    assert_eq!(c, 0, "publish failed: {pout}\n{perr}");
    assert!(pout.contains("统一目录已原子发布"));

    let (c, sr, _) = run(&["--home", &home_str, "search", "cli-pdf"]).await;
    assert_eq!(c, 0);
    assert!(sr.contains("cli-pdf-extract"));

    let (c, uout, _) = run(&[
        "--home",
        &home_str,
        "use",
        "cli-pdf-extract",
        "--format",
        "json",
        "--no-copy",
    ])
    .await;
    assert_eq!(c, 0);
    let v: serde_json::Value = serde_json::from_str(&uout).unwrap();
    assert_eq!(v["skill_id"], "cli-pdf-extract");

    let (c, raw, _) = run(&["--home", &home_str, "use", "cli-pdf-extract", "--raw"]).await;
    assert_eq!(c, 0);
    assert!(raw.contains("# CLI PDF Skill"));

    let (c, _, _) = run(&["--home", &home_str, "config", "set", "storage", "local"]).await;
    assert_eq!(c, 0);
    let (c, _, _) = run(&[
        "--home",
        &home_str,
        "config",
        "set",
        "storage.minio.endpoint",
        "http://192.0.2.10:9000",
    ])
    .await;
    assert_eq!(c, 0);
    let (c, cfgout, _) = run(&["--home", &home_str, "config", "get"]).await;
    assert_eq!(c, 0);
    assert!(cfgout.contains("http://192.0.2.10:9000"), "{cfgout}");
}

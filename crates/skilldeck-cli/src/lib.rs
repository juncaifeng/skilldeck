use std::io::{IsTerminal, Write};
use std::path::PathBuf;
use std::process::Stdio;

use clap::{ArgAction, CommandFactory, Parser, Subcommand};
use serde_json::{json, Value};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use skilldeck_core::config::{
    config_to_safe_toml, repo_short_from_url, validate_branch, validate_git_url,
};
use skilldeck_core::model::{Repo, Skill, SkillQuery};
use skilldeck_core::state::backend_label;
use skilldeck_core::{Engine, EngineOptions};
use skilldeck_server::{serve_tcp, NativeHooks, ServeOptions};

#[derive(Parser, Debug)]
#[command(
    name = "skills",
    about = "SkillDeck CLI — 与桌面端共用同一 Rust 内核，适合脚本、CI 与 Agent 调用",
    disable_version_flag = true,
    disable_help_subcommand = true
)]
pub struct Cli {
    /// SkillDeck 数据目录（默认 ~/.skilldeck 或 SKILLDECK_HOME）
    #[arg(long, global = true, value_name = "DIR")]
    pub home: Option<PathBuf>,
    /// 以 JSON 格式输出（便于脚本解析）
    #[arg(long, global = true)]
    pub json: bool,
    /// 显示详细版本信息（版本、commit、构建时间）
    #[arg(long = "version", short = 'V', short_alias = 'v', global = true, action = ArgAction::SetTrue)]
    pub version_flag: bool,
    #[command(subcommand)]
    pub command: Option<Commands>,
}

#[derive(Subcommand, Debug)]
pub enum Commands {
    /// 显示帮助
    Help,
    /// 显示版本与构建信息
    Version,
    /// 检查 Git、对象存储与索引服务真实连通性
    Doctor,
    /// 仓库源管理
    Repo {
        #[command(subcommand)]
        cmd: RepoCmd,
    },
    /// 列出当前已发布（或 --candidate 候选）Skills
    List {
        #[arg(long)]
        candidate: bool,
    },
    /// 按关键词、ID 或标签检索已发布的 Skills
    Search {
        #[arg(required = true, num_args = 1..)]
        query: Vec<String>,
        #[arg(long, default_value_t = 20)]
        limit: usize,
    },
    /// 查看单个 Skill 的版本、来源与元数据（--raw 输出 SKILL.md 原文）
    Info {
        id: String,
        #[arg(long)]
        candidate: bool,
        #[arg(long)]
        raw: bool,
    },
    /// 解析调用对象（默认 JSON）并输出；--copy 强制写剪贴板；--raw 直接输出 SKILL.md 正文
    Use {
        id: String,
        #[arg(long, default_value = "json")]
        format: String,
        #[arg(long)]
        copy: bool,
        #[arg(long)]
        no_copy: bool,
        #[arg(long)]
        raw: bool,
    },
    /// 查看或修改配置（TOML 持久化到 config.toml，热重载生效）
    Config {
        #[command(subcommand)]
        cmd: ConfigCmd,
    },
    /// 将管理端候选原子发布到使用端统一目录
    Publish {
        /// 跳过风险确认（CI / 非交互环境必需）
        #[arg(long)]
        yes: bool,
    },
    /// 启动内置 HTTP 服务（自带使用端与管理端 Web UI）
    Serve {
        #[arg(long, default_value = "0.0.0.0")]
        host: String,
        #[arg(long, default_value_t = 8080)]
        port: u16,
        #[arg(long)]
        auth_token: Option<String>,
    },
}

#[derive(Subcommand, Debug)]
pub enum RepoCmd {
    /// 列出已配置的 Git 仓库及最近同步状态
    List,
    /// 克隆 Git 仓库并扫描 SKILL.md
    Add {
        url: String,
        #[arg(long, default_value = "main")]
        branch: String,
        #[arg(long = "alias", alias = "name")]
        alias: Option<String>,
        #[arg(long)]
        no_sync: bool,
        #[arg(long)]
        no_auto_sync: bool,
    },
    /// 增量同步指定仓库；省略参数时同步全部仓库
    Sync { target: Option<String> },
    /// 从管理端候选移除仓库源（已发布目录在下次发布前不受影响）
    Remove { target: String },
}

#[derive(Subcommand, Debug)]
pub enum ConfigCmd {
    /// 查看当前 Storage / Metadata 配置（TOML）
    Get {
        #[arg(long)]
        show_secrets: bool,
    },
    /// 修改配置：storage minio|local、metadata meilisearch|localjson，或 <点路径> <值>
    Set {
        #[arg(required = true, num_args = 2..=3)]
        args: Vec<String>,
    },
}

fn build_info_line(tool: &str) -> String {
    format!(
        "{} {} (commit {}, build {}, {}-{})",
        tool,
        env!("CARGO_PKG_VERSION"),
        option_env!("SKILLDECK_GIT_COMMIT").unwrap_or("unknown"),
        option_env!("SKILLDECK_BUILD_DATE").unwrap_or("unknown"),
        std::env::consts::OS,
        std::env::consts::ARCH
    )
}

fn pad_end(s: &str, width: usize) -> String {
    let len = s.chars().count();
    if len >= width {
        s.to_string()
    } else {
        format!("{}{}", s, " ".repeat(width - len))
    }
}

fn short_commit(c: &str) -> String {
    if c.is_empty() {
        "-".to_string()
    } else {
        c.chars().take(7).collect()
    }
}

fn version_label(s: &Skill) -> String {
    if s.version.is_empty() {
        "@rev".to_string()
    } else {
        format!("v{}", s.version)
    }
}

fn status_text(r: &Repo) -> &'static str {
    if !r.enabled {
        "未纳入"
    } else {
        match r.status.as_str() {
            "syncing" => "同步中",
            "synced" => "已同步",
            "failed" => "同步失败",
            _ => "待同步",
        }
    }
}

fn print_json(out: &mut dyn Write, v: &Value) {
    let _ = writeln!(
        out,
        "{}",
        serde_json::to_string_pretty(v).unwrap_or_else(|_| "{}".into())
    );
}

pub async fn execute(cli: Cli, out: &mut dyn Write, err: &mut dyn Write) -> i32 {
    if cli.version_flag || matches!(cli.command, Some(Commands::Version)) {
        let _ = writeln!(out, "{}", build_info_line("skills"));
        let _ = writeln!(
            out,
            "tauri-skill-runtime · git-cli · storage=minio/local · metadata=meilisearch/localjson"
        );
        return 0;
    }

    let cmd = match cli.command {
        None => Commands::Help,
        Some(Commands::Help) => Commands::Help,
        Some(other) => other,
    };

    if matches!(cmd, Commands::Help) {
        let mut c = Cli::command();
        let _ = writeln!(
            out,
            "SkillDeck CLI v{} — 与桌面端共用同一 Rust 内核，适合脚本与 CI 调用",
            env!("CARGO_PKG_VERSION")
        );
        let _ = writeln!(out);
        let _ = writeln!(out, "{}", c.render_long_help());
        return 0;
    }

    if let Commands::Serve {
        host,
        port,
        auth_token,
    } = &cmd
    {
        return run_serve(
            cli.home.clone(),
            host.clone(),
            *port,
            auth_token.clone(),
            out,
            err,
        )
        .await;
    }

    let engine = match Engine::new(EngineOptions {
        home: cli.home.clone(),
        mode: "cli".to_string(),
        seed_default_repo: true,
        auto_sync_on_start: false,
    }) {
        Ok(e) => e,
        Err(e) => {
            let _ = writeln!(err, "错误：{}", e.message);
            return 1;
        }
    };

    match cmd {
        Commands::Doctor => match engine.get_config() {
            Ok(cfg) => {
                let checks = engine.doctor().await;
                let all_ok = checks.iter().all(|c| c.ok);
                if cli.json {
                    print_json(
                        out,
                        &json!({
                            "ok": all_ok,
                            "config": cfg,
                            "checks": checks,
                        }),
                    );
                } else {
                    let _ = writeln!(out, "正在检查运行环境（全部执行真实请求与读写探针）…");
                    for c in &checks {
                        let mark = if c.ok { "✔" } else { "✘" };
                        let _ = writeln!(
                            out,
                            "  {} {} ({} ms) {}",
                            mark,
                            pad_end(&c.name, 30),
                            c.latency_ms,
                            c.detail
                        );
                    }
                    if all_ok {
                        let _ = writeln!(out, "所有核心依赖检查通过，可以正常同步、检索与调用。");
                    } else {
                        let _ = writeln!(err, "存在未通过的依赖检查，请根据上方 ✘ 项修复后重试。");
                    }
                }
                if all_ok {
                    0
                } else {
                    1
                }
            }
            Err(e) => {
                let _ = writeln!(err, "错误：{}", e.message);
                1
            }
        },

        Commands::Repo { cmd } => {
            match cmd {
                RepoCmd::List => {
                    let st = engine.snapshot();
                    match st {
                        Ok(s) => {
                            if cli.json {
                                print_json(
                                    out,
                                    &json!({ "count": s.repos.len(), "repos": s.repos }),
                                );
                            } else if s.repos.is_empty() {
                                let _ = writeln!(
                                    out,
                                    "当前尚未配置任何仓库。使用 skills repo add <url> 添加。"
                                );
                            } else {
                                let _ = writeln!(
                                    out,
                                    "共 {} 个已配置仓库（本地缓存位于 {}）：",
                                    s.repos.len(),
                                    engine.paths().repos_dir().display()
                                );
                                let _ = writeln!(
                                    out,
                                    "{}  {}  {}  {}  {}  {}",
                                    pad_end("REPOSITORY", 26),
                                    pad_end("BRANCH", 14),
                                    pad_end("COMMIT", 9),
                                    pad_end("STATUS", 9),
                                    pad_end("SYNCED", 17),
                                    "URL"
                                );
                                for r in &s.repos {
                                    let short = repo_short_from_url(&r.url, &r.name);
                                    let _ = writeln!(
                                        out,
                                        "{}  {}  {}  {}  {}  {}",
                                        pad_end(&short, 26),
                                        pad_end(&r.branch, 14),
                                        pad_end(&short_commit(&r.commit), 9),
                                        pad_end(status_text(r), 9),
                                        pad_end(&r.last_sync, 17),
                                        r.url
                                    );
                                    if !r.error.is_empty() {
                                        let _ = writeln!(err, "  ↳ {} 错误：{}", short, r.error);
                                    }
                                }
                            }
                            0
                        }
                        Err(e) => fail(err, &e.message, cli.json),
                    }
                }
                RepoCmd::Add {
                    url,
                    branch,
                    alias,
                    no_sync,
                    no_auto_sync,
                } => {
                    if let Err(m) = validate_git_url(&url) {
                        let _ = writeln!(err, "错误：{}", m);
                        let _ = writeln!(
                            err,
                            "示例：skills repo add https://github.com/org/skills.git --branch main"
                        );
                        return 1;
                    }
                    if let Err(m) = validate_branch(&branch) {
                        let _ = writeln!(err, "错误：{}", m);
                        return 1;
                    }
                    let alias_str = alias.unwrap_or_default();
                    let repo = match engine
                        .add_repo(
                            skilldeck_core::model::AddRepoRequest {
                                url: url.clone(),
                                branch: branch.clone(),
                                alias: alias_str,
                                auto_sync: !no_auto_sync,
                            },
                            false,
                        )
                        .await
                    {
                        Ok(r) => r,
                        Err(e) => return fail(err, &e.message, cli.json),
                    };
                    let _ = writeln!(
                        err,
                        "→ 已添加仓库候选：{}（分支 {}）",
                        repo.name, repo.branch
                    );
                    if no_sync {
                        if cli.json {
                            print_json(out, &json!({"repo": repo, "synced": false}));
                        } else {
                            let _ = writeln!(
                                out,
                                "✔ 已添加仓库（未同步）。执行 skills repo sync 拉取索引。"
                            );
                        }
                        return 0;
                    }
                    let _ = writeln!(err, "$ git clone --depth 1 --branch {} {}", branch, url);
                    match engine.sync_repo_now(&repo.id).await {
                        Ok(synced) => {
                            let snap = engine.snapshot().unwrap();
                            let count = snap
                                .skills
                                .iter()
                                .filter(|s| s.repo_id == synced.id)
                                .count();
                            if cli.json {
                                print_json(
                                    out,
                                    &json!({"repo": synced, "skillCount": count, "synced": true}),
                                );
                            } else {
                                let _ = writeln!(out, "✔ 已拉取 SKILL.md 并写入候选索引：共发现 {} 个 Skills，提交 {}", count, short_commit(&synced.commit));
                                let _ = writeln!(
                                    out,
                                    "提示：候选索引已就绪，运行 skills publish 原子发布到使用端。"
                                );
                            }
                            0
                        }
                        Err(e) => {
                            if cli.json {
                                print_json(
                                    out,
                                    &json!({"ok": false, "error": e.message, "repoId": repo.id}),
                                );
                            }
                            let _ = writeln!(
                                err,
                                "错误：仓库同步失败（仓库已保留在列表中，可修正后重试）：{}",
                                e.message
                            );
                            1
                        }
                    }
                }
                RepoCmd::Sync { target } => {
                    let _ = writeln!(err, "正在同步仓库…");
                    match engine.sync_all_now(target.as_deref()).await {
                        Ok(rows) => {
                            let ok_count = rows.iter().filter(|r| r.error.is_none()).count();
                            let fail_count = rows.len() - ok_count;
                            if cli.json {
                                print_json(
                                    out,
                                    &json!({
                                        "ok": fail_count == 0,
                                        "synced": ok_count,
                                        "failed": fail_count,
                                        "results": rows.iter().map(|r| json!({
                                            "repo": r.repo,
                                            "error": r.error,
                                        })).collect::<Vec<_>>()
                                    }),
                                );
                            } else {
                                for row in &rows {
                                    let r = &row.repo;
                                    match &row.error {
                                        None => {
                                            let _ =
                                                writeln!(out, "→ 同步 {} ({})", r.name, r.branch);
                                            let _ = writeln!(
                                                out,
                                                "  ✔ 已刷新索引  commit {}  {}",
                                                short_commit(&r.commit),
                                                status_text(r)
                                            );
                                        }
                                        Some(e) => {
                                            let _ =
                                                writeln!(out, "→ 同步 {} ({})", r.name, r.branch);
                                            let _ = writeln!(err, "  ✘ 同步失败：{}", e);
                                        }
                                    }
                                }
                                let _ = writeln!(
                                out,
                                "完成：成功 {} 个，失败 {} 个。候选索引已刷新；执行 skills publish 发布到使用端。",
                                ok_count, fail_count
                            );
                            }
                            if fail_count == 0 {
                                0
                            } else {
                                1
                            }
                        }
                        Err(e) => fail(err, &e.message, cli.json),
                    }
                }
                RepoCmd::Remove { target } => match engine.remove_repo(&target).await {
                    Ok(r) => {
                        if cli.json {
                            print_json(out, &json!({"ok": true, "removed": r}));
                        } else {
                            let _ = writeln!(out, "✔ 已将「{}」移出候选源（尚未发布）", r.name);
                            let _ = writeln!(out, "使用端当前仍保留旧目录，运行 skills publish 后才会下线对应 Skills。");
                        }
                        0
                    }
                    Err(e) => fail(err, &e.message, cli.json),
                },
            }
        }

        Commands::List { candidate } => {
            let res = if candidate {
                engine.candidate_skills().map(|items| {
                    let n = items.len();
                    (items, n)
                })
            } else {
                engine.snapshot().map(|s| {
                    let n = s.published.skills.len();
                    (s.published.skills, n)
                })
            };
            match res {
                Ok((items, total)) => {
                    let label = if candidate { "候选" } else { "已发布" };
                    if cli.json {
                        print_json(
                            out,
                            &json!({ "scope": if candidate { "candidate" } else { "published" }, "count": total, "items": items }),
                        );
                    } else {
                        let snap = engine.snapshot().ok();
                        let ver = snap.map(|s| s.published.version_label).unwrap_or_default();
                        if items.is_empty() {
                            let _ = writeln!(
                                out,
                                "当前没有{} Skills。{}",
                                label,
                                if candidate {
                                    "请先使用 skills repo add / sync 添加并同步仓库。"
                                } else {
                                    "请先在管理端同步候选并执行 skills publish 发布统一目录。"
                                }
                            );
                        } else {
                            let _ = writeln!(
                                out,
                                "{} Skills 共 {} 个{}：",
                                label,
                                total,
                                if candidate {
                                    String::new()
                                } else {
                                    format!("（目录 {}）", ver)
                                }
                            );
                            let _ = writeln!(
                                out,
                                "{}  {}  {}",
                                pad_end("ID", 28),
                                pad_end("VERSION", 10),
                                "仓库 / 名称"
                            );
                            for s in &items {
                                let repo_name = engine
                                    .find_repo(&s.repo_id)
                                    .await
                                    .map(|r| r.name)
                                    .unwrap_or_else(|_| s.repo_id.clone());
                                let ver_s = if s.version.is_empty() {
                                    "-".to_string()
                                } else {
                                    format!("v{}", s.version)
                                };
                                let _ = writeln!(
                                    out,
                                    "{}  {}  {}  {}",
                                    pad_end(&s.id, 28),
                                    pad_end(&ver_s, 10),
                                    pad_end(&repo_name, 18),
                                    s.title
                                );
                            }
                        }
                    }
                    0
                }
                Err(e) => fail(err, &e.message, cli.json),
            }
        }

        Commands::Search { query, limit } => {
            let q = query.join(" ");
            let res = engine
                .search_published(&SkillQuery {
                    scope: Some("published".to_string()),
                    q: Some(q.clone()),
                    repo_id: None,
                    group: None,
                    sort: Some("updated".to_string()),
                    limit: Some(limit),
                })
                .await;
            match res {
                Ok(r) => {
                    if cli.json {
                        print_json(out, &serde_json::to_value(&r).unwrap_or_else(|_| json!({})));
                    } else {
                        let engine_desc = match r.engine.as_str() {
                            "meilisearch" => {
                                if r.hybrid {
                                    "Meilisearch 混合检索（关键词 + 向量语义）"
                                } else {
                                    "Meilisearch 检索"
                                }
                            }
                            "local-fallback" => "本地快照降级过滤",
                            _ => "Local JSON / 本地全文与标签过滤",
                        };
                        let _ = writeln!(out, "查询 \"{}\" · {}…", q, engine_desc);
                        if r.degraded && !r.warning.is_empty() {
                            let _ = writeln!(err, "警告：{}", r.warning);
                        }
                        if r.items.is_empty() {
                            let _ = writeln!(out, "未找到与 \"{}\" 匹配的已发布 Skill。", q);
                        } else {
                            let _ = writeln!(
                                out,
                                "找到 {} 个匹配结果（耗时 {:.2} ms）：",
                                r.total, r.took_ms
                            );
                            for (i, s) in r.items.iter().enumerate() {
                                let _ = writeln!(
                                    out,
                                    "  {}. {}  {}  [{}]  {}",
                                    i + 1,
                                    s.id,
                                    version_label(s),
                                    s.tags.join(", "),
                                    s.uid
                                );
                                let _ = writeln!(out, "      {}", s.desc);
                            }
                            let _ = writeln!(out, "提示：运行 skills use <id> 生成调用对象，或 skills use <id> --raw 读取 SKILL.md。");
                        }
                    }
                    0
                }
                Err(e) => fail(err, &e.message, cli.json),
            }
        }

        Commands::Info { id, candidate, raw } => {
            let det = engine.skill_detail(&id).await;
            match det {
                Ok(d) => {
                    if !candidate && !d.published && !raw && !cli.json {
                        let _ = writeln!(
                            err,
                            "提示：该 Skill 当前仅在候选索引中，尚未发布到使用端统一目录。"
                        );
                    }
                    if raw {
                        let _ = write!(out, "{}", d.content);
                        if !d.content.ends_with('\n') {
                            let _ = writeln!(out);
                        }
                    } else if cli.json {
                        print_json(out, &serde_json::to_value(&d).unwrap_or_else(|_| json!({})));
                    } else {
                        let ver = if d.skill.version.is_empty() {
                            format!("commit {}", short_commit(&d.repo_info.commit))
                        } else {
                            format!("v{}", d.skill.version)
                        };
                        let _ = writeln!(out, "{} ({} @ {})", d.skill.title, d.skill.id, ver);
                        let _ = writeln!(
                            out,
                            "  {}",
                            if d.skill.desc.is_empty() {
                                "（未提供 description）"
                            } else {
                                d.skill.desc.as_str()
                            }
                        );
                        let _ = writeln!(out, "  UID      {}", d.skill.uid);
                        let _ = writeln!(out, "  标签     {}", d.skill.tags.join(", "));
                        let _ = writeln!(out, "  分类     {}", d.skill.group);
                        let _ = writeln!(
                            out,
                            "  来源     {} @ {} ({})",
                            d.repo_info.short,
                            short_commit(&d.repo_info.commit),
                            d.repo_info.branch
                        );
                        let _ = writeln!(out, "  路径     {}", d.skill.path);
                        if !d.skill.storage_entry.is_empty() {
                            let _ = writeln!(out, "  存储位置 {}", d.skill.storage_entry);
                        }
                        let _ = writeln!(out, "  读取自   {}", d.content_source);
                    }
                    0
                }
                Err(e) => fail(err, &e.message, cli.json),
            }
        }

        Commands::Use {
            id,
            format,
            copy,
            no_copy,
            raw,
        } => {
            if raw {
                return match engine.skill_detail(&id).await {
                    Ok(d) if d.published => {
                        let _ = write!(out, "{}", d.content);
                        if !d.content.ends_with('\n') {
                            let _ = writeln!(out);
                        }
                        0
                    }
                    Ok(_) => {
                        let _ = writeln!(err, "错误：Skill {} 尚未发布到使用端目录。", id);
                        1
                    }
                    Err(e) => fail(err, &e.message, cli.json),
                };
            }
            let fmt = if matches!(format.as_str(), "id" | "slash" | "json") {
                format.as_str()
            } else {
                let _ = writeln!(err, "错误：--format 只支持 json、id 或 slash。");
                return 1;
            };
            match engine.invoke(&id, fmt).await {
                Ok((text, value)) => {
                    if cli.json && fmt != "json" {
                        print_json(out, &value);
                    } else {
                        let _ = writeln!(out, "{}", text);
                    }
                    let want_copy = !no_copy && (copy || std::io::stdout().is_terminal());
                    if want_copy {
                        match copy_to_clipboard(&text).await {
                            Ok(_) => {
                                let _ = writeln!(err, "✔ 调用对象已生成并复制到剪贴板。");
                            }
                            Err(e) => {
                                let _ = writeln!(
                                    err,
                                    "提示：调用对象已输出到标准输出；未写入剪贴板（{}）。",
                                    e
                                );
                            }
                        }
                    }
                    0
                }
                Err(e) => fail(err, &e.message, cli.json),
            }
        }

        Commands::Config { cmd } => match cmd {
            ConfigCmd::Get { show_secrets } => match engine.get_config() {
                Ok(cfg) => {
                    if cli.json {
                        print_json(
                            out,
                            &serde_json::to_value(&cfg).unwrap_or_else(|_| json!({})),
                        );
                    } else {
                        let _ = writeln!(out, "# {}", engine.paths().config_file().display());
                        let _ = write!(out, "{}", config_to_safe_toml(&cfg, show_secrets));
                    }
                    0
                }
                Err(e) => fail(err, &e.message, cli.json),
            },
            ConfigCmd::Set { args } => {
                let (key, value) = match resolve_config_key(&args) {
                    Ok(kv) => kv,
                    Err(m) => {
                        let _ = writeln!(err, "错误：{}", m);
                        let _ = writeln!(err, "支持的写法：");
                        let _ = writeln!(err, "  skills config set storage minio|local");
                        let _ = writeln!(err, "  skills config set metadata meilisearch|localjson");
                        let _ = writeln!(
                            err,
                            "  skills config set storage.minio.endpoint http://127.0.0.1:9000"
                        );
                        return 1;
                    }
                };
                match engine.set_config_value(&key, &value) {
                    Ok(cfg) => {
                        if cli.json {
                            print_json(
                                out,
                                &json!({"ok": true, "key": key, "value": value, "savedConfig": cfg}),
                            );
                        } else {
                            let _ = writeln!(out, "✔ 已更新配置 {} = \"{}\"（已写入 config.toml，下次请求热加载生效）", key, value);
                            if key == "storage.backend" {
                                let _ = writeln!(
                                    out,
                                    "  当前存储后端：{}（运行 skills doctor 检查连通性）",
                                    cfg.storage.backend
                                );
                            }
                            if key == "metadata.backend" {
                                let _ = writeln!(
                                    out,
                                    "  当前元数据后端：{}（运行 skills doctor 检查连通性）",
                                    cfg.metadata.backend
                                );
                            }
                            let _ = writeln!(out, "  提示：后端切换在 skills publish 发布后才会作用于使用端统一目录。");
                        }
                        0
                    }
                    Err(e) => fail_with_fields(err, &e),
                }
            }
        },

        Commands::Publish { yes } => run_publish(&engine, yes, cli.json, out, err).await,

        Commands::Help | Commands::Version | Commands::Serve { .. } => 0,
    }
}

fn fail(err: &mut dyn Write, msg: &str, _json: bool) -> i32 {
    let _ = writeln!(err, "错误：{}", msg);
    1
}

fn fail_with_fields(err: &mut dyn Write, e: &skilldeck_core::CoreError) -> i32 {
    let _ = writeln!(err, "错误：{}", e.message);
    for fe in &e.field_errors {
        let _ = writeln!(err, "  - {}: {}", fe.field, fe.message);
    }
    1
}

fn resolve_config_key(args: &[String]) -> std::result::Result<(String, String), String> {
    if args.len() == 2 {
        if args[0] == "storage" {
            let second = args[1].to_lowercase();
            if second != "minio" && second != "local" {
                return Err("storage 取值只能是 minio 或 local".to_string());
            }
            return Ok(("storage.backend".to_string(), second));
        }
        if args[0] == "metadata" {
            let second = args[1].to_lowercase();
            if second != "meilisearch" && second != "localjson" {
                return Err("metadata 取值只能是 meilisearch 或 localjson".to_string());
            }
            return Ok(("metadata.backend".to_string(), second));
        }
        if args[0].contains('.') || args[0] == "theme" || args[0] == "autoSyncOnLaunch" {
            return Ok((args[0].clone(), args[1].clone()));
        }
        return Err(format!("不支持的配置项 \"{}\"", args[0]));
    }
    if args.len() == 3 {
        if args[0] == "storage" || args[0] == "metadata" {
            return Ok((format!("{}.{}", args[0], args[1]), args[2].clone()));
        }
        return Err("三段式写法第一段必须是 storage 或 metadata".to_string());
    }
    Err("参数数量不正确".to_string())
}

async fn run_publish(
    engine: &Engine,
    yes: bool,
    json_out: bool,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> i32 {
    match engine.publish_blocking(yes).await {
        Ok(cat) => {
            if json_out {
                print_json(
                    out,
                    &json!({
                        "ok": true,
                        "versionLabel": cat.version_label,
                        "versionNum": cat.version_num,
                        "commit": cat.commit,
                        "count": cat.skills.len(),
                        "storageBackend": cat.storage_backend,
                        "metaBackend": cat.meta_backend,
                        "publishedAt": cat.published_at,
                    }),
                );
            } else {
                let _ = writeln!(out, "✔ 统一目录已原子发布到使用端");
                let _ = writeln!(
                    out,
                    "{} · 共 {} 个 Skills · commit {} · Storage: {} · Metadata: {}",
                    cat.version_label,
                    cat.skills.len(),
                    cat.commit,
                    backend_label(&cat.storage_backend),
                    backend_label(&cat.meta_backend)
                );
            }
            0
        }
        Err(e) => {
            if e.code == "risk_confirmation_required" {
                if let Some(extra) = &e.extra {
                    if let Some(risks) = extra.get("risks").and_then(|r| r.as_array()) {
                        let _ = writeln!(err, "发布前确认：本次包含以下高风险变更：");
                        for r in risks {
                            let title = r.get("title").and_then(|v| v.as_str()).unwrap_or("");
                            let detail = r.get("detail").and_then(|v| v.as_str()).unwrap_or("");
                            let _ = writeln!(err, "  - {}：{}", title, detail);
                        }
                    }
                    if let Some(diff) = extra.get("diff") {
                        let _ = writeln!(
                            err,
                            "候选 {} 个（新增 {} / 移除 {} / 更新 {}），当前使用端 {} 个",
                            diff.get("candidateCount")
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0),
                            diff.get("added").and_then(|v| v.as_u64()).unwrap_or(0),
                            diff.get("removed").and_then(|v| v.as_u64()).unwrap_or(0),
                            diff.get("changed").and_then(|v| v.as_u64()).unwrap_or(0),
                            diff.get("publishedCount")
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0),
                        );
                    }
                }
                let _ = writeln!(
                    err,
                    "未执行发布。确认无误后加 --yes 重新运行（CI 推荐显式 --yes）。"
                );
                return 2;
            }
            if json_out {
                print_json(out, &e.body());
            }
            fail_with_fields(err, &e)
        }
    }
}

async fn run_serve(
    home: Option<PathBuf>,
    host: String,
    port: u16,
    token: Option<String>,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> i32 {
    let engine = match Engine::new(EngineOptions {
        home,
        mode: "docker".to_string(),
        seed_default_repo: true,
        auto_sync_on_start: true,
    }) {
        Ok(e) => e,
        Err(e) => return fail(err, &e.message, false),
    };
    engine.spawn_startup_autosync();
    let bind = format!("{}:{}", host, port);
    let auth_token = token
        .or_else(|| std::env::var("SKILLDECK_AUTH_TOKEN").ok())
        .filter(|s| !s.trim().is_empty());
    let _ = writeln!(
        out,
        "SkillDeck 服务启动中：http://{} （使用端 / 管理端 /admin）",
        bind
    );
    let _ = out.flush();
    match serve_tcp(
        engine,
        &bind,
        ServeOptions {
            mode: "docker".to_string(),
            auth_token,
            native: NativeHooks::default(),
        },
        None,
        None,
    )
    .await
    {
        Ok(_) => 0,
        Err(e) => fail(err, &e.message, false),
    }
}

async fn copy_to_clipboard(text: &str) -> std::result::Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let mut v = vec![0xFF, 0xFE];
        for u in text.encode_utf16() {
            v.extend_from_slice(&u.to_le_bytes());
        }
        pipe_to_command("clip.exe", &[], v).await
    }
    #[cfg(target_os = "macos")]
    {
        pipe_to_command("pbcopy", &[], text.as_bytes().to_vec()).await
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let candidates: Vec<(&str, Vec<&str>)> = vec![
            ("wl-copy", vec![]),
            ("xclip", vec!["-selection", "clipboard"]),
            ("xsel", vec!["--clipboard", "--input"]),
        ];
        for (prog, args) in candidates {
            if pipe_to_command(prog, &args, text.as_bytes().to_vec())
                .await
                .is_ok()
            {
                return Ok(());
            }
        }
        Err("未找到 wl-copy / xclip / xsel".to_string())
    }
}

async fn pipe_to_command(
    prog: &str,
    args: &[&str],
    bytes: Vec<u8>,
) -> std::result::Result<(), String> {
    let mut cmd = Command::new(prog);
    cmd.args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("启动 {} 失败：{}", prog, e))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(&bytes)
            .await
            .map_err(|e| format!("写入 {} 失败：{}", prog, e))?;
        drop(stdin);
    }
    let out = child
        .wait_with_output()
        .await
        .map_err(|e| format!("等待 {} 失败：{}", prog, e))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!("{} 退出码 {}", prog, out.status))
    }
}

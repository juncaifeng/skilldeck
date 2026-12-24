use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde_yaml::Value as YamlValue;
use tokio::process::Command;
use url::Url;
use walkdir::WalkDir;

use crate::config::repo_short_from_url;
use crate::error::{CoreError, Result};
use crate::model::*;
use crate::paths::{path_within, Paths};
use crate::state::dedup_tags;

pub struct RepoSyncOutcome {
    pub commit: String,
    pub commit_date: String,
    pub skills: Vec<Skill>,
}

pub async fn run_git(args: &[String], cwd: Option<&Path>, timeout_secs: u64) -> Result<String> {
    run_git_full(args, cwd, timeout_secs, false)
        .await
        .map(|o| o.stdout)
}

struct GitOutput {
    stdout: String,
    #[allow(dead_code)]
    stderr: String,
}

async fn run_git_full(
    args: &[String],
    cwd: Option<&Path>,
    timeout_secs: u64,
    allow_nonzero: bool,
) -> Result<GitOutput> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env(
            "GIT_ASKPASS",
            if cfg!(windows) {
                "cmd /c echo"
            } else {
                "/bin/echo"
            },
        )
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }

    let label = args.first().cloned().unwrap_or_default();
    let fut = async {
        let child = cmd.spawn().map_err(|e| {
            CoreError::git(format!(
                "无法启动 git（请确认已安装 Git 并加入 PATH）：{}",
                e
            ))
        })?;
        child
            .wait_with_output()
            .await
            .map_err(|e| CoreError::git(format!("git 进程执行失败：{}", e)))
    };

    let output = tokio::time::timeout(Duration::from_secs(timeout_secs), fut)
        .await
        .map_err(|_| {
            CoreError::git(format!(
                "git {} 执行超时（{} 秒），已终止进程",
                label, timeout_secs
            ))
        })??;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !allow_nonzero && !output.status.success() {
        let combined = format!(
            "{}{}",
            stderr,
            if stderr.is_empty() || stdout.is_empty() {
                ""
            } else {
                "\n"
            }
        )
        .trim()
        .to_string();
        let mut text = if stderr.trim().is_empty() {
            stdout.clone()
        } else {
            combined
        };
        if text.len() > 2400 {
            let start = text.len() - 2400;
            let mut s = start;
            while !text.is_char_boundary(s) {
                s += 1;
            }
            text = format!("…{}", &text[s..]);
        }
        let clean = redact_url_credentials(text.trim());
        return Err(CoreError::git(format!(
            "git {} 失败（退出码 {}）：{}",
            label,
            output
                .status
                .code()
                .map(|c| c.to_string())
                .unwrap_or_else(|| "signal".into()),
            clean
        )));
    }

    Ok(GitOutput { stdout, stderr })
}

pub async fn git_version() -> Result<String> {
    let out = run_git(&["--version".into()], None, 15).await?;
    Ok(out.trim().to_string())
}

pub fn clone_url_arg(url: &str) -> String {
    if url.starts_with("file://") {
        if let Ok(u) = Url::parse(url) {
            if let Ok(p) = u.to_file_path() {
                return p.to_string_lossy().replace('\\', "/");
            }
        }
    }
    url.to_string()
}

pub async fn sync_git_repo(paths: &Paths, repo: &Repo) -> Result<RepoSyncOutcome> {
    if let Err(msg) = crate::config::validate_branch(&repo.branch) {
        return Err(CoreError::validation(msg));
    }
    let check_ref = run_git(
        &[
            "check-ref-format".into(),
            "--branch".into(),
            repo.branch.clone(),
        ],
        None,
        10,
    )
    .await;
    if let Err(e) = check_ref {
        return Err(CoreError::validation(format!(
            "分支名未通过 git check-ref-format 校验：{}",
            e.message
        )));
    }

    let cache_dir = paths.repo_cache_dir(&repo.id);
    if let Some(parent) = cache_dir.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let url_arg = clone_url_arg(&repo.url);
    let git_dir = cache_dir.join(".git");

    if git_dir.exists() {
        // Make sure origin matches current configuration
        run_git(
            &[
                "-C".into(),
                cache_dir.to_string_lossy().into(),
                "remote".into(),
                "set-url".into(),
                "origin".into(),
                url_arg.clone(),
            ],
            None,
            20,
        )
        .await?;
        let cd = cache_dir.to_string_lossy().to_string();
        run_git(
            &[
                "-C".into(),
                cd.clone(),
                "fetch".into(),
                "--depth".into(),
                "1".into(),
                "--prune".into(),
                "origin".into(),
                repo.branch.clone(),
            ],
            None,
            240,
        )
        .await?;
        run_git(
            &[
                "-C".into(),
                cd.clone(),
                "checkout".into(),
                "-f".into(),
                "-B".into(),
                repo.branch.clone(),
                "FETCH_HEAD".into(),
            ],
            None,
            120,
        )
        .await?;
        run_git(
            &[
                "-C".into(),
                cd.clone(),
                "reset".into(),
                "--hard".into(),
                "FETCH_HEAD".into(),
            ],
            None,
            120,
        )
        .await?;
        run_git(&["-C".into(), cd, "clean".into(), "-fd".into()], None, 120).await?;
    } else {
        if cache_dir.exists() {
            std::fs::remove_dir_all(&cache_dir).map_err(|e| {
                CoreError::git(format!(
                    "清理不完整缓存目录 {} 失败：{}",
                    cache_dir.display(),
                    e
                ))
            })?;
        }
        run_git(
            &[
                "clone".into(),
                "--depth".into(),
                "1".into(),
                "--single-branch".into(),
                "--branch".into(),
                repo.branch.clone(),
                url_arg.clone(),
                cache_dir.to_string_lossy().to_string(),
            ],
            None,
            300,
        )
        .await?;
    }

    let cd = cache_dir.to_string_lossy().to_string();
    let commit_full = run_git(
        &["-C".into(), cd.clone(), "rev-parse".into(), "HEAD".into()],
        None,
        20,
    )
    .await?
    .trim()
    .to_string();
    let commit_date = run_git(
        &[
            "-C".into(),
            cd,
            "log".into(),
            "-1".into(),
            "--format=%cs".into(),
        ],
        None,
        20,
    )
    .await?
    .trim()
    .to_string();

    let skills = scan_repo_skills(&cache_dir, &repo.id, &commit_date)?;
    Ok(RepoSyncOutcome {
        commit: commit_full,
        commit_date,
        skills,
    })
}

pub fn scan_repo_skills(cache_dir: &Path, repo_id: &str, commit_date: &str) -> Result<Vec<Skill>> {
    let mut out = Vec::new();
    let walker = WalkDir::new(cache_dir)
        .follow_links(false)
        .max_depth(8)
        .into_iter()
        .filter_entry(|e| e.file_name() != ".git");

    for entry in walker {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().is_file() || entry.file_name() != "SKILL.md" {
            continue;
        }
        let path = entry.path();
        if !path_within(cache_dir, path) {
            continue;
        }
        let meta = match std::fs::metadata(path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.len() > 8 * 1024 * 1024 {
            continue;
        }
        let raw = std::fs::read_to_string(path)
            .map_err(|e| CoreError::git(format!("读取 {} 失败：{}", path.display(), e)))?;
        let rel_path = rel_slash_path(cache_dir, path);
        let skill_dir = path.parent().unwrap_or(cache_dir);
        let skill = parse_skill_md(&raw, repo_id, &rel_path, skill_dir, commit_date);
        out.push(skill);
    }

    out.sort_by(|a, b| a.id.cmp(&b.id).then(a.path.cmp(&b.path)));
    out.dedup_by(|a, b| a.uid == b.uid);
    Ok(out)
}

fn rel_slash_path(base: &Path, target: &Path) -> String {
    target
        .strip_prefix(base)
        .unwrap_or(target)
        .components()
        .map(|c| c.as_os_str().to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("/")
}

pub fn frontmatter_parts(raw: &str) -> (String, String) {
    let normalized = raw.replace("\r\n", "\n");
    if !normalized.starts_with("---\n")
        && normalized
            .trim_start_matches('\u{feff}')
            .starts_with("---\n")
    {
        // Handle UTF-8 BOM
        let trimmed = normalized.trim_start_matches('\u{feff}');
        return split_frontmatter(trimmed);
    }
    split_frontmatter(&normalized)
}

fn split_frontmatter(text: &str) -> (String, String) {
    if let Some(rest) = text.strip_prefix("---\n") {
        let mut offset = 0usize;
        for line in rest.split_inclusive('\n') {
            let t = line.trim_end_matches('\n').trim();
            if t == "---" || t == "..." {
                let fm = rest[..offset].to_string();
                let body = rest[offset + line.len()..].to_string();
                return (fm, body);
            }
            offset += line.len();
        }
    }
    (String::new(), text.to_string())
}

fn map_get<'a>(v: &'a YamlValue, key: &str) -> Option<&'a YamlValue> {
    v.as_mapping()?
        .iter()
        .find(|(k, _)| k.as_str() == Some(key))
        .map(|(_, val)| val)
}

fn yaml_str(v: Option<&YamlValue>) -> Option<String> {
    match v {
        Some(YamlValue::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        }
        Some(YamlValue::Number(n)) => Some(n.to_string()),
        Some(YamlValue::Bool(b)) => Some(b.to_string()),
        _ => None,
    }
}

fn yaml_tags(v: Option<&YamlValue>) -> Vec<String> {
    match v {
        Some(YamlValue::Sequence(seq)) => seq.iter().filter_map(|x| yaml_str(Some(x))).collect(),
        Some(YamlValue::String(s)) => s
            .split(',')
            .map(|x| x.trim().to_string())
            .filter(|x| !x.is_empty())
            .collect(),
        _ => Vec::new(),
    }
}

fn prettify_title(slug: &str) -> String {
    let known = [
        ("pdf", "PDF"),
        ("docx", "Word"),
        ("xlsx", "Excel"),
        ("sql", "SQL"),
        ("git", "Git"),
        ("api", "API"),
        ("llm", "LLM"),
        ("ui", "UI"),
        ("ux", "UX"),
        ("cli", "CLI"),
        ("http", "HTTP"),
        ("json", "JSON"),
        ("yaml", "YAML"),
        ("docker", "Docker"),
        ("tauri", "Tauri"),
        ("mcp", "MCP"),
        ("ci", "CI"),
        ("cd", "CD"),
    ];
    let words: Vec<String> = slug
        .split(['-', '_'])
        .filter(|s| !s.is_empty())
        .map(|w| {
            let lw = w.to_lowercase();
            if let Some((_, pretty)) = known.iter().find(|(k, _)| *k == lw) {
                return pretty.to_string();
            }
            if w.chars().any(|c| !c.is_ascii()) {
                return w.to_string();
            }
            let mut cs = w.chars();
            match cs.next() {
                Some(f) => f.to_uppercase().collect::<String>() + cs.as_str(),
                None => w.to_string(),
            }
        })
        .collect();
    if words.is_empty() {
        slug.to_string()
    } else {
        words.join(" ")
    }
}

fn infer_group(raw_group: Option<String>, tags: &[String], path: &str, desc: &str) -> String {
    if let Some(g) = raw_group {
        let gl = g.trim().to_lowercase();
        let mapped = match gl.as_str() {
            "docs" | "doc" | "documentation" | "document" => Some("文档"),
            "dev" | "development" | "coding" | "engineering" => Some("开发"),
            "data" | "database" | "analytics" => Some("数据"),
            "ops" | "devops" | "operations" | "infra" => Some("运维"),
            "efficiency" | "productivity" | "office" => Some("效率"),
            "文档" | "开发" | "数据" | "运维" | "效率" => return g,
            _ => None,
        };
        if let Some(m) = mapped {
            return m.to_string();
        }
        return g.trim().to_string();
    }
    let hay = format!("{} {} {}", tags.join(" "), path, desc).to_lowercase();
    let rules: &[(&str, &[&str])] = &[
        (
            "文档",
            &[
                "pdf", "docx", "word", "markdown", "翻译", "文档", "纪要", "diagram", "mermaid",
                "翻译",
            ],
        ),
        (
            "数据",
            &[
                "sql",
                "excel",
                "xlsx",
                "csv",
                "数据库",
                "数据",
                "搜索",
                "meilisearch",
                "index",
            ],
        ),
        (
            "运维",
            &[
                "docker",
                "k8s",
                "kubernetes",
                "minio",
                "s3",
                "运维",
                "deploy",
                "监控",
                "日志",
                "compose",
                "alert",
            ],
        ),
        (
            "开发",
            &[
                "git",
                "code",
                "rust",
                "python",
                "typescript",
                "api",
                "review",
                "test",
                "代码",
                "开发",
                "编程",
            ],
        ),
        (
            "效率",
            &[
                "slack", "摘要", "summary", "brand", "品牌", "meeting", "会议", "workflow", "效率",
            ],
        ),
    ];
    for (group, kws) in rules {
        if kws.iter().any(|k| hay.contains(k)) {
            return group.to_string();
        }
    }
    "其他".to_string()
}

pub fn parse_skill_md(
    raw: &str,
    repo_id: &str,
    rel_path: &str,
    skill_dir: &Path,
    commit_date: &str,
) -> Skill {
    let (fm_text, _body) = frontmatter_parts(raw);
    let fm: YamlValue = if fm_text.trim().is_empty() {
        YamlValue::Mapping(Default::default())
    } else {
        serde_yaml::from_str(&fm_text).unwrap_or(YamlValue::Mapping(Default::default()))
    };
    let get = |k: &str| map_get(&fm, k);
    let meta = map_get(&fm, "metadata");

    let parent_name = skill_dir
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "skill".to_string());

    let id_raw = yaml_str(get("id"))
        .or_else(|| yaml_str(get("name")))
        .unwrap_or_else(|| parent_name.clone());
    let id = slugify(&id_raw);

    let title = yaml_str(get("title"))
        .or_else(|| yaml_str(get("displayName")))
        .or_else(|| yaml_str(meta.and_then(|m| map_get(m, "title"))))
        .or_else(|| {
            yaml_str(get("name")).filter(|n| n.contains(' ') || n.chars().any(|c| !c.is_ascii()))
        })
        .unwrap_or_else(|| prettify_title(&id));

    let desc = yaml_str(get("description")).unwrap_or_default();

    let version = yaml_str(get("version"))
        .or_else(|| yaml_str(meta.and_then(|m| map_get(m, "version"))))
        .unwrap_or_default();

    let mut tags = yaml_tags(get("tags"));
    if tags.is_empty() {
        tags = yaml_tags(meta.and_then(|m| map_get(m, "tags")));
    }
    let tags = dedup_tags(tags);
    let group = infer_group(
        yaml_str(get("group")).or_else(|| yaml_str(get("category"))),
        &tags,
        rel_path,
        &desc,
    );

    let mut files = Vec::new();
    for entry in WalkDir::new(skill_dir)
        .follow_links(false)
        .max_depth(6)
        .into_iter()
        .filter_entry(|e| e.file_name() != ".git")
        .flatten()
    {
        if entry.file_type().is_file() {
            let rel = rel_slash_path(skill_dir, entry.path());
            if !rel.starts_with("..") && files.len() < 500 {
                files.push(rel);
            }
        }
    }
    files.sort();

    let hash = sha256_hex(format!("{}:{}", repo_id, rel_path).as_bytes());
    let uid = format!("{}-{}", id, &hash[..10]);

    Skill {
        uid,
        id,
        title,
        version,
        repo_id: repo_id.to_string(),
        group,
        tags,
        path: rel_path.to_string(),
        updated: commit_date.to_string(),
        desc,
        storage_entry: String::new(),
        files,
        source_dir: skill_dir.to_string_lossy().to_string(),
    }
}

pub fn repo_short_for(repo_url: &str, fallback: &str) -> String {
    repo_short_from_url(repo_url, fallback)
}

pub fn skill_source_dir_for<'a>(skill: &'a Skill) -> Option<PathBuf> {
    if skill.source_dir.is_empty() {
        None
    } else {
        Some(PathBuf::from(&skill.source_dir))
    }
}

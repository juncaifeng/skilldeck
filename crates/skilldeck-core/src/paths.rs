use std::path::{Path, PathBuf};

use crate::error::{CoreError, Result};

#[derive(Debug, Clone)]
pub struct Paths {
    pub home: PathBuf,
}

impl Paths {
    pub fn resolve(home: Option<PathBuf>) -> Result<Self> {
        let dir = if let Some(h) = home {
            h
        } else if let Ok(env_home) = std::env::var("SKILLDECK_HOME") {
            if env_home.trim().is_empty() {
                default_home()?
            } else {
                PathBuf::from(env_home)
            }
        } else {
            default_home()?
        };
        let p = Self { home: dir };
        p.ensure_dirs()?;
        Ok(p)
    }

    pub fn ensure_dirs(&self) -> Result<()> {
        for d in [
            self.home.clone(),
            self.repos_dir(),
            self.default_objects_dir(),
            self.default_metadata_dir(),
        ] {
            std::fs::create_dir_all(&d).map_err(|e| {
                CoreError::new(
                    500,
                    "home_dir_error",
                    format!("无法创建目录 {}：{}", d.display(), e),
                )
            })?;
        }
        Ok(())
    }

    pub fn config_file(&self) -> PathBuf {
        self.home.join("config.toml")
    }
    pub fn state_file(&self) -> PathBuf {
        self.home.join("state.json")
    }
    pub fn lock_file(&self) -> PathBuf {
        self.home.join(".state.lock")
    }
    pub fn repos_dir(&self) -> PathBuf {
        self.home.join("repos")
    }
    pub fn repo_cache_dir(&self, repo_id: &str) -> PathBuf {
        self.repos_dir().join(safe_dir_component(repo_id))
    }
    pub fn default_objects_dir(&self) -> PathBuf {
        self.home.join("objects")
    }
    pub fn default_metadata_dir(&self) -> PathBuf {
        self.home.join("metadata")
    }
}

pub fn default_home() -> Result<PathBuf> {
    let base = dirs::home_dir().ok_or_else(|| {
        CoreError::new(
            500,
            "no_home_dir",
            "无法确定当前用户主目录，请设置 SKILLDECK_HOME",
        )
    })?;
    Ok(base.join(".skilldeck"))
}

pub fn safe_dir_component(raw: &str) -> String {
    let mut out: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();
    out.retain(|c| c != '\0');
    while out.contains("..") {
        out = out.replace("..", "_");
    }
    if out.is_empty() || out == "." {
        out = "repo".to_string();
    }
    if out.len() > 80 {
        out.truncate(80);
    }
    out
}

pub fn path_is_absolute_any_platform(p: &str) -> bool {
    let v = p.trim();
    if v.starts_with('/') || v.starts_with("\\\\") {
        return true;
    }
    let bytes = v.as_bytes();
    bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/')
}

pub fn path_within(base: &Path, candidate: &Path) -> bool {
    match (base.canonicalize(), candidate.canonicalize()) {
        (Ok(b), Ok(c)) => c.starts_with(b),
        _ => false,
    }
}

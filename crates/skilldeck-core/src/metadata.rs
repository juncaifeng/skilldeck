use std::collections::HashMap;
use std::time::Instant;

use chrono::Utc;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::config::write_atomic;
use crate::error::{CoreError, Result};
use crate::meili::{meili_index_uid, MeiliClient};
use crate::model::*;
use crate::state::{local_now_string, sort_skills};

pub fn doc_id_for(uid: &str) -> String {
    sha256_hex(uid.as_bytes())[..32].to_string()
}

pub fn skill_to_meili_doc(skill: &Skill, repo_info: Option<&RepoInfo>, version_num: u64) -> Value {
    json!({
        "docId": doc_id_for(&skill.uid),
        "uid": skill.uid,
        "skill_id": skill.id,
        "title": skill.title,
        "desc": skill.desc,
        "version": skill.version,
        "group": skill.group,
        "tags": skill.tags,
        "repoId": skill.repo_id,
        "repoName": repo_info.map(|r| r.name.as_str()).unwrap_or(""),
        "source": repo_info.map(|r| r.short.as_str()).unwrap_or(""),
        "path": skill.path,
        "updated": skill.updated,
        "versionNum": version_num,
    })
}

pub fn skill_to_export_item(skill: &Skill, repo_name: &str) -> Value {
    json!({
        "skill_id": skill.id,
        "uid": skill.uid,
        "name": skill.title,
        "version": skill.version,
        "group": skill.group,
        "tags": skill.tags,
        "path": skill.path,
        "description": skill.desc,
        "source_repo": repo_name,
    })
}

pub async fn write_local_published(
    cfg: &MetadataConfig,
    catalog: &PublishedCatalog,
) -> Result<String> {
    let dir = std::path::PathBuf::from(cfg.local.dir.trim());
    std::fs::create_dir_all(&dir)?;
    let repos_map = &catalog.repos_info;
    let items: Vec<Value> = catalog
        .skills
        .iter()
        .map(|s| {
            skill_to_export_item(
                s,
                repos_map
                    .get(&s.repo_id)
                    .map(|r| r.name.as_str())
                    .unwrap_or(""),
            )
        })
        .collect();
    let payload = json!({
        "schemaVersion": 1,
        "version": catalog.version_label,
        "versionNum": catalog.version_num,
        "commit": catalog.commit,
        "publishedAt": catalog.published_at,
        "storageBackend": catalog.storage_backend,
        "count": items.len(),
        "items": items,
    });
    let path = dir.join("skills.meta.json");
    write_atomic(&path, serde_json::to_vec_pretty(&payload)?.as_slice())?;
    Ok(path.to_string_lossy().to_string())
}

pub async fn write_local_candidates(
    cfg: &MetadataConfig,
    candidates: &[Skill],
    repos: &[Repo],
) -> Result<String> {
    let dir = std::path::PathBuf::from(cfg.local.dir.trim());
    std::fs::create_dir_all(&dir)?;
    let repo_names: HashMap<&str, &str> = repos
        .iter()
        .map(|r| (r.id.as_str(), r.name.as_str()))
        .collect();
    let items: Vec<Value> = candidates
        .iter()
        .map(|s| skill_to_export_item(s, repo_names.get(s.repo_id.as_str()).copied().unwrap_or("")))
        .collect();
    let payload = json!({
        "kind": "candidate",
        "rebuiltAt": local_now_string(),
        "count": items.len(),
        "items": items,
    });
    let path = dir.join("skills.candidates.json");
    write_atomic(&path, serde_json::to_vec_pretty(&payload)?.as_slice())?;
    Ok(path.to_string_lossy().to_string())
}

pub fn export_candidates_json(
    cfg: &MetadataConfig,
    candidates: &[Skill],
    repos: &[Repo],
) -> String {
    let repo_names: HashMap<&str, &str> = repos
        .iter()
        .map(|r| (r.id.as_str(), r.name.as_str()))
        .collect();
    let items: Vec<Value> = candidates
        .iter()
        .map(|s| skill_to_export_item(s, repo_names.get(s.repo_id.as_str()).copied().unwrap_or("")))
        .collect();
    let payload = json!({
        "index": cfg.local.dir,
        "count": items.len(),
        "exportedAt": Utc::now().to_rfc3339(),
        "items": items,
    });
    serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".into())
}

fn token_score(skill: &Skill, token: &str) -> i64 {
    let id = skill.id.to_lowercase();
    let title = skill.title.to_lowercase();
    let desc = skill.desc.to_lowercase();
    let t = token.to_lowercase();
    if id == t {
        return 120;
    }
    let mut score = 0i64;
    let mut matched = false;
    if id.starts_with(&t) {
        score += 55;
        matched = true;
    } else if id.contains(&t) {
        score += 35;
        matched = true;
    }
    for tag in &skill.tags {
        let tl = tag.to_lowercase();
        if tl == t {
            score += 40;
            matched = true;
        } else if tl.contains(&t) {
            score += 22;
            matched = true;
        }
    }
    if title.contains(&t) {
        score += 20;
        matched = true;
    }
    if desc.contains(&t) {
        score += 10;
        matched = true;
    }
    if !matched {
        0
    } else {
        score
    }
}

pub fn filter_local_skills(
    skills: &[Skill],
    q: &str,
    repo_id: Option<&str>,
    group: Option<&str>,
    sort: &str,
    limit: usize,
) -> Vec<Skill> {
    let tokens: Vec<String> = q.split_whitespace().map(|s| s.to_lowercase()).collect();
    let repo_filter = repo_id.unwrap_or("all");
    let group_filter = group.unwrap_or("全部");
    let mut scored: Vec<(i64, usize, Skill)> = Vec::new();

    for (idx, s) in skills.iter().enumerate() {
        if repo_filter != "all" && s.repo_id != repo_filter {
            continue;
        }
        if group_filter != "全部" && s.group != group_filter {
            continue;
        }
        if tokens.is_empty() {
            scored.push((0, idx, s.clone()));
            continue;
        }
        let mut total = 0i64;
        let mut all_hit = true;
        for t in &tokens {
            let sc = token_score(s, t);
            if sc == 0 {
                all_hit = false;
                break;
            }
            total += sc;
        }
        if all_hit {
            scored.push((total, idx, s.clone()));
        }
    }

    if !tokens.is_empty() {
        scored.sort_by(|a, b| b.0.cmp(&a.0).then(a.2.id.cmp(&b.2.id)).then(a.1.cmp(&b.1)));
    } else {
        let mut base: Vec<Skill> = scored.into_iter().map(|x| x.2).collect();
        sort_skills(&mut base, sort);
        return base.into_iter().take(limit).collect();
    }

    let mut sorted_scored: Vec<(i64, usize, Skill)> = scored;
    sorted_scored.truncate(limit);
    sorted_scored.into_iter().map(|x| x.2).collect()
}

pub async fn search_published(
    published: &PublishedCatalog,
    saved_cfg: &Config,
    q: &str,
    repo_id: Option<&str>,
    group: Option<&str>,
    sort: &str,
    limit: usize,
    http: &reqwest::Client,
) -> SearchResponse {
    let start = Instant::now();
    let limit = limit.clamp(1, 200);
    let meta_cfg = &saved_cfg.metadata;
    // Use the metadata backend that published this catalog (consumer catalog is bound at publish time).
    if published.meta_backend == "meilisearch" && published.version_num > 0 {
        // Build a client from saved host/apiKey; index uid is the target index name stored at publish.
        let mc_cfg = meta_cfg.meilisearch.clone();
        // If host changed after publish and user hasn't re-published, still try current saved host first.
        let mc = MeiliClient::new(&mc_cfg, http);
        let mut filters: Vec<String> = Vec::new();
        if let Some(rid) = repo_id.filter(|r| *r != "all" && !r.is_empty()) {
            filters.push(format!("repoId = \"{}\"", escape_meili_filter(rid)));
        }
        if let Some(g) = group.filter(|g| *g != "全部" && !g.is_empty()) {
            filters.push(format!("group = \"{}\"", escape_meili_filter(g)));
        }
        let sort_arr: Vec<String> = match sort {
            "name" => vec!["skill_id:asc".to_string()],
            "version" => vec!["skill_id:asc".to_string()],
            _ => vec!["updated:desc".to_string()],
        };
        let use_hybrid = mc_cfg.vector.enabled && !q.trim().is_empty();
        let mut body = json!({
            "q": q,
            "limit": limit,
        });
        if !filters.is_empty() {
            body["filter"] = json!(filters);
        }
        if sort != "updated" || !q.trim().is_empty() {
            if sort != "version" {
                body["sort"] = json!(sort_arr);
            }
        }
        if use_hybrid {
            body["hybrid"] = json!({
                "embedder": "default",
                "semanticRatio": mc_cfg.vector.semantic_ratio,
            });
        }

        let index_uid = if published.meta_index_uid.is_empty() {
            mc_cfg.index.clone()
        } else {
            published.meta_index_uid.clone()
        };

        let mut degraded = false;
        let mut warning = String::new();
        let mut used_hybrid = use_hybrid;
        let search_res = mc.search(&index_uid, body.clone()).await;
        let res_val = match search_res {
            Ok(v) => Ok(v),
            Err(e) => {
                if use_hybrid {
                    // Retry keyword search without hybrid to give an honest degraded result.
                    body["hybrid"] = Value::Null;
                    let mut obj = body.as_object().cloned().unwrap_or_default();
                    obj.remove("hybrid");
                    match mc.search(&index_uid, Value::Object(obj)).await {
                        Ok(v2) => {
                            degraded = true;
                            used_hybrid = false;
                            warning = format!(
                                "向量混合检索失败，已自动降级为 Meilisearch 关键词检索：{}",
                                e
                            );
                            Ok(v2)
                        }
                        Err(e2) => Err(format!("{}；关键词重试也失败：{}", e, e2)),
                    }
                } else {
                    Err(e)
                }
            }
        };

        match res_val {
            Ok(val) => {
                let hits = val
                    .get("hits")
                    .and_then(|h| h.as_array())
                    .cloned()
                    .unwrap_or_default();
                let mut by_uid: HashMap<&str, &Skill> = HashMap::new();
                for s in &published.skills {
                    by_uid.insert(s.uid.as_str(), s);
                }
                let mut items = Vec::new();
                for h in &hits {
                    let uid = h.get("uid").and_then(|u| u.as_str()).unwrap_or("");
                    if let Some(s) = by_uid.get(uid) {
                        items.push((*s).clone());
                    } else if !uid.is_empty() {
                        // Transient window right after Meili swap: build item from index hit fields.
                        items.push(Skill {
                            uid: uid.to_string(),
                            id: h
                                .get("skill_id")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            title: h
                                .get("title")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            version: h
                                .get("version")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            repo_id: h
                                .get("repoId")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            group: h
                                .get("group")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            tags: h
                                .get("tags")
                                .and_then(|v| serde_json::from_value(v.clone()).ok())
                                .unwrap_or_default(),
                            path: String::new(),
                            updated: h
                                .get("updated")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            desc: h
                                .get("desc")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                            storage_entry: String::new(),
                            files: Vec::new(),
                            source_dir: String::new(),
                        });
                    }
                }
                // Apply local sort preference when q is empty (Meili sort already applied, keep consistent)
                let total = val
                    .get("estimatedTotalHits")
                    .and_then(|n| n.as_u64())
                    .unwrap_or(items.len() as u64);
                return SearchResponse {
                    items,
                    total,
                    took_ms: start.elapsed().as_secs_f64() * 1000.0,
                    engine: "meilisearch".to_string(),
                    degraded,
                    warning,
                    hybrid: used_hybrid,
                };
            }
            Err(e) => {
                let mut local =
                    filter_local_skills(&published.skills, q, repo_id, group, sort, limit);
                if local.len() > limit {
                    local.truncate(limit);
                }
                let n = local.len() as u64;
                return SearchResponse {
                    items: local,
                    total: n,
                    took_ms: start.elapsed().as_secs_f64() * 1000.0,
                    engine: "local-fallback".to_string(),
                    degraded: true,
                    warning: format!("Meilisearch 暂不可用，当前显示已发布目录的本地快照过滤结果（非向量排序）：{}", e),
                    hybrid: false,
                };
            }
        }
    }

    // localjson (or unpublished): read published skills.meta.json snapshot via in-memory published snapshot
    // The JSON file mirrors `published.skills` by construction; filter it and verify file readability when present.
    let mut warning = String::new();
    let mut degraded = false;
    if published.version_num > 0 && saved_cfg.metadata.backend == "localjson" {
        let p = std::path::Path::new(&saved_cfg.metadata.local.dir).join("skills.meta.json");
        if !p.exists() {
            degraded = true;
            warning = format!(
                "本地元数据文件 {} 不存在，正在使用本地目录快照检索；请在管理端重新发布以重建。",
                p.display()
            );
        }
    }
    let items = filter_local_skills(&published.skills, q, repo_id, group, sort, limit);
    let total = filter_local_skills(
        &published.skills,
        q,
        repo_id,
        group,
        sort,
        usize::MAX.min(1_000_000),
    )
    .len() as u64;
    SearchResponse {
        items,
        total,
        took_ms: start.elapsed().as_secs_f64() * 1000.0,
        engine: "localjson".to_string(),
        degraded,
        warning,
        hybrid: false,
    }
}

fn escape_meili_filter(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

pub struct MeiliPublishOutcome {
    pub target_index: String,
    pub warnings: Vec<String>,
}

pub async fn publish_meili_atomic(
    cfg: &MeiliConfig,
    skills: &[Skill],
    repos_info: &HashMap<String, RepoInfo>,
    version_num: u64,
    http: &reqwest::Client,
) -> Result<MeiliPublishOutcome> {
    let mc = MeiliClient::new(cfg, http);
    mc.health().await.map_err(CoreError::metadata)?;

    let uuid_text = Uuid::new_v4().simple().to_string();
    let short_id = &uuid_text[..8];
    let staging = meili_index_uid(&cfg.index, &format!("stg_{}_{}", version_num, short_id));

    // 1. Build and verify a brand-new staging index; live target remains untouched until swap.
    mc.create_index(&staging, "docId")
        .await
        .map_err(CoreError::metadata)?;

    let build_result = async {
        if cfg.vector.enabled {
            mc.ensure_vector_store_experiment().await;
        }
        let settings = MeiliClient::default_settings(cfg.vector.enabled, &cfg.vector);
        mc.update_settings(&staging, settings, 600)
            .await
            .map_err(CoreError::metadata)?;

        if !skills.is_empty() {
            let docs: Vec<Value> = skills
                .iter()
                .map(|s| skill_to_meili_doc(s, repos_info.get(&s.repo_id), version_num))
                .collect();
            mc.add_documents(&staging, &docs, "docId")
                .await
                .map_err(CoreError::metadata)?;
        }

        // Ensure target exists before swap (first publish).
        mc.ensure_index(&cfg.index, "docId")
            .await
            .map_err(CoreError::metadata)?;

        // Atomic zero-downtime switch: target UID now serves the staging dataset.
        mc.swap_indexes(&cfg.index, &staging)
            .await
            .map_err(CoreError::metadata)?;
        Ok(())
    }
    .await;

    if let Err(e) = build_result {
        // Best-effort cleanup of failed staging index; target index was not swapped.
        let _ = mc.delete_index(&staging).await;
        return Err(e);
    }

    let mut warnings = Vec::new();
    if let Err(e) = mc.delete_index(&staging).await {
        warnings.push(format!(
            "旧索引副本 {} 清理未完成（不影响使用端）：{}",
            staging, e
        ));
    }

    Ok(MeiliPublishOutcome {
        target_index: cfg.index.clone(),
        warnings,
    })
}

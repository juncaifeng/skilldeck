use std::time::{Duration, Instant};

use reqwest::{Client, Method, StatusCode};
use serde_json::{json, Value};

use crate::model::{MeiliConfig, TestResponse};
use crate::vector::meili_embedder_config;

fn enc_segment(s: &str) -> String {
    url::form_urlencoded::byte_serialize(s.as_bytes()).collect::<String>()
}

pub fn meili_index_uid(base: &str, suffix: &str) -> String {
    let clean: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let mut uid = format!("{}_{}", clean.trim_matches('_'), suffix);
    if uid.len() > 240 {
        uid.truncate(240);
    }
    uid
}

#[derive(Clone)]
pub struct MeiliClient {
    pub host: String,
    pub api_key: String,
    pub default_index: String,
    pub client: Client,
}

impl MeiliClient {
    pub fn new(cfg: &MeiliConfig, client: &Client) -> Self {
        Self {
            host: cfg.host.trim().trim_end_matches('/').to_string(),
            api_key: cfg.api_key.clone(),
            default_index: cfg.index.clone(),
            client: client.clone(),
        }
    }

    async fn raw(
        &self,
        method: Method,
        path_and_query: &str,
        body: Option<Value>,
    ) -> Result<(StatusCode, Value), String> {
        let url = format!("{}{}", self.host, path_and_query);
        let mut req = self
            .client
            .request(method, &url)
            .timeout(Duration::from_secs(60));
        if !self.api_key.trim().is_empty() {
            req = req.bearer_auth(self.api_key.trim());
        }
        if let Some(b) = body {
            req = req.json(&b);
        }
        let resp = req
            .send()
            .await
            .map_err(|e| format!("连接 {} 失败：{}", url, e))?;
        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|e| format!("读取 {} 响应失败：{}", url, e))?;
        let val = if text.trim().is_empty() {
            Value::Null
        } else {
            serde_json::from_str(&text).unwrap_or_else(|_| Value::String(text.clone()))
        };
        Ok((status, val))
    }

    fn err_msg(action: &str, status: StatusCode, body: &Value) -> String {
        if let Some(msg) = body.get("message").and_then(|m| m.as_str()) {
            let code = body.get("code").and_then(|c| c.as_str()).unwrap_or("");
            if code.is_empty() {
                format!("{}失败（HTTP {}）：{}", action, status.as_u16(), msg)
            } else {
                format!(
                    "{}失败（HTTP {} · {}）：{}",
                    action,
                    status.as_u16(),
                    code,
                    msg
                )
            }
        } else {
            let s = body.to_string();
            format!(
                "{}失败（HTTP {}）：{}",
                action,
                status.as_u16(),
                s.chars().take(300).collect::<String>()
            )
        }
    }

    async fn send_checked(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
        action: &str,
    ) -> Result<Value, String> {
        let (status, val) = self.raw(method, path, body).await?;
        if status.is_success() {
            Ok(val)
        } else {
            Err(Self::err_msg(action, status, &val))
        }
    }

    pub async fn health(&self) -> Result<String, String> {
        let val = self
            .send_checked(Method::GET, "/health", None, "请求 /health")
            .await?;
        match val.get("status").and_then(|s| s.as_str()) {
            Some(s) if s == "available" => Ok(s.to_string()),
            Some(other) => Err(format!("Meilisearch /health 返回状态 {}", other)),
            None => Err(format!("Meilisearch /health 响应缺少 status：{}", val)),
        }
    }

    pub async fn version(&self) -> Option<String> {
        let (status, val) = self.raw(Method::GET, "/version", None).await.ok()?;
        if status.is_success() {
            val.get("pkgVersion")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        } else {
            None
        }
    }

    pub async fn index_stats(&self, index: &str) -> Result<Option<Value>, String> {
        let path = format!("/indexes/{}/stats", enc_segment(index));
        let (status, val) = self.raw(Method::GET, &path, None).await?;
        if status.as_u16() == 404 {
            return Ok(None);
        }
        if !status.is_success() {
            return Err(Self::err_msg(
                &format!("查询索引 {} 状态", index),
                status,
                &val,
            ));
        }
        Ok(Some(val))
    }

    pub async fn index_exists(&self, index: &str) -> Result<bool, String> {
        let path = format!("/indexes/{}", enc_segment(index));
        let (status, val) = self.raw(Method::GET, &path, None).await?;
        if status.as_u16() == 404 {
            return Ok(false);
        }
        if status.is_success() {
            Ok(true)
        } else {
            Err(Self::err_msg(
                &format!("检查索引 {} 是否存在", index),
                status,
                &val,
            ))
        }
    }

    pub async fn wait_task(&self, task_uid: u64, timeout_secs: u64) -> Result<Value, String> {
        let start = Instant::now();
        let mut delay_ms = 120u64;
        loop {
            let path = format!("/tasks/{}", task_uid);
            let val = self
                .send_checked(Method::GET, &path, None, &format!("查询任务 #{}", task_uid))
                .await?;
            let status = val
                .get("status")
                .and_then(|s| s.as_str())
                .unwrap_or("unknown");
            match status {
                "succeeded" => return Ok(val),
                "failed" => {
                    let err = val.get("error").cloned().unwrap_or(Value::Null);
                    let msg = err
                        .get("message")
                        .and_then(|m| m.as_str())
                        .unwrap_or("未知错误");
                    let code = err.get("code").and_then(|c| c.as_str()).unwrap_or("");
                    let typ = val.get("type").and_then(|t| t.as_str()).unwrap_or("");
                    return Err(format!(
                        "Meilisearch 任务 #{} 失败（type={} code={}）：{}",
                        task_uid, typ, code, msg
                    ));
                }
                "canceled" => return Err(format!("Meilisearch 任务 #{} 已被取消", task_uid)),
                _ => {
                    if start.elapsed().as_secs() >= timeout_secs {
                        return Err(format!(
                            "等待 Meilisearch 任务 #{} 超时（{} 秒），当前状态 {}",
                            task_uid, timeout_secs, status
                        ));
                    }
                    tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                    delay_ms = (delay_ms + 60).min(500);
                }
            }
        }
    }

    async fn enqueue_and_wait(
        &self,
        method: Method,
        path: &str,
        body: Value,
        action: &str,
        timeout_secs: u64,
    ) -> Result<Value, String> {
        let val = self.send_checked(method, path, Some(body), action).await?;
        let task_uid = val
            .get("taskUid")
            .and_then(|u| u.as_u64())
            .ok_or_else(|| format!("{}响应未返回 taskUid：{}", action, val))?;
        self.wait_task(task_uid, timeout_secs).await
    }

    pub async fn create_index(&self, uid: &str, primary_key: &str) -> Result<(), String> {
        let path = "/indexes".to_string();
        self.enqueue_and_wait(
            Method::POST,
            &path,
            json!({"uid": uid, "primaryKey": primary_key}),
            &format!("创建索引 {}", uid),
            120,
        )
        .await?;
        Ok(())
    }

    pub async fn ensure_index(&self, uid: &str, primary_key: &str) -> Result<(), String> {
        if !self.index_exists(uid).await? {
            self.create_index(uid, primary_key).await?;
        }
        Ok(())
    }

    pub fn default_settings(
        vector_enabled: bool,
        vector_cfg: &crate::model::VectorConfig,
    ) -> Value {
        let mut s = json!({
            "searchableAttributes": ["skill_id", "title", "desc", "tags", "repoName"],
            "filterableAttributes": ["group", "tags", "repoId"],
            "sortableAttributes": ["updated", "skill_id", "title"],
            "displayedAttributes": ["docId", "uid", "skill_id", "title", "version", "group", "tags", "repoId", "repoName"],
        });
        // Only send "embedders" when vector is enabled: Meilisearch <= v1.12 rejects even an empty
        // embedders object with feature_not_enabled unless vectorStore experimental feature is on.
        if vector_enabled {
            s["embedders"] = json!({ "default": meili_embedder_config(vector_cfg) });
        }
        s
    }

    pub async fn ensure_vector_store_experiment(&self) {
        // Meilisearch <= v1.12 requires the vectorStore experimental flag; v1.13+ made vector search GA
        // and removed vectorStore from /experimental-features. Try it, and fall back to GA settings.
        let (st1, _) = self
            .raw(
                Method::PATCH,
                "/experimental-features",
                Some(json!({ "vectorStore": true })),
            )
            .await
            .unwrap_or((StatusCode::INTERNAL_SERVER_ERROR, Value::Null));
        if st1.is_success() {
            return;
        }
        let (st2, _) = self
            .raw(
                Method::PATCH,
                "/experimental-features/",
                Some(json!({ "vectorStore": true })),
            )
            .await
            .unwrap_or((StatusCode::INTERNAL_SERVER_ERROR, Value::Null));
        if !st2.is_success() {
            tracing::info!(
                "experimental-features vectorStore toggle not accepted (HTTP {:?}), assuming GA vector support",
                st2.as_u16()
            );
        }
    }

    pub async fn update_settings(
        &self,
        index: &str,
        settings: Value,
        timeout_secs: u64,
    ) -> Result<(), String> {
        self.enqueue_and_wait(
            Method::PATCH,
            &format!("/indexes/{}/settings", enc_segment(index)),
            settings,
            &format!("写入索引 {} 设置", index),
            timeout_secs,
        )
        .await?;
        Ok(())
    }

    pub async fn add_documents(
        &self,
        index: &str,
        docs: &[Value],
        primary_key: &str,
    ) -> Result<(), String> {
        for (i, chunk) in docs.chunks(500).enumerate() {
            let payload = Value::Array(chunk.to_vec());
            let path = format!(
                "/indexes/{}/documents?primaryKey={}",
                enc_segment(index),
                enc_segment(primary_key)
            );
            self.enqueue_and_wait(
                Method::PUT,
                &path,
                payload,
                &format!("写入索引 {} 第 {} 批文档", index, i + 1),
                300,
            )
            .await?;
        }
        Ok(())
    }

    pub async fn swap_indexes(&self, a: &str, b: &str) -> Result<(), String> {
        self.enqueue_and_wait(
            Method::POST,
            "/swap-indexes",
            json!([{ "indexes": [a, b] }]),
            &format!("原子交换索引 {} 与 {}", a, b),
            120,
        )
        .await?;
        Ok(())
    }

    pub async fn delete_index(&self, index: &str) -> Result<(), String> {
        let (status, val) = self
            .raw(
                Method::DELETE,
                &format!("/indexes/{}", enc_segment(index)),
                None,
            )
            .await?;
        if status.is_success() {
            if let Some(uid) = val.get("taskUid").and_then(|u| u.as_u64()) {
                let _ = self.wait_task(uid, 60).await;
            }
            Ok(())
        } else if status.as_u16() == 404 {
            Ok(())
        } else {
            Err(Self::err_msg(&format!("删除索引 {}", index), status, &val))
        }
    }

    pub async fn search(&self, index: &str, body: Value) -> Result<Value, String> {
        self.send_checked(
            Method::POST,
            &format!("/indexes/{}/search", enc_segment(index)),
            Some(body),
            &format!("搜索索引 {}", index),
        )
        .await
    }
}

pub async fn test_meili(cfg: &MeiliConfig, http: &Client) -> TestResponse {
    let start = Instant::now();
    let mc = MeiliClient::new(cfg, http);
    let status = match mc.health().await {
        Ok(s) => s,
        Err(e) => {
            return TestResponse {
                ok: false,
                message: "Meilisearch 健康检查失败".to_string(),
                detail: e,
                latency_ms: start.elapsed().as_millis() as u64,
                dimensions: None,
                expected_dimensions: None,
                checks: vec![format!(
                    "GET {}/health 失败",
                    cfg.host.trim().trim_end_matches('/')
                )],
            }
        }
    };
    let health_ms = start.elapsed().as_millis();
    let mut checks = vec![format!("/health status={}（{} ms）", status, health_ms)];
    let ver = mc.version().await.unwrap_or_else(|| "未知版本".to_string());
    let stats = match mc.index_stats(&cfg.index).await {
        Ok(s) => s,
        Err(e) => {
            let mut r = TestResponse {
                ok: false,
                message: "Meilisearch 服务在线，但索引查询失败".to_string(),
                detail: e,
                latency_ms: start.elapsed().as_millis() as u64,
                dimensions: None,
                expected_dimensions: None,
                checks: checks.clone(),
            };
            r.checks
                .push(format!("GET /indexes/{}/stats 失败", cfg.index));
            return r;
        }
    };
    let total_ms = start.elapsed().as_millis() as u64;
    match stats {
        Some(s) => {
            let count = s
                .get("numberOfDocuments")
                .and_then(|n| n.as_u64())
                .unwrap_or(0);
            checks.push(format!("索引 {} 存在，共 {} 篇文档", cfg.index, count));
            TestResponse {
                ok: true,
                message: format!("服务正常（status: available · v{}）", ver),
                detail: format!(
                    "索引 {} 已就绪（当前 {} 篇文档）· 健康与索引检查耗时 {} ms",
                    cfg.index, count, total_ms
                ),
                latency_ms: total_ms,
                dimensions: None,
                expected_dimensions: None,
                checks,
            }
        }
        None => {
            checks.push(format!("索引 {} 尚不存在，首次发布时会自动创建", cfg.index));
            TestResponse {
                ok: true,
                message: format!("服务正常（status: available · v{}）", ver),
                detail: format!(
                    "索引 {} 尚未创建（首次发布时会自动创建并通过 swap-indexes 原子上线）· 检查耗时 {} ms",
                    cfg.index, total_ms
                ),
                latency_ms: total_ms,
                dimensions: None,
                expected_dimensions: None,
                checks,
            }
        }
    }
}

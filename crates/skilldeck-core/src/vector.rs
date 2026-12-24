use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::model::{TestResponse, VectorConfig};

pub const DOCUMENT_TEMPLATE: &str = "{{doc.skill_id}} | {{doc.title}} | {{doc.desc}}";

pub fn ollama_embed_url(endpoint: &str) -> String {
    let e = endpoint.trim().trim_end_matches('/');
    if e.ends_with("/api/embed") || e.ends_with("/api/embeddings") {
        e.to_string()
    } else {
        format!("{}/api/embed", e)
    }
}

pub fn openai_embeddings_url(endpoint: &str) -> String {
    let e = endpoint.trim().trim_end_matches('/');
    if e.ends_with("/embeddings") {
        e.to_string()
    } else {
        format!("{}/embeddings", e)
    }
}

fn with_bearer(req: reqwest::RequestBuilder, key: &str) -> reqwest::RequestBuilder {
    if key.trim().is_empty() {
        req
    } else {
        req.bearer_auth(key.trim())
    }
}

fn extract_vector(resp: &Value) -> Option<Vec<f64>> {
    let to_vec = |v: &Value| -> Option<Vec<f64>> {
        let arr = v.as_array()?;
        let nums: Option<Vec<f64>> = arr.iter().map(|x| x.as_f64()).collect();
        nums.filter(|n| !n.is_empty())
    };
    // OpenAI shape: {"data":[{"embedding":[...]}]}
    if let Some(d) = resp
        .get("data")
        .and_then(|d| d.as_array())
        .and_then(|a| a.first())
    {
        if let Some(v) = to_vec(&d["embedding"]) {
            return Some(v);
        }
    }
    // Ollama batch: {"embeddings":[[...]]}
    if let Some(arr) = resp.get("embeddings").and_then(|v| v.as_array()) {
        if let Some(first) = arr.first() {
            if let Some(v) = to_vec(first) {
                return Some(v);
            }
        }
    }
    // Single object: {"embedding":[...]}
    if let Some(v) = resp.get("embedding").and_then(|v| to_vec(v)) {
        return Some(v);
    }
    // Root array of vectors or root single vector
    if let Some(arr) = resp.as_array() {
        if let Some(first) = arr.first().and_then(|v| to_vec(v)) {
            return Some(first);
        }
        if let Some(v) = to_vec(&Value::Array(arr.clone())) {
            return Some(v);
        }
    }
    None
}

pub async fn test_vector(v: &VectorConfig, http: &reqwest::Client) -> TestResponse {
    let start = Instant::now();
    let sample = "SkillDeck vector connectivity test";

    let (url, body) = match v.provider.as_str() {
        "ollama" => {
            let u = ollama_embed_url(&v.endpoint);
            let b = if u.ends_with("/api/embeddings") {
                json!({"model": v.model, "prompt": sample})
            } else {
                json!({"model": v.model, "input": [sample]})
            };
            (u, b)
        }
        "openai" | "rest" => {
            let u = if v.provider == "openai" {
                openai_embeddings_url(&v.endpoint)
            } else {
                v.endpoint.trim().to_string()
            };
            (u, json!({"model": v.model, "input": [sample]}))
        }
        _ => {
            return TestResponse {
                ok: false,
                message: "未知向量化服务类型".to_string(),
                detail: v.provider.clone(),
                latency_ms: 0,
                dimensions: None,
                expected_dimensions: Some(v.dimensions),
                checks: Vec::new(),
            }
        }
    };

    let req = http.post(&url).json(&body).timeout(Duration::from_secs(45));
    let resp = match with_bearer(req, &v.api_key).send().await {
        Ok(r) => r,
        Err(e) => {
            return TestResponse {
                ok: false,
                message: "向量化请求未送达".to_string(),
                detail: format!("请求 {} 失败：{}", url, e),
                latency_ms: start.elapsed().as_millis() as u64,
                dimensions: None,
                expected_dimensions: Some(v.dimensions),
                checks: vec![format!("POST {}", url)],
            };
        }
    };

    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    let latency = start.elapsed().as_millis() as u64;
    if !status.is_success() {
        let snippet: String = text.chars().take(600).collect();
        return TestResponse {
            ok: false,
            message: format!("向量化服务返回 HTTP {}", status.as_u16()),
            detail: format!("{} 响应：{}", url, snippet),
            latency_ms: latency,
            dimensions: None,
            expected_dimensions: Some(v.dimensions),
            checks: vec![format!("POST {} -> HTTP {}", url, status.as_u16())],
        };
    }

    let json_body: Value = serde_json::from_str(&text).unwrap_or(Value::String(text.clone()));
    let mut checks = vec![format!("POST {} -> HTTP 200", url)];
    match extract_vector(&json_body) {
        Some(vec) => {
            let actual = vec.len() as u32;
            checks.push(format!("解析到向量，实际维度 {}", actual));
            let dims_match = actual == v.dimensions;
            if dims_match {
                checks.push("向量维度与配置一致".to_string());
            }
            TestResponse {
                ok: dims_match,
                message: if dims_match {
                    format!("向量化连接成功 · 返回维度 {} 与配置一致", actual)
                } else {
                    format!(
                        "向量化服务可达，但维度不匹配（实际 {} / 配置 {}）",
                        actual, v.dimensions
                    )
                },
                detail: if dims_match {
                    format!("推理总耗时 {} ms · 模型 {} · 测试请求与 Meilisearch 索引使用的报文格式一致", latency, v.model)
                } else {
                    format!(
                        "推理耗时 {} ms · 请将「向量维度」改为 {}，或切换模型使其输出 {} 维；否则 Meilisearch 无法正确建立向量索引。",
                        latency, actual, v.dimensions
                    )
                },
                latency_ms: latency,
                dimensions: Some(actual),
                expected_dimensions: Some(v.dimensions),
                checks,
            }
        }
        None => {
            let snippet: String = text.chars().take(400).collect();
            TestResponse {
                ok: false,
                message: "响应 200，但未识别到向量数组".to_string(),
                detail: format!("无法从响应中提取 embedding 数组，返回片段：{}", snippet),
                latency_ms: latency,
                dimensions: None,
                expected_dimensions: Some(v.dimensions),
                checks,
            }
        }
    }
}

/// Meilisearch embedder settings for the `default` embedder.
/// OpenAI-compatible endpoints use the `rest` source so custom model names (vLLM, Xinference, etc.)
/// are sent verbatim instead of being mapped to Meilisearch's built-in OpenAI model enum.
pub fn meili_embedder_config(v: &VectorConfig) -> Value {
    let mut base = match v.provider.as_str() {
        "ollama" => json!({
            "source": "ollama",
            "url": ollama_embed_url(&v.endpoint),
            "model": v.model,
            "dimensions": v.dimensions,
            "documentTemplate": DOCUMENT_TEMPLATE,
        }),
        "openai" => json!({
            "source": "rest",
            "url": openai_embeddings_url(&v.endpoint),
            "dimensions": v.dimensions,
            "documentTemplate": DOCUMENT_TEMPLATE,
            "request": { "model": v.model, "input": ["{{text}}", "{{..}}"] },
            "response": { "data": [ { "embedding": "{{embedding}}" }, "{{..}}" ] },
        }),
        _ => json!({
            "source": "rest",
            "url": v.endpoint.trim(),
            "dimensions": v.dimensions,
            "documentTemplate": DOCUMENT_TEMPLATE,
            "request": { "model": v.model, "input": ["{{text}}", "{{..}}"] },
            "response": { "data": [ { "embedding": "{{embedding}}" }, "{{..}}" ] },
        }),
    };
    if !v.api_key.trim().is_empty() {
        base["apiKey"] = Value::String(v.api_key.trim().to_string());
    }
    base
}

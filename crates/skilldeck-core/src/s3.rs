use chrono::Utc;
use hmac::{Hmac, Mac};
use reqwest::{Client, Method};
use sha2::Sha256;
use url::Url;

use crate::error::{CoreError, Result};
use crate::model::{sha256_hex, MinioConfig};

type HmacSha256 = Hmac<Sha256>;

fn hmac_bytes(key: &[u8], data: &[u8]) -> Vec<u8> {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC key");
    mac.update(data);
    mac.finalize().into_bytes().to_vec()
}

fn uri_encode(s: &str, encode_slash: bool) -> String {
    let mut out = String::new();
    for b in s.as_bytes() {
        let unreserved = b.is_ascii_alphanumeric() || matches!(*b, b'-' | b'_' | b'.' | b'~');
        if unreserved || (!encode_slash && *b == b'/') {
            out.push(*b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

pub fn decode_xml_entities(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn xml_tag(text: &str, tag: &str) -> Option<String> {
    let start_tag = format!("<{}>", tag);
    let end_tag = format!("</{}>", tag);
    let start = text.find(&start_tag)? + start_tag.len();
    let rest = &text[start..];
    let end = rest.find(&end_tag)?;
    Some(decode_xml_entities(&rest[..end]))
}

#[derive(Clone)]
pub struct S3Client {
    client: Client,
    cfg: MinioConfig,
    scheme: String,
    base_path: String,
    host_header: String,
}

impl S3Client {
    pub fn new(cfg: &MinioConfig, http_client: Client) -> Result<Self> {
        let raw = if cfg.endpoint.contains("://") {
            cfg.endpoint.clone()
        } else {
            format!("http://{}", cfg.endpoint)
        };
        let u = Url::parse(&raw)
            .map_err(|e| CoreError::validation(format!("MinIO Endpoint 无效：{}", e)))?;
        let scheme = if cfg.use_ssl {
            "https"
        } else if u.scheme() == "https" {
            "https"
        } else {
            "http"
        }
        .to_string();
        let host = u
            .host_str()
            .ok_or_else(|| CoreError::validation("MinIO Endpoint 缺少主机名"))?;
        let default_port = if scheme == "https" { 443 } else { 80 };
        let host_header = match u.port() {
            Some(p) if p != default_port => format!("{}:{}", host, p),
            _ => host.to_string(),
        };
        let base_path = u.path().trim_end_matches('/').to_string();
        Ok(Self {
            client: http_client,
            cfg: cfg.clone(),
            scheme,
            base_path,
            host_header,
        })
    }

    pub fn build_url(&self, key: &str, query: &[(String, String)]) -> String {
        let authority = if self.cfg.path_style {
            self.host_header.clone()
        } else {
            match self.host_header.split_once(':') {
                Some((h, p)) => format!("{}.{}:{}", self.cfg.bucket, h, p),
                None => format!("{}.{}", self.cfg.bucket, self.host_header),
            }
        };
        let raw_path = if self.cfg.path_style {
            if key.is_empty() {
                format!("{}/{}", self.base_path, self.cfg.bucket)
            } else {
                format!("{}/{}/{}", self.base_path, self.cfg.bucket, key)
            }
        } else if key.is_empty() {
            format!("{}/", self.base_path)
        } else {
            format!("{}/{}", self.base_path, key)
        };
        let mut url = format!(
            "{}://{}{}",
            self.scheme,
            authority,
            uri_encode(&raw_path, false)
        );
        if !query.is_empty() {
            let mut enc: Vec<(String, String)> = query
                .iter()
                .map(|(k, v)| (uri_encode(k, true), uri_encode(v, true)))
                .collect();
            enc.sort();
            let qs = enc
                .into_iter()
                .map(|(k, v)| format!("{}={}", k, v))
                .collect::<Vec<_>>()
                .join("&");
            url.push('?');
            url.push_str(&qs);
        }
        url
    }

    async fn request(
        &self,
        method: Method,
        key: &str,
        query: &[(String, String)],
        body: Vec<u8>,
        content_type: Option<&str>,
    ) -> Result<reqwest::Response> {
        let url = self.build_url(key, query);
        let canonical_uri = {
            // build_url percent-encoded each segment once; reuse the exact encoded path for SigV4.
            url.split_once("://")
                .and_then(|(_, rest)| rest.find('/').map(|idx| &rest[idx..]))
                .unwrap_or("/")
                .split('?')
                .next()
                .unwrap_or("/")
                .to_string()
        };
        let canonical_query = {
            let mut enc: Vec<(String, String)> = query
                .iter()
                .map(|(k, v)| (uri_encode(k, true), uri_encode(v, true)))
                .collect();
            enc.sort();
            enc.into_iter()
                .map(|(k, v)| format!("{}={}", k, v))
                .collect::<Vec<_>>()
                .join("&")
        };
        let _ = canonical_uri.clone();
        let amz_date = Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
        let date_stamp = &amz_date[..8];
        let payload_hash = sha256_hex(&body);
        let canonical_headers = format!(
            "host:{}\nx-amz-content-sha256:{}\nx-amz-date:{}\n",
            self.host_header_for_url(&url),
            payload_hash,
            amz_date
        );
        let signed_headers = "host;x-amz-content-sha256;x-amz-date";
        let canonical_request = format!(
            "{}\n{}\n{}\n{}\n{}\n{}",
            method.as_str(),
            canonical_uri,
            canonical_query,
            canonical_headers,
            signed_headers,
            payload_hash
        );
        let scope = format!("{}/us-east-1/s3/aws4_request", date_stamp);
        let string_to_sign = format!(
            "AWS4-HMAC-SHA256\n{}\n{}\n{}",
            amz_date,
            scope,
            sha256_hex(canonical_request.as_bytes())
        );
        let k_date = hmac_bytes(
            format!("AWS4{}", self.cfg.secret_key).as_bytes(),
            date_stamp.as_bytes(),
        );
        let k_region = hmac_bytes(&k_date, b"us-east-1");
        let k_service = hmac_bytes(&k_region, b"s3");
        let k_signing = hmac_bytes(&k_service, b"aws4_request");
        let signature = hex::encode(hmac_bytes(&k_signing, string_to_sign.as_bytes()));
        let authorization = format!(
            "AWS4-HMAC-SHA256 Credential={}/{}, SignedHeaders={}, Signature={}",
            self.cfg.access_key, scope, signed_headers, signature
        );

        let mut req = self
            .client
            .request(method, &url)
            .header("x-amz-content-sha256", payload_hash)
            .header("x-amz-date", amz_date)
            .header("Authorization", authorization)
            .timeout(std::time::Duration::from_secs(45))
            .body(body);
        if let Some(ct) = content_type {
            req = req.header("Content-Type", ct);
        }
        req.send()
            .await
            .map_err(|e| CoreError::storage(format!("无法连接 MinIO {}：{}", self.cfg.endpoint, e)))
    }

    fn host_header_for_url(&self, url: &str) -> String {
        if let Ok(u) = Url::parse(url) {
            if let Some(h) = u.host_str() {
                let def = if u.scheme() == "https" { 443 } else { 80 };
                return match u.port() {
                    Some(p) if p != def => format!("{}:{}", h, p),
                    _ => h.to_string(),
                };
            }
        }
        self.host_header.clone()
    }

    async fn check_status(
        resp: reqwest::Response,
        action: &str,
    ) -> Result<(reqwest::StatusCode, Vec<u8>)> {
        let status = resp.status();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| CoreError::storage(format!("读取 MinIO 响应失败：{}", e)))?
            .to_vec();
        if status.is_success() {
            return Ok((status, bytes));
        }
        let text = String::from_utf8_lossy(&bytes);
        let code = xml_tag(&text, "Code").unwrap_or_else(|| format!("HTTP {}", status.as_u16()));
        let msg = xml_tag(&text, "Message").unwrap_or_else(|| text.chars().take(300).collect());
        Err(CoreError::storage(format!(
            "{}失败：{} - {}",
            action, code, msg
        )))
    }

    pub async fn head_bucket_status(&self) -> Result<u16> {
        let resp = self
            .request(Method::HEAD, "", &[], Vec::new(), None)
            .await?;
        Ok(resp.status().as_u16())
    }

    pub async fn create_bucket(&self) -> Result<()> {
        let resp = self.request(Method::PUT, "", &[], Vec::new(), None).await?;
        let _ = Self::check_status(resp, "创建 Bucket").await?;
        Ok(())
    }

    pub async fn ensure_bucket(&self) -> Result<()> {
        let st = self.head_bucket_status().await?;
        if st == 200 {
            return Ok(());
        }
        if st == 404 {
            self.create_bucket().await?;
            let after = self.head_bucket_status().await?;
            if after == 200 {
                return Ok(());
            }
            return Err(CoreError::storage(format!(
                "创建 Bucket 后 HeadBucket 仍返回 HTTP {}",
                after
            )));
        }
        // Surface detailed error via GET-like call for body? Head returns no body; report status clearly.
        Err(CoreError::storage(format!(
            "访问 Bucket {} 返回 HTTP {}（请检查桶名、凭据权限或代理设置）",
            self.cfg.bucket, st
        )))
    }

    pub async fn put_object(&self, key: &str, body: Vec<u8>, content_type: &str) -> Result<()> {
        let resp = self
            .request(Method::PUT, key, &[], body, Some(content_type))
            .await?;
        let _ = Self::check_status(resp, &format!("上传对象 {}", key)).await?;
        Ok(())
    }

    pub async fn get_object(&self, key: &str) -> Result<Vec<u8>> {
        let resp = self
            .request(Method::GET, key, &[], Vec::new(), None)
            .await?;
        let (_, bytes) = Self::check_status(resp, &format!("读取对象 {}", key)).await?;
        Ok(bytes)
    }

    pub async fn delete_object(&self, key: &str) -> Result<()> {
        let resp = self
            .request(Method::DELETE, key, &[], Vec::new(), None)
            .await?;
        let st = resp.status();
        if st.is_success() || st.as_u16() == 404 {
            return Ok(());
        }
        let _ = Self::check_status(resp, &format!("删除对象 {}", key)).await?;
        Ok(())
    }
}

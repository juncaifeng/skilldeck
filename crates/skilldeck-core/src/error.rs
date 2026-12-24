use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize)]
pub struct FieldError {
    pub field: String,
    pub message: String,
}

#[derive(Debug)]
pub struct CoreError {
    pub status: u16,
    pub code: String,
    pub message: String,
    pub field_errors: Vec<FieldError>,
    pub extra: Option<Value>,
}

pub type Result<T> = std::result::Result<T, CoreError>;

impl CoreError {
    pub fn new(status: u16, code: &str, message: impl Into<String>) -> Self {
        Self {
            status,
            code: code.to_string(),
            message: message.into(),
            field_errors: Vec::new(),
            extra: None,
        }
    }
    pub fn validation(message: impl Into<String>) -> Self {
        Self::new(400, "validation_error", message)
    }
    pub fn field_errors(errors: Vec<FieldError>) -> Self {
        let msg = if errors.is_empty() {
            "配置校验未通过".to_string()
        } else {
            format!(
                "配置校验未通过：{} 等 {} 项",
                errors[0].message,
                errors.len()
            )
        };
        let mut e = Self::new(400, "field_validation_error", msg);
        e.field_errors = errors;
        e
    }
    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(404, "not_found", message)
    }
    pub fn conflict(code: &str, message: impl Into<String>) -> Self {
        Self::new(409, code, message)
    }
    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::new(403, "forbidden", message)
    }
    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::new(401, "unauthorized", message)
    }
    pub fn git(message: impl Into<String>) -> Self {
        Self::new(422, "git_error", message)
    }
    pub fn storage(message: impl Into<String>) -> Self {
        Self::new(502, "storage_error", message)
    }
    pub fn metadata(message: impl Into<String>) -> Self {
        Self::new(502, "metadata_error", message)
    }
    pub fn vector(message: impl Into<String>) -> Self {
        Self::new(502, "vector_error", message)
    }
    pub fn with_extra(mut self, value: Value) -> Self {
        self.extra = Some(value);
        self
    }
    pub fn body(&self) -> Value {
        let mut obj = json!({
            "ok": false,
            "code": self.code,
            "error": self.message,
            "message": self.message,
            "fieldErrors": self.field_errors,
        });
        if let Some(Value::Object(map)) = &self.extra {
            if let Some(obj_map) = obj.as_object_mut() {
                for (k, v) in map {
                    obj_map.insert(k.clone(), v.clone());
                }
            }
        } else if let Some(v) = &self.extra {
            if let Some(obj_map) = obj.as_object_mut() {
                obj_map.insert("data".to_string(), v.clone());
            }
        }
        obj
    }
}

impl std::fmt::Display for CoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for CoreError {}

impl From<std::io::Error> for CoreError {
    fn from(e: std::io::Error) -> Self {
        Self::new(500, "io_error", format!("文件读写失败：{}", e))
    }
}
impl From<serde_json::Error> for CoreError {
    fn from(e: serde_json::Error) -> Self {
        Self::new(500, "json_error", format!("JSON 编解码失败：{}", e))
    }
}
impl From<serde_yaml::Error> for CoreError {
    fn from(e: serde_yaml::Error) -> Self {
        Self::new(500, "yaml_error", format!("YAML 解析失败：{}", e))
    }
}
impl From<toml::de::Error> for CoreError {
    fn from(e: toml::de::Error) -> Self {
        Self::new(
            500,
            "toml_parse_error",
            format!("配置文件 TOML 解析失败：{}", e),
        )
    }
}
impl From<toml::ser::Error> for CoreError {
    fn from(e: toml::ser::Error) -> Self {
        Self::new(
            500,
            "toml_serialize_error",
            format!("配置文件 TOML 序列化失败：{}", e),
        )
    }
}
impl From<reqwest::Error> for CoreError {
    fn from(e: reqwest::Error) -> Self {
        Self::new(502, "http_error", format!("HTTP 请求失败：{}", e))
    }
}

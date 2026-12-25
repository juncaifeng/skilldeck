# SkillDeck 仓库约定（AGENTS.md）

## 1. 硬规则：禁止本地构建与发布

- **不得在本地执行** `cargo build` / `cargo test` / `cargo clippy` / `cargo check` / `cargo fmt` / `cargo generate-lockfile`、`tauri build`、MSI 打包、`docker build` 或任何安装包制作。
- 允许的本地操作仅限：读写源码与文档、`node --check` / `python -m py_compile` 之类的纯语法检查、git 提交/拉取/推送、通过 `gh` 查看与触发 GitHub Actions、下载 CI 产出的官方 Release 制品做验收。
- `Cargo.lock` 必须通过 GitHub Actions 的 `lockfile` workflow 生成并提交；CI 构建一律使用 `--locked`。
- 所有编译、测试、打包、MSI 静默安装验收、Docker 镜像构建与推送都在 `.github/workflows/` 中完成。

## 2. 产品真实性与安全边界（不可破坏）

- 严禁在产品代码中返回伪造的连接成功、伪造的延迟、伪造的 Skills 种子列表或随机 commit 假装真实 Git 提交。连接测试失败必须如实返回 `ok: false` 与真实错误详情。
- 未声明 `version` 的 SKILL.md 不得编造版本号（前端/CLI 回退展示源提交短哈希）；未声明 `description` 不得编造描述。
- 管理端候选更改不得直接改变使用端已发布目录；只有发布流程完成对象存储写入和元数据索引验证后才原子切换 `state.json` 的 `published` 快照。Meilisearch 必须使用 staging 索引 + `swap-indexes`（或失败时保持目标索引不动）。
- 新增 API 或 CLI 能力必须同时保证：`skills` CLI 与 Web 管理端共享同一份 `config.toml` 和 `state.json`（`StateStore` 文件锁 + 原子写），不要破坏跨进程一致性。
- Tauri 模式 `/api/*`（除 `/api/health`）必须保持会话令牌校验与 Origin/CSRF 校验；原生窗口操作继续走 `NativeHooks` 并在主线程执行，禁止在 axum 工作线程直接调用 Win32 窗口消息循环。
- 所有 PowerShell 脚本（`.ps1`）保持纯 ASCII 字符并遵守 `.gitattributes` 的 CRLF 约定，防止 Windows PowerShell 5.1 编码误读。

### 2.1 异步与桌面启动红线（v0.1.1 闪退事故教训）

- Tauri `setup` 回调在主线程执行，**不在 Tokio task context 中**；禁止在 `setup` 或核心同步方法里调用裸 `tokio::spawn`（会 panic `there is no reactor running` 导致窗口闪退）。桌面后台任务一律用 `tauri::async_runtime::spawn`，核心库内统一走 `spawn_background`（内部 `Handle::try_current()`，无上下文只告警不 panic）。
- MSI 冒烟除了无窗口 `--smoke` 自检，必须保留“正常默认参数（不禁用 autoSync）拉起真实 GUI 窗口、存活 ≥10 秒、窗口可见、WM_CLOSE 干净退出”检查；任何修复都必须配一条非 Tokio 上下文回归测试。

## 3. 目录职责

- `crates/skilldeck-core`：纯业务与外部协议，不依赖 Tauri 或 HTTP 框架（除测试用的 axum）。
- `crates/skilldeck-server`：REST API、内嵌 `web/` 静态资源、鉴权/CSP 中间件。修改路由后同步更新 `web/app.js`、测试和集成脚本。
- `crates/skilldeck-cli`：二进制名固定为 `skills`（MSI、Docker、脚本都引用这个名字）。
- `apps/desktop`：Tauri v2 二进制名 `skilldeck`（产出 `skilldeck.exe`），`tauri.conf.json` 的 `version` 必须与根 `Cargo.toml` `[workspace.package] version` 一致，正式 tag `vX.Y.Z` 必须与之相等。
- `web/`：无 Node 构建链的原生 HTML/CSS/JS，由 `skilldeck-server` 通过 `include_str!` 内嵌，并在 Docker 与 Tauri 中同源复用。

## 4. 发布通道

- push `main`：`release-dev` 更新滚动预发布 tag `dev`（MSI/zip/tarball + sha256）和 GHCR `:dev`、`:latest`、`:sha-*`。
- push tag `v*.*.*`：`release-tag` 先校验版本一致并跑测试，产出正式 Release + SBOM + provenance，以及 GHCR `:X.Y.Z`（冒烟通过后更新 `:latest`）。
- 镜像的 `latest` 绝不允许由非 main/非正式 tag 通道覆盖；`docker/metadata-action` 保持 `flavor.latest=false` 并显式声明 tag。
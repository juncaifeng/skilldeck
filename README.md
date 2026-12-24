# SkillDeck

SkillDeck 是一个 **Rust 内核 + Tauri v2 桌面端 + Docker 自带管理端 + 真实 CLI** 的 Skills 统一目录与管理工具。

- 设计原型通过 `mc` 从 MinIO `skilldeck-design` 桶获取，原始原型文件完整保存在 [`docs/prototype/`](docs/prototype/)。
- **禁止在本地执行任何构建**：所有编译、测试、MSI 打包、静默安装验收、Docker 镜像构建与推送、截图渲染都只在 GitHub Actions 完成。
- 发布通道与镜像仓库：
  - GitHub Releases：<https://github.com/juncaifeng/skilldeck/releases>
  - 滚动预发布（`dev` tag）：<https://github.com/juncaifeng/skilldeck/releases/tag/dev>
  - GitHub Container Registry（GHCR）：`ghcr.io/juncaifeng/skilldeck`

> 界面截图由 [`snapshot.yml`](.github/workflows/snapshot.yml) 在 GitHub Runner 上用真实 Rust 服务 + Playwright 无头浏览器生成，同时执行点击、搜索、剪贴板、表单校验与 MinIO / Meilisearch 真实连接测试断言。如果截图尚未出现，请在 Actions 手动触发一次 `snapshot` workflow。

![SkillDeck Skills 浏览](docs/assets/ui.png)

## 管理端的两种交付形态

### 1. Tauri v2 桌面版（Windows）

- **制品**（Release 同时提供 MSI 与便携 zip）：
  - `SkillDeck-<version>-windows-x64.msi` + `.sha256`
  - `SkillDeck-<version>-windows-x64.zip` + `.sha256`（内含 `skilldeck.exe` 与 `skills.exe`）
  - `skilldeck-cli-<version>-windows-x64.zip` + `.sha256`（纯 CLI 包）
- **安装体验**：
  - per-user MSI（无需管理员权限），默认安装到 `%LOCALAPPDATA%\Programs\SkillDeck`。
  - 快捷方式写入**当前用户个人桌面根目录**与**开始菜单 Programs 根目录**（`SkillDeck.lnk` 指向 GUI `skilldeck.exe`，带图标），卸载时自动清理。
  - 安装目录写入 **HKCU 用户 PATH**（必装项），重开终端后可直接运行 `skills`；卸载时自动移除。
- **原生集成**：
  - 无边框窗口的原生拖拽、最小化、最大化/还原、退出确认。
  - 本地目录字段的「浏览…」调用 Windows 原生目录选择器（`rfd`），「打开目录」调起资源管理器。
  - 内置 `--smoke --smoke-out <file>` 自检模式：无需打开窗口即可启动内嵌 HTTP 服务、克隆本地真实 Git 夹具仓库、发布目录并通过 HTTP 搜索验证，输出 JSON 结果供 CI 与安装后验收使用。
- **诚实提示**：MSI 与 EXE 当前未做代码签名，首次安装/运行可能出现 SmartScreen 提示（选择「更多信息 → 仍要运行」）。

### 2. Docker 镜像版（自带使用端与管理端 Web UI）

镜像已包含管理端和使用端页面（同一套前端，由容器内 Rust 服务直接内嵌提供，无需 Nginx 或前端构建步骤），同时内置 `skills` CLI 和 `git`。

- **镜像地址**：`ghcr.io/juncaifeng/skilldeck`
- **标签约定**：
  - `:dev` — main 分支滚动开发构建（同时更新滚动 `dev` Release 对应的镜像标签）。
  - `:latest` — main 最新构建或最新验证通过的正式 Release 镜像（绝不由 dev 分支覆盖）。
  - `:X.Y.Z`（如 `:0.1.0`）与 `:X.Y` — `v*.*.*` 正式版本标签构建，发布前会在 CI 内回拉镜像跑冒烟。
  - `:sha-<short>` — main 对应提交镜像。
- **容器内目录**：`SKILLDECK_HOME=/data`（配置 `/data/config.toml`、状态 `/data/state.json`、仓库缓存 `/data/repos`、默认对象存储 `/data/objects`、默认元数据 `/data/metadata`）。
- **安全与权限**：容器以非 root 用户（`UID:GID = 10001:10001`）运行；使用宿主机 bind mount 时请确保目录归 `10001:10001` 可写（named volume 会自动继承镜像内目录属主）。

```bash
# 拉取镜像（私有包需先 docker login ghcr.io 并使用带 read:packages 权限的 PAT）
docker pull ghcr.io/juncaifeng/skilldeck:0.1.0

# 零外部依赖即可启动（默认 Local 对象存储 + Local JSON 元数据）
docker run -d --name skilldeck \
  -p 8080:8080 \
  -e SKILLDECK_HOME=/data \
  -e SKILLDECK_AUTH_TOKEN=change-this-token \
  -v skilldeck-data:/data \
  ghcr.io/juncaifeng/skilldeck:0.1.0
```

打开页面：

- 使用端（只读统一目录）：`http://localhost:8080/`（若设置了令牌，首次访问 `http://localhost:8080/?token=change-this-token`，令牌只保存在当前标签页 sessionStorage）
- 管理端（仓库源、存储与元数据、发布统一目录）：`http://localhost:8080/admin`

在容器内使用同一数据目录的 CLI：

```bash
docker exec skilldeck skills doctor
docker exec skilldeck skills repo list
docker exec skilldeck skills repo sync
docker exec skilldeck skills publish --yes
docker exec skilldeck skills search pdf
```

[`docker-compose.yml`](docker-compose.yml) 提供两种用法：

- `docker compose up -d`：单容器独立运行。
- `docker compose --profile full up -d`：同时拉起兼容 S3/MinIO 协议的对象存储服务（社区 Silo 镜像 `pgsty/silo`；因 MinIO 官方已下架 Docker Hub 社区版镜像，CI 与 compose 均使用可匿名拉取的兼容分叉镜像验证 MinIO S3 协议）和 Meilisearch（development 无鉴权模式，仅用于内网体验）。首次「发布统一目录」会自动创建配置的桶（需凭据具备建桶权限）。

> GHCR 可见性说明：GitHub 新建 container package 默认是 **private**。若希望任何人免登录 `docker pull`，请在 <https://github.com/users/juncaifeng/packages/container/skilldeck/settings> 将 Visibility 改为 Public（或在仓库 Settings → Packages 关联仓库后调整权限）。本机 PAT 若只有 `repo`/`workflow` 而没有 `read:packages`，私有包在本地拉取会返回 401；CI 内已使用 `GITHUB_TOKEN` 回拉镜像完成运行验证。

## 核心工作方式：候选与发布的唯一源隔离

设计原型的核心是：**管理端更改不会直接污染使用端**，只有显式「发布统一目录」才会原子切换。

1. **仓库源同步（候选）**：
   - 支持 `https://`、`ssh://`、`git@host:org/repo.git` 和 `file://` 地址。
   - 调用真实 `git` CLI（`git clone --depth 1` 或 `git fetch --depth 1` + checkout/reset 到受管缓存 `~/.skilldeck/repos/<repo_id>`），设置 `GIT_TERMINAL_PROMPT=0` 防止私有库弹窗卡死，超时强杀子进程，错误日志自动脱敏 URL 中的账号密码。
   - 扫描仓库中的 `SKILL.md`（跳过 `.git`，不跟随符号链接越界），解析 YAML Frontmatter：
     - `id`：取 `id` / `name` / 父目录名并生成 slug；
     - `title`：取 `title` 或 `name`（英文 slug 转可读标题）；
     - `desc`：原样读取 `description`（没有就显示未提供，绝不编造描述）；
     - `version`：取 `version` / `metadata.version`（未声明时显示源提交短哈希，不伪造版本号）；
     - `tags` / `group`：支持 YAML 列表或逗号分隔字符串；未写 `group` 时按标签/路径关键词归类到 `文档/开发/数据/运维/效率`，都不匹配归 `其他`（分类筛选器会自动补充实际存在的分组）。
     - 每个 Skill 生成稳定唯一的 `uid`（`id` + 仓库与路径哈希），因此不同仓库存在同名 Skill 时不会互相覆盖。
2. **发布统一目录（原子）**：
   - 前置校验：启用中的仓库若仍在同步，拒绝发布并提示具体仓库名；配置不合法返回逐字段错误。
   - 风险确认门禁：存在下线 Skills、切换 Storage 后端、切换 Metadata 引擎时，API 返回 `409 risk_confirmation_required`（附带精确 diff 与风险明细），界面弹窗确认后才执行；CLI 需显式 `--yes`。
   - 不可变对象存储路径：所有 Skill 包写入 `releases/<versionLabel>/` 新目录（Local 目录复制或 MinIO 逐文件上传），并写出 `catalog.json` 清单（commit 字段为目录内容的 SHA-256 摘要前 12 位，不是随机数）。
   - Meilisearch 零停机切换：新建临时索引 `<index>_stg_<num>_xxxx` → 写入 settings（含可筛选/可排序字段与可选 embedders）→ 批量写入文档并**轮询 Meilisearch task 直到 succeeded** → `POST /swap-indexes` **原子交换索引** → 清理旧索引副本。任何一步失败都会删除临时索引并保留线上目标索引不变。
   - Local JSON 元数据：全部对象上传完成后原子写入 `<dir>/skills.meta.json`，再原子提交 `state.json` 中的发布快照。
   - 发布过程在界面上实时显示当前阶段（校验存储 → 正在写入第 i/N 个 Skill 包 → 构建并切换 Meilisearch 索引 → 完成/失败）和已等待秒数，失败时展示真实错误原因，使用端全程继续运行上一版目录。
3. **使用端只读**：浏览、筛选、搜索、详情查看、复制 ID / `/调用标识` / JSON 调用对象、下载或复制 `SKILL.md` 原文。移除候选仓库不会立刻删除使用端已发布内容，直到下次确认发布。

## 存储与元数据后端（全部真实连接，无模拟成功）

| 类别 | 可选后端 | 行为与测试按钮 |
| --- | --- | --- |
| 对象存储 Storage | **Local 本地目录** / **MinIO** | MinIO 使用纯 Rust 实现的 AWS SigV4 签名（`reqwest` + `rustls`，无需 OpenSSL），支持 Path-Style / Virtual-Host 与 TLS。测试按钮会真实执行 `HeadBucket` + `PutObject` 临时探针 + `GetObject` 字节比对 + `DeleteObject` 清理，返回实测耗时与分步结果。桶不存在时测试如实报失败，而「发布统一目录」在已保存配置下会自动尝试创建桶。 |
| 元数据 Metadata | **Local JSON** / **Meilisearch** | Local JSON 读写 `skills.meta.json` 并提供候选索引重建与 JSON 导出。Meilisearch 测试请求 `/health`、`/version`、`/indexes/{index}/stats`；发布使用临时索引 + `swap-indexes` 原子上线。检索时优先查询发布时的 Meilisearch 索引；若引擎不可达会**显式显示降级横幅**，临时用已发布目录的本地快照过滤，绝不静默伪装。 |
| 向量化 Embedder（Meilisearch 下可开关） | **Ollama** / **OpenAI 兼容** / **自定义 REST** | 测试直接发送与 Meilisearch 相同的推理报文：Ollama `/api/embed`（若 URL 以 `/api/embeddings` 结尾则用 `prompt` 报文）；OpenAI 兼容 `/embeddings`；REST 完整 URL。解析真实向量并**核对维度是否与配置一致**（不一致明确报失败，提示改为实际维度）。写入 Meilisearch 时，OpenAI 兼容端点使用 `rest` source 传递完整 `request`/`response` 模板，确保 vLLM/Xinference 等自定义模型名不会被 Meili 内置枚举改写。 |

> **Meilisearch 内网向量化注意**：新版 Meilisearch 默认拦截向私有/回环 IP 发起的外部向量化请求（防止 SSRF）。当 Meilisearch 访问 `127.0.0.1`（若不在同一容器）或 `192.168.x.x` / `172.x.x.x` 的 Ollama/embedding 服务时，请按 Meilisearch 版本文档配置允许访问的网段参数（例如 `--experimental-allowed-ip-networks` 或对应环境变量），并注意 Docker 容器内访问宿主机 Ollama 通常应使用 `host.docker.internal`（Linux 已配置 `extra_hosts: host.docker.internal:host-gateway`）。

## CLI（`skills`）

GUI 与 `skills` CLI 共用 `skilldeck-core` Rust 内核和默认数据目录 `~/.skilldeck`（可用 `--home` 或环境变量 `SKILLDECK_HOME` 覆盖），因此命令行和桌面管理端看到的是同一份配置与目录状态（状态文件带跨进程文件锁与原子写入）。

```bash
skills --version                     # 版本、commit、构建时间、目标平台
skills help                          # 完整帮助（同 --help）
skills doctor                        # 真实检查 Home 可写、git --version、对象存储读写、元数据服务
skills repo list [--json]
skills repo add <url> [--branch main] [--alias 团队库] [--no-sync] [--no-auto-sync]
skills repo sync [过滤关键字]
skills repo remove <id|名称|URL>
skills list [--candidate]
skills search <关键词...> [--limit 20]
skills info <id|uid> [--raw] [--json]
skills use <id|uid> [--format json|id|slash] [--copy|--no-copy] [--raw]
skills config get [--show-secrets]   # 默认将密钥显示为 ********
skills config set storage <minio|local>
skills config set metadata <meilisearch|localjson>
skills config set <点路径> <值>        # 例如 skills config set storage.minio.endpoint http://127.0.0.1:9000
skills publish --yes                 # 原子发布（含风险变更时需 --yes，否则退出码 2 且不执行）
skills serve [--host 0.0.0.0] [--port 8080] [--auth-token <token>]
```

- 所有查询与配置子命令支持全局 `--json`，方便 CI / 脚本 / Agent 解析。
- 退出码：`0` 成功，`1` 运行或校验失败（`doctor` 有任一项失败返回 `1`），`2` 发布包含高风险变更但未加 `--yes`。
- `skills use <id> --raw` 直接从已发布对象存储读取该 Skill 的 `SKILL.md` 原文输出，适合 Agent 在运行时加载真实技能指令；默认 `use` 在交互式终端会尝试调用系统剪贴板（`clip.exe` / `pbcopy` / `wl-copy` / `xclip`），只有真实写入成功才提示「已复制」。

## GitHub Actions 构建与发布流水线

本地**不运行** `cargo build`、`tauri build`、`docker build`、MSI 打包或发布命令。所有产物来自 GitHub Actions：

| Workflow | 触发 | 内容与验收 |
| --- | --- | --- |
| `lockfile` | 手动 `workflow_dispatch` | 在 GitHub Runner 上执行 `cargo generate-lockfile` 与 `cargo fmt --all` 并提交 `Cargo.lock` 与格式，保证 `--locked` 可复现构建 |
| `ci` | push `main`/`dev`（忽略纯文档）、PR、手动 | `node --check`、rustfmt、clippy、核心/HTTP/CLI 测试（真实本地 git 仓库与 SigV4 协议测试）；Tauri Linux `cargo check`；**真实 MinIO + Meilisearch 容器端到端集成测试**；PR 构建 Docker（不推送）；PR/手动执行 Windows MSI 打包与静默安装验收 |
| `release-dev` | push `main`（忽略纯文档）、手动 | 先跑测试门禁 → 并行构建 Windows（MSI + zip + CLI zip + **真实静默安装/卸载/快捷方式/PATH/GUI `--smoke` 验收**）和 Linux tarballs → 发布到滚动预发布 tag `dev`；构建并推送 GHCR `:dev`、`:latest`、`:sha-<sha>`，带 provenance 证明并**回拉已推送镜像执行容器内 HTTP/CLI/原子发布冒烟** |
| `release-tag` | tag `v*.*.*`、手动 | 校验 tag 版本与 `Cargo.toml`/`tauri.conf.json` 完全一致 → 跑测试门禁 → 构建 MSI/zip/tarball + `.sha256` + SBOM（`sbom.spdx.json`）+ GitHub 构建证明（build provenance attestation）→ 发布正式 Release；推送 GHCR `:X.Y.Z`、`:X.Y`，镜像回拉冒烟通过后才更新 `:latest` |
| `snapshot` | 手动 | 启动真实 MinIO + Meilisearch，渲染使用端、详情抽屉、管理端、真实连接通过的设置页截图到 `docs/assets/`，执行无头浏览器交互断言（零 JS 异常）并回写仓库 |

### 为什么 MSI 验收可信

`packaging/windows/package-msi.ps1 -SmokeInstall` 在干净的 `windows-latest` Runner 上执行：

1. 用 WiX 3.x `candle`/`light` 直接编译 `packaging/windows/skilldeck.wxs`（不依赖外部打包模板），`.wixpdb` 只留在中间目录不进 Release。
2. `msiexec /i ... /qn /norestart INSTALLDIR=<独立目录>` 静默安装，检查退出码与安装日志。
3. 断言 `skilldeck.exe`、`skills.exe` 等文件落盘；运行安装后的 `skills.exe --version` 与隔离目录下的 `skills doctor --json`。
4. 运行安装后的 `skilldeck.exe --smoke --smoke-out ...`，检查其 JSON 报告 `ok=true` 且成功发布并检索到真实夹具 Skills。
5. 断言个人桌面与开始菜单 Programs 根目录的 `SkillDeck.lnk` 存在、目标指向安装后的 `skilldeck.exe`、图标非空；断言 HKCU 用户 PATH 包含安装目录；断言没有残留 GUI 进程。
6. `msiexec /x` 静默卸载后，断言二进制已删除、快捷方式已删除、HKCU PATH 条目已清理。

## 架构与目录结构

```
crates/
  skilldeck-core/      # 领域模型、TOML/JSON 配置与跨进程文件锁、Git CLI 同步与 SKILL.md 解析、
                       # 纯 Rust S3 SigV4 客户端、Meilisearch staging/swap 客户端、Embedder 测试、原子发布引擎
  skilldeck-server/    # axum HTTP API + 内嵌静态 UI 服务 + 鉴权/CSRF Origin 检查/CSP + NativeHooks 抽象
  skilldeck-cli/       # skills CLI（clap），直接调用 skilldeck-core，也可 skills serve 启动服务
apps/
  desktop/             # Tauri v2 外壳：在随机 127.0.0.1 端口启动内嵌 axum 服务，WebView 加载带一次性会话令牌的本地地址
web/
  index.html / styles.css / app.js  # 无 Node 构建依赖的原生前端（沿用设计原型视觉体系，接真实 /api）
packaging/windows/     # WiX wxs、个人快捷方式脚本、打包与静默安装冒烟脚本
Dockerfile             # 多阶段 Rust 构建 + debian-slim（含 git）非 root 运行时
docs/prototype/        # mc 下载的原始设计原型备份
```

安全细节：

- Tauri 窗口加载 `http://127.0.0.1:<随机端口>/?token=<随机令牌>`，`/api/*`（除 `/api/health`）校验 `X-SkillDeck-Token`；原生窗口操作只在桌面端 `NativeHooks` 注册时可用。
- 所有修改类请求检查 `Sec-Fetch-Site: cross-site` 与 `Origin`/`Host` 一致性，阻止网页恶意跨站调用本机管理服务；响应带严格 CSP、`X-Frame-Options: DENY`、`nosniff`。
- 发布上传前校验源目录 canonical path 必须位于受管 `repos` 缓存内，阻止符号链接或路径穿越读取服务器任意文件。

## 当前边界（如实说明）

- 桌面安装包目前只交付 **Windows MSI + zip**（Linux 上只执行 `cargo check -p skilldeck-desktop` 保证代码可编译，不产出 AppImage/deb）。
- 安装包未代码签名，Windows SmartScreen 会提示未知发布者。
- Docker 管理端面向受信网络或配合 `SKILLDECK_AUTH_TOKEN` / 反向代理鉴权使用；未内置用户账号体系与 HTTPS 终止。
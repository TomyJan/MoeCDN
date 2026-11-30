# 按目录加载静态索引实现计划

> **面向 AI 代理的工作者：** 使用 executing-plans 在当前主分支逐任务实现此计划。步骤使用复选框跟踪进度。

**目标：** 让日常目录浏览只读取当前目录清单，并在用户搜索时读取带内容版本的轻量全站搜索索引。

**架构：** 构建期仍遍历资源一次，输出每个目录的直系 JSON 清单、一个内容哈希命名的全站轻量 JSON 搜索索引和现有按目录 hash shard。运行时按路径取目录清单，目录树按展开取分支；搜索首次触发时获取版本化索引并在页面会话内复用。移除自制 gzip 文件与浏览器解压逻辑。

**技术栈：** TypeScript、React、Vite、Node.js、Vitest、pnpm；不新增依赖。

**规格：** `docs/superpowers/specs/2026-11-30-directory-sharded-index-design.md`

## 全局约束

- 使用 `pnpm`，Node 上限为 `24.18.0`。
- 保持纯静态部署，无运行时 API、数据库和新增依赖。
- 当前目录搜索包含全部后代；全站搜索按用户选择切换。
- 搜索索引 URL 必须包含索引内容摘要，且浏览器会话只缓存成功加载的数据。
- 不输出或读取手动生成的目录索引 `.gz` 文件；EdgeOne/HTTP 压缩由平台处理。
- 保留 README、列表、排序、预览、复制、SRI、哈希和深链行为。

## 审查重点（Review Focus）

- 目录路径含中文、空格、百分号或特殊字符时，直达路由仍解析到正确 manifest。
- 并发切换目录或输入搜索时，过期请求不能覆盖新路径/新查询结果。
- 版本变化必须改变搜索索引 URL，旧内容不能通过会话缓存复用。
- 首次加载和重复展开树节点的网络请求符合惰性读取边界，失败请求可重试。
- README 不进入文件列表或搜索结果，hash 仍只在需要时请求对应 shard。

---

## 文件职责

- 修改 `src/lib/types.ts`：定义目录清单与搜索索引响应类型，避免继续将全站数据塞入 `Catalog`。
- 修改 `src/lib/catalogLoader.ts`：提供带成功缓存和失败重试的目录/搜索索引加载器。
- 修改 `src/App.tsx`：按当前路由加载清单；搜索首次触发时加载索引；切换路径时取消无用请求。
- 修改 `src/components/DirectoryTree.tsx`：按展开状态加载该目录的子目录。
- 修改 `scripts/indexer.ts`：保留规范化条目构建，提供按父目录切分清单的纯函数。
- 修改 `scripts/prepare.ts`：写直系目录 JSON 清单与 content-hash 文件名的轻量搜索 JSON；删除 `.gz` 生成。
- 修改 `scripts/verify-build.ts`：校验清单覆盖、revision/hash URL、搜索数据精简性、README 隔离、hash shard 引用及不生成索引 `.gz`。
- 修改 `tests/catalog-loader.test.ts`、`tests/indexer.test.ts` 并按需要新增测试：锁定加载、拆分与版本缓存行为。
- 修改 `tests` 中的 App/目录树测试（若现有测试设施支持）：验证首屏与交互触发时的数据请求边界。

## 任务 1：目录清单拆分与版本化搜索索引生成

**接口：** 每个目录 manifest 包含 `revision`、`entries`（仅直系非 README 条目）、`readmes`（当前目录 README 元信息）和 `searchIndexUrl`。搜索索引每条记录仅包含 `name`、`path`、`parent`、`dir`、`size`、`modifiedAt`、`icon`、`iconLight`；存为 `/_moecdn/search/<sha256>.json`，摘要由序列化搜索索引内容计算。

- [x] 写失败测试：根与嵌套目录分配到各自的直系清单；README 不混入 entries 或 search records；hash 不进入 search records；搜索索引 URL 摘要随内容变化且相同内容稳定。
- [x] 运行相关 Vitest 测试，确认因尚无拆分函数/新产物而失败。
- [x] 实现按 parent 分组的目录 manifest 生成与精简搜索记录生成。
- [x] 在 `prepare` 中写每目录 JSON 和版本化搜索 JSON，移除 `gzipSync`、`.gz` 产物。
- [x] 运行 indexer/prepare 测试。
- [x] Commit：`feat(索引): 按目录生成清单和版本化搜索索引`。

## 任务 2：带缓存的静态清单加载器

**接口：** `loadDirectoryManifest(path, signal?)` 与 `loadSearchIndex(url, signal?)`；同一 URL 的并发读取共享请求，成功数据按 URL 缓存，失败后清除缓存便于重试；不执行客户端 gzip 解压。

- [x] 写失败测试：各 URL 命中正确 JSON；相同 URL 并发和后续加载复用；HTTP/解析失败不污染缓存并允许重试；signal abort 不回退到其他请求。
- [x] 运行 loader 测试确认失败。
- [x] 实现加载器及类型。
- [x] 运行 loader 测试。
- [x] Commit：`feat(索引): 增加按需清单加载器`。

## 任务 3：页面按当前目录取数与按需搜索

**接口：** `App` 根据 `useDirectoryHistory().path` 调用目录加载器；`DirectoryManifest.searchIndexUrl` 决定首个搜索索引 URL；搜索范围仍交由 `selectEntries` 依 `path` 与 `scope` 过滤。

- [x] 写失败测试：初次打开只请求当前目录 manifest；输入首个非空查询时才请求 search URL；连续查询、切换范围和排序不重复请求；路径快速切换后旧响应不覆盖当前列表；请求失败可以重试。
- [x] 运行相关测试确认失败。
- [x] 实现按路径加载、abort 和首搜按需加载。
- [x] 运行相关测试并确认 README、预览和复制原有测试仍通过。
- [x] Commit：`feat(搜索): 首次搜索时加载全站索引`。

## 任务 4：目录树按展开加载

**接口：** `DirectoryTree` 接收 `loadDirectory(path, signal?)`，只从 manifest 的 entries 中绘制直接子目录；已成功读取复用 loader 缓存。

- [x] 写失败测试：树初始不取未展开分支；展开只加载对应目录；重复展开使用缓存；加载失败时可再次展开重试；当前路径祖先可展开且可定位。
- [x] 运行树测试确认失败。
- [x] 实现按展开加载和展开状态下的加载/错误处理。
- [x] 运行树及 App 测试。
- [x] Commit：`feat(目录树): 展开时加载目录分支`。

## 任务 5：发布校验和端到端行为

- [x] 更新 build verifier：检查根/嵌套 manifest、search URL 摘要、README 仅属对应目录元信息、hash shard 内容完整、不存在目录索引 `.gz` 文件。
- [x] 增加或更新浏览器测试：根目录、深层直达、递归当前范围搜索、全站搜索、目录树展开和历史返回。
- [x] 运行 `pnpm verify` 与 `pnpm test:e2e`。
- [x] 用生产预览检查 Network：普通浏览不取搜索索引；首次搜索只取一个带内容摘要的搜索文件；确认 JSON 响应与 EdgeOne/HTTP 的压缩、缓存头符合预期。
- [x] Commit：`test(索引): 验证按需加载与发布产物`。

## 提交约定

每个任务单独暂存相关文件，沿用中文 Conventional Commit 格式；提交使用仓库当前 GPG 配置。若本机签名等待超时，按仓库 AGENTS 约定仅为该提交回退签名，不更改全局配置，并准确报告签名状态。

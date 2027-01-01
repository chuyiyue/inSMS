# 日期版本号（YY.MM.DD.x）

生产版本改为新加坡日期版 `YY.MM.DD.x`：月日补零，x 从 1 起不补零，是当天第几次成功上生产。页面与健康检查显示不带 v 前缀的日期版，git tag 与 Cloudflare Worker version tag 带 v。

## 机制落点

- `scripts/release-version.mjs` 算号：新加坡日期（Intl `Asia/Singapore`，不信 runner 时区）+ 今日已有 git tag `vYY.MM.DD.*` 最大 x 加 1。`RELEASE_DATE=YY.MM.DD` 可覆盖日期，仅供测试。
- `.github/workflows/deploy.yml` 是唯一编号入口：checkout `fetch-depth: 0`，部署前算号并写入 `RELEASE_VERSION`/`COMMIT`/`DEPLOYED_AT`（新加坡 ISO），`wrangler deploy --var APP_VERSION/COMMIT/DEPLOYED_AT --tag v$RELEASE_VERSION` 注入，全部步骤（含 secret 同步与 sync-admin）成功后最后打 tag 并推远端占号。`permissions: contents: write` 供 tag 推送。部署失败不打 tag，号码不被消耗；号码不复用。
- `src/version.ts` 单一事实源：`resolveAppVersion(env)` 读注入的 Worker var，无注入（本地/dev/测试）显示 `dev`，不冒充生产号；`resolveCommit`/`resolveDeployedAt` 并列回传。任何地方不许自己拼日期。
- 显示面：管理 UI 版本栏经 `/api/v1/system/info` 读日期版（该接口同时回 commit/deployedAt）；`/api/ext/v1/health` 回 version/commit/deployedAt。

## 例外：协议字段保留 semver

`package.json` version 保留 semver 镜像不动（日期版不是合法 semver，禁止写入）。MCP `serverInfo.version` 与 OpenAPI `info.version` 是协议字段、客户端可能按 semver 解析，继续用 `SEMVER_VERSION`（package.json），不换日期版。代码注释已写明。

## 测试

- 新增 `test/release-version.test.ts`：无 tag 为 `.1`、`.1`/`.3` 后为 `.4`、忽略他日与坏格式 tag、补零与 `.10` 后 `.11`、新加坡跨日边界、resolver 的 dev 兜底与 semver 镜像。
- 既有断言改动态：system/info 与 ext health 在无注入时断言 `dev`，serverInfo 断言 `SEMVER_VERSION`。

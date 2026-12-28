# inSMS FinTrack 布局优化

基线 `origin/main`（`3c11758`，0.2.61）。分支 `task/fintrack-layout`，版本 0.2.62。
执行：协调员亲自实施（box1 Grok 免费额度在任务中途耗尽、Codex 工作区额度耗尽、box3 磁盘仅剩约 0.5 GB，见协调员报告）。

## 盘点

共享层一处定义、全站生效：`public/registry.js`（模块注册表）、`public/sidebar-boot.js`（侧栏与面包屑渲染）、`public/shell.js`（SPA 导航后重渲染）、`public/css/{tokens,shell,components,pages}.css`、`public/i18n.js`。页面 HTML 壳无侧栏副本，未逐页打补丁。

## 规范落实

- 侧栏分组：registry 新增 `group`（短信/推送/扩展），sidebar-boot 按组渲染可折叠分区（语义图标+chevron，折叠状态记 localStorage，当前页所在组强制展开）；子项缩进+左侧竖连线；选中项浅灰胶囊（999px）+加粗；行高桌面 42px、移动 44px；分组间距 24px；侧栏内边距 20/16px、宽 264px。无真实计数来源，未编造计数/红点（设备列表仍在侧栏底部）。
- 面包屑：分组（灰）› 当前页（黑），图标+文字，渲染在标题上方；SPA 导航换 .main 后由 shell.js 重渲染；系统管理等组外页无面包屑。未新增副标题文案（不新增解释文案）。
- 标题层级：顶栏标题 28px/700（移动 24px），主区边距 36px、页面上边距 32px。
- 卡片层级：面板/卡片圆角 18px、内边距 24px、发丝边框、去投影；面板间距 20px。主面板为底卡，内卡仅列表项。
- 标签页/分段条：选中胶囊（999px）；状态徽章固定高 22px。
- 圆角刻度：控件 10–12px、面板 16px、卡片 18px（tokens 新增 --r-xl）；移动抽屉/菜单圆角回归测试同步更新。
- 折叠图标轨（桌面收起/平板 640–1023px）：分组头隐藏、子项图标居中、折叠组强制展开；移动抽屉恢复完整分组。
- 保留：品牌规则（橙 in logo+SMS、wordmark 仅登录页）、Eigengrau 暗色、内部标识、GV 设置结构、发送者头像、后端 API/D1/auth/SSE 不动。
- 顺带修复：boot 侧栏 active 比较未 canonical 化（.html 后缀对不上，首帧选中态只对收件箱生效），现与 shell.js 一致。

## 截图与坐标

截图在 box1 `/data/workspace/shots-insms-fintrack/{before,after}/`（桌面 1280×900、移动 390×844、浅+深、登录页；收件箱壳用真实 shell 结构 harness，因静态服务无登录态会跳登录页）。坐标量测（Chromium dump-dom）：

| 量测项 | 1280 改后 | 390 改后 |
| --- | ---: | ---: |
| 侧栏选中行高 | 42px | 44px |
| 选中圆角 | 999px | 999px |
| 分组间距 | 24px | 24px |
| 标题字号 | 28px | 24px |
| 徽章高度 | 22px | 22px |
| 面板圆角/内边距 | 18px/24px | 18px/24px |
| 标签圆角 | 999px | 999px |
| 横向溢出 | 0 | 0 |

## 验证

- `npm ci` 成功；`npm test` 首跑 841 过 1 失败（圆角 token 钉死测试），更新该测试到新刻度后相关 2 文件 56 用例全过；其余 841 用例首跑已全过。
- `npm run typecheck` 通过。

## 残留

生产部署由协调员合并后经 GitHub Actions 完成并验证。登录后真实数据页未在本地截图（无本地种子账号），以 harness 壳+生产资产标记验证代替；Roye 登录后视觉检查待确认。

# 项目开发与交互设计规范（Emerald Light Gen-2）

本文件为 `cf-server-monitor-theme-emerald-light` 的项目级工程与交互设计规范，与 [.stitch/DESIGN.md](.stitch/DESIGN.md) 和 [.stitch/SITE.md](.stitch/SITE.md) 共同构成单一事实源。所有新增功能、UI 重构与问题修复均须严格遵循。

---

## 1. 模态优先与窄屏新标签降级规范（核心交互红线）

### 1.1 统一窄屏判定唯一实现
- **唯一模块**：`src/utils/viewport.js`
- **常量与函数**：
  - `NARROW_VIEWPORT_BREAKPOINT_PX = 768`
  - `isNarrowViewport(win)`：当且仅当 `window.innerWidth < 768` **或** `window.matchMedia('(pointer: coarse)').matches` 时返回 `true`。
  - `shouldOpenEditInNewTab(win)` / `openUrlInNewTab(url, win)`：统一封装判定与安全打开（`window.open(url, '_blank', 'noopener,noreferrer')`）。
- **禁止**在各业务组件中手写零散的 `window.innerWidth < ...` 或 User-Agent 正则判定。

### 1.2 桌面端页内模态窗优先，窄屏才开新 Tab
- **宽屏 / 桌面端（`!isNarrowViewport()`）**：
  - 点击节点弹出的详情弹窗（`ServerDetailModal.vue`）、独立节点详情页（`ServerDetail.vue`）、节点列表（`NodeList.vue`，含后台模式与访客预览）、节点卡片（`NodeCard.vue`）以及部署命令弹窗（`CopyCommandModal.vue`）中的 **「编辑」** 入口，**一律以页内模态窗（`EditServerModal.vue`）弹出**，严禁跳转到 `/admin?edit=...` 页面打断当前列表筛选状态与 WebSocket 实时监控流。
  - 在 `ServerDetailModal` 内点击「编辑」时，保持底层详情弹窗打开，编辑保存后底层详情实时刷新。
- **窄屏 / 触屏端（`isNarrowViewport() === true`）**：
  - 点击 **「编辑」** 降级为在**新浏览器标签页**打开 `/admin#/admin?edit=<serverId>`（由目标 Tab 中的深链逻辑自动拉起独占编辑视口），避免在小屏幕上叠加多层重表单弹窗造成拥挤与滚动冲突。

### 1.3 模态叠加层栈与无障碍治理
必须严格遵循以下 `z-index` 分层阶梯，禁止随意使用 `z-[9999]`：

| 层级 | `z-index` | 典型组件 |
| :--- | :--- | :--- |
| 设置页吸底保存栏 | `z-30` | `AdminSettingsView.vue` 底部保存条 |
| 顶部导航栏 / 左侧栏 | `z-40` | `AppHeader.vue`、`AdminSidebar.vue` |
| 主模态窗（一层弹窗） | `z-50` | `ModalDialog.vue`（`ServerDetailModal`、`PingQuickModal`）、`LiveConnectionTimeoutModal` |
| 次级 / 编辑模态窗（二层弹窗） | `z-[55]` | `EditServerModal.vue`、`QuickDdnsModal.vue`、`CopyCommandModal.vue`、`DeleteServerModal.vue`（叠加于详情模态窗之上） |
| 全局 Toast 提示 | `z-[60]` | `App.vue` 全局通知条 |
| `⌘K` 设置命令面板 | `z-[70]` | `SettingsCommandPalette.vue` |
| 悬浮提示浮层 | `z-[90]` | `HoverTooltip.vue` |

叠加模态窗（`z-[55]` 及以上）统一通过 `src/composables/useStackedModalLayer.js` 落实两条硬性卫生规则（`ModalDialog.vue` 同步接入共享引用计数滚动锁）：
1. **Escape 键逐层关闭**：在 `window` 的**捕获阶段**监听 `keydown`（`addEventListener('keydown', fn, true)`），命中 `Escape` 时执行 `e.preventDefault(); e.stopPropagation()` 并只关闭最顶层弹窗（提交繁忙态下按 `canClose` 拦截），不得误关底层弹窗。
2. **Body 滚动锁引用计数保存与恢复**：经由 `acquireBodyScrollLock()` / `releaseBodyScrollLock()` 仅在计数 `0 -> 1` 时记录原始 `document.body.style.overflow` 并设为 `'hidden'`、仅在 `1 -> 0` 时恢复原值，确保任意叠加打开、同 tick 切换弹窗或逐层关闭后均不泄漏滚动锁。

---

## 2. 管理数据权威水合与 Gen-2 访客零管理 JS 边界

1. **编辑前与详情管理区权威水合（防止覆盖私有字段）**：
   - 公开接口（`/api/servers`、`/api/server`）不含管理员私有字段（`asset_meta`、`ddns`、协议诊断 `configured_mode`/`effective_mode`/`observed_protocol`/`last_fallback_reason`、自定义三网/四节点测速目标、流量超限策略 `traffic_overage_action` / `traffic_throttle_kbps`、`is_hidden`、`auto_update`、`offline_notify_disabled` 等）。
   - 任何处于「访客预览模式」或独立 `ServerDetail.vue` 路由下触发的编辑弹窗及独立详情页管理模式，必须调用 `src/utils/adminApi.js` 的 `hydrateAdminServerForEdit()` 按需拉取 `action: 'list'` 与 `action: 'get_settings'`（含 `apiSecret`、`globalDdnsEnabled`）并通过 `mergeAdminServerFields()` 合并权威字段；若编辑前水合失败必须显式 Toast 报错并中止打开，严禁用残缺公开数据提交保存。
2. **严格代码分割与合规审计（`test/complianceAudit.test.js`）**：
   - 在访客可达页面与组件（`Dashboard.vue`、`ServerDetail.vue`、`ServerDetailContent.vue`、`App.vue` 等）中，管理详情面板（`src/components/admin/ServerDetailAdminPanel.vue`）及管理弹窗（`EditServerModal`、`QuickDdnsModal`、`CopyCommandModal`、`DeleteServerModal`）一律使用 `defineAsyncComponent(() => import(...))` 并仅在 `adminMode`（或管理员触发）时挂载；`adminApi.js` 必须动态 `import()`，确保未登录访客下载 0 KB 后台 JS。
   - 禁止在非后台文件中出现 `'/admin/api'`、`'save_settings'` 等后台路由字面量，禁止在前端引入 `setInterval` 轮询。

---

## 3. 后台路由与页面布局规范

1. **地址栏查询参数双向同步**：
   - `/admin` 下的 `activeAdminTab` 与 `activeSettingsSection` 必须通过 `buildAdminRouteQuery` / `areAdminRouteQueriesEqual` 与浏览器 URL（`?tab=...&section=...`）保持双向同步，确保在任意设置子页按 `Cmd+R` / `F5` 刷新后始终停留在原页面。
2. **布局与视觉护栏（详见 `.stitch/DESIGN.md`）**：
   - 后台服务器管理页严格采用**行风格高密度表格**（无卡片网格，批量勾选框与拖拽手柄默认隐藏，仅在开启「批量/排序」时显示）。
   - 系统设置子页严格采用**单栏垂直流**（`max-w-[880px]`）+ 底部吸底保存栏，禁止 2 列瀑布流错位卡片。
   - 列表行使用不透明语义底色（浅色 `#f2fbf6`/`#fef0f2`，深色 `#0e1b17`/`#261318`），禁止半透明行覆盖在粘性冻结列下方；遵循 `tabular-nums` 与双主题完整对齐。
   - **Cloudflare API 与边缘集成**按凭据、派生功能排序。Turnstile 复用上方凭据，支持自动配置与验证模式对比提示。

---

## 4. 验证与发布前门禁

1. 每次改动必须运行并通过：
   ```bash
   npm test
   npm run build:static
   ```
2. 每次提交至公共 Git 仓库前，必须对暂存区新增 diff 执行不区分大小写的敏感信息脱敏审查（禁止真实域名、生产 IP、个人邮箱、Cloudflare Account ID、Token 或私有项目名进入仓库；文档与测试统一使用 RFC 2606 `example.com` 与 RFC 5737 测试网段）。

---

## 5. 真实 Web 页面测试验收环节（`web-qa-acceptor` Agent）

每次完成前端交互、布局、模态窗、路由或配置功能改动并启动预览/部署上线后，**必须进入独立的测试验收环节**，委派 **`web-qa-acceptor`**（Web QA 与产品验收 Agent）通过真实浏览器（`ego-browser`）打开实际 Web 页面进行端到端验收，**不得仅凭单元测试或代码走查宣告完工**：

1. **实机必检矩阵**：
   - **运行时健康**：零未捕获页面异常、零非预期 Console 报错、零 `4xx/5xx` 资源或接口失败；访客未登录态不加载后台 chunk。
   - **多视口覆盖**：同时实测**桌面宽屏**（如 `1440×900`）与**移动窄屏**（如 `390×844` / 触屏）下的布局、点击热区及「宽屏模态优先 / 窄屏新标签降级」分支。
   - **叠加模态与键盘/滚动锁验证**：实测叠加 `z-index` 层级、`Esc` 仅关闭最顶层弹窗、`document.body.style.overflow` 滚动锁不泄漏，以及编辑水合字段完整性。
   - **路由与刷新持久化**：在目标管理子页/设置分组执行真实页面刷新（`Cmd+R` / `reload`），验证停留在原页面且无状态丢失。
   - **视觉与深浅主题审查**：实拍并亲自审阅浅色/深色主题截图，排查遮挡、截断、对齐偏移、对比度不足或冗余控件。
2. **主动挑刺与优化输出要求**：
   - 验收 Agent 不仅输出逐项 `PASS / FAIL / BLOCKED` 证据表，**必须站在真实运维用户与产品设计师角度，主动提出页面中不合理的设计/交互问题（`P0/P1`）以及可落地的体验与视觉优化建议（`P2/P3`）**，供后续迭代决策。
3. **生产环境安全边界**：
   - 禁止绕过 CAPTCHA / Turnstile 或猜测凭证；生产站点验收坚持非破坏性只读检查（不删除节点、不覆写线上配置）。

---

## 6. 管理后台设置与导航铁律

1. 后台仅用左侧层级栏导航，全局操作放在侧栏底部。顶栏仅保留移动菜单、面包屑、监控连接状态和设置搜索，禁止顶栏与侧栏双轴导航。访客和访客预览沿用访客顶栏。
2. 「账号与登录安全」为一级菜单 `tab=account`。Cloudflare 凭据、DDNS、Turnstile、WAF 和建路统一归入 `tab=settings&section=cloudflare`。保留 `tab=settings&section=security` 深链，仅管理探针上报与内建防刷护盾。旧设计稿与本节冲突时以本节为准。
3. 前置条件不满足时，使用 `LockedControlGuard` 同时阻断鼠标和键盘，说明解锁条件并提供可用的配置直达入口。专业配置用双语 `FieldHelpTip` 说明作用、范围与风险。
4. 高密度设置用 `CollapsibleSection`，基础项展开、低频项折叠，标题显示实时状态徽标。新菜单与折叠块同步加入双语命令索引。搜索、解锁和校验失败均应展开目标、滚动定位并高亮。
5. 以加载后的表单为基线，只提交改动字段，禁止回传密钥掩码。依赖已保存配置的边缘操作须等待保存完成，可能导致登录或上报中断的操作须明确风险并二次确认。


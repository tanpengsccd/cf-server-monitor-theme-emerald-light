# CF Server Monitor — Emerald Light Theme

轻量级、高密度的 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 第三方前端主题，基于 Vue 3 + Vite + Tailwind CSS v4 构建，严格遵循官方 `theme-ai-prompt.md` 与 `theme-develop.md` 开发规范。

- **原主题视觉参考**：[Tokinx/cf-server-monitor-theme-emerald](https://github.com/Tokinx/cf-server-monitor-theme-emerald)
- **适配后端项目**：[huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor)

---

## 界面预览

### 默认浅色模式（详情模式 · 功能全景）
> 同步展示：大类到小类无跳动工具栏、左对齐搜索框、左侧冻结列 + 右侧滚动扩展列、「详情列锁定与显隐」、「性能设置」与「月度流量与重置周期详情」悬停卡片。

![默认浅色模式功能全景](./docs/screenshots/preview-light-showcase.png)

### 暗黑模式（详情模式 · 功能全景）

![暗黑模式功能全景](./docs/screenshots/preview-dark-showcase.png)

### 简洁行视图对比（默认浅色 / 暗黑模式）
> 5 槽对齐流量周期、上下速率双列对齐、三网延迟 4 阶过渡色（仅超时标红）、全列浅色垂直分界线。

![默认浅色模式简洁行视图](./docs/screenshots/preview-light-compact.png)

![暗黑模式简洁行视图](./docs/screenshots/preview-dark-compact.png)

---

## 核心改动与增强

- **行视图增强（简洁 / 详情 · 冻结窗格 · 可调列宽）**
  - **行背景状态标识**：取消独立「状态」圆点列节省横向空间，默认在线行采用柔和浅绿色背景，仅离线行标为浅红色背景（冻结列与滚动列统一不透明底色，滑动无透底）。
  - **简洁模式**：单行紧凑对比核心参数，全列配有浅色垂直分界线；流量周期按 `占比 | 进度条 | 剩余 | 重置日 | 预估状态` 5 槽纵向对齐，上下速率与成对参数分列对齐。
  - **详情模式**：左侧默认锁定核心列，已登录具备权限时**「操作」列同步冻结在右侧**，中间横向滚动展示全部扩展参数（支持 **单行 / 多行** 切换）；缺项单元格严格纯留白占位不前移；支持表头直接点击 📌 锁定/解锁、「列锁定」弹窗控制显隐、表头右侧边线拖拽调宽（双击还原默认宽），窄屏自动启用 65% 防遮挡保护；悬停任意表头或参数单元格显示名称与用途说明。
- **流量周期预估与悬停详情**
  - 结合 `traffic_limit`、`traffic_calc_type` 与每月 `reset_day` 实时计算周期占比、剩余流量、日均消耗与预计可用时长（重置首日 1 天平滑防抖，避免短时误报），悬停展示完整周期拆解。
- **三网延迟过渡色阶与严格三态**
  - 延迟色阶按 `≤50ms` 祖母绿 → `51–100ms` 黄绿 → `101–160ms` 金黄 → `>160ms` 橙色平滑过渡，**仅 `超时` (`null`) 标红**；严格区分 `false`（未配置隐藏）、`null`（超时保留）、`0`（有效值）；点击三网小图直接弹出延迟/丢包图表。
- **无跳动分层工具栏 & 9 维排序**
  - 顶部功能栏按大类到小类固定左对齐排列：`卡片/行视图` → `简洁/详情`（左右分段开关）→ `单行/多行` → `列锁定`，搜索框独立左对齐，切换任意开关零位移跳动。
  - 支持 **默认、加入时间、节点名称、流量使用、剩余流量、硬盘占用、内存占用、CPU 占用、系统负载** 9 维排序 + 升降序 + 离线置底，所有视图/列宽/排序偏好持久化至浏览器 `localStorage`。
- **详情弹窗与快捷编辑**
  - 点击卡片或行直接打开节点详情弹窗（复用首页 `subscribe=all` WebSocket，且单次 `/api/history/all` 共享给全部图表）；已登录状态点击编辑直达 `/admin#/admin?edit=<id>`。
- **本地性能开关（Light 轻量化）**
  - 移除重型 3D WebGL 地球（`cobe`）；顶部「性能设置」支持一键省电/轻量模式，并可独立开关 2D 世界地图、毛玻璃模糊、状态脉冲/过渡动画、首页三网小图、图表动画与 1s / 2s / 3s 画面节流刷新。
- **严格配额合规**
  - 仅调用 `/api/config`、`/api/servers`、`/api/server`、`/api/history/all`、`/api/ws`、`/api/theme_options`；零 `setInterval` 轮询，支持 `visibilitychange` 后台自动断连、WS 超时续连弹窗及公开/私有 × Turnstile 全场景兼容。

---

## 快速使用

### 方式一：CF-Server-Monitor 后台主题商店加载（推荐）

在后台 **主题商店 → 自定义主题 URL** 填入：

- **自动跟随最新构建（`dist` 分支）**：
  ```
  https://github.com/tanpengsccd/cf-server-monitor-theme-emerald-light/tree/dist
  ```
- **或锁定特定 `dist` 分支 Commit SHA**（享永久不可变缓存，加载最快）：
  ```
  https://github.com/tanpengsccd/cf-server-monitor-theme-emerald-light/tree/<dist-commit-sha>
  ```

### 方式二：GitHub Pages 独立静态托管

本仓库已内置 `.github/workflows/deploy-dist.yml`，推送 `main` 时自动构建并追加提交至 `dist` 分支（根目录仅含 `index.html` 与 `assets/`）：

1. 在仓库 **Settings → Secrets and variables → Actions** 配置：
   - `API_BASE`：后端 Worker 源地址（多个用英文逗号分隔，如 `https://status.example.com`）
   - `TITLE` / `BACKGROUND_IMAGE` / `CSP_API` / `CSP_STATIC`（可选）
2. 在 **Settings → Actions → General → Workflow permissions** 开启 **Read and write permissions**（`contents: write`）。
3. 在 **Settings → Pages** 选择 **Deploy from a branch** → 分支选 **`dist`**（`/ (root)`）。
4. 跨域部署时，请在每个后端 Worker 的 **`CORS_ALLOWED_ORIGINS`** 环境变量中加入前端域名（不含末尾斜杠）。

---

## 本地开发与构建

```bash
npm install
npm run dev          # 本地开发（可在 .env 中配置 API_BASE 代理）
npm test             # 运行单元测试与合规审计
npm run build        # 构建生产包至 dist/
npm run build:static # 构建并注入静态环境变量（校验 dist/ 仅含 index.html 与 assets/）
```

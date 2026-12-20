> [!IMPORTANT]
> **仓库已归档 / Repository Archived**
>
> **中文**：Emerald Light 主题已正式合并至主仓库 [tanpengsccd/CFSMX](https://github.com/tanpengsccd/CFSMX) 并成为默认内置前端，本独立仓库现已归档为只读，不再独立更新。
> - 已升级至最新版 CFSMX 的实例会自动识别旧 `theme_url` 并无缝回落至内置前端（零 GitHub 外网回源），管理员可随时在后台「主题商店」点击「一键清理旧地址」。
> - 历史 `dist` 分支保持只读保留，不影响尚未升级的旧版实例继续加载。
>
> **English**: The Emerald Light theme has been merged into [tanpengsccd/CFSMX](https://github.com/tanpengsccd/CFSMX) as the default built-in frontend. This standalone repository is now archived (read-only) and will no longer receive standalone updates.
> - Instances upgraded to the latest CFSMX automatically detect legacy `theme_url` settings and fall back seamlessly to the built-in frontend (zero external GitHub fetches); administrators can clear the legacy URL anytime in **Admin → Theme Store** with one click.
> - The historical `dist` branch remains preserved read-only so un-upgraded legacy instances continue working without interruption.

# CF Server Monitor — Emerald Light Theme

轻量级、高密度的 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 第三方前端主题，基于 Vue 3 + Vite + Tailwind CSS v4 构建，严格遵循官方 `theme-ai-prompt.md` 与 `theme-develop.md` 开发规范。

- **原主题视觉参考**：[Tokinx/cf-server-monitor-theme-emerald](https://github.com/Tokinx/cf-server-monitor-theme-emerald)
- **适配后端项目**：[huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor)

---

## 界面预览

### 默认浅色模式（详情模式 · 功能全景）
> 同步展示：大类到小类无跳动工具栏、左对齐搜索框、左侧冻结列 + 右侧冻结操作列（含跳转/新标签开关）、真实 IP 地址展示与一键复制悬停卡片、「详情列锁定与显隐」与「性能设置」。

![默认浅色模式功能全景](./docs/screenshots/preview-light-showcase.png)

### 暗黑模式（详情模式 · 功能全景）

![暗黑模式功能全景](./docs/screenshots/preview-dark-showcase.png)

### 简洁行视图对比（默认浅色 / 暗黑模式）
> 三网延迟独立 3 列 + 表头统一 `实时 / 30m / 1h / 2h` 分段统计、Swap 2px 副进度条并入内存列、5 槽对齐流量周期、上下速率双列对齐、操作列顶部跳转/新标签开关。

![默认浅色模式简洁行视图](./docs/screenshots/preview-light-compact.png)

![暗黑模式简洁行视图](./docs/screenshots/preview-dark-compact.png)

### 顶部 2D 世界地图（239 国真实轮廓 · 点击联动筛选）
> 按需加载后端内置 `/files/world.zh.json` 渲染真实国家轮廓（零额外打包体积），节点所在国家按在线/离线高亮，点击国家或右侧地区列表可直接联动筛选节点。

![暗黑模式 2D 世界地图与简洁行视图](./docs/screenshots/preview-dark-map.png)

---

## 核心改动与增强

- **行视图增强（简洁 / 详情 · 冻结窗格 · 可调列宽 · Swap 并入内存）**
  - **行背景状态标识**：取消独立「状态」圆点列节省横向空间，默认在线行采用柔和浅绿色背景，仅离线行标为浅红色背景（冻结列与滚动列统一不透明底色，滑动无透底）。
  - **Swap 并入内存列**：移除独立 `Swap` 列，配置 Swap 的节点在「内存」进度条下方呈现 2px 副进度条；多行详情模式第 2 行同步展示 `RAM · S Swap` 精确用量，悬停卡片查看完整内存与 Swap 占用。
  - **简洁模式**：单行紧凑对比核心参数，全列配有浅色垂直分界线；流量周期按 `占比 | 进度条 | 剩余 | 重置日 | 预估状态` 5 槽纵向对齐，上下速率分列对齐。
  - **详情模式**：左侧默认锁定核心列，已登录具备权限时**「操作」列同步冻结在右侧**，中间横向滚动展示全部扩展参数（支持 **单行 / 多行** 切换）；缺项单元格严格纯留白占位不前移；支持表头直接点击 📌 锁定/解锁、「列锁定」弹窗控制显隐、表头右侧边线拖拽调宽（双击还原默认宽），窄屏自动启用 65% 防遮挡保护；悬停任意表头或参数单元格显示名称与用途说明。
- **三网延迟独立 3 列 & 零请求时间段切换**
  - 电信 / 联通 / 移动（自动适配后端自定义探针名称）拆分为 3 个独立列（简洁/详情共用，去重冗余列），每列独立渲染迷你趋势小图与延迟数值；列顶配备同步的 **`实时 / 30m / 1h / 2h`** 统计时间段下拉选择，基于 `/api/servers` 2h 窗口纯前端分段聚合（**零额外 D1/REST 请求**）。
  - 延迟色阶按 `≤50ms` 祖母绿 → `51–100ms` 黄绿 → `101–160ms` 金黄 → `>160ms` 橙色平滑过渡，**仅 `超时` (`null`) 标红**；严格区分 `false`（未配置留白）、`null`（超时保留）、`0`（有效值）；点击任意单元格弹出 `10m ~ 7d` 延迟/丢包图表。
- **操作列设备自适应跳转 / 新标签开关**
  - 已登录时「操作」列表头内置 **当前页跳转 (`↪`) / 新开标签页 (`↗`)** 双态图标开关：首次访问自动识别设备类型（**移动端默认当前页跳转，桌面端默认新开标签页**），手动切换后持久化至 `localStorage`，统一控制行视图、卡片视图及详情弹窗中的全部编辑按钮直达 `/admin#/admin?edit=<id>`。
- **真实 IP 展示与一键复制（100% 合规自动适配）**
  - 零 `/admin/api/*` 调用：当后端在 `/api/servers` / `/api/server` 中对已登录管理员返回真实公网 IP（支持 `ip_v4_address / ip_v6_address` 或原始 `ip_v4 / ip_v6`）时，在详情「IP 地址」列、简洁模式节点悬停卡片与节点详情弹窗中直接展示并支持一键复制（同时支持在搜索框按 IP 检索）；公开脱敏后端自动优雅回退至 `v4 / v6` 可达性标识。
- **顶部 2D 世界地图（真实国家轮廓 + 点击筛选）**
  - 移除重型 3D WebGL 地球（`cobe`）；在「性能设置」开启顶部 2D 世界地图时，按需加载后端内置 `/files/world.zh.json` 渲染 239 国真实轮廓（模块级内存缓存、零额外打包体积、加载失败自动降级散点），节点所在国家按在线/离线高亮并搭配右侧地区统计栏；固定视野不抢占页面滚轮，点击地图或右侧地区可联动筛选节点列表。
- **流量周期预估、无跳动分层工具栏 & 9 维排序**
  - 结合 `traffic_limit`、`traffic_calc_type` 与每月 `reset_day` 实时计算周期占比、剩余流量、日均消耗与预计可用时长（重置首日 1 天平滑防抖，避免短时误报），悬停展示完整周期拆解。
  - 顶部功能栏按大类到小类固定左对齐排列：`卡片/行视图` → `简洁/详情`（左右分段开关）→ `单行/多行` → `列锁定`，搜索框独立左对齐，切换任意开关零位移跳动。
  - 支持 **默认、加入时间、节点名称、流量使用、剩余流量、硬盘占用、内存占用、CPU 占用、系统负载** 9 维排序 + 升降序 + 离线置底，所有视图/列宽/排序/时间段偏好持久化至浏览器 `localStorage`。
- **本地性能开关与严格配额合规**
  - 顶部「性能设置」支持一键省电/轻量模式，并可独立开关 2D 世界地图、毛玻璃模糊、状态脉冲/过渡动画、首页三网小图、图表动画与 1s / 2s / 3s 画面节流刷新。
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

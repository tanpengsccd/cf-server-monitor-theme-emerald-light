---
name: Emerald Light Gen-2
colors:
  background: '#fbfcfd'
  on-background: '#0b0e14'
  surface: '#fbfcfd'
  surface-bright: '#ffffff'
  surface-dim: '#eef0f4'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f8fa'
  surface-container: '#f1f3f6'
  surface-container-high: '#eef0f4'
  surface-container-highest: '#e2e5eb'
  on-surface: '#0b0e14'
  on-surface-variant: '#636978'
  inverse-surface: '#090c12'
  inverse-on-surface: '#f4f6f9'
  outline: '#cbd2dc'
  outline-variant: '#e2e5eb'
  surface-tint: '#059669'
  primary: '#059669'
  on-primary: '#fafafa'
  primary-container: '#e4f6ee'
  on-primary-container: '#0d3b2a'
  inverse-primary: '#34d399'
  secondary: '#f1f3f6'
  on-secondary: '#181c24'
  secondary-container: '#eef0f4'
  on-secondary-container: '#475569'
  tertiary: '#0284c7'
  on-tertiary: '#ffffff'
  tertiary-container: '#e0f2fe'
  on-tertiary-container: '#075985'
  success: '#10b981'
  warning: '#f59e0b'
  error: '#f43f5e'
  on-error: '#ffffff'
  error-container: '#fef0f2'
  on-error-container: '#9f1239'
  row-online-light: '#f2fbf6'
  row-online-light-hover: '#e4f6ec'
  row-offline-light: '#fef0f2'
  row-offline-light-hover: '#fce2e6'
  dark-background: '#090c12'
  dark-card: '#121720'
  dark-muted: '#1e2430'
  dark-foreground: '#f4f6f9'
  dark-muted-foreground: '#949eb0'
  dark-primary: '#10b981'
  dark-accent: '#132c24'
  dark-accent-foreground: '#6ee7b7'
  dark-border: '#222936'
  dark-row-online: '#0e1b17'
  dark-row-online-hover: '#132620'
  dark-row-offline: '#261318'
  dark-row-offline-hover: '#33181f'
typography:
  display-md:
    fontFamily: Geist
    fontSize: 22px
    fontWeight: '700'
    lineHeight: 28px
    letterSpacing: -0.02em
  headline-sm:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '700'
    lineHeight: 22px
    letterSpacing: -0.015em
  title-sm:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: -0.01em
  body-sm:
    fontFamily: Geist
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: '0'
  table-cell:
    fontFamily: Geist
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: '0'
  label-xs:
    fontFamily: Geist
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.01em
  mono-xs:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: '0'
rounded:
  sm: 0.375rem
  DEFAULT: 0.625rem
  md: 0.5rem
  lg: 0.75rem
  xl: 1rem
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  sidebar-collapsed: 60px
  sidebar-expanded: 240px
  header-height: 56px
  max-width-public: 1360px
  max-width-admin-table: 1440px
  max-width-settings: 880px
---

# Design System: CFSM Emerald Light Gen-2
**Project ID:** `9512790511615088068`

## 1. Visual Theme & Atmosphere
Emerald Light Gen-2 is a clinical, high-density infrastructure telemetry and server operations console engineered for CF-Server-Monitor. In Light mode, it rests on an airy cool-alabaster canvas (`#fbfcfd`, Tailwind v4 `oklch(0.99 0.002 247)`) washed at top-center by a lightweight botanical emerald ambient radial glow (`.emerald-ambient`), allowing crisp ceramic-white cards and frosted glass headers to sit cleanly with hairline structural borders. In Dark mode, surfaces step down to deep obsidian slate (`#090c12`, `oklch(0.135 0.008 265)`) and elevated charcoal cards (`#121720`, `oklch(0.185 0.009 265)`) accented by luminous mint emerald (`#10b981`) and 10% frost hairlines — never pure black and never neon.

Across both public monitoring and unified admin workflows, the visual philosophy enforces operational calm and zero-jump discipline. Information density adapts purposefully to the task: cockpit-dense (`7–8/10`) in live server tables with 100% opaque status-tinted rows and strictly aligned tabular numerals, and calm editorial-structured (`5/10`) in single-column configuration forms and API/MCP consoles.

## 2. Color Palette & Roles

### Primary Foundation (Light Mode — `src/styles/main.css` `:root`)
- **Cool Alabaster Canvas (`#fbfcfd` / `oklch(0.99 0.002 247)`)** — Root page background (`--background`).
- **Pure Ceramic Surface (`#ffffff` / `oklch(1 0 0)`)** — Cards, modals, tables, popovers, and sidebar shell (`--card`).
- **Frosted Glass Surface (`color-mix(in oklch, var(--card) 82%, transparent)` + `blur(10px)`)** — KPI overview strip and sticky top glass header (`.emerald-surface`), automatically degrading to solid `--card` under `.perf-no-blur`.
- **Whisper Slate Fill (`#eef0f4` / `oklch(0.955 0.005 260)`)** — Table header rows, segmented trays, inactive pill wells, and progress bar tracks (`--muted`).
- **Hairline Slate Border (`#e2e5eb` / `oklch(0.915 0.006 260)`)** — 1px card boundaries, form borders, and subtle vertical column dividers (`--border`, `--input`).

### Primary Foundation (Dark Mode — `src/styles/main.css` `.dark`)
- **Obsidian Slate Canvas (`#090c12` / `oklch(0.135 0.008 265)`)** — Root dark background (`--background`; never `#000000`).
- **Elevated Charcoal Surface (`#121720` / `oklch(0.185 0.009 265)`)** — Dark cards, sidebar, and form containers (`--card`).
- **Dark Slate Well (`#1e2430` / `oklch(0.24 0.01 265)`)** — Dark table headers, secondary fills, and segmented wells (`--muted`).
- **Frost Hairline (`rgba(255, 255, 255, 0.10)` / `#222936`)** — Crisp 1px borders (`--border`), with `14%` white for inputs (`--input`).

### Accent & Interactive
- **Botanical Emerald (`#059669` light / `oklch(0.55 0.16 160)`; `#10b981` dark / `oklch(0.69 0.17 162)`)** — Singular brand accent for primary CTAs, active sidebar pills, toggle switches, focus rings (`--ring`), and upload telemetry.
- **Soft Mint Wash (`#e4f6ee` light / `#132c24` dark)** — Active navigation backgrounds, active filter chips, and informational callout banners (`--accent`).
- **Deep Pine / Luminous Mint Ink (`#0d3b2a` light / `#6ee7b7` dark)** — High-contrast label text on Soft Mint Wash (`--accent-foreground`).
- **Telemetry Sky (`#0284c7` light / `#38bdf8` dark)** — Secondary data hue strictly reserved for download bandwidth, 2px Swap sub-bars, GPU pills, and OAuth type badges.

### Typography & Text Hierarchy
- **Deep Slate Ink (`#0b0e14` light / `#f4f6f9` dark)** — Primary headings, hostnames, KPI figures, and input values (`--foreground`).
- **Muted Slate Ink (`#636978` light / `#949eb0` dark)** — Table column headers, helper descriptions, timestamps, and inactive nav items (`--muted-foreground`).

### Functional States & Opaque Row Status Surfaces
- **Live Emerald (`#10b981` / `#34d399`)** — `WS 已连接` indicator dot, synced DDNS dot, healthy utilization bars (`< 70%`), `200 成功` audit badges.
- **Amber Caution (`#f59e0b` / `#fbbf24`)** — DDNS IP-drifted dot & `已漂移` pill (`#fef3c7` bg / `#b45309` text / `#fcd34d` border in light), warning load (`70–89%`), high latency (>120ms sparklines).
- **Rose Alert (`#f43f5e` / `#fb7185`)** — Offline node pill, timeout latency, destructive revoke confirmation bars, `401 拒绝` audit pills.
- **100% Opaque Online Row Surface**: Light `#f2fbf6` (hover `#e4f6ec`) · Dark `#0e1b17` (hover `#132620`) — `.row-surface-online` shared identically across sticky & scrolling cells to guarantee zero bleed-through.
- **100% Opaque Offline Row Surface**: Light `#fef0f2` (hover `#fce2e6`) · Dark `#261318` (hover `#33181f`) — `.row-surface-offline`.
- **Signature Top Emerald Ambient Glow**: `radial-gradient(60% 45% at 50% 0%, rgba(16, 185, 129, 0.16) 0%, rgba(132, 204, 22, 0.06) 45%, transparent 100%)` (light) / `rgba(16, 185, 129, 0.18)` (dark).

## 3. Typography Rules
- **UI Sans (`Geist Variable` / `Geist` self-hosted via `@fontsource-variable/geist`, with crisp CJK fallback `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif`)**: Exact Stitch design typography shipped in production `main.css` with zero external CDN latency; tight tracking (`-0.015em` to `-0.02em`) on titles and KPI figures.
- **Monospace (`JetBrains Mono Variable` / `JetBrains Mono` self-hosted via `@fontsource-variable/jetbrains-mono`)**: Mandatory for IPv4/IPv6 addresses, DDNS domains (`jp1.example.com`), MCP/OpenAPI endpoints (`https://monitor.example.com/mcp`), Cloudflare IDs/Zone IDs, masked API token prefixes (`cfsm_7b2e••••91d0`), and audit timestamps.
- **Tabular Numerals (`.tabular-nums`)**: Enforced globally on KPI figures, table percentages, bandwidth rates, latency milliseconds, and counts so live WebSocket updates never shift layout horizontally.

## 4. Component Stylings

### Buttons & Interactive Controls
- **Primary CTA**: Solid Botanical Emerald fill with crisp white (light) / obsidian (dark) text, `8px` radius (`rounded-lg`), `32px–36px` height, subtle darken hover, zero outer neon glow.
- **Secondary Outline**: `--card` surface with `1px solid --border`, hovers to `--muted`.
- **Ghost Icon Buttons**: `28px–32px` square hit targets (`rounded-md`/`rounded-lg`), muted ink transitioning to foreground (or rose for delete/logout).
- **Capsule Toggle Switches**: `32px × 16px` (inline table DDNS) or `36px × 20px` (settings forms), `rounded-full`, solid emerald track when ON, muted highest track when OFF.

### Collapsible Left Admin Sidebar (`60px` Collapsed Rail ↔ `240px` Expanded)
- **Default Collapsed Rail (`60px` wide)**: Maximizes horizontal space for wide telemetry tables. Top expand chevron (`>`), centered `40px × 40px` icon hit targets (`rounded-xl`) with Soft Mint active pill + filled emerald icon for `服务器`, `系统设置`, `API / MCP 服务`, `数据库管理`, `主题商店`; bottom-pinned `退出登录`.
- **Expanded Drawer (`240px` wide)**: Top brand row (`Cloudflare SM` + collapse `<` chevron), `服务器` row with live `26/28` tabular pill, expandable **`系统设置` accordion** displaying 5 indented sub-items connected by a left hairline guide (`外观与显示`, `通知与告警`, `Cloudflare 与 DDNS`, `安全与登录`, `测速节点`), followed by `API / MCP 服务`, `数据库管理`, `主题商店`, and bottom divider + `退出登录`.

### Slim Top Glass Header (`56px` height)
- Sticky top bar (`z-40`) with frosted glass backdrop blur and hairline bottom border.
- Left: Brand mark / active breadcrumb (`系统设置 / Cloudflare 与 DDNS`) + compact `WS 已连接` live pill with emerald dot.
- Right: `访客预览` outline button (in Admin), `中 / EN` language toggle, Light/Dark/Auto theme toggle (plus Performance Settings & Theme Options on visitor routes).

### High-Density Row-Only Admin Live Server Table
- **Strictly Row-Only**: No card grid view in Admin Servers; no drag handles or multi-select checkboxes visible until the toolbar's `批量/排序` toggle button is actively enabled.
- **Compact 4-Card Admin KPI Strip** above toolbar: `在线节点 (26/28 + 2 离线)`, `实时带宽 (↓ 18.4 MB/s · ↑ 12.1 MB/s)`, `总流量`, `剩余价值`.
- **Filter & Action Toolbar**: Left region flag chips (`全部 28`, `🇯🇵 日本 8`, `🇭🇰 香港 6`, `🇺🇸 美国 9`, `🇸🇬 新加坡 5`), Group select, and search input; right `+ 添加服务器`, `自动接入`, `同步全部 DDNS`, `批量/排序`, and refresh-cache button.
- **Opaque Row Table**: `36px` muted sticky header with vertical dividers, `44px` opaque green/red rows (`#f2fbf6`/`#fef0f2` light, `#0e1b17`/`#261318` dark), Flag + OS + Hostname (subtle lock icon for visitor-hidden nodes), compact CPU/RAM(+2px Swap)/Disk bars, live rate, 3-net latency with inline SVG mini sparklines, monospace IPv4 (+`v6` tag), **dedicated inline DDNS column** (independent capsule Toggle Switch ON/OFF + monospace domain pill with emerald synced / amber `已漂移` dot or muted `未绑定` + 1-click sync icon), and right-pinned action icons (copy command, edit, delete).

### Single-Column Settings Form Cards & Sticky Bottom Save Bar
- **Single-Column Stream**: Centered `max-w-[880px]` container stacking full-width `rounded-xl` hairline-bordered cards vertically with `20px` gaps and `24px` internal padding.
- **Form Ergonomics**: Labels always placed above inputs; monospace styling for IDs/Tokens/Zones; masked secret inputs with inline eye visibility toggle; emerald-tinted informational callout strip (`各节点独立的 DDNS 开关与域名绑定已整合至「服务器」管理页` + `前往服务器管理 →`) inside the Cloudflare DDNS card.
- **Sticky Bottom Save Bar**: Full-width frosted glass footer (`z-30`, hairline top border) docked to the bottom of the Settings workspace showing unsaved indicator on the left and `放弃更改` + solid emerald `保存所有设置` on the right.

### API / MCP Service 4-Card Console
- Structured top-to-bottom 4-card architecture (`max-w-[1160px]`):
  1. **Card 1 (`快速连接与客户端配置`)**: Full-width card with side-by-side monospace copy rows (`https://monitor.example.com/mcp`, `https://monitor.example.com/api/openapi.json`) + `复制 HTTP 配置` & `复制 stdio 桥接` actions.
  2. **Card 2 (`已授权令牌与 OAuth 客户端`)**: Full-width credential list with `OAuth 2.1` / `静态 Token` badges, `完全控制` / `只读` scope badges, masked prefix (`cfsm_7b2e••••91d0`), last-active timestamp, and an **expandable inline rose-tinted password-confirmation Revoke bar** directly below the targeted row.
  3. **Card 3 (`签发静态 API Token`, bottom-left ~42%)**: Vertical token creation form (name, segmented scope selector, expiry select, full-width emerald CTA, one-time display hint).
  4. **Card 4 (`近期审计日志 (Audit Log)`, bottom-right ~58%)**: Compact chronological table with monospace timestamps, caller, action, and `200 成功` / `401 拒绝` status pills.

## 5. Layout Principles
- **App Shell**: Fixed left sidebar (`60px` rail or `240px` expanded) + fluid right workspace (`pl-[60px]` / `pl-[240px]`) with sticky `56px` top bar; mobile (`< 768px`) collapses sidebar into an off-canvas slide-over drawer.
- **Baseline Rhythm**: Strict `4px` base unit (`8px` control gap, `12px` KPI grid gap, `16px–20px` section/card spacing).
- **Performance & Motion**: Hardware-accelerated `transform`/`opacity` transitions (`150ms–200ms`); respects `.perf-no-blur`, `.perf-no-anim`, and `prefers-reduced-motion: reduce`.

## 6. Anti-Patterns (Strictly Banned)
- **NO jagged 2-column masonry blocks in Settings** — every Settings sub-page MUST be a calm single-column vertical stack of full-width cards.
- **NO card grid view in Admin Servers** — Admin Servers is strictly a high-density live row table.
- **NO default-visible drag handles or multi-select checkboxes** in the Admin Servers table — reveal them ONLY when `批量/排序` is toggled ON.
- **NO purple/violet/cyan AI neon gradients or outer glow shadows** — strictly Botanical Emerald on Cool Alabaster / Obsidian Slate.
- **NO pure black (`#000000`)** in dark mode, NO generic serif fonts, and NO translucent table row backgrounds over sticky columns.
- **NO full-page navigation when triggering Edit from a node detail modal/page on desktop viewports** — always open the editor in-place as a stacked modal on wide screens, reserving new-tab navigation strictly for narrow/touch viewports (`isNarrowViewport`).

## 7. Interaction & Overlay Norms (Modal-First & Narrow-Viewport Fallback)
1. **Single Narrow-Viewport Predicate (`src/utils/viewport.js`)**:
   - Breakpoint constant: `NARROW_VIEWPORT_BREAKPOINT_PX = 768`.
   - Predicate: `isNarrowViewport()` returns `true` iff `window.innerWidth < 768` OR `window.matchMedia('(pointer: coarse)').matches`.
   - Every modal-vs-new-tab decision MUST reuse `shouldOpenEditInNewTab()` / `isNarrowViewport()` from `src/utils/viewport.js` — never duplicate ad-hoc `innerWidth` or User-Agent checks across components.
2. **Modal-First Secondary/Tertiary Actions (Wide Viewports) + New-Tab Fallback (Narrow Viewports)**:
   - On wide/desktop viewports (`!isNarrowViewport()`), clicking **Edit (`编辑`)** from ANY node entrypoint — including the node detail modal (`ServerDetailModal`), standalone detail page (`ServerDetail`), server table (`NodeList` in both Admin Mode & Visitor Preview), card grid (`NodeCard`), or install-command modal (`CopyCommandModal`) — MUST open `EditServerModal` **in-place as a modal** without redirecting or reloading the page, preserving live WebSocket telemetry and scroll/filter context.
   - On narrow or touch viewports (`isNarrowViewport() === true`), clicking **Edit (`编辑`)** degrades to opening the deep link `/admin#/admin?edit=<serverId>` in a **new browser tab** (`window.open(url, '_blank', 'noopener,noreferrer')`) so heavy edit forms get a dedicated full-screen viewport instead of cramped nested overlays.
3. **Z-Index Stacking Ladder**:
   - `z-30`: Sticky Settings save bar
   - `z-40`: Sticky top glass header & left admin sidebar
   - `z-50`: Primary modals (`ModalDialog` → `ServerDetailModal`, `PingQuickModal`, `LiveConnectionTimeoutModal`)
   - `z-[55]`: Secondary / stacked admin modals (`EditServerModal`, `QuickDdnsModal`, `CopyCommandModal`, `DeleteServerModal`) — reliably layer above `ServerDetailModal`
   - `z-[60]`: Global Toast notifications (`App.vue`)
   - `z-[70]`: `⌘K` Settings Command Palette (`SettingsCommandPalette.vue`)
   - `z-[90]`: `HoverTooltip` popovers
4. **Stacked Modal Keyboard & Ref-Counted Scroll-Lock Hygiene (`src/composables/useStackedModalLayer.js`)**:
   - All `z-[55]`+ stacked admin modals MUST use `useStackedModalLayer`, attaching their `Escape` listener in the **capture phase** on `window` (`window.addEventListener('keydown', handler, true)`) with `e.preventDefault(); e.stopPropagation()` (respecting `canClose` during active requests) so pressing `Esc` closes **only the topmost modal** and never dismisses the underlying `ServerDetailModal`.
   - Both `ModalDialog` (`z-50`) and stacked modals (`z-[55]`+) MUST share the ref-counted `acquireBodyScrollLock()` / `releaseBodyScrollLock()` helpers so original `document.body.style.overflow` is captured on `0 -> 1` and restored strictly on `1 -> 0` without leaking across same-tick modal transitions or nested close orders.
5. **Admin Detail Alignment, Authoritative Hydration & Zero Visitor Admin-JS Boundary**:
   - In visitor-reachable views & components (`Dashboard.vue`, `ServerDetail.vue`, `ServerDetailContent.vue`), the admin detail panel (`src/components/admin/ServerDetailAdminPanel.vue`, rendered strictly when `!pingOnly && adminMode && server._adminHydrated`) and all stacked admin modals (`EditServerModal`, `QuickDdnsModal`, `CopyCommandModal`, `DeleteServerModal`) MUST stay lazy (`defineAsyncComponent`), and `adminApi.js` MUST be dynamically imported only for authenticated admin workflows (`test/complianceAudit.test.js` enforces zero visitor admin-JS leakage).
   - Both the node detail modal (`ServerDetailModal`) and standalone detail route (`ServerDetail`) align full admin metrics & node-level operations (inline DDNS switch/config/sync, install command, edit, delete, protocol diagnostics, node config, collapsed private CMDB & danger zone). Standalone `ServerDetail` hydrates authoritative fields plus `apiSecret` / `globalDdnsEnabled` via `hydrateAdminServerForEdit()` on demand, and Visitor Preview edits MUST hydrate before opening `EditServerModal` so saving NEVER overwrites private fields with defaults.
6. **Admin Route Query Synchronization**:
   - Active `/admin` tab and settings section MUST remain bidirectionally synced with URL query parameters (`?tab=...&section=...` via `buildAdminRouteQuery`), ensuring browser reloads (`Cmd+R` / `F5`) always stay on the exact active settings sub-page.

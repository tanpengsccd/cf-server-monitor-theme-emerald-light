# Project Constitution: CFSM Emerald Light Gen-2

## 1. Core Identity
- **Project Name**: CF-Server-Monitor — Emerald Light Gen-2 (`cf-server-monitor-theme-emerald-light`)
- **Stitch Project ID**: `9512790511615088068`
- **Design System Assets**: `assets/9059546416084551367` (Light) / `assets/3306314544974860980` (Dark)
- **Mission**: Upgrade Emerald Light from a visitor-only Gen-1 monitoring theme into a unified Gen-2 Visitor + Admin frontend theme for `CF-Server-Monitor`, combining high-density live server telemetry with an effortless, calm, single-SPA administration console (per-node DDNS toggles, single-column settings, API/MCP console, DB maintenance, and Theme Store).
- **Target Audience**: Self-hosted VPS operators, homelab/cloud fleet administrators, and public status-page visitors.
- **Voice**: Clinical, transparent, high-signal, bilingual (`zh-CN` primary + `en-US`), zero marketing fluff.

## 2. Visual Language
- **Vibe (Adjectives)**: Clinical-Crisp, High-Density-Calm, Botanical-Emerald
- **Dual-Mode Parity**: Full Tailwind CSS v4 Light (`#fbfcfd` / `#ffffff`) and Dark (`#090c12` / `#121720`) parity anchored by a singular Botanical Emerald accent (`#059669` / `#10b981`) and signature opaque status-tinted table rows (`#f2fbf6`/`#fef0f2` light, `#0e1b17`/`#261318` dark).
- **Zero-Jump Discipline**: Predictable toolbar alignment, tabular numerals (`tabular-nums`), and single-column vertical settings streams (no masonry jumping or card-grid clutter in Admin Servers).

## 3. Architecture & Gen-2 Artifact Contract
- **Stack**: Vue 3.5 + Vue Router 4.5 (Hash History) + Vite 6 + Tailwind CSS v4 + `@iconify/vue` + lazy-loaded ECharts 6 + lazy-loaded `@simplewebauthn/browser`.
- **Gen-2 `dist/` Output Contract** (enforced by `scripts/build-static.js` & CI):
  - `dist/index.html` — Unified SPA entry for public visitor dashboard (`/#/`, `/#/server/:id`) and login-gated admin route (`/#/admin`).
  - `dist/admin.html` — Gen-2 backend admin shell entry served by CF-Server-Monitor Worker `/admin`, sharing the exact hashed bundles inside `dist/assets/` (booting directly into `/#/admin`).
  - `dist/assets/` — Hashed JS/CSS chunks with strict route-level code splitting so visitor initial load NEVER downloads admin chunks.
- **Login-Gated Visitor / Admin Merge Rules**:
  - **Public Visitors (`authorization !== true`)**: Only load visitor chunks (`Dashboard.vue`, `ServerDetail.vue`, `OverviewStats.vue`, `NodeList.vue`, `NodeCard.vue`). Never invoke `/admin/api/*`. Navigating to `/#/admin` renders the lightweight Emerald Light Admin Login screen (supporting Turnstile & Passkey).
  - **Logged-In Admins (`authorization === true`)**:
    - `/` and `/admin` share the exact same unified workspace: collapsible left sidebar (`60px` default icon rail ↔ `240px` expanded drawer, persisted in `localStorage`) + row-only live `NodeList.vue` management view + `访客预览` toggle in top bar to preview pure visitor cards/map cleanly without logging out.
- **Lazy-Loading & Quota Compliance Architecture**:
  - Admin shell, Settings sub-pages, API/MCP Console, DB Manager, Theme Store, and Passkey WebAuthn client are each `() => import(...)` dynamic chunks.
  - Zero `setInterval` polling; all live updates ride existing WebSocket subscriptions with `visibilitychange` background pause and `>= 1000ms` render throttle.

## 4. Live Sitemap & Route Map
- `[x]` `/#/` (`index.html`) — Public Visitor Live Dashboard (unauthenticated) OR Unified Admin Workspace (authenticated, with `访客预览` toggle)
- `[x]` `/#/server/:id` (`index.html`) — Dedicated Single-Node Live Detail & History View (supports wide-screen in-place `EditServerModal` + narrow-screen new-tab fallback)
- `[x]` `/#/admin` (`index.html` & `admin.html`) — Admin Login Gate (when unauthenticated) → Unified Admin Shell (when authenticated, with bidirectional URL query sync across reloads):
  - `[x]` `/#/admin` (`tab=servers`) — Unified Live Row-Only Servers & Inline DDNS Management View (default `60px` rail; ref: `.stitch/designs/admin-servers-rail.png`)
  - `[x]` `/#/admin` (`tab=settings&section=display`) — Settings Sub-Page: 外观与显示 (single-column + sticky save bar)
  - `[x]` `/#/admin` (`tab=settings&section=notifications`) — Settings Sub-Page: 通知与告警 (single-column + sticky save bar)
  - `[x]` `/#/admin` (`tab=settings&section=cloudflare`) — Settings Sub-Page: Cloudflare 与 DDNS + Turnstile 人机验证 (single-column + sticky save bar; ref: `.stitch/designs/admin-settings-expanded.png`)
  - `[x]` `/#/admin` (`tab=settings&section=security`) — Settings Sub-Page: 安全与登录 (single-column + sticky save bar)
  - `[x]` `/#/admin` (`tab=settings&section=ping`) — Settings Sub-Page: 测速节点 (single-column + sticky save bar)
  - `[x]` `/#/admin` (`tab=apiMcp`) — API / MCP Service 4-Card Console (ref: `.stitch/designs/admin-api-mcp-console.png`)
  - `[x]` `/#/admin` (`tab=database`) — Database & D1 Maintenance Console
  - `[x]` `/#/admin` (`tab=themeStore`) — Dual-Track Admin & Visitor Theme Store

## 5. The Roadmap (Backlog)
- `[x]` Stage 0: Design-First `.stitch/` assets (`DESIGN.md`, `SITE.md`, `metadata.json`) + 3 Google Stitch reference screens (Light & Dark).
- `[x]` Stage 1: Main repo `CF-Server-Monitor` Gen-2 third-party admin theme protocol (`admin.html` + `/admin/assets/*` + `?adminTheme=builtin` fallback) + clean removal of built-in Emerald CSS + cached `ddns` on admin `list`.
- `[x]` Stage 2: Full Gen-2 unified Visitor + Admin implementation in `cf-server-monitor-theme-emerald-light`.
- `[x]` Stage 3: Build, automated tests, visual QA against `.stitch/designs/*.png`, dual-repo deploy, and switching `monitor.example.com` `admin_theme=follow`.

## 6. Creative Freedom & Guardrails
- Keep `DESIGN.md` tokens (`main.css` OKLCH variables & opaque row surfaces) as the non-negotiable visual source of truth.
- Never reintroduce card grids or default-visible drag handles/checkboxes into Admin Servers.
- Never stack Settings cards into jagged 2-column masonry grids; enforce single-column `max-w-[880px]` vertical rhythm with the sticky bottom save bar.
- Never add any CMDB one-click domain import button to DDNS; preserve exact `#CFSM 自动/手动修改,于[YYYY-MM-DD HH:mm:ss]` comments.
- Enforce Modal-First & Narrow-Viewport Fallback (see `DESIGN.md` Section 7 & `AGENTS.md`): wide desktop screens always open node editing in-place via `EditServerModal` (`z-[55]` stacked over `ServerDetailModal` `z-50`, capture-phase `Esc`, scroll-lock preservation, and on-demand admin hydration); only narrow/touch viewports (`< 768px` or `pointer: coarse` via `src/utils/viewport.js`) open `/admin#/admin?edit=<id>` in a new tab.
- Mandatory Real-Browser Web QA Gate (`AGENTS.md` Section 5): after deploying or finishing UI/interaction changes, invoke the `web-qa-acceptor` agent via `ego-browser` on the live/preview page across wide & narrow viewports, inspect rendered screenshots, and report both pass/fail evidence and prioritized UX flaws / optimization proposals.

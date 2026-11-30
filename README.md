# CF Server Monitor — Emerald Light Theme

A lightweight, Emerald-styled standalone Vue 3 + Vite + Tailwind CSS v4 third-party theme built strictly in accordance with `CF-Server-Monitor`'s `theme-ai-prompt.md` and `theme-develop.md`.

## Key Features

- **Strict D1 & Workers Quota Compliance**:
  - Uses only `/api/config` (cached once per lifecycle), `/api/servers` (loaded once on dashboard), `/api/server?id=`, `/api/history/all` (deduplicated & shared across load + ping charts), `/api/ws`, and `POST /api/theme_options`.
  - Zero `setInterval` REST polling; `document.visibilitychange` closes WebSocket when hidden and restores via 1 REST refresh + reconnect when visible; `frontend_ws_timeout_minutes` prompts before continuing; exponential backoff with max attempts.
  - Strict tri-state ping/loss handling (`false` hidden, `null` shown as Timeout & kept in legend, `0` valid), incremental `batchUpdate` merging, tabular numbers, and `<= 1Hz` throttled rendering.
- **Enhanced Homepage Traffic & Reset-Day Forecasting**:
  - Displays cycle usage %, progress bar, remaining quota, monthly `reset_day`, and burn-rate estimated usable days (with 1-day smoothing to prevent reset-day spikes) plus rich hover tooltip details.
- **Row View Compact vs Detail Mode (`localStorage`)**:
  - **Compact Mode (default)**: Single-line horizontal comparison across nodes.
  - **Detail Mode**: Displays all available server parameters as compact icon-coded badges, where hovering any badge explains **what the parameter is, what it is used for, and its detailed breakdown**.
- **9-Dimension Sorting**: Default order, Join time (`server.timestamp`), Name, Traffic used (%), Remaining traffic, Disk %, Memory %, CPU %, Load (1m), with asc/desc + offline-last toggle synced between toolbar and table headers.
- **Detail Modal & Ping Quick Modal + Logged-in Edit Shortcut**:
  - Clicking a card/row opens a full Detail Modal reusing the homepage `subscribe=all` WS connection; clicking 3-net latency sparklines opens the quick Ping Modal; standalone `/#/server/:id` uses `subscribe=<id>`.
  - When logged in, clicking **Edit** jumps to `/admin#/admin?edit=<id>` (fully compliant with `theme-ai-prompt.md`).
- **Local Browser Performance Controls (`localStorage`)**:
  - Header **Performance** panel with one-click Lightweight/Eco mode + granular toggles (2D World Map, Glass Blur, Animations, Home Sparklines, Chart Animations, 1s/2s/3s render throttle). No heavy WebGL 3D globe (`cobe`).

## Development & Static Build

```bash
npm install
npm run dev          # Local dev (configure API_BASE in .env for proxy)
npm test             # Run unit & compliance tests
npm run build        # Build dist/ (index.html + assets/)
npm run build:static # Build and inject API_BASE / TITLE / BACKGROUND_IMAGE / CSP_*
```

## GitHub Pages Deployment (`dist` Branch)

This repository includes `.github/workflows/deploy-dist.yml`:

1. In your GitHub repository **Settings → Secrets and variables → Actions**, configure Secrets:
   - `API_BASE`: Backend Worker origin(s), comma-separated (e.g. `https://status.example.com`)
   - `TITLE` (optional): Static page title
   - `BACKGROUND_IMAGE` (optional): Background image URL
   - `CSP_API` / `CSP_STATIC` (optional): Additional CSP origins
2. In **Settings → Actions → General → Workflow permissions**, enable **Read and write permissions** (`contents: write`).
3. In **Settings → Pages → Build and deployment**, choose **Deploy from a branch** and select branch **`dist`** (`/ (root)`).
4. **Cross-Origin Deployment Reminder**: On every backend Cloudflare Worker in `API_BASE`, add your GitHub Pages / custom theme origin to the **`CORS_ALLOWED_ORIGINS`** environment variable (pure origins without trailing slash, comma-separated, e.g. `https://<user>.github.io`).

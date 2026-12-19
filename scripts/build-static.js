#!/usr/bin/env node
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')

function loadEnvFile() {
  const envPath = path.join(rootDir, '.env')
  if (!fs.existsSync(envPath)) return
  const content = fs.readFileSync(envPath, 'utf8')
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIndex = trimmed.indexOf('=')
    if (eqIndex === -1) continue
    const key = trimmed.slice(0, eqIndex).trim()
    let value = trimmed.slice(eqIndex + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith('\'') && value.endsWith('\''))) {
      value = value.slice(1, -1)
    }
    if (!(key in process.env)) {
      process.env[key] = value
    }
  }
}

function normalizeOrigin(value) {
  const raw = String(value || '').trim()
  if (!raw || /[\s;"']/.test(raw)) return ''
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    if (url.username || url.password || url.search || url.hash) return ''
    if (url.pathname && url.pathname !== '/') return ''
    return url.origin
  } catch {
    return ''
  }
}

function parseOrigins(raw) {
  return [...new Set(String(raw || '').split(',').map(normalizeOrigin).filter(Boolean))]
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeCssUrl(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, '\\\'').replace(/"/g, '\\"')
}

function injectTitle(html, title) {
  if (!title) return html
  return html.replace(/<title>.*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
}

function injectMeta(html, name, content) {
  if (!content) return html
  const tag = `<meta name="${name}" content="${escapeHtml(content)}">`
  const re = new RegExp(`<meta\\b(?=[^>]*\\bname=["']${name}["'])[^>]*>`, 'i')
  if (re.test(html)) {
    return html.replace(re, tag)
  }
  return html.replace(/<\/head>/i, `  ${tag}\n</head>`)
}

function buildBackgroundStyle(desktopUrl, mobileUrl = '') {
  const desktop = String(desktopUrl || '').trim()
  const mobile = String(mobileUrl || '').trim()
  if (!desktop && !mobile) return ''
  const rules = []
  let mobileBg = ''
  if (desktop) {
    const safe = escapeCssUrl(desktop)
    rules.push(`body{background-image:url('${safe}') !important;background-size:cover !important;background-attachment:fixed !important;background-position:center !important;background-repeat:no-repeat !important;}`)
    mobileBg = safe
  }
  if (mobile) {
    mobileBg = escapeCssUrl(mobile)
  }
  if (mobileBg) {
    rules.push(`@media (max-width:767px){body{background-image:none !important;background-attachment:scroll !important;}body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1;background-image:url('${mobileBg}') !important;background-size:cover !important;background-position:center !important;background-repeat:no-repeat !important;}}`)
  }
  return `<style data-cfsm-bg="true">${rules.join('')}</style>`
}

loadEnvFile()

const apiBaseOrigins = parseOrigins(process.env.API_BASE)
const cspApiOrigins = parseOrigins(process.env.CSP_API)
const cspStaticOrigins = parseOrigins(process.env.CSP_STATIC)
const title = String(process.env.TITLE || '').trim()
const backgroundImage = String(process.env.BACKGROUND_IMAGE || '').trim()
const backgroundImageMobile = String(process.env.BACKGROUND_IMAGE_MOBILE || '').trim()

console.log('[build:static] Runtime injection summary:', {
  apiBases: apiBaseOrigins.length,
  hasTitle: Boolean(title),
  hasBackground: Boolean(backgroundImage || backgroundImageMobile),
  cspApi: cspApiOrigins.length,
  cspStatic: cspStaticOrigins.length
})

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true, force: true })
}

execSync('npx vite build', { cwd: rootDir, stdio: 'inherit', env: process.env })

const indexPath = path.join(distDir, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')

html = injectTitle(html, title)
if (apiBaseOrigins.length > 0) {
  html = injectMeta(html, 'apiBase', apiBaseOrigins.join(','))
}
if (cspApiOrigins.length > 0) {
  html = injectMeta(html, 'cspApi', cspApiOrigins.join(','))
}
if (cspStaticOrigins.length > 0) {
  html = injectMeta(html, 'cspStatic', cspStaticOrigins.join(','))
}
if (backgroundImage || backgroundImageMobile) {
  const styleTag = buildBackgroundStyle(backgroundImage, backgroundImageMobile)
  html = html.replace(/<\/head>/i, `  ${styleTag}\n</head>`)
}

fs.writeFileSync(indexPath, html, 'utf8')

// Gen-2 theme contract: emit admin.html sharing the exact same hashed assets/ bundle
const adminHtml = injectMeta(injectMeta(html, 'cfsm-theme-gen', '2'), 'cfsm-admin-entry', '1')
fs.writeFileSync(path.join(distDir, 'admin.html'), adminHtml, 'utf8')

// Enforce strict Gen-2 output contract: index.html, admin.html, and assets/
const entries = fs.readdirSync(distDir).sort()
const unexpected = entries.filter(name => name !== 'index.html' && name !== 'admin.html' && name !== 'assets')
if (unexpected.length > 0) {
  throw new Error(`Unexpected build artifacts in dist/: ${unexpected.join(', ')}`)
}
console.log('[build:static] Verified Gen-2 dist/ contents:', entries)

// Panel resources must survive the Edge allowlist. Check the generated entries
// and their hashed dependencies, including CSS fonts and lazy JS modules.
const assets = fs.readdirSync(path.join(distDir, 'assets'), { recursive: true })
for (const file of ['index.html', 'admin.html', ...assets.map(name => 'assets/' + name)]) {
  if (/\.map(?:$|[?#])/i.test(file)) throw new Error('Unexpected source map: ' + file)
  if (!/\.(?:css|js|html)$/.test(file)) continue
  const content = fs.readFileSync(path.join(distDir, file), 'utf8')
  if (/sourceMappingURL=|["'`]\/?(?:files\/world\.|clearHistory["'`]|updateDatabase["'`])|api\.iconify\.design/.test(content)) {
    throw new Error('Unexpected resource reference in ' + file)
  }
  const references = file.endsWith('.html')
    ? /(?:src|href)="([^"]+)"/g
    : file.endsWith('.css') ? /url\(["']?([^"')]+)["']?\)/g : /["'`](\.\/[^"'`\s]+\.(?:js|css))["'`]/g
  for (const [, raw] of content.matchAll(references)) {
    if (raw === '/favicon.ico' || raw.startsWith('data:')) continue
    const url = new URL(raw, 'https://example.com/' + file)
    if (url.origin !== 'https://example.com' || !url.pathname.startsWith('/assets/') ||
        !fs.existsSync(path.join(distDir, url.pathname))) {
      throw new Error('Unexpected asset in ' + file + ' → ' + raw)
    }
  }
}
console.log('[build:static] Edge asset check passed (%d assets, no source maps)', assets.length)

import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { localIcons } from './scripts/local-icons.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function getCommitHash() {
  try {
    return execSync('git rev-parse --short HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
  } catch {
    return 'dev'
  }
}

function getPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'))
    return pkg.version || '1.0.0'
  } catch {
    return '1.0.0'
  }
}

function parseOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .filter((item) => {
      try {
        const u = new URL(item)
        return u.protocol === 'http:' || u.protocol === 'https:'
      } catch {
        return false
      }
    })
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiBases = parseOrigins(env.API_BASE || process.env.API_BASE)
  const devProxyTarget = env.VITE_DEV_PROXY_TARGET || (apiBases.length === 1 ? apiBases[0] : '')

  return {
    base: './',
    define: {
      __THEME_VERSION__: JSON.stringify(getPackageVersion()),
      __THEME_GIT_HASH__: JSON.stringify(getCommitHash())
    },
    plugins: [
      localIcons(),
      vue(),
      tailwindcss()
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src')
      }
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy: devProxyTarget
        ? {
            '/api': {
              target: devProxyTarget,
              changeOrigin: true,
              secure: false,
              ws: true
            },
            '^/(admin/api|clearHistory|updateDatabase|init|theme)': {
              target: devProxyTarget,
              changeOrigin: true,
              secure: false
            },
            '^/(flags|os-icons|favicon\\.ico|favicon\\.png)': {
              target: devProxyTarget,
              changeOrigin: true,
              secure: false
            }
          }
        : undefined
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      // Strict font-src allows local files. Keep Vite's default limit for other assets.
      assetsInlineLimit: filePath => /\.woff2?$/i.test(filePath) ? false : undefined,
      emptyOutDir: true,
      chunkSizeWarningLimit: 750,
      rollupOptions: {
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
          manualChunks: {
            'vue-vendor': ['vue', 'vue-router'],
            'echarts': ['echarts', 'vue-echarts']
          }
        }
      }
    }
  }
})

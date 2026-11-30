import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const srcDir = path.join(rootDir, 'src')

function walkFiles(dir) {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) results.push(...walkFiles(full))
    else results.push(full)
  }
  return results
}

const ALLOWED_API_PATHS = new Set([
  '/api/config',
  '/api/servers',
  '/api/server',
  '/api/history/all',
  '/api/ws',
  '/api/theme_options'
])

test('theme-ai-prompt.md compliance: only approved /api/* endpoints are referenced in src/', () => {
  const files = walkFiles(srcDir)
  const foundApiPaths = new Set()
  const forbiddenMatches = []

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8')
    const rel = path.relative(rootDir, file)

    // Collect every /api/... path literal
    const apiMatches = content.match(/\/api\/[a-zA-Z0-9_/-]+/g) || []
    for (const m of apiMatches) {
      foundApiPaths.add(m)
      assert.ok(ALLOWED_API_PATHS.has(m), `Disallowed API path "${m}" found in ${rel}`)
    }

    // Forbidden admin/management paths or REST polling
    for (const bad of ['/admin/api', '/updateDatabase', '/clearHistory', 'save_settings', 'setInterval(']) {
      if (content.includes(bad)) {
        forbiddenMatches.push(`${rel}: contains "${bad}"`)
      }
    }
  }

  assert.deepEqual(forbiddenMatches, [], `Forbidden patterns found:\n${forbiddenMatches.join('\n')}`)
  assert.ok(foundApiPaths.has('/api/config'))
  assert.ok(foundApiPaths.has('/api/servers'))
  assert.ok(foundApiPaths.has('/api/server'))
  assert.ok(foundApiPaths.has('/api/history/all'))
  assert.ok(foundApiPaths.has('/api/ws'))
  assert.ok(foundApiPaths.has('/api/theme_options'))
})

test('theme-ai-prompt.md compliance: footer link, no admin views, visibilitychange, and CI dist workflow', () => {
  const footer = fs.readFileSync(path.join(srcDir, 'components/AppFooter.vue'), 'utf8')
  assert.ok(footer.includes('https://github.com/huilang-me/CF-Server-Monitor/'))
  assert.ok(footer.includes('Powered by'))
  assert.ok(footer.includes('CF Server Monitor'))

  assert.equal(fs.existsSync(path.join(srcDir, 'views/admin')), false)

  const visibility = fs.readFileSync(path.join(srcDir, 'composables/useVisibilityLifecycle.js'), 'utf8')
  assert.ok(visibility.includes('visibilitychange'))

  const workflow = fs.readFileSync(path.join(rootDir, '.github/workflows/deploy-dist.yml'), 'utf8')
  assert.ok(workflow.includes('dist'))
  assert.ok(workflow.includes('concurrency:'))
  assert.ok(workflow.includes('contents: write'))
  assert.equal(workflow.includes('--force'), false)
  assert.equal(workflow.includes('push -f'), false)
})

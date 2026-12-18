import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  acquireBodyScrollLock,
  getBodyScrollLockCount,
  releaseBodyScrollLock,
  resetBodyScrollLockForTest
} from '../src/composables/useStackedModalLayer.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const readSrc = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8')

function createMockDoc(initialOverflow = '') {
  return {
    body: {
      style: {
        overflow: initialOverflow
      }
    }
  }
}

test('ref-counted body scroll lock handles stacked open, same-tick modal switch, and ordered release without leakage', () => {
  const doc = createMockDoc('auto')
  resetBodyScrollLockForTest(doc)

  try {
    // 0 -> 1: captures prior overflow ('auto') and locks to 'hidden'
    assert.equal(acquireBodyScrollLock(doc), 1)
    assert.equal(getBodyScrollLockCount(), 1)
    assert.equal(doc.body.style.overflow, 'hidden')

    // 1 -> 2: stacked upper modal opens over detail modal, stays 'hidden'
    assert.equal(acquireBodyScrollLock(doc), 2)
    assert.equal(doc.body.style.overflow, 'hidden')

    // Same-tick modal switch (e.g. CopyCommandModal -> EditServerModal):
    // Pattern A: new modal acquires before old modal releases (2 -> 3 -> 2)
    assert.equal(acquireBodyScrollLock(doc), 3)
    assert.equal(releaseBodyScrollLock(doc), 2)
    assert.equal(doc.body.style.overflow, 'hidden')

    // Pattern B: old modal releases before new modal acquires (2 -> 1 -> 2)
    assert.equal(releaseBodyScrollLock(doc), 1)
    assert.equal(doc.body.style.overflow, 'hidden')
    assert.equal(acquireBodyScrollLock(doc), 2)
    assert.equal(doc.body.style.overflow, 'hidden')

    // Close upper modal (2 -> 1): underlying modal keeps body locked
    assert.equal(releaseBodyScrollLock(doc), 1)
    assert.equal(doc.body.style.overflow, 'hidden')

    // Close underlying modal (1 -> 0): restores original 'auto'
    assert.equal(releaseBodyScrollLock(doc), 0)
    assert.equal(getBodyScrollLockCount(), 0)
    assert.equal(doc.body.style.overflow, 'auto')

    // Extra defensive release at 0 never goes negative or clobbers body overflow
    doc.body.style.overflow = 'scroll'
    assert.equal(releaseBodyScrollLock(doc), 0)
    assert.equal(getBodyScrollLockCount(), 0)
    assert.equal(doc.body.style.overflow, 'scroll')
  } finally {
    resetBodyScrollLockForTest(doc)
  }
})

test('all 4 secondary admin modals enforce z-[55], dialog a11y, localized close label, and useStackedModalLayer', () => {
  const stackedModals = [
    'src/components/admin/EditServerModal.vue',
    'src/components/admin/QuickDdnsModal.vue',
    'src/components/admin/CopyCommandModal.vue',
    'src/components/admin/DeleteServerModal.vue'
  ]

  for (const rel of stackedModals) {
    const code = readSrc(rel)
    assert.match(code, /z-\[55\]/, `${rel} must render at z-[55]`)
    assert.match(code, /role="dialog"/, `${rel} must set role="dialog"`)
    assert.match(code, /aria-modal="true"/, `${rel} must set aria-modal="true"`)
    assert.match(code, /:aria-label="t\('close'\)"/, `${rel} close button must expose localized aria-label`)
    assert.match(code, /useStackedModalLayer\(/, `${rel} must use useStackedModalLayer`)
  }

  // ModalDialog stays at z-50 with document keydown and shared ref-counted body scroll lock
  const baseModal = readSrc('src/components/ui/ModalDialog.vue')
  assert.match(baseModal, /\bz-50\b/)
  assert.match(baseModal, /document\.addEventListener\('keydown'/)
  assert.match(baseModal, /acquireBodyScrollLock\(/)
  assert.match(baseModal, /releaseBodyScrollLock\(/)
})

test('visitor-reachable detail views strictly lazy-load admin detail panel and admin modals', () => {
  const detailContent = readSrc('src/components/ServerDetailContent.vue')
  assert.match(detailContent, /defineAsyncComponent\(\(\) => import\('\.\/admin\/ServerDetailAdminPanel\.vue'\)\)/)
  assert.match(detailContent, /v-if="adminMode && server\._adminHydrated"/)

  const detailPage = readSrc('src/views/ServerDetail.vue')
  for (const name of ['EditServerModal', 'QuickDdnsModal', 'CopyCommandModal', 'DeleteServerModal']) {
    assert.match(
      detailPage,
      new RegExp(`defineAsyncComponent\\(\\(\\) => import\\('\\.\\.\\/components\\/admin\\/${name}\\.vue'\\)\\)`),
      `ServerDetail.vue must lazy-load ${name}`
    )
  }
})

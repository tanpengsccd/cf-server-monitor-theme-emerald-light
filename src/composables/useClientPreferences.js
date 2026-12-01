import { ref, watch } from 'vue'
import { LATENCY_TIMEFRAMES, STORAGE } from '../utils/constants.js'
import { DEFAULT_SORT_DIR, isValidSortKey } from '../utils/nodeSort.js'
import { BASE_ANCHOR_COLUMNS, DEFAULT_PINNED_COLUMNS } from '../utils/tableColumns.js'

export function detectDefaultEditOpenMode() {
  if (typeof window === 'undefined') return 'newTab'
  const isCoarsePointer = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches
  const isSmallViewport = Number(window.innerWidth) > 0 && window.innerWidth < 768
  return (isCoarsePointer || isSmallViewport) ? 'same' : 'newTab'
}

const readStr = (key) => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

const writeStr = (key, value) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(value))
  } catch {
    // ignore
  }
}

const readJsonArray = (key, fallback) => {
  const raw = readStr(key)
  if (!raw) return [...fallback]
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.map(String)
  } catch {
    // ignore
  }
  return [...fallback]
}

const readJsonObject = (key) => {
  const raw = readStr(key)
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean = {}
      for (const [k, v] of Object.entries(parsed)) {
        const num = Math.round(Number(v))
        if (Number.isFinite(num) && num > 0) clean[String(k)] = num
      }
      return clean
    }
  } catch {
    // ignore
  }
  return {}
}

const storedView = readStr(STORAGE.CLIENT_VIEW_MODE)
const storedDetail = readStr(STORAGE.CLIENT_DETAIL_MODE)
const storedRowDensity = readStr(STORAGE.CLIENT_ROW_DENSITY)
const storedSortKey = readStr(STORAGE.CLIENT_SORT_KEY)
const storedSortDir = readStr(STORAGE.CLIENT_SORT_DIR)
const storedOfflineLast = readStr(STORAGE.CLIENT_OFFLINE_LAST)
const storedGroup = readStr(STORAGE.CLIENT_GROUP)
const storedLatencyWindow = readStr(STORAGE.CLIENT_LATENCY_WINDOW)
const storedEditOpenMode = readStr(STORAGE.CLIENT_EDIT_OPEN_MODE)

const viewMode = ref(storedView === 'card' || storedView === 'list' ? storedView : 'list')
const detailMode = ref(storedDetail === '1' || storedDetail === 'true')
const rowDensity = ref(storedRowDensity === 'multi' ? 'multi' : 'single')
const pinnedColumns = ref(readJsonArray(STORAGE.CLIENT_PINNED_COLS, DEFAULT_PINNED_COLUMNS))
const hiddenColumns = ref(readJsonArray(STORAGE.CLIENT_HIDDEN_COLS, []))
const columnWidths = ref(readJsonObject(STORAGE.CLIENT_COL_WIDTHS))
const sortKey = ref(isValidSortKey(storedSortKey) ? storedSortKey : 'default')
const sortDir = ref(storedSortDir === '-1' ? -1 : 1)
const offlineLast = ref(storedOfflineLast === null ? true : (storedOfflineLast === '1' || storedOfflineLast === 'true'))
const selectedGroup = ref(storedGroup || 'all')
const latencyWindow = ref(LATENCY_TIMEFRAMES.includes(storedLatencyWindow) ? storedLatencyWindow : 'now')
const editOpenMode = ref(
  storedEditOpenMode === 'same' || storedEditOpenMode === 'newTab'
    ? storedEditOpenMode
    : detectDefaultEditOpenMode()
)

watch(viewMode, val => writeStr(STORAGE.CLIENT_VIEW_MODE, val))
watch(detailMode, val => writeStr(STORAGE.CLIENT_DETAIL_MODE, val ? '1' : '0'))
watch(rowDensity, val => writeStr(STORAGE.CLIENT_ROW_DENSITY, val))
watch(pinnedColumns, val => writeStr(STORAGE.CLIENT_PINNED_COLS, JSON.stringify(val)), { deep: true })
watch(hiddenColumns, val => writeStr(STORAGE.CLIENT_HIDDEN_COLS, JSON.stringify(val)), { deep: true })
watch(columnWidths, val => writeStr(STORAGE.CLIENT_COL_WIDTHS, JSON.stringify(val)), { deep: true })
watch(sortKey, val => writeStr(STORAGE.CLIENT_SORT_KEY, val))
watch(sortDir, val => writeStr(STORAGE.CLIENT_SORT_DIR, String(val)))
watch(offlineLast, val => writeStr(STORAGE.CLIENT_OFFLINE_LAST, val ? '1' : '0'))
watch(selectedGroup, val => writeStr(STORAGE.CLIENT_GROUP, val))
watch(latencyWindow, val => writeStr(STORAGE.CLIENT_LATENCY_WINDOW, val))
watch(editOpenMode, val => writeStr(STORAGE.CLIENT_EDIT_OPEN_MODE, val))

export function applyServerClientDefaults(themeOptions) {
  if (!themeOptions) return
  if (storedView === null && (themeOptions.defaultViewMode === 'card' || themeOptions.defaultViewMode === 'list')) {
    viewMode.value = themeOptions.defaultViewMode
  }
  if (storedDetail === null && typeof themeOptions.defaultDetailMode === 'boolean') {
    detailMode.value = themeOptions.defaultDetailMode
  }
  if (storedOfflineLast === null && typeof themeOptions.offlineNodesLast === 'boolean') {
    offlineLast.value = themeOptions.offlineNodesLast
  }
}

export function useClientPreferences() {
  const selectSortKey = (nextKey) => {
    if (!isValidSortKey(nextKey)) return
    if (sortKey.value === nextKey) {
      sortDir.value = sortDir.value === 1 ? -1 : 1
    } else {
      sortKey.value = nextKey
      sortDir.value = DEFAULT_SORT_DIR[nextKey] ?? -1
    }
  }

  const toggleSortDir = () => {
    sortDir.value = sortDir.value === 1 ? -1 : 1
  }

  const toggleDetailMode = () => {
    detailMode.value = !detailMode.value
  }

  const toggleRowDensity = () => {
    rowDensity.value = rowDensity.value === 'single' ? 'multi' : 'single'
  }

  const toggleColumnPin = (colKey) => {
    if (BASE_ANCHOR_COLUMNS.includes(colKey)) return
    const current = new Set(pinnedColumns.value)
    if (current.has(colKey)) {
      current.delete(colKey)
    } else {
      current.add(colKey)
      // Ensure pinned column is visible
      hiddenColumns.value = hiddenColumns.value.filter(k => k !== colKey)
    }
    pinnedColumns.value = Array.from(current)
  }

  const toggleColumnVisibility = (colKey) => {
    if (BASE_ANCHOR_COLUMNS.includes(colKey)) return
    const current = new Set(hiddenColumns.value)
    if (current.has(colKey)) {
      current.delete(colKey)
    } else {
      current.add(colKey)
      // Unpin when hidden
      pinnedColumns.value = pinnedColumns.value.filter(k => k !== colKey)
    }
    hiddenColumns.value = Array.from(current)
  }

  const setColumnWidth = (colKey, widthPx) => {
    const rounded = Math.round(Number(widthPx))
    if (!Number.isFinite(rounded) || rounded <= 0) return
    columnWidths.value = {
      ...columnWidths.value,
      [colKey]: rounded
    }
  }

  const resetColumnWidth = (colKey) => {
    if (!Object.prototype.hasOwnProperty.call(columnWidths.value, colKey)) return
    const next = { ...columnWidths.value }
    delete next[colKey]
    columnWidths.value = next
  }

  const setLatencyWindow = (nextWindow) => {
    if (LATENCY_TIMEFRAMES.includes(nextWindow)) {
      latencyWindow.value = nextWindow
    }
  }

  const toggleEditOpenMode = () => {
    editOpenMode.value = editOpenMode.value === 'newTab' ? 'same' : 'newTab'
  }

  const openEditUrl = (url) => {
    if (!url || typeof window === 'undefined') return
    if (editOpenMode.value === 'newTab') {
      window.open(url, '_blank', 'noopener,noreferrer')
    } else {
      window.location.assign(url)
    }
  }

  const resetColumnPreferences = () => {
    pinnedColumns.value = [...DEFAULT_PINNED_COLUMNS]
    hiddenColumns.value = []
    columnWidths.value = {}
  }

  return {
    viewMode,
    detailMode,
    rowDensity,
    pinnedColumns,
    hiddenColumns,
    columnWidths,
    sortKey,
    sortDir,
    offlineLast,
    selectedGroup,
    latencyWindow,
    editOpenMode,
    selectSortKey,
    toggleSortDir,
    toggleDetailMode,
    toggleRowDensity,
    toggleColumnPin,
    toggleColumnVisibility,
    setColumnWidth,
    resetColumnWidth,
    setLatencyWindow,
    toggleEditOpenMode,
    openEditUrl,
    resetColumnPreferences
  }
}

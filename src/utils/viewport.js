/**
 * Responsive viewport & overlay-vs-new-tab helpers.
 *
 * Design Norm (see .stitch/DESIGN.md & AGENTS.md):
 * - Wide / desktop viewports: secondary actions (such as node editing from a detail
 *   modal or detail page) open in-place as a stacked modal so live telemetry context
 *   is never interrupted.
 * - Narrow viewports (< 768px) or coarse-pointer touch devices: degrade to opening
 *   the target URL in a new browser tab (`noopener,noreferrer`) to prevent cramped
 *   multi-layer form modals on small screens.
 */

export const NARROW_VIEWPORT_BREAKPOINT_PX = 768

export function isNarrowViewport(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false
  const isCoarsePointer = typeof win.matchMedia === 'function'
    && Boolean(win.matchMedia('(pointer: coarse)')?.matches)
  const width = Number(win.innerWidth)
  const isSmallViewport = Number.isFinite(width) && width > 0 && width < NARROW_VIEWPORT_BREAKPOINT_PX
  return isCoarsePointer || isSmallViewport
}

export function shouldOpenEditInNewTab(win = typeof window !== 'undefined' ? window : null) {
  return isNarrowViewport(win)
}

export function openUrlInNewTab(url, win = typeof window !== 'undefined' ? window : null) {
  if (!url || !win || typeof win.open !== 'function') return false
  win.open(url, '_blank', 'noopener,noreferrer')
  return true
}

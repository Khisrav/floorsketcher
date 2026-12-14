import { useDocumentStore } from '../stores/document'
import { useViewStore } from '../stores/view'
import { useSelectionStore } from '../stores/selection'
import { useToolStore } from '../stores/tool'
import { useToolEngine } from '../tools/engine'
import { toolByShortcut } from '../tools/registry'
import { deleteSelection, duplicateSelection, mirrorSelection, nudgeSelection, rotateSelection, selectAllRefs } from '../model/edit'
import { copySelection, cutSelection, paste } from '../model/clipboard'
import { useProjectPersistence, documentBounds } from '../persistence/project'
import { pickProjectFile } from '../commands'

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

/** Global keyboard handling: shortcuts, dynamic input routing, modifier tracking. */
export function useKeyboard() {
  const doc = useDocumentStore()
  const view = useViewStore()
  const sel = useSelectionStore()
  const tools = useToolStore()
  const engine = useToolEngine()
  const persist = useProjectPersistence()

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Shift') view.shiftHeld = true
    const mod = e.ctrlKey || e.metaKey
    // Command palette works everywhere
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      tools.paletteOpen = !tools.paletteOpen
      return
    }
    if (tools.paletteOpen || isTyping(e)) return

    if (e.key === ' ' && !e.repeat) {
      view.spaceHeld = true
      e.preventDefault()
      return
    }
    // Tool-level handling first (dynamic input, Enter/Escape, tool keys)
    if (engine.key(e)) {
      e.preventDefault()
      return
    }
    const k = e.key.toLowerCase()
    if (mod) {
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); doc.undo(); return }
      if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); doc.redo(); return }
      if (k === 's') { e.preventDefault(); persist.exportFile(); return }
      if (k === 'o') { e.preventDefault(); pickProjectFile(); return }
      if (k === "'") { e.preventDefault(); view.showGrid = !view.showGrid; return }
      // ---- editing ----
      if (k === 'a') {
        e.preventDefault()
        if (tools.active !== 'select') engine.setTool('select')
        sel.set(selectAllRefs(doc))
        return
      }
      if (k === 'c') { if (sel.items.length) { e.preventDefault(); copySelection(doc, sel.items) } return }
      if (k === 'x') { if (sel.items.length) { e.preventDefault(); cutSelection(doc, sel.items) } return }
      if (k === 'v') {
        e.preventDefault()
        // Ctrl+V: paste offset from the original; Ctrl+Shift+V: paste centred at the cursor
        const pasted = paste(doc, e.shiftKey ? view.cursor : null)
        if (pasted.length) {
          if (tools.active !== 'select') engine.setTool('select')
          sel.set(pasted)
        }
        return
      }
      if (k === 'd') {
        e.preventDefault()
        if (!sel.items.length) return
        const dup = duplicateSelection(doc, sel.items)
        if (dup.length) sel.set(dup)
        return
      }
      return
    }
    if (sel.items.length && tools.active === 'select' && !e.altKey) {
      // arrow-key nudge: 10 mm, Shift = 100 mm (world y is down)
      const step = e.shiftKey ? 100 : 10
      const nudge: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }
      const n = nudge[e.key]
      if (n) {
        e.preventDefault()
        nudgeSelection(doc, sel.items, n[0], n[1])
        return
      }
      // [ / ] rotate ±15° (Shift: ±90°), counter-clockwise / clockwise
      if (e.code === 'BracketLeft' || e.code === 'BracketRight' || e.key === '[' || e.key === ']') {
        e.preventDefault()
        const ccw = e.code === 'BracketLeft' || e.key === '['
        rotateSelection(doc, sel.items, (ccw ? 1 : -1) * (e.shiftKey ? 90 : 15))
        return
      }
      // Shift+H / Shift+V mirror about the selection centre
      if (e.shiftKey && (k === 'h' || k === 'v')) {
        e.preventDefault()
        mirrorSelection(doc, sel.items, k === 'h' ? 'horizontal' : 'vertical')
        return
      }
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      deleteSelection(doc, sel.items)
      return
    }
    // F2: rename the selected room in place
    if (e.key === 'F2') {
      const r = sel.items.length === 1 ? sel.items[0] : null
      if (r && (r.kind === 'rooms' || r.kind === 'autoRoom')) {
        e.preventDefault()
        tools.roomEdit = { kind: r.kind, id: r.id }
      }
      return
    }
    if (e.key === 'F3') { e.preventDefault(); view.snapEnabled = !view.snapEnabled; return }
    if (e.shiftKey && (e.code === 'Digit1')) { view.fitBounds(documentBounds(doc.snapshot())); return }
    if (e.shiftKey && (e.code === 'Digit0')) { view.setZoomPercent(100); return }
    if (e.altKey || e.shiftKey) return
    if (k === 'f') {
      e.preventDefault()
      tools.libraryOpen = true
      return
    }
    const t = toolByShortcut(k)
    if (t) {
      e.preventDefault()
      engine.setTool(t.id)
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key === 'Shift') view.shiftHeld = false
    if (e.key === 'Control' || e.key === 'Meta') engine.modReleased()
    if (e.key === ' ') view.spaceHeld = false
  }
  function onBlur() {
    engine.modReleased()
    view.shiftHeld = false
    view.spaceHeld = false
  }
  return { onKeyDown, onKeyUp, onBlur }
}

import { useViewStore } from '../stores/view'
import { useToolStore } from '../stores/tool'
import { useToolEngine } from '../tools/engine'
import { commandForChord } from '../commands'
import { chordFromEvent } from '../keys'
import { openSheets } from '../model/sheets'

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

/**
 * Global keyboard handling. The active tool sees keys first (typed values, Enter, Esc, its own
 * keys); everything else goes through the command registry by physical key (spec 15.1).
 */
export function useKeyboard() {
  const view = useViewStore()
  const tools = useToolStore()
  const engine = useToolEngine()
  /** "G then 1–6" opens a sheet (spec 15.2): time of the last plain G press. */
  let gAt = 0

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Shift') view.shiftHeld = true
    if (e.key === 'Alt') {
      view.altHeld = true
      // keep the browser menu bar from taking focus while Alt suspends snapping
      if (!isTyping(e)) e.preventDefault()
    }
    const typing = isTyping(e) || tools.paletteOpen
    const cmd = commandForChord(chordFromEvent(e))
    if (typing) {
      // in a text field only file commands and the palette work; Esc and Enter stay with the field
      if (cmd?.global) {
        e.preventDefault()
        if (!e.repeat) cmd.run()
      }
      return
    }
    if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      if (!e.repeat) {
        view.spaceHeld = true
        view.spacePanned = false
      }
      return
    }
    // tool-level handling first (dynamic input, Enter/Escape, tool keys)
    if (engine.key(e)) {
      e.preventDefault()
      return
    }
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
    if (plain && e.code === 'KeyG') {
      gAt = Date.now()
      e.preventDefault()
      return
    }
    if (plain && /^Digit[1-6]$/.test(e.code) && Date.now() - gAt < 1500) {
      gAt = 0
      const s = openSheets()[Number(e.code.slice(5)) - 1]
      if (s) engine.switchSheet(s.id)
      e.preventDefault()
      return
    }
    if (!cmd) return
    e.preventDefault()
    if (e.repeat && !cmd.repeat) return
    cmd.run()
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key === 'Shift') view.shiftHeld = false
    if (e.key === 'Alt') view.altHeld = false
    if (e.key === 'Control' || e.key === 'Meta') engine.modReleased()
    if (e.code === 'Space' && view.spaceHeld) {
      view.spaceHeld = false
      if (!view.spacePanned && !isTyping(e)) engine.spaceTap()
    }
  }
  function onBlur() {
    engine.modReleased()
    view.shiftHeld = false
    view.spaceHeld = false
    view.altHeld = false
  }
  return { onKeyDown, onKeyUp, onBlur }
}

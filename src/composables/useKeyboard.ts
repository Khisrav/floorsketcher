import { useViewStore } from '../stores/view'
import { useToolStore } from '../stores/tool'
import { useToolEngine } from '../tools/engine'
import { commandForChord } from '../commands'
import { chordFromEvent } from '../keys'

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

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Shift') view.shiftHeld = true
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
      if (!e.repeat) view.spaceHeld = true
      return
    }
    // tool-level handling first (dynamic input, Enter/Escape, tool keys)
    if (engine.key(e)) {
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
    if (e.key === 'Control' || e.key === 'Meta') engine.modReleased()
    if (e.code === 'Space') view.spaceHeld = false
  }
  function onBlur() {
    engine.modReleased()
    view.shiftHeld = false
    view.spaceHeld = false
  }
  return { onKeyDown, onKeyUp, onBlur }
}

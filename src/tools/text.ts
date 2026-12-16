import type { ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { TextNote, Vec2 } from '../model/types'
import { newId } from '../model/ids'
import { TEXT_DEFAULT_SIZE } from '../model/dimensions'

/** Text tool: click to place (inline input; Enter commits, Esc cancels). Clicking an existing text edits it. */
export const textTool: ToolDef = {
  id: 'text',
  label: 'Text',
  shortcut: 'T',
  icon: 'M5 5h14M12 5v14M9 19h6',
  hint: 'Click to place text · click an existing text to edit · Enter commits, Esc cancels',
  create(ctx: ToolContext): ToolInstance {
    let input: HTMLInputElement | null = null
    let editingId: string | null = null
    let at: Vec2 = { x: 0, y: 0 }

    function close() {
      const el = input
      input = null
      editingId = null
      el?.remove()
    }

    function commit() {
      if (!input) return
      const value = input.value.trim()
      const id = editingId
      const pos = at
      close()
      const doc = ctx.doc
      if (id) {
        const t = doc.texts[id]
        if (!t) return
        if (!value) doc.transact('Delete text', (tx) => tx.remove('texts', id))
        else if (value !== t.text) doc.transact('Edit text', (tx) => tx.patch('texts', id, { text: value }))
      } else if (value) {
        const t: TextNote = { id: newId('txt'), x: pos.x, y: pos.y, text: value, size: TEXT_DEFAULT_SIZE, rotation: 0, sheet: doc.sheet }
        doc.transact('Add text', (tx) => tx.set('texts', t.id, t))
        ctx.sel.set([{ kind: 'texts', id: t.id }])
      }
    }

    function open(e: ToolPointer, world: Vec2, initial: string, size: number, id: string | null) {
      commit()
      const host = (document.querySelector('main') as HTMLElement | null) ?? document.body
      const el = document.createElement('input')
      el.type = 'text'
      el.value = initial
      el.className = 'input'
      const px = Math.max(12, Math.min(48, size * ctx.view.zoom))
      el.style.cssText =
        `position:fixed;z-index:50;width:220px;height:${Math.round(px * 1.6)}px;font-size:${Math.round(px)}px;` +
        `left:${e.raw.clientX}px;top:${e.raw.clientY - Math.round(px * 1.6) + 4}px;padding:0 6px;`
      el.addEventListener('keydown', (ev) => {
        ev.stopPropagation()
        if (ev.key === 'Enter') {
          ev.preventDefault()
          commit()
        } else if (ev.key === 'Escape') {
          ev.preventDefault()
          close()
        }
      })
      el.addEventListener('blur', () => {
        if (input === el) commit()
      })
      host.appendChild(el)
      input = el
      editingId = id
      at = world
      setTimeout(() => {
        el.focus()
        el.select()
      })
    }

    return {
      cursor: 'text',
      activate() {
        ctx.sel.clear()
      },
      onPointerDown(e: ToolPointer) {
        if (e.button !== 0) return
        const hit = ctx.hitTest(e.world, { kinds: ['texts'] })
        const t = hit ? ctx.doc.texts[hit.id] : null
        if (t) {
          e.raw.preventDefault()
          open(e, { x: t.x, y: t.y }, t.text, t.size, t.id)
        } else {
          e.raw.preventDefault()
          const p = ctx.snap(e.world).point
          open(e, p, '', TEXT_DEFAULT_SIZE, null)
        }
      },
      onCancel() {
        const busy = !!input
        close()
        return busy
      },
      deactivate() {
        close()
      },
    }
  },
}

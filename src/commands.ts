// Command registry (spec 15.1): every action is one command with an id, title, group, default
// keys, availability and handler. The keyboard, the command palette, menus and tooltips all read
// from here, so a rebound key shows up everywhere at once.
import { useDocumentStore } from './stores/document'
import { useViewStore } from './stores/view'
import { useSelectionStore } from './stores/selection'
import { useToolStore } from './stores/tool'
import { useToolEngine } from './tools/engine'
import { TOOLS } from './tools/registry'
import { useProjectPersistence, documentBounds } from './persistence/project'
import { deleteSelection, duplicateSelection, mirrorSelection, nudgeSelection, rotateSelection, selectAllRefs, selectionBounds } from './model/edit'
import { copySelection, cutSelection, paste, pasteInPlace } from './model/clipboard'
import type { Units } from './model/types'
import { patchUnderlay, pickUnderlayFile, removeUnderlay } from './composables/underlay'
import { formatChord, keyOverrides, normalizeChord } from './keys'
import { openSheets, stepSheet, type SheetId } from './model/sheets'

export interface Command {
  id: string
  title: string
  group: string
  /** Default key chords, e.g. "Ctrl+Shift+Z", "Shift+[", "F3" (see keys.ts). */
  keys?: string[]
  run(): void
  enabled?(): boolean
  /** Also runs while typing in a text field (file commands, palette). */
  global?: boolean
  /** Runs again while the key is held down (nudges, zoom). */
  repeat?: boolean
  /** Left out of the command palette (still bound to keys). */
  hidden?: boolean
  /** Key sequence shown in the palette when the command has no chord ("G 1"). */
  hint?: string
}

/** Export actions are registered by the export module (keeps this file dependency-light). */
export const exportActions: { id: string; title: string; run(): void | Promise<void> }[] = []
const runExport = (id: string) => () => void exportActions.find((a) => a.id === id)?.run()

let fileInput: HTMLInputElement | null = null
export function pickProjectFile() {
  const persist = useProjectPersistence()
  if (!fileInput) {
    fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.accept = '.fplan,.json,application/json,application/zip'
    fileInput.onchange = async () => {
      const f = fileInput!.files?.[0]
      fileInput!.value = ''
      if (!f) return
      try {
        await persist.importFile(f)
      } catch (e) {
        alert(`Could not open file: ${(e as Error).message}`)
      }
    }
  }
  fileInput.click()
}

let cache: { doc: object; list: Command[] } | null = null

/** All commands (built once per document store). */
export function useCommands(): Command[] {
  const doc = useDocumentStore()
  if (cache && cache.doc === doc) return cache.list
  const view = useViewStore()
  const sel = useSelectionStore()
  const tools = useToolStore()
  const engine = useToolEngine()
  const persist = useProjectPersistence()

  const setUnits = (u: Units) => () => doc.transact('Change units', (tx) => tx.setMeta('settings', { ...doc.settings, units: u }))
  const hasSel = () => sel.items.length > 0
  /** Keyboard edits of the selection only make sense with the Select tool active. */
  const selecting = () => sel.items.length > 0 && tools.active === 'select'
  const toSelect = () => {
    if (tools.active !== 'select') engine.setTool('select')
  }
  const viewCenter = () => ({ x: view.size.width / 2, y: view.size.height / 2 })
  /** Open a sheet's library, optionally at a category. */
  const openLibrary = (sheet: SheetId, category?: string) => {
    engine.switchSheet(sheet)
    tools.libraryCategory = category ?? null
    tools.libraryOpen = true
  }

  const nudges: Command[] = []
  const DIRS = [
    ['Left', 'ArrowLeft', -1, 0],
    ['Right', 'ArrowRight', 1, 0],
    ['Up', 'ArrowUp', 0, -1],
    ['Down', 'ArrowDown', 0, 1],
  ] as const
  const STEPS = [
    ['', 10],
    ['Shift+', 100],
    ['Ctrl+', 1],
  ] as const
  for (const [name, key, dx, dy] of DIRS)
    for (const [mod, step] of STEPS)
      nudges.push({
        id: `edit.nudge${name}${step}`,
        title: `Move selection ${name.toLowerCase()} by ${step} mm`,
        group: 'Edit',
        keys: [mod + key],
        hidden: true,
        repeat: true,
        enabled: selecting,
        run: () => nudgeSelection(doc, sel.items, dx * step, dy * step),
      })

  const list: Command[] = [
    // ---- tools ----
    ...TOOLS.filter((t) => !t.hidden).map<Command>((t) => ({
      id: 'tool.' + t.id,
      title: `Tool: ${t.label}`,
      group: 'Tools',
      keys: t.shortcut ? [t.shortcut] : [],
      run: () => engine.setTool(t.id),
    })),
    { id: 'tool.library', title: 'Furniture library…', group: 'Tools', keys: ['F'], run: () => openLibrary('furniture') },
    { id: 'tool.plumbing', title: 'Plumbing library…', group: 'Tools', keys: ['J'], run: () => openLibrary('plumbing') },
    { id: 'tool.utilities', title: 'Risers and utilities…', group: 'Tools', keys: ['U'], run: () => openLibrary('base', 'utilities') },
    ...openSheets().map<Command>((s, i) => ({
      id: 'sheet.' + s.id,
      title: `Sheet: ${s.label} (${s.ru})`,
      group: 'Sheets',
      run: () => engine.switchSheet(s.id),
      // "G then 1–6" is handled by the keyboard; these keys show in the palette
      hint: `G ${i + 1}`,
    })),
    { id: 'sheet.prev', title: 'Previous sheet', group: 'Sheets', keys: ['['], run: () => engine.switchSheet(stepSheet(doc.sheet, -1)) },
    { id: 'sheet.next', title: 'Next sheet', group: 'Sheets', keys: [']'], run: () => engine.switchSheet(stepSheet(doc.sheet, 1)) },

    // ---- edit ----
    { id: 'edit.undo', title: 'Undo', group: 'Edit', keys: ['Ctrl+Z'], repeat: true, run: doc.undo },
    { id: 'edit.redo', title: 'Redo', group: 'Edit', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], repeat: true, run: doc.redo },
    { id: 'edit.copy', title: 'Copy', group: 'Edit', keys: ['Ctrl+C'], enabled: hasSel, run: () => void copySelection(doc, sel.items) },
    { id: 'edit.cut', title: 'Cut', group: 'Edit', keys: ['Ctrl+X'], enabled: hasSel, run: () => void cutSelection(doc, sel.items) },
    {
      id: 'edit.paste',
      title: 'Paste at cursor',
      group: 'Edit',
      keys: ['Ctrl+V'],
      run: () => {
        const pasted = paste(doc, view.cursor)
        if (pasted.length) (toSelect(), sel.set(pasted))
      },
    },
    {
      id: 'edit.pasteInPlace',
      title: 'Paste in place',
      group: 'Edit',
      keys: ['Ctrl+Shift+V'],
      run: () => {
        const pasted = pasteInPlace(doc)
        if (pasted.length) (toSelect(), sel.set(pasted))
      },
    },
    { id: 'edit.duplicate', title: 'Duplicate selection', group: 'Edit', keys: ['Ctrl+D'], enabled: hasSel, run: () => sel.set(duplicateSelection(doc, sel.items)) },
    { id: 'edit.selectAll', title: 'Select all', group: 'Edit', keys: ['Ctrl+A'], run: () => (toSelect(), sel.set(selectAllRefs(doc))) },
    { id: 'edit.delete', title: 'Delete selection', group: 'Edit', keys: ['Delete', 'Backspace'], enabled: hasSel, run: () => deleteSelection(doc, sel.items) },
    { id: 'edit.deselect', title: 'Clear selection', group: 'Edit', keys: ['Escape'], run: sel.clear },
    { id: 'edit.rotateL15', title: 'Rotate selection 15° counter-clockwise', group: 'Edit', keys: ['Alt+['], repeat: true, enabled: selecting, run: () => rotateSelection(doc, sel.items, 15) },
    { id: 'edit.rotateR15', title: 'Rotate selection 15° clockwise', group: 'Edit', keys: ['Alt+]'], repeat: true, enabled: selecting, run: () => rotateSelection(doc, sel.items, -15) },
    { id: 'edit.rotateL', title: 'Rotate selection 90° counter-clockwise', group: 'Edit', keys: ['Shift+['], enabled: hasSel, run: () => rotateSelection(doc, sel.items, 90) },
    { id: 'edit.rotateR', title: 'Rotate selection 90° clockwise', group: 'Edit', keys: ['Shift+]'], enabled: hasSel, run: () => rotateSelection(doc, sel.items, -90) },
    { id: 'edit.mirrorH', title: 'Mirror selection left ↔ right', group: 'Edit', keys: ['Shift+H'], enabled: hasSel, run: () => mirrorSelection(doc, sel.items, 'horizontal') },
    { id: 'edit.mirrorV', title: 'Mirror selection top ↔ bottom', group: 'Edit', keys: ['Shift+V'], enabled: hasSel, run: () => mirrorSelection(doc, sel.items, 'vertical') },
    {
      id: 'edit.rename',
      title: 'Rename the selected room',
      group: 'Edit',
      keys: ['F2'],
      enabled: () => sel.items.length === 1 && (sel.items[0].kind === 'rooms' || sel.items[0].kind === 'autoRoom'),
      run: () => (tools.roomEdit = { kind: sel.items[0].kind as 'rooms' | 'autoRoom', id: sel.items[0].id }),
    },
    ...nudges,

    // ---- view ----
    { id: 'view.fit', title: 'Zoom to fit', group: 'View', keys: ['Shift+1'], run: () => view.fitBounds(documentBounds(doc.snapshot())) },
    { id: 'view.selection', title: 'Zoom to selection', group: 'View', keys: ['Shift+2'], enabled: hasSel, run: () => view.fitBounds(selectionBounds(doc, sel.items)) },
    { id: 'view.100', title: 'Zoom to 1:100 (100%)', group: 'View', keys: ['Shift+0'], run: () => view.setZoomPercent(100) },
    { id: 'view.zoomIn', title: 'Zoom in', group: 'View', keys: ['='], repeat: true, run: () => view.zoomAt(viewCenter(), 1.25) },
    { id: 'view.zoomOut', title: 'Zoom out', group: 'View', keys: ['-'], repeat: true, run: () => view.zoomAt(viewCenter(), 1 / 1.25) },
    { id: 'view.grid', title: 'Toggle grid', group: 'View', keys: ["Ctrl+'"], run: () => (view.showGrid = !view.showGrid) },
    { id: 'view.snap', title: 'Toggle snapping', group: 'View', keys: ['F3'], run: () => (view.snapEnabled = !view.snapEnabled) },
    { id: 'view.tracking', title: 'Toggle tracking guides', group: 'View', run: () => (view.snapOptions.tracking = !view.snapOptions.tracking) },
    { id: 'view.panels', title: 'Hide or show side panels', group: 'View', keys: ['\\'], run: () => (view.panelsHidden = !view.panelsHidden) },
    { id: 'view.theme', title: 'Toggle light/dark theme', group: 'View', run: view.toggleTheme },
    {
      id: 'doc.autodim',
      title: 'Toggle automatic dimensions',
      group: 'View',
      keys: ['Shift+D'],
      run: () => doc.transact('Toggle auto dimensions', (tx) => tx.setMeta('settings', { ...doc.settings, autoDimensions: !doc.settings.autoDimensions })),
    },

    // ---- document ----
    { id: 'units.mm', title: 'Units: millimetres', group: 'Document', run: setUnits('mm') },
    { id: 'units.cm', title: 'Units: centimetres', group: 'Document', run: setUnits('cm') },
    { id: 'units.m', title: 'Units: metres', group: 'Document', run: setUnits('m') },
    { id: 'underlay.import', title: 'Underlay: import image…', group: 'Document', run: pickUnderlayFile },
    { id: 'underlay.calibrate', title: 'Underlay: calibrate scale (two points + length)', group: 'Document', run: () => engine.setTool('underlay-calibrate'), enabled: () => !!doc.underlay },
    { id: 'underlay.move', title: 'Underlay: move', group: 'Document', run: () => engine.setTool('underlay-move'), enabled: () => !!doc.underlay },
    { id: 'underlay.toggle', title: 'Underlay: show / hide', group: 'Document', run: () => patchUnderlay('Toggle underlay', { visible: !doc.underlay?.visible }), enabled: () => !!doc.underlay },
    { id: 'underlay.remove', title: 'Underlay: remove', group: 'Document', run: removeUnderlay, enabled: () => !!doc.underlay },

    // ---- file and app ----
    { id: 'file.new', title: 'New project', group: 'File', run: () => void persist.newProject() },
    { id: 'file.open', title: 'Open project file…', group: 'File', keys: ['Ctrl+O'], global: true, run: pickProjectFile },
    { id: 'file.save', title: 'Save project file (.fplan)', group: 'File', keys: ['Ctrl+S'], global: true, run: persist.exportFile },
    { id: 'file.export', title: 'Export…', group: 'File', keys: ['Ctrl+E'], global: true, run: runExport('png') },
    { id: 'file.print', title: 'Print / PDF…', group: 'File', keys: ['Ctrl+P'], global: true, run: runExport('pdf') },
    { id: 'app.palette', title: 'Command palette', group: 'App', keys: ['Ctrl+K'], global: true, hidden: true, run: () => (tools.paletteOpen = !tools.paletteOpen) },
    { id: 'app.shortcuts', title: 'Shortcut list', group: 'App', keys: ['Shift+/'], run: () => (tools.paletteOpen = true) },
    ...exportActions.map<Command>((a) => ({ id: 'export.' + a.id, title: a.title, group: 'Export', run: () => void a.run() })),
  ]
  cache = { doc, list }
  return list
}

/** Current chords of a command: the user's override, else its defaults (canonical form). */
export function commandKeys(cmd: Pick<Command, 'id' | 'keys'>): string[] {
  return keyOverrides[cmd.id] ?? (cmd.keys ?? []).map(normalizeChord)
}

/** Readable first key of a command for tooltips and menus ('' when unbound). */
export function keyLabel(commandId: string): string {
  const cmd = useCommands().find((c) => c.id === commandId)
  const k = cmd ? commandKeys(cmd)[0] : undefined
  return k ? formatChord(k) : ''
}

/** Enabled command bound to a chord, if any (the first match wins). */
export function commandForChord(chord: string): Command | undefined {
  for (const c of useCommands()) if (commandKeys(c).includes(chord) && c.enabled?.() !== false) return c
  return undefined
}

/** Commands sharing a chord with another command (for the settings page, HK-2). */
export function keyConflicts(): Map<string, string[]> {
  const byChord = new Map<string, string[]>()
  for (const c of useCommands()) for (const k of commandKeys(c)) byChord.set(k, [...(byChord.get(k) ?? []), c.id])
  return new Map([...byChord].filter(([, ids]) => ids.length > 1))
}

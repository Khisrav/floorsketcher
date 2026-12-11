import { useDocumentStore } from './stores/document'
import { useViewStore } from './stores/view'
import { useSelectionStore } from './stores/selection'
import { useToolStore } from './stores/tool'
import { useToolEngine } from './tools/engine'
import { TOOLS } from './tools/registry'
import { useProjectPersistence, documentBounds } from './persistence/project'
import { deleteSelection, duplicateSelection, mirrorSelection, rotateSelection, selectAllRefs } from './model/edit'
import { copySelection, paste } from './model/clipboard'
import type { Units } from './model/types'
import { patchUnderlay, pickUnderlayFile, removeUnderlay } from './composables/underlay'

export interface Command {
  id: string
  title: string
  group: string
  shortcut?: string
  run(): void
  enabled?(): boolean
}

/** Export actions are registered by the export module (keeps this file dependency-light). */
export const exportActions: { id: string; title: string; run(): void | Promise<void> }[] = []

let fileInput: HTMLInputElement | null = null
export function pickProjectFile() {
  const persist = useProjectPersistence()
  if (!fileInput) {
    fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.accept = '.json,application/json'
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

export function useCommands(): Command[] {
  const doc = useDocumentStore()
  const view = useViewStore()
  const sel = useSelectionStore()
  const tools = useToolStore()
  const engine = useToolEngine()
  const persist = useProjectPersistence()

  const setUnits = (u: Units) => () => doc.transact('Change units', (tx) => tx.setMeta('settings', { ...doc.settings, units: u }))

  return [
    ...TOOLS.filter((t) => !t.hidden).map<Command>((t) => ({
      id: 'tool.' + t.id,
      title: `Tool: ${t.label}`,
      group: 'Tools',
      shortcut: t.shortcut?.toUpperCase(),
      run: () => engine.setTool(t.id),
    })),
    { id: 'tool.library', title: 'Furniture library…', group: 'Tools', shortcut: 'F', run: () => (tools.libraryOpen = true) },
    { id: 'edit.undo', title: 'Undo', group: 'Edit', shortcut: 'Ctrl+Z', run: doc.undo },
    { id: 'edit.redo', title: 'Redo', group: 'Edit', shortcut: 'Ctrl+Shift+Z', run: doc.redo },
    { id: 'edit.delete', title: 'Delete selection', group: 'Edit', shortcut: 'Del', run: () => deleteSelection(doc, sel.items) },
    { id: 'edit.deselect', title: 'Clear selection', group: 'Edit', shortcut: 'Esc', run: sel.clear },
    { id: 'edit.selectAll', title: 'Select all', group: 'Edit', shortcut: 'Ctrl+A', run: () => sel.set(selectAllRefs(doc)) },
    { id: 'edit.copy', title: 'Copy', group: 'Edit', shortcut: 'Ctrl+C', run: () => void copySelection(doc, sel.items) },
    { id: 'edit.paste', title: 'Paste', group: 'Edit', shortcut: 'Ctrl+V', run: () => sel.set(paste(doc)) },
    { id: 'edit.duplicate', title: 'Duplicate selection', group: 'Edit', shortcut: 'Ctrl+D', run: () => sel.set(duplicateSelection(doc, sel.items)) },
    { id: 'edit.rotateL', title: 'Rotate selection 90° counter-clockwise', group: 'Edit', shortcut: 'Shift+[', run: () => rotateSelection(doc, sel.items, 90) },
    { id: 'edit.rotateR', title: 'Rotate selection 90° clockwise', group: 'Edit', shortcut: 'Shift+]', run: () => rotateSelection(doc, sel.items, -90) },
    { id: 'edit.mirrorH', title: 'Mirror selection left ↔ right', group: 'Edit', shortcut: 'Shift+H', run: () => mirrorSelection(doc, sel.items, 'horizontal') },
    { id: 'edit.mirrorV', title: 'Mirror selection top ↔ bottom', group: 'Edit', shortcut: 'Shift+V', run: () => mirrorSelection(doc, sel.items, 'vertical') },
    {
      id: 'view.fit',
      title: 'Zoom to fit',
      group: 'View',
      shortcut: 'Shift+1',
      run: () => view.fitBounds(documentBounds(doc.snapshot())),
    },
    { id: 'view.100', title: 'Zoom to 1:100 (100%)', group: 'View', shortcut: 'Shift+0', run: () => view.setZoomPercent(100) },
    { id: 'view.grid', title: 'Toggle grid', group: 'View', shortcut: "Ctrl+'", run: () => (view.showGrid = !view.showGrid) },
    { id: 'view.snap', title: 'Toggle snapping', group: 'View', shortcut: 'F3', run: () => (view.snapEnabled = !view.snapEnabled) },
    {
      id: 'view.tracking',
      title: 'Toggle tracking guides',
      group: 'View',
      run: () => (view.snapOptions.tracking = !view.snapOptions.tracking),
    },
    { id: 'view.theme', title: 'Toggle light/dark theme', group: 'View', run: view.toggleTheme },
    {
      id: 'doc.autodim',
      title: 'Toggle automatic overall dimensions',
      group: 'Document',
      run: () => doc.transact('Toggle auto dimensions', (tx) => tx.setMeta('settings', { ...doc.settings, autoDimensions: !doc.settings.autoDimensions })),
    },
    { id: 'units.mm', title: 'Units: millimetres', group: 'Document', run: setUnits('mm') },
    { id: 'units.cm', title: 'Units: centimetres', group: 'Document', run: setUnits('cm') },
    { id: 'units.m', title: 'Units: metres', group: 'Document', run: setUnits('m') },
    { id: 'underlay.import', title: 'Underlay: import image…', group: 'Document', run: pickUnderlayFile },
    { id: 'underlay.calibrate', title: 'Underlay: calibrate scale (two points + length)', group: 'Document', run: () => engine.setTool('underlay-calibrate'), enabled: () => !!doc.underlay },
    { id: 'underlay.move', title: 'Underlay: move', group: 'Document', run: () => engine.setTool('underlay-move'), enabled: () => !!doc.underlay },
    {
      id: 'underlay.toggle',
      title: 'Underlay: show / hide',
      group: 'Document',
      run: () => patchUnderlay('Toggle underlay', { visible: !doc.underlay?.visible }),
      enabled: () => !!doc.underlay,
    },
    { id: 'underlay.remove', title: 'Underlay: remove', group: 'Document', run: removeUnderlay, enabled: () => !!doc.underlay },
    { id: 'file.new', title: 'New project', group: 'File', run: () => void persist.newProject() },
    { id: 'file.open', title: 'Open project file (.json)…', group: 'File', shortcut: 'Ctrl+O', run: pickProjectFile },
    { id: 'file.save', title: 'Save project file (.json)', group: 'File', shortcut: 'Ctrl+S', run: persist.exportFile },
    ...exportActions.map<Command>((a) => ({ id: 'export.' + a.id, title: a.title, group: 'Export', run: () => void a.run() })),
    {
      id: 'palette.close',
      title: 'Close palette',
      group: 'Hidden',
      run: () => (tools.paletteOpen = false),
      enabled: () => false,
    },
  ]
}

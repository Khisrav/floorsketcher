import { reactive } from 'vue'

export type ExportFormat = 'png' | 'svg' | 'pdf' | 'dxf'

/** Shared state of the export dialog (opened by the export actions, rendered by ExportDialog.vue). */
export const exportDialog = reactive<{ open: boolean; format: ExportFormat }>({ open: false, format: 'png' })

export function openExport(format: ExportFormat) {
  exportDialog.format = format
  exportDialog.open = true
}

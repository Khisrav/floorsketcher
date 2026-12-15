// Project-level underlay actions shared by the Document panel, the context menu and the palette.
import { useDocumentStore } from '../stores/document'
import { useViewStore } from '../stores/view'
import { useToolEngine } from '../tools/engine'
import { documentBounds } from '../persistence/project'
import { placeUnderlay, readUnderlayImage, underlayCorners } from '../model/underlay'
import { polygonBounds } from '../geometry/polygon'
import type { Underlay } from '../model/types'

/** Load an image as the underlay (replacing any), fitted over the drawing or the view, then start calibration. */
export async function importUnderlayFile(file: File) {
  const doc = useDocumentStore()
  const view = useViewStore()
  const img = await readUnderlayImage(file)
  const assetId = doc.addAsset(img.src)
  const prev = doc.underlay
  let u: Underlay
  if (prev) {
    // replacing: keep the placement and the real-world width of the old image
    u = { ...prev, assetId, pxWidth: img.width, pxHeight: img.height, scale: (prev.pxWidth * prev.scale) / img.width }
  } else {
    const b = documentBounds(doc.snapshot())
    const center = b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : view.toWorld({ x: view.size.width / 2, y: view.size.height / 2 })
    const width = b ? Math.max(3000, b.maxX - b.minX) : view.px(view.size.width) * 0.8
    u = placeUnderlay(assetId, img.width, img.height, center, width)
  }
  doc.transact(prev ? 'Replace underlay' : 'Import underlay', (tx) => tx.setMeta('underlay', u))
  if (!documentBounds(doc.snapshot())) view.fitBounds(polygonBounds(underlayCorners(u)))
  useToolEngine().setTool('underlay-calibrate')
}

let input: HTMLInputElement | null = null
export function pickUnderlayFile() {
  if (!input) {
    input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*,application/pdf,.pdf'
    input.onchange = async () => {
      const f = input!.files?.[0]
      input!.value = ''
      if (!f) return
      try {
        await importUnderlayFile(f)
      } catch (e) {
        alert(`Could not load the image: ${(e as Error).message}`)
      }
    }
  }
  input.click()
}

export function patchUnderlay(label: string, p: Partial<Underlay>) {
  const doc = useDocumentStore()
  const u = doc.underlay
  if (u) doc.transact(label, (tx) => tx.setMeta('underlay', { ...u, ...p }))
}

export function removeUnderlay() {
  const doc = useDocumentStore()
  if (doc.underlay) doc.transact('Remove underlay', (tx) => tx.setMeta('underlay', null))
}

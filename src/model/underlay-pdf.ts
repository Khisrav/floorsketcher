// PDF underlays (spec CV-7): render one page of a PDF to an image. pdf.js is loaded only when a PDF
// is opened, so it does not weigh on the first load; its worker ships with the build (no network).
import { UNDERLAY_MAX_PX } from './underlay'

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

/**
 * Render page `pageNumber` (1-based; asks which page when the PDF has several and none is given)
 * at up to UNDERLAY_MAX_PX on its long side, as a JPEG data URL.
 */
export async function readPdfPage(file: File, pageNumber?: number, ask: (pages: number) => number | null = askPage): Promise<{ src: string; width: number; height: number }> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  try {
    let n = pageNumber ?? 1
    if (pageNumber === undefined && pdf.numPages > 1) {
      const chosen = ask(pdf.numPages)
      if (chosen === null) throw new Error('No page chosen')
      n = chosen
    }
    n = Math.min(Math.max(1, Math.round(n)), pdf.numPages)
    const page = await pdf.getPage(n)
    const base = page.getViewport({ scale: 1 })
    const scale = UNDERLAY_MAX_PX / Math.max(base.width, base.height)
    const vp = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(vp.width))
    canvas.height = Math.max(1, Math.round(vp.height))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise
    return { src: canvas.toDataURL('image/jpeg', 0.88), width: canvas.width, height: canvas.height }
  } finally {
    void pdf.destroy()
  }
}

function askPage(pages: number): number | null {
  const v = prompt(`This PDF has ${pages} pages. Which page should be the underlay?`, '1')
  if (v === null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : 1
}

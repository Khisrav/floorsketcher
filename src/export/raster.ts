// Browser-only helpers: PNG rasterisation, SVG download, print (PDF).
import { downloadBlob, safeName } from '../persistence/project'
import type { PlanSvgResult } from './plan-svg'

const MAX_EDGE = 16000

export const svgBlob = (svg: string) => new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })

export function downloadSvg(res: PlanSvgResult, name: string) {
  downloadBlob(svgBlob(res.svg), safeName(name) + '.svg')
}

export async function svgToPngBlob(res: PlanSvgResult, dpi: number): Promise<Blob> {
  let k = dpi / 25.4
  k = Math.min(k, MAX_EDGE / Math.max(res.width, res.height))
  const w = Math.max(1, Math.round(res.width * k))
  const h = Math.max(1, Math.round(res.height * k))
  const url = URL.createObjectURL(svgBlob(res.svg))
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((ok, err) => {
      img.onload = () => ok()
      img.onerror = () => err(new Error('Could not rasterise the plan'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return await new Promise<Blob>((ok, err) => canvas.toBlob((b) => (b ? ok(b) : err(new Error('PNG encoding failed'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function downloadPng(res: PlanSvgResult, name: string, dpi: number) {
  downloadBlob(await svgToPngBlob(res, dpi), safeName(name) + '.png')
}

/** CSS `size` value for @page: named A4/A3 + orientation, or explicit mm for custom ("fit") paper. */
export function pageSizeCss(res: PlanSvgResult): string {
  if (res.paper === 'fit') return `${res.width}mm ${res.height}mm`
  return `${res.paper} ${res.landscape ? 'landscape' : 'portrait'}`
}

export function printHtml(res: PlanSvgResult, title: string): string {
  const esc = title.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc}</title><style>` +
    `@page{size:${pageSizeCss(res)};margin:0}html,body{margin:0;padding:0;background:#fff}` +
    `svg{display:block;width:${res.width}mm;height:${res.height}mm}</style></head><body>${res.svg}</body></html>`
  )
}

/** Print through a hidden iframe (the browser's print dialog offers "Save as PDF"). */
export function printPlan(res: PlanSvgResult, title: string) {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  let done = false
  const cleanup = () => {
    if (done) return
    done = true
    iframe.remove()
  }
  iframe.onload = () => {
    const win = iframe.contentWindow
    if (!win) return cleanup()
    win.addEventListener('afterprint', cleanup)
    setTimeout(cleanup, 120_000)
    win.focus()
    win.print()
  }
  iframe.srcdoc = printHtml(res, title)
  document.body.appendChild(iframe)
}

export function downloadDxf(dxf: string, name: string) {
  downloadBlob(new Blob([dxf], { type: 'application/dxf' }), safeName(name) + '.dxf')
}

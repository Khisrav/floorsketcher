// Underlay: a scanned plan image under the drawing, to trace over. Pure geometry helpers plus the
// image loader (browser only). Placement: image pixel p maps to world (x, y) + R(rotation) · p · scale.
import type { Underlay, Vec2 } from './types'
import { dist } from '../geometry/vec'
import { isPdf, readPdfPage } from './underlay-pdf'

/** Longest side (px) kept when importing; bigger scans are downsampled to keep projects light. */
export const UNDERLAY_MAX_PX = 4096
/** Files above this size are re-encoded as JPEG even when small enough in pixels. */
const REENCODE_BYTES = 2_500_000

/** SVG transform placing the image (drawn at 0,0 with its pixel size) in world space. */
export function underlayTransform(u: Underlay): string {
  return `translate(${u.x} ${u.y}) rotate(${u.rotation}) scale(${u.scale})`
}

export function underlayToWorld(u: Underlay, p: Vec2): Vec2 {
  const a = (u.rotation * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: u.x + (p.x * c - p.y * s) * u.scale, y: u.y + (p.x * s + p.y * c) * u.scale }
}

/** World-space corners of the image (top-left, top-right, bottom-right, bottom-left). */
export function underlayCorners(u: Underlay): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: u.pxWidth, y: 0 },
    { x: u.pxWidth, y: u.pxHeight },
    { x: 0, y: u.pxHeight },
  ].map((p) => underlayToWorld(u, p))
}

/**
 * Scale the underlay about world point `a` so that the distance a–b (two points picked on the image)
 * becomes `realLength` mm. Returns the underlay unchanged for degenerate input.
 */
export function calibrateUnderlay(u: Underlay, a: Vec2, b: Vec2, realLength: number): Underlay {
  const measured = dist(a, b)
  if (!(measured > 1e-6) || !(realLength > 0)) return u
  const k = realLength / measured
  return { ...u, scale: u.scale * k, x: a.x + (u.x - a.x) * k, y: a.y + (u.y - a.y) * k }
}

/** Underlay for an image of the given pixel size, centred on `center` and `widthMm` wide. */
export function placeUnderlay(assetId: string, pxWidth: number, pxHeight: number, center: Vec2, widthMm: number): Underlay {
  const scale = widthMm / Math.max(1, pxWidth)
  return {
    assetId,
    pxWidth,
    pxHeight,
    scale,
    x: center.x - (pxWidth * scale) / 2,
    y: center.y - (pxHeight * scale) / 2,
    rotation: 0,
    opacity: 0.5,
    visible: true,
  }
}

/** Read an image file as a data URL, downsampling very large scans. */
export async function readUnderlayImage(file: File): Promise<{ src: string; width: number; height: number }> {
  if (isPdf(file)) return readPdfPage(file)
  if (!file.type.startsWith('image/')) throw new Error('Choose an image (PNG, JPEG, WebP) or a PDF file.')
  const original = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error ?? new Error('Could not read the file'))
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error('Could not decode the image'))
    i.src = original
  })
  const w = img.naturalWidth
  const h = img.naturalHeight
  const k = Math.min(1, UNDERLAY_MAX_PX / Math.max(w, h))
  if (k === 1 && file.size <= REENCODE_BYTES) return { src: original, width: w, height: h }
  const cw = Math.max(1, Math.round(w * k))
  const ch = Math.max(1, Math.round(h * k))
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff' // JPEG has no alpha
  g.fillRect(0, 0, cw, ch)
  g.drawImage(img, 0, 0, cw, ch)
  return { src: canvas.toDataURL('image/jpeg', 0.88), width: cw, height: ch }
}

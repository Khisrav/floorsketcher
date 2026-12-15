// `.fplan` project file (spec 16.2): a zip with `project.json` and the images in `assets/`.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { Project } from '../model/project'
import { parseProjectJson, ProjectFileError } from './schema'

export const FPLAN_EXT = '.fplan'
export const FPLAN_MIME = 'application/x-floor-plan+zip'

const EXT_OF: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }
const MIME_OF: Record<string, string> = Object.fromEntries(Object.entries(EXT_OF).map(([m, e]) => [e, m]))

function dataUrlToBytes(url: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(url)
  if (!m) return null
  const [, mime, b64, body] = m
  if (b64) {
    const bin = atob(body)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return { mime, bytes }
  }
  return { mime, bytes: strToU8(decodeURIComponent(body)) }
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return `data:${mime};base64,${btoa(bin)}`
}

/** Zip a project. Images are stored as files, so `project.json` stays small and readable. */
export function packFplan(p: Project): Uint8Array {
  const files: Zippable = {}
  const assetFiles: Record<string, string> = {}
  for (const [id, url] of Object.entries(p.assets)) {
    const d = dataUrlToBytes(url)
    if (!d) continue
    const name = `assets/${id}.${EXT_OF[d.mime] ?? 'bin'}`
    files[name] = [d.bytes, { level: 0 }] // images are already compressed
    assetFiles[id] = name
  }
  const json = { ...p, assets: {}, assetFiles }
  files['project.json'] = strToU8(JSON.stringify(json, null, 1))
  return zipSync(files, { level: 6 })
}

/** Read a `.fplan` zip into a validated project. */
export function unpackFplan(bytes: Uint8Array): Project {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new ProjectFileError('The file is not a valid .fplan archive')
  }
  const main = files['project.json']
  if (!main) throw new ProjectFileError('The archive has no project.json')
  let json: Record<string, unknown>
  try {
    json = JSON.parse(strFromU8(main))
  } catch {
    throw new ProjectFileError('project.json is not valid JSON')
  }
  const assets: Record<string, string> = {}
  const assetFiles = (json.assetFiles ?? {}) as Record<string, string>
  for (const [id, name] of Object.entries(assetFiles)) {
    const data = files[name]
    if (!data) continue
    const ext = name.split('.').pop() ?? ''
    assets[id] = bytesToDataUrl(data, MIME_OF[ext] ?? 'application/octet-stream')
  }
  delete json.assetFiles
  return parseProjectJson({ ...json, assets })
}

/** True when the bytes start like a zip archive. */
export const isZip = (b: Uint8Array) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04

/** Read any supported project file: `.fplan`, or a FloorSketch / project `.json`. */
export async function readProjectFile(file: File): Promise<Project> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (isZip(bytes)) return unpackFplan(bytes)
  let json: unknown
  try {
    json = JSON.parse(strFromU8(bytes))
  } catch {
    throw new ProjectFileError('Not a project file (.fplan or .json expected)')
  }
  return parseProjectJson(json)
}

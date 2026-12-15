// Key chords for the command registry (spec 15.1). Chords are matched by physical key
// (`KeyboardEvent.code`), so shortcuts work the same with a Russian keyboard layout.
// A chord is written as modifiers plus a code: "Ctrl+Shift+KeyZ". `Ctrl` means Cmd on macOS.
import { reactive } from 'vue'

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const NAME_TO_CODE: Record<string, string> = {
  '[': 'BracketLeft',
  ']': 'BracketRight',
  "'": 'Quote',
  '=': 'Equal',
  '+': 'Equal',
  '-': 'Minus',
  '\\': 'Backslash',
  '/': 'Slash',
  ',': 'Comma',
  '.': 'Period',
  ';': 'Semicolon',
  '`': 'Backquote',
  Del: 'Delete',
  Esc: 'Escape',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  PgUp: 'PageUp',
  PgDn: 'PageDown',
}

const CODE_TO_LABEL: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Quote: "'",
  Equal: '=',
  Minus: '-',
  Backslash: '\\',
  Slash: '/',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Backquote: '`',
  Delete: 'Del',
  Escape: 'Esc',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Backspace: 'Backspace',
}

const MODS = ['Ctrl', 'Alt', 'Shift'] as const

/** "Ctrl+Z", "Shift+[", "F3", "Ctrl+Shift+KeyZ" → canonical "Ctrl+Shift+KeyZ". */
export function normalizeChord(s: string): string {
  const parts = s.split('+')
  // a literal "+" key written as "Ctrl++"
  if (s.endsWith('++')) parts.splice(parts.length - 2, 2, '+')
  const key = parts.pop() ?? ''
  const mods = new Set(parts.map((p) => (p === 'Cmd' || p === 'Meta' ? 'Ctrl' : p)))
  let code = NAME_TO_CODE[key] ?? key
  if (/^[a-zA-Z]$/.test(code)) code = 'Key' + code.toUpperCase()
  else if (/^\d$/.test(code)) code = 'Digit' + code
  return [...MODS.filter((m) => mods.has(m)), code].join('+')
}

/** The chord of a key event. */
export function chordFromEvent(e: KeyboardEvent): string {
  const mods: string[] = []
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  return [...mods, e.code].join('+')
}

/** Readable label of a canonical chord: "Ctrl+Shift+Z", "⌘⇧Z" on macOS. */
export function formatChord(chord: string): string {
  const parts = chord.split('+')
  const code = parts.pop() ?? ''
  let key = CODE_TO_LABEL[code] ?? code
  if (code.startsWith('Key')) key = code.slice(3)
  else if (code.startsWith('Digit')) key = code.slice(5)
  else if (code.startsWith('Numpad')) key = 'Num' + code.slice(6)
  if (isMac) return parts.map((m) => (m === 'Ctrl' ? '⌘' : m === 'Alt' ? '⌥' : '⇧')).join('') + key
  return [...parts, key].join('+')
}

// ---- user overrides (rebinding UI comes with the settings page) ----
const STORAGE_KEY = 'floorsketch:keymap'

function loadOverrides(): Record<string, string[]> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    const v = raw ? JSON.parse(raw) : {}
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

/** Command id → chords chosen by the user (replacing the defaults). */
export const keyOverrides = reactive<Record<string, string[]>>(loadOverrides())

function saveOverrides() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keyOverrides))
  } catch {
    /* storage unavailable: keep the bindings for this session */
  }
}

export function setKeys(commandId: string, chords: string[]) {
  keyOverrides[commandId] = chords.map(normalizeChord)
  saveOverrides()
}

export function resetKeys(commandId?: string) {
  for (const k of Object.keys(keyOverrides)) if (!commandId || k === commandId) delete keyOverrides[k]
  saveOverrides()
}

export function exportKeymap(): string {
  return JSON.stringify(keyOverrides, null, 1)
}

export function importKeymap(json: string) {
  const v = JSON.parse(json)
  if (!v || typeof v !== 'object') throw new Error('Not a keymap file')
  resetKeys()
  for (const [id, chords] of Object.entries(v)) if (Array.isArray(chords)) keyOverrides[id] = chords.map(String).map(normalizeChord)
  saveOverrides()
}

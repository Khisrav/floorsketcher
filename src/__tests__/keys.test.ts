import { describe, expect, it } from 'vitest'
import { chordFromEvent, formatChord, normalizeChord } from '../keys'

describe('key chords', () => {
  it('normalises written chords to physical key codes', () => {
    expect(normalizeChord('Ctrl+Z')).toBe('Ctrl+KeyZ')
    expect(normalizeChord('Shift+Ctrl+z')).toBe('Ctrl+Shift+KeyZ')
    expect(normalizeChord('Cmd+K')).toBe('Ctrl+KeyK')
    expect(normalizeChord('Shift+[')).toBe('Shift+BracketLeft')
    expect(normalizeChord("Ctrl+'")).toBe('Ctrl+Quote')
    expect(normalizeChord('Shift+1')).toBe('Shift+Digit1')
    expect(normalizeChord('Del')).toBe('Delete')
    expect(normalizeChord('F3')).toBe('F3')
    expect(normalizeChord('\\')).toBe('Backslash')
  })

  it('reads the physical key, so a Russian layout gives the same chord', () => {
    // "я" is on the Z key of a Russian keyboard
    const e = { key: 'я', code: 'KeyZ', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false } as KeyboardEvent
    expect(chordFromEvent(e)).toBe(normalizeChord('Ctrl+Z'))
    const w = { key: 'ц', code: 'KeyW', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false } as KeyboardEvent
    expect(chordFromEvent(w)).toBe(normalizeChord('W'))
  })

  it('formats chords for menus', () => {
    expect(formatChord('Ctrl+Shift+KeyZ')).toBe('Ctrl+Shift+Z')
    expect(formatChord('Shift+BracketLeft')).toBe('Shift+[')
    expect(formatChord('Delete')).toBe('Del')
  })
})

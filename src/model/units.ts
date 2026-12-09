import type { Units } from './types'

export const UNIT_FACTOR: Record<Units, number> = { mm: 1, cm: 10, m: 1000 }

/** Format a length given in mm for display in the chosen units. */
export function formatLength(mm: number, units: Units, withUnit = false): string {
  const v = mm / UNIT_FACTOR[units]
  const digits = units === 'mm' ? 0 : units === 'cm' ? 1 : 3
  let s = v.toFixed(digits)
  if (digits > 0) s = s.replace(/\.?0+$/, '')
  if (s === '-0') s = '0'
  return withUnit ? `${s} ${units}` : s
}

/** Area in mm² → "12.34 m²" */
export function formatArea(mm2: number): string {
  return `${(mm2 / 1e6).toFixed(2)} m²`
}

/**
 * Parse a user-typed length into mm. Bare numbers use the document units.
 * Accepts suffixes mm/cm/m and simple arithmetic like "2400+150".
 */
export function parseLength(input: string, units: Units): number | null {
  const s = input.trim().toLowerCase().replace(',', '.')
  if (!s) return null
  const m = s.match(/^(.*?)(mm|cm|m)?$/)
  if (!m) return null
  const expr = m[1].trim()
  const unit = (m[2] as Units | undefined) ?? units
  if (!/^[\d.+\-*/() ]+$/.test(expr)) return null
  let val: number
  try {
    val = evalArith(expr)
  } catch {
    return null
  }
  if (!Number.isFinite(val)) return null
  return val * UNIT_FACTOR[unit]
}

// Tiny recursive-descent evaluator (no eval) for + - * / and parentheses.
function evalArith(src: string): number {
  let i = 0
  const peek = () => src[i]
  const skip = () => {
    while (src[i] === ' ') i++
  }
  function num(): number {
    skip()
    if (peek() === '(') {
      i++
      const v = expr()
      skip()
      if (src[i++] !== ')') throw new Error('paren')
      return v
    }
    if (peek() === '-') {
      i++
      return -num()
    }
    const start = i
    while (i < src.length && /[\d.]/.test(src[i])) i++
    if (start === i) throw new Error('num')
    return parseFloat(src.slice(start, i))
  }
  function term(): number {
    let v = num()
    for (;;) {
      skip()
      const c = peek()
      if (c === '*') { i++; v *= num() } else if (c === '/') { i++; v /= num() } else return v
    }
  }
  function expr(): number {
    let v = term()
    for (;;) {
      skip()
      const c = peek()
      if (c === '+') { i++; v += term() } else if (c === '-') { i++; v -= term() } else return v
    }
  }
  const v = expr()
  skip()
  if (i !== src.length) throw new Error('trailing')
  return v
}

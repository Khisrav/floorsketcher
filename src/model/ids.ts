const ALPHA = '0123456789abcdefghijklmnopqrstuvwxyz'

/** Short random id (12 chars base36, ~62 bits). */
export function newId(prefix = ''): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  let s = prefix
  for (const b of bytes) s += ALPHA[b % 36]
  return s
}

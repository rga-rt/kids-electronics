import qrcode from 'qrcode-generator'

/** Dark modules of the QR for `text` (low error correction, so it stays small), or null when it does not fit. */
export function qrMatrix(text: string): boolean[][] | null {
  try {
    const q = qrcode(0, 'L')
    q.addData(text, 'Byte')
    q.make()
    const n = q.getModuleCount()
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)))
  } catch {
    return null
  }
}

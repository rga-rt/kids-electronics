/** The slice of `navigator` the check reads, so tests can hand in their own. */
export interface NavLike {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  standalone?: boolean
}

/**
 * True on an iPhone or iPad in the browser (Safari, and Chrome or Firefox on iOS, which all use WebKit), including
 * iPadOS in desktop mode. False once installed to the home screen, and on Android and desktops.
 */
export function isIosSafari(nav?: NavLike, standalone?: boolean): boolean {
  const n: NavLike | undefined = nav ?? (typeof navigator === 'undefined' ? undefined : (navigator as NavLike))
  if (!n) return false
  // An explicit answer (true or false) wins over what the browser reports.
  const installed = standalone ?? (n.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches))
  if (installed) return false
  const ua = n.userAgent ?? ''
  if (/iPhone|iPad|iPod/.test(ua)) return true
  return n.platform === 'MacIntel' && (n.maxTouchPoints ?? 0) > 1
}

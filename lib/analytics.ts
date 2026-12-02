// Visit counting with Google Analytics 4 (owner's decision; see README "Analytics").
//
// Locked down for a kids' app:
// - Consent Mode, set before GA is configured and never updated: analytics_storage is granted (GA's
//   first-party _ga cookie, so visits actually appear in reports); ad_storage, ad_user_data and
//   ad_personalization stay denied and Google signals is off — site analytics only, no ads or profiling.
//   (Owner's decision 2026-12-02: consent-denied pings never show in GA4 reports.)
// - Only page views are sent: the route path (no query string or hash) and a fixed title.
//   No names, ages, avatars, profile ids, progress, custom events or user ids — ever.
// - Nothing loads without a measurement id, in dev, or while offline. The app never depends on it.

export type Gtag = (...args: unknown[]) => void

export interface AnalyticsDeps {
  id: string | undefined
  dev: boolean
  online: () => boolean
  origin: string
  loadScript: (src: string) => void
  gtag: Gtag
  /** Wait this long for the route to settle before counting it, so redirect chains count once. 0 = immediately. */
  settleMs?: number
}

const MEASUREMENT_ID = /^G-[A-Z0-9]{4,16}$/

export function isValidMeasurementId(id: string | undefined): id is string {
  return typeof id === 'string' && MEASUREMENT_ID.test(id)
}

/** Strips query string and hash (so typed text can never reach GA) and any trailing slash (/mapa/ = /mapa). */
function cleanPath(fullPath: string): string {
  let path = fullPath.split(/[?#]/, 1)[0] || '/'
  if (!path.startsWith('/')) path = `/${path}`
  return path.length > 1 ? path.replace(/\/+$/, '') || '/' : path
}

export function createAnalytics(deps: AnalyticsDeps) {
  const enabled = isValidMeasurementId(deps.id) && !deps.dev
  let started = false
  let lastPath: string | null = null

  function start() {
    if (!enabled || started || !deps.online()) return
    started = true
    deps.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
    // The Google tag ignores send_page_view in `config` alone and still fires an automatic page_view on load;
    // a global `set` is what turns it off. The app sends its own page views (settled routes only).
    deps.gtag('set', { send_page_view: false })
    deps.gtag('js', new Date())
    deps.gtag('config', deps.id, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    })
    deps.loadScript(`https://www.googletagmanager.com/gtag/js?id=${deps.id}`)
  }

  let pending: ReturnType<typeof setTimeout> | null = null

  function send(path: string) {
    if (path === lastPath) return
    lastPath = path
    deps.gtag('event', 'page_view', {
      page_path: path,
      page_title: 'Chispa',
      page_location: `${deps.origin}${path}`,
    })
  }

  function pageView(fullPath: string) {
    if (!started) return
    const path = cleanPath(fullPath)
    const settleMs = deps.settleMs ?? 0
    if (settleMs <= 0) return send(path)
    if (pending) clearTimeout(pending)
    pending = setTimeout(() => { pending = null; send(path) }, settleMs)
  }

  return {
    get enabled() { return enabled && started },
    start,
    pageView,
  }
}

import { describe, it, expect, vi } from 'vitest'
import { createAnalytics, isValidMeasurementId } from '../../lib/analytics'

function setup(over: Partial<Parameters<typeof createAnalytics>[0]> = {}) {
  const calls: unknown[][] = []
  const loadScript = vi.fn()
  const a = createAnalytics({
    id: 'G-ABC123XYZ',
    dev: false,
    online: () => true,
    origin: 'https://chispa.example',
    loadScript,
    gtag: (...args: unknown[]) => { calls.push(args) },
    ...over,
  })
  return { a, calls, loadScript }
}

describe('measurement id', () => {
  it('accepts GA4 ids only', () => {
    expect(isValidMeasurementId('G-ABC123XYZ')).toBe(true)
    expect(isValidMeasurementId('')).toBe(false)
    expect(isValidMeasurementId(undefined)).toBe(false)
    expect(isValidMeasurementId('UA-1234-1')).toBe(false)
    expect(isValidMeasurementId('G-abc"><script>')).toBe(false)
  })
})

describe('createAnalytics', () => {
  it('is a no-op without an id, in dev, or offline', () => {
    for (const over of [{ id: '' }, { dev: true }, { online: () => false }]) {
      const { a, calls, loadScript } = setup(over)
      a.start()
      a.pageView('/mapa')
      expect(a.enabled).toBe(false)
      expect(loadScript).not.toHaveBeenCalled()
      expect(calls).toEqual([])
    }
  })

  it('grants only analytics storage before config; every ad signal stays denied', () => {
    const { a, calls, loadScript } = setup()
    a.start()
    expect(loadScript).toHaveBeenCalledWith('https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ')
    const consent = calls.findIndex(c => c[0] === 'consent')
    const config = calls.findIndex(c => c[0] === 'config')
    expect(consent).toBeGreaterThanOrEqual(0)
    expect(consent).toBeLessThan(config)
    expect(calls[consent]).toEqual(['consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    }])
    expect(calls[config]![2]).toMatchObject({ send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  })

  it('turns off GA\'s automatic page_view globally (set) before config, so each screen is counted once', () => {
    const { a, calls } = setup()
    a.start()
    const set = calls.findIndex(c => c[0] === 'set' && (c[1] as { send_page_view?: boolean })?.send_page_view === false)
    const config = calls.findIndex(c => c[0] === 'config')
    expect(set).toBeGreaterThanOrEqual(0)
    expect(set).toBeLessThan(config)
  })

  it('never changes consent later', () => {
    const { a, calls } = setup()
    a.start()
    a.pageView('/mapa')
    expect(calls.some(c => c[0] === 'consent' && c[1] === 'update')).toBe(false)
  })

  it('sends one page_view per route with only the path and a fixed title', () => {
    const { a, calls } = setup()
    a.start()
    a.pageView('/proyecto/w1-p2?x=Sofi#y')
    const views = calls.filter(c => c[0] === 'event' && c[1] === 'page_view')
    expect(views).toEqual([['event', 'page_view', {
      page_path: '/proyecto/w1-p2',
      page_title: 'Chispa',
      page_location: 'https://chispa.example/proyecto/w1-p2',
    }]])
    // No query string or hash (could carry typed text) ever reaches GA.
    expect(JSON.stringify(views)).not.toContain('Sofi')
  })

  it('does not repeat a page_view for the same path', () => {
    const { a, calls } = setup()
    a.start()
    a.pageView('/mapa')
    a.pageView('/mapa')
    a.pageView('/')
    expect(calls.filter(c => c[1] === 'page_view').length).toBe(2)
  })

  it('drops a trailing slash so /mapa/ and /mapa count as one screen', () => {
    const { a, calls } = setup()
    a.start()
    a.pageView('/mapa/')
    a.pageView('/mapa')
    const views = calls.filter(c => c[1] === 'page_view')
    expect(views.length).toBe(1)
    expect(views[0]![2]).toMatchObject({ page_path: '/mapa', page_location: 'https://chispa.example/mapa' })
  })

  it('counts only the screen a redirect chain settles on', () => {
    vi.useFakeTimers()
    try {
      const { a, calls } = setup({ settleMs: 1000 })
      a.start()
      a.pageView('/mapa')
      vi.advanceTimersByTime(300)
      a.pageView('/')
      vi.advanceTimersByTime(300)
      a.pageView('/bienvenida')
      vi.advanceTimersByTime(999)
      expect(calls.filter(c => c[1] === 'page_view')).toEqual([])
      vi.advanceTimersByTime(1)
      const views = calls.filter(c => c[1] === 'page_view')
      expect(views.length).toBe(1)
      expect(views[0]![2]).toMatchObject({ page_path: '/bienvenida' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('starts only once', () => {
    const { a, loadScript } = setup()
    a.start()
    a.start()
    expect(loadScript).toHaveBeenCalledTimes(1)
  })
})

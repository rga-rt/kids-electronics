import { describe, it, expect } from 'vitest'
import { isIosSafari } from '../../lib/ios'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const CRIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1'
const FXIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15'
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

describe('isIosSafari', () => {
  it.each([
    ['iPhone Safari', { userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5 }, true],
    ['Chrome on iOS', { userAgent: CRIOS, platform: 'iPhone', maxTouchPoints: 5 }, true],
    ['Firefox on iOS', { userAgent: FXIOS, platform: 'iPhone', maxTouchPoints: 5 }, true],
    ['iPad Safari', { userAgent: IPHONE.replace('iPhone', 'iPad'), platform: 'iPad', maxTouchPoints: 5 }, true],
    ['iPad in desktop mode', { userAgent: IPAD_DESKTOP, platform: 'MacIntel', maxTouchPoints: 5 }, true],
    ['a real Mac', { userAgent: IPAD_DESKTOP, platform: 'MacIntel', maxTouchPoints: 0 }, false],
    ['Android', { userAgent: ANDROID, platform: 'Linux armv8l', maxTouchPoints: 5 }, false],
    ['desktop', { userAgent: DESKTOP, platform: 'Win32', maxTouchPoints: 0 }, false],
    ['iPhone on the home screen', { userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5, standalone: true }, false],
  ] as const)('%s', (_, nav, want) => {
    expect(isIosSafari(nav, undefined)).toBe(want)
  })
  it('an explicit standalone answer overrides navigator.standalone', () => {
    expect(isIosSafari({ userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5, standalone: true }, false)).toBe(true)
  })
  it('is false when the display mode says standalone', () => {
    expect(isIosSafari({ userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5 }, true)).toBe(false)
    expect(isIosSafari({ userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5 }, false)).toBe(true)
  })
})

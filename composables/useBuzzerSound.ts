import { inject, onScopeDispose, watch } from 'vue'
import { matchedRouteKey, onBeforeRouteLeave } from 'vue-router'
import { createToneBank } from '~/lib/tone'
import { sharedAudioContext } from '~/lib/sound'

/**
 * Keeps the buzzers' tones matching `levels` (buzzer id -> level) and the mute setting, for as long as the
 * kid can see the circuit: silent once the page is hidden (back when it shows again), the route is left or
 * the calling component unmounts.
 */
export function useBuzzerSound(levels: () => Record<string, number>, muted: () => boolean) {
  const tones = createToneBank(() => sharedAudioContext())
  function sync() {
    if (document.visibilityState === 'hidden') tones.stopAll()
    else tones.update(levels(), muted())
  }
  watch([levels, muted], sync, { immediate: true })
  document.addEventListener('visibilitychange', sync)
  // Silent as soon as a navigation away starts. (Outside a routed page there is no route to leave.)
  if (inject(matchedRouteKey, null)?.value) onBeforeRouteLeave(() => { tones.stopAll() })
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', sync)
    tones.stopAll()
  })
}

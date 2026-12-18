import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { DiscoveryId } from '~/content/discoveries'
import { createDiscoveryTracker } from '~/lib/discover'
import type { Reading } from '~/lib/meter'
import type { Netlist, SolveResult } from '~/engine/types'
import type { useWorkbenchStore } from '~/stores/workbench'
import type { useProfilesStore } from '~/stores/profiles'

export interface DiscoverySources {
  store: ReturnType<typeof useWorkbenchStore>
  profiles: ReturnType<typeof useProfilesStore>
  result: Ref<SolveResult | null>
  /** The netlist `result` answers (useSimulation's solvedNet). */
  solvedNet: () => Netlist | null
  launched: () => ReadonlySet<string>
  reading: () => Reading | null
  /** Simulated seconds of `result` (useSimulation's time). Without it the clock discovery is never earned. */
  time?: () => number
  /** Whether the frame of `result` flickered (useSimulation's flicker). */
  flicker?: () => boolean
  /** Whether the frame of `result` was a fast-forward jump (useSimulation's jumped). */
  jumped?: () => boolean
  /** Nothing runs while this is false (guided and challenge phases never award). */
  enabled: () => boolean
}

/**
 * Feeds the bench to the discovery tracker and keeps the queue of fresh finds for the toast.
 * The tracker opens when `enabled` turns true, when `loadDoc` runs and when the kid in play changes; its baseline
 * is the first fresh result after that. Results that do not answer the netlist on the bench are skipped.
 * `current` is the find on show; `dismiss` moves on to the next.
 */
export function useDiscoveries(src: DiscoverySources) {
  const { store, profiles } = src
  const tracker = createDiscoveryTracker()
  const queue = ref<DiscoveryId[]>([])
  let alive = true
  let opened = false
  let keyedNet: Netlist | null = null
  let keyedKey = ''

  function observe() {
    if (!alive || !opened || !src.enabled()) return
    const result = src.result.value, net = src.solvedNet()
    if (!result || !net) return
    // Frames arrive ~30 times a second with the same netlist object: stringify it once per object.
    if (net !== keyedNet) { keyedNet = net; keyedKey = JSON.stringify(net) }
    if (keyedKey !== store.netlistKey) return
    const kid = profiles.activeId
    const ids = tracker.see(
      { doc: store.doc, health: store.health, net, result, launched: src.launched().size > 0, reading: src.reading(), t: src.time?.(), flicker: src.flicker?.(), jumped: src.jumped?.() },
      profiles.found,
    )
    for (const id of ids) {
      // The store records the find on the kid active right now, before its first await.
      profiles.discover(id).then((first) => {
        if (first && alive && profiles.activeId === kid) queue.value.push(id)
      }, () => { /* not saved: nothing to celebrate */ })
    }
  }
  function open() {
    if (!src.enabled()) { opened = false; return }
    tracker.open(store.doc)
    opened = true
    observe()
  }

  const stopActions = store.$onAction(({ name, after }) => {
    if (name === 'loadDoc') after(open)
  })
  watch(src.enabled, open, { immediate: true })
  watch(() => profiles.activeId, () => { queue.value = []; open() })
  watch(
    [src.result, () => src.launched(), () => { const r = src.reading(); return r ? `${r.quantity}:${r.value}` : '' }, () => store.poppedKey],
    observe,
  )
  onScopeDispose(() => { alive = false; queue.value = []; stopActions() })

  return { current: computed(() => queue.value[0] ?? null), dismiss: () => { queue.value.shift() } }
}

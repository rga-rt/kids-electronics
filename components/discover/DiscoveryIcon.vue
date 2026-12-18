<script setup lang="ts">
import type { DiscoveryId } from '~/content/discoveries'

// One small glassy icon per discovery: a translucent fill, a neon outline in a palette colour. Decorative:
// the badge name always sits next to it.
defineProps<{ id: DiscoveryId }>()

const COLOR: Record<DiscoveryId, string> = {
  pop: 'var(--yellow)', reversed: 'var(--magenta)', backwards: 'var(--lilac)', liftoff: 'var(--cyan)',
  series: 'var(--yellow)', parallel: 'var(--lime)', stacked: 'var(--lime)', band: 'var(--magenta)',
  lightSound: 'var(--yellow)', touch: 'var(--mint)', magnet: 'var(--cyan)', meter: 'var(--yellow)', clock: 'var(--mint)',
  count: 'var(--amber)',
}
</script>

<template>
  <svg
    viewBox="0 0 24 24" aria-hidden="true" data-discovery-icon :data-icon="id"
    fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
    stroke="currentColor" :style="{ color: COLOR[id], filter: `drop-shadow(0 0 3px ${COLOR[id]})` }"
  >
    <path v-if="id === 'pop'" d="M12 2.5l2.2 5 5.3-1.6-2.6 4.9 4.6 3-5.4.9.4 5.4-4.5-3.2-4.5 3.2.4-5.4-5.4-.9 4.6-3-2.6-4.9 5.3 1.6z" class="f" />
    <template v-else-if="id === 'reversed'">
      <path d="M5 12h6M8 7v10" /><path d="M13 7l6 5-6 5z" class="f" /><path d="M19 7v10" />
    </template>
    <template v-else-if="id === 'backwards'">
      <path d="M4 10a8 8 0 0 1 14-3" /><path d="M18 3v4h-4" /><path d="M20 14a8 8 0 0 1-14 3" /><path d="M6 21v-4h4" />
    </template>
    <template v-else-if="id === 'liftoff'">
      <path d="M12 3c3 2 4.5 5 4.5 9l-2 4h-5l-2-4c0-4 1.5-7 4.5-9z" class="f" /><circle cx="12" cy="9.5" r="1.6" /><path d="M9.5 16l-2 4M14.5 16l2 4" />
    </template>
    <template v-else-if="id === 'series'">
      <circle cx="6" cy="12" r="3" class="f" /><circle cx="18" cy="12" r="3" class="f" /><path d="M9 12h6M2 12h1M21 12h1" />
    </template>
    <template v-else-if="id === 'parallel'">
      <circle cx="12" cy="7" r="2.8" class="f" /><circle cx="12" cy="17" r="2.8" class="f" /><path d="M4 7h5M15 7h5M4 17h5M15 17h5M4 7v10M20 7v10" />
    </template>
    <template v-else-if="id === 'stacked'">
      <rect x="6" y="3" width="12" height="7" rx="2" class="f" /><rect x="6" y="14" width="12" height="7" rx="2" class="f" /><path d="M12 10v4M10 6.5h4M10 17.5h4" />
    </template>
    <template v-else-if="id === 'band'">
      <path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" class="f" /><circle cx="16.5" cy="16" r="2.5" class="f" />
    </template>
    <template v-else-if="id === 'lightSound'">
      <circle cx="8" cy="9" r="3.5" class="f" /><path d="M8 2.5v1M2.5 9h1M4 5l.7.7M12 5l-.7.7" /><path d="M14 8c2 1 2 5 0 6M17 6c4 2.5 4 9 0 11.5" />
    </template>
    <path v-else-if="id === 'touch'" d="M9 11V5a1.5 1.5 0 0 1 3 0v5l5 1.2a2 2 0 0 1 1.5 2L18 18a3 3 0 0 1-3 2.5h-3a3 3 0 0 1-2.4-1.2L6 15.5a1.5 1.5 0 0 1 2.3-1.8L9 14.5z" class="f" />
    <template v-else-if="id === 'magnet'">
      <path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z" class="f" /><path d="M5 8h4M15 8h4" />
    </template>
    <template v-else-if="id === 'clock'">
      <circle cx="12" cy="13" r="8" class="f" /><path d="M12 8.5V13l3 2M9.5 2.5h5" />
    </template>
    <template v-else-if="id === 'count'">
      <circle cx="5" cy="10" r="2.5" /><circle cx="12" cy="10" r="2.5" class="f" /><circle cx="19" cy="10" r="2.5" /><path d="M5 17.5h13M15.5 15l2.5 2.5-2.5 2.5" />
    </template>
    <template v-else>
      <path d="M3 17a9 9 0 0 1 18 0z" class="f" /><path d="M12 17l4-7" /><path d="M3 21h18" />
    </template>
  </svg>
</template>

<style scoped>
.f { fill: currentColor; fill-opacity: .22; }
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

// A yellow motor can with a three-blade propeller on its shaft and the red + dot by end `a`. The blades turn
// the way the current drives them (`spin`) at a speed set by the level. A launch sends the propeller up in an
// arc and back; with reduced motion nothing moves: an arrow shows the direction and a tag says it took off.
const props = withDefaults(
  defineProps<{ lit: number; closed?: boolean; spin?: -1 | 0 | 1; flying?: boolean; reduced?: boolean; rotation?: number }>(),
  { spin: 0, rotation: 0 },
)

/** Seconds per turn at full speed: slow enough that three blades never seem to run backwards, even at 30 fps. */
const FULL_TURN_S = 0.5
const BLADE = 'M-3 -4 C-12 -17 -8 -32 4 -31.5 C14 -30 13 -15 4 -3 Z'
/** The reduced-motion arrow: an arc over the propeller with its head at the end it turns towards. */
const ARROW = {
  1: 'M-23 -33 A40 40 0 0 1 23 -33 M20 -43.5 L23 -33 L12 -32.5',
  [-1]: 'M23 -33 A40 40 0 0 0 -23 -33 M-20 -43.5 L-23 -33 L-12 -32.5',
}

// Standing still keeps the last speed and direction, so the blades just stop where they are.
const turn = computed<{ seconds: number; reverse: boolean }>((last) =>
  props.spin !== 0 && props.lit > 0
    ? { seconds: FULL_TURN_S / props.lit, reverse: props.spin < 0 }
    : last ?? { seconds: FULL_TURN_S, reverse: false },
)
const fanStyle = computed(() => props.reduced ? undefined : {
  '--fan-dur': `${turn.value.seconds.toFixed(3)}s`,
  animationDirection: turn.value.reverse ? 'reverse' : 'normal',
  animationPlayState: props.spin === 0 ? 'paused' : 'running',
})

// A new duration alone would make the running CSS animation jump to another angle (a knob changes it many
// times a second): note the angle before the change and carry it over after.
const fan = ref<SVGGElement | null>(null)
const spinning = () => fan.value?.getAnimations?.()?.[0]
let turned: number | null = null
watch(turn, () => { turned = spinning()?.effect?.getComputedTiming().progress ?? null })
watch(turn, ({ seconds, reverse }) => {
  const animation = spinning()
  if (animation && turned !== null) animation.currentTime = (reverse ? 1 - turned : turned) * seconds * 1000
}, { flush: 'post' })
</script>

<template>
  <circle class="glow" r="52" fill="var(--yellow)" :opacity="lit * 0.32" filter="url(#soft)" />
  <path d="M-30 0 L-44 0 M30 0 L44 0" fill="none" stroke="var(--yellow)" stroke-width="7" stroke-linecap="round" />
  <rect x="-31" y="-22" width="62" height="44" rx="19" fill="var(--yellow)" fill-opacity=".38" stroke="var(--yellow)" stroke-width="4" filter="url(#neon-dot)" />
  <rect x="-22" y="-17" width="44" height="9" rx="4.5" fill="#fff" opacity=".35" />
  <!-- The bare shaft, seen while the propeller is away. -->
  <circle r="9" fill="var(--night-3)" stroke="#fff" stroke-width="2" />
  <circle r="3" fill="#fff" />
  <g data-plus-dot>
    <circle cx="-37" cy="-19" r="9.5" fill="var(--danger)" stroke="#fff" stroke-width="2" />
    <path d="M-42 -19 H-32 M-37 -24 V-14" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" />
  </g>
  <path
    v-if="reduced && spin !== 0" :data-spin-arrow="spin" :d="ARROW[spin]"
    fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" class="pointer-events-none"
  />
  <!-- Counter-rotated: the propeller flies up the screen however the motor is turned. -->
  <g data-upright :transform="`rotate(${-rotation})`">
    <g data-flight :class="flying && !reduced ? 'prop-flight pointer-events-none' : ''">
      <g ref="fan" data-fan :class="reduced ? '' : 'fan-spin'" :style="fanStyle">
        <path v-for="a in [0, 120, 240]" :key="a" :d="BLADE" :transform="`rotate(${a})`" fill="var(--yellow)" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" />
        <circle r="6.5" fill="var(--panel)" stroke="#fff" stroke-width="3" />
      </g>
    </g>
    <g v-if="flying && reduced" data-liftoff class="pointer-events-none">
      <rect x="-66" y="-92" width="132" height="34" rx="17" fill="var(--panel)" stroke="var(--lime)" stroke-width="3" />
      <text x="0" y="-75" text-anchor="middle" dominant-baseline="central" font-size="20" font-weight="800" fill="var(--lime)" class="font-sans">{{ $t('workbench.launched') }}</text>
    </g>
  </g>
</template>

<style scoped>
.fan-spin { animation: fan-spin var(--fan-dur) linear infinite; }
@keyframes fan-spin { to { transform: rotate(360deg); } }
/* One loop up and over, about a second (FLIGHT_MS), then a little bounce back onto the shaft. */
.prop-flight { animation: prop-flight 1000ms linear both; }
@keyframes prop-flight {
  0% { transform: translate(0, 0) scale(1); }
  15% { transform: translate(34px, -52px) scale(1.12); }
  30% { transform: translate(35px, -90px) scale(1.22); }
  45% { transform: translate(0, -106px) scale(1.28); }
  60% { transform: translate(-35px, -90px) scale(1.22); }
  75% { transform: translate(-34px, -52px) scale(1.12); }
  90% { transform: translate(0, 0) scale(1); }
  95% { transform: translate(0, -7px) scale(1); }
  100% { transform: translate(0, 0) scale(1); }
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PopPuff from './PopPuff.vue'
import type { PlacedPart } from '~/lib/circuit/doc'
import { PART_DEFS } from '~/lib/circuit/parts'
import { isLightKind, LIT_MIN, type PartVisual } from '~/engine/derive'
import { knobPosition } from '~/engine/parts/potentiometer'
import { ldrLight } from '~/engine/parts/ldr'
import { CAP_R, grabHalf } from '~/lib/circuit/knob'
import { TRACK_Y } from '~/lib/circuit/slide'
import { partArt as art, artExtras } from './partArt'

const props = defineProps<{
  part: PlacedPart
  lit: number
  /** How full a capacitor is, 0..1 (capacitors only). */
  charge?: number
  /** Whether a 555's OUT pin is high (555 chips only). */
  out?: boolean
  /** Which output of a counter chip is on, 0..5 (counter chips only). */
  active?: number
  state: 'ok' | 'overloaded' | 'popped' | 'hot'
  lifted?: boolean
  settling?: boolean
  selected?: boolean
  reduced?: boolean
  flash?: boolean
  /** Radius of a knob's turning cap touch area, and half the height of a light sensor's track (canvas units, follows the canvas scale). */
  capR?: number
  /** Which way a motor turns (motors only). */
  spin?: PartVisual['spin']
  /** A motor whose propeller has taken off. */
  flying?: boolean
  /** A reed switch with a magnet within reach (derived; never in the doc). */
  caught?: boolean
}>()

const chargeAttr = computed(() => (props.charge === undefined ? undefined : props.charge.toFixed(2)))
const outAttr = computed(() => (props.part.kind === 'timer555' ? (props.out ? 'high' : 'low') : undefined))
const activeAttr = computed(() => (props.part.kind === 'counter4017' ? String(props.active ?? 0) : undefined))
const litAttr = computed(() => Number(props.lit.toFixed(2)).toString())
const transform = computed(() => `translate(${props.part.x} ${props.part.y}) rotate(${props.part.rotation})`)
const size = computed(() => PART_DEFS[props.part.kind].size)
const isKnob = computed(() => props.part.kind === 'knob')
const grab = computed(() => grabHalf(props.capR ?? CAP_R))
const isLdr = computed(() => props.part.kind === 'ldr')
const light = computed(() => (isLdr.value ? Number(ldrLight(props.part).toFixed(2)).toString() : undefined))
// The light sensor's track is touched in a band (at least 44 px tall) that grows down from its top edge; the body above
// it grows up to match, so both stay 44 px tall.
const TRACK_TOP = TRACK_Y - 16
const trackH = computed(() => 2 * (props.capR ?? CAP_R))
const lightGrabTop = computed(() => Math.min(-size.value.h / 2, TRACK_TOP - trackH.value))
const position = computed(() => (isKnob.value ? Number(knobPosition(props.part).toFixed(2)).toString() : undefined))
// What the art needs to draw: the part's own settings plus, for outputs that move, what they are doing.
const artProps = computed(() => {
  const { kind, params, rotation } = props.part
  const live = kind === 'motor' ? { spin: props.spin, flying: props.flying, reduced: props.reduced, rotation }
    : kind === 'buzzer' ? { reduced: props.reduced }
    : props.charge !== undefined ? { charge: props.charge }
    : kind === 'timer555' ? { out: props.out === true }
    : kind === 'counter4017' ? { active: props.active ?? 0 }
    : {}
  return { lit: props.lit, closed: params.closed === true || props.caught === true, ...artExtras(kind, params), ...live }
})
// Corner radius of the overload tints: the knob's dial is round.
const tintRx = computed(() => (isKnob.value ? size.value.w / 2 : 22))
// Lift: scale 1.08 over 150 ms; settle: spring over 300 ms. Reduced motion: fade/highlight only.
const bodyClass = computed(() => {
  if (props.reduced) return props.lifted ? 'opacity-80' : ''
  if (props.lifted) return 'scale-[1.08] transition-transform duration-150 ease-out'
  if (props.settling) return 'part-settle'
  return 'transition-transform duration-150'
})
const popped = computed(() => props.state === 'popped')
const baseOpacity = computed(() => (popped.value ? 0.55 : 1))
// Overloaded: body flickers (opacity keyframes) under a red tint; reduced motion keeps the tint static.
const flicker = computed(() => props.state === 'overloaded' && !props.reduced)
const hotPulse = computed(() => props.state === 'hot' && !props.reduced)
const tint = computed(() => (props.state === 'overloaded' || props.state === 'hot') && props.reduced)
// The puff plays once, on the transition into popped (not for parts that load already popped).
const puff = ref(false)
watch(() => props.state, (now, was) => { if (now === 'popped' && was !== 'popped') puff.value = true })
</script>

<template>
  <g
    role="button"
    tabindex="0"
    class="group cursor-grab outline-none active:cursor-grabbing"
    :aria-label="$t(`parts.${part.kind}`)"
    :data-part-id="part.id"
    :data-kind="part.kind"
    :data-lit="litAttr"
    :data-charge="chargeAttr"
    :data-out="outAttr"
    :data-active="activeAttr"
    :data-state="state"
    :data-position="position"
    :data-light="light"
    :data-spin="spin"
    :data-caught="part.kind === 'reed' ? String(caught === true) : undefined"
    :data-flying="flying ? 'true' : undefined"
    :transform="transform"
    :opacity="baseOpacity"
  >
    <!-- The knob's round dial leaves its corners empty: this grabs the whole square, and grows with the cap. -->
    <rect v-if="isKnob" data-knob-grab :x="-grab" :y="-grab" :width="2 * grab" :height="2 * grab" rx="22" fill="transparent" />
    <!-- The light sensor's round body: the track below it is its own handle, so this grabs what is above the track. -->
    <rect v-if="isLdr" data-light-grab :x="-size.w / 2" :y="lightGrabTop" :width="size.w" :height="TRACK_TOP - lightGrabTop" fill="transparent" />
    <!-- Lift shadow and glow: mounted only while lifted (blurs are costly), fading in and out over 150 ms. -->
    <Transition enter-from-class="opacity-0" leave-to-class="opacity-0" enter-active-class="transition-opacity duration-150" leave-active-class="transition-opacity duration-150">
      <g v-if="lifted" class="pointer-events-none">
        <ellipse v-if="!reduced" cx="4" cy="16" rx="52" ry="26" fill="#000" filter="url(#soft)" opacity="0.4" />
        <circle r="60" fill="#fff" filter="url(#soft)" opacity="0.22" />
      </g>
    </Transition>
    <g :class="[bodyClass, flicker ? 'fx-flicker' : '', popped ? 'grayscale' : '']">
      <component :is="art[part.kind]" v-bind="artProps" />
    </g>
    <rect
      v-if="state === 'overloaded'" data-fx="overload"
      :x="-size.w / 2" :y="-size.h / 2" :width="size.w" :height="size.h" :rx="tintRx" fill="var(--danger)"
      class="pointer-events-none" :class="flicker ? 'fx-flicker-tint' : ''" :opacity="tint ? 0.35 : undefined"
    />
    <rect
      v-if="state === 'hot'" data-fx="hot"
      :x="-size.w / 2" :y="-size.h / 2" :width="size.w" :height="size.h" :rx="tintRx" fill="var(--danger)"
      class="pointer-events-none" :class="hotPulse ? 'fx-hot' : ''" :opacity="tint ? 0.35 : undefined"
    />
    <path
      v-if="popped" data-pop-crack
      d="M-6 -34 L4 -14 L-8 -2 L6 14 L-4 34 M4 -14 L22 -20 M-8 -2 L-26 4"
      fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="pointer-events-none"
    />
    <!-- First light, for lights only: over a buzzer or motor a white burst would read as light and hide what it does. -->
    <circle v-if="flash && isLightKind(part.kind) && lit > LIT_MIN && !popped" data-light-flash r="70" fill="#fff" filter="url(#soft)" class="part-flash pointer-events-none" />
    <PopPuff v-if="puff" :reduced="!!reduced" @done="puff = false" />
    <!-- The knob's turning handle (usePointerDrag). Terminals are drawn in a later layer, so they win where they overlap. -->
    <rect v-if="isLdr" data-light-track :x="-size.w / 2" :y="TRACK_TOP" :width="size.w" :height="trackH" fill="transparent" />
    <circle v-if="isKnob" data-knob-cap :r="capR ?? CAP_R" fill="transparent" />
    <rect
      :x="-size.w / 2 - 8" :y="-size.h / 2 - 8" :width="size.w + 16" :height="size.h + 16" rx="22"
      fill="none" stroke="#fff" stroke-width="3" :stroke-dasharray="selected ? '8 6' : undefined"
      class="pointer-events-none transition-opacity duration-150"
      :class="selected ? 'opacity-90' : 'opacity-0 group-focus-visible:opacity-100'"
    />
  </g>
</template>

<style scoped>
.fx-flicker { animation: fx-flicker 360ms steps(1, end) infinite; }
.fx-flicker-tint { animation: fx-flicker-tint 360ms steps(1, end) infinite; }
.fx-hot { animation: fx-hot 800ms ease-in-out infinite; }
@keyframes fx-flicker { 0% { opacity: 1; } 30% { opacity: 0.55; } 55% { opacity: 0.9; } 75% { opacity: 0.4; } 100% { opacity: 1; } }
@keyframes fx-flicker-tint { 0% { opacity: 0.15; } 30% { opacity: 0.5; } 55% { opacity: 0.25; } 75% { opacity: 0.55; } 100% { opacity: 0.15; } }
@keyframes fx-hot { 0%, 100% { opacity: 0.12; } 50% { opacity: 0.5; } }
.part-flash { animation: part-flash 700ms ease-out both; }
@keyframes part-flash { 0% { opacity: 0; } 20% { opacity: 0.9; } 100% { opacity: 0; } }
.part-settle {
  animation: part-settle 300ms cubic-bezier(0.3, 1.6, 0.5, 1) both;
}
@keyframes part-settle {
  0% { transform: scale(1.08); }
  45% { transform: scale(0.96); }
  75% { transform: scale(1.02); }
  100% { transform: scale(1); }
}
</style>

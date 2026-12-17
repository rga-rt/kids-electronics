<script setup lang="ts">
// A 555 chip seen from above: a body with a notch at the top, three legs down each side. Left, top to bottom: pins
// 2 (TRIG), 6 (THR), 1 (GND). Right: 8 (VCC), 7 (DIS), 3 (OUT). The OUT leg glows while the output is high. Nothing
// moves, so reduced motion needs no change.
defineProps<{ lit?: number; closed?: boolean; out?: boolean }>()
</script>

<template>
  <path d="M-57 -44 H-42 M-57 0 H-42 M-57 44 H-42 M42 -44 H57 M42 0 H57 M42 44 H57" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" />
  <rect x="-42" y="-52" width="84" height="104" rx="10" fill="var(--yellow)" fill-opacity=".18" stroke="var(--yellow)" stroke-width="4" filter="url(#neon)" />
  <path d="M-10 -52 A10 10 0 0 0 10 -52" fill="var(--night)" stroke="var(--yellow)" stroke-width="4" />
  <!-- The OUT leg's glow. -->
  <circle data-out-glow cx="50" cy="44" r="13" fill="var(--lime)" filter="url(#neon-dot)" :opacity="out ? 0.9 : 0" />
  <text x="0" y="8" text-anchor="middle" class="font-sans" font-size="26" font-weight="800" fill="#fff">555</text>
  <g class="font-sans" font-size="15" font-weight="800" fill="#fff" text-anchor="middle" dominant-baseline="central">
    <text data-pin-label="2" x="-28" y="-44">2</text>
    <text data-pin-label="6" x="-28" y="0">6</text>
    <text data-pin-label="1" x="-28" y="44">1</text>
    <text data-pin-label="8" x="28" y="-44">8</text>
    <text data-pin-label="7" x="28" y="0">7</text>
    <text data-pin-label="3" x="28" y="44">3</text>
  </g>
</template>

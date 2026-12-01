<script setup lang="ts">
// A one-shot burst of glowing sparks in the palette colors (~900 ms, transform + opacity only).
// Reduced motion: no sparks at all, just a soft glow that fades.
defineProps<{ reduced: boolean }>()

const COLORS = ['var(--lime)', 'var(--cyan)', 'var(--magenta)', 'var(--yellow)', 'var(--lilac)', 'var(--mint)']
const N = 28
const sparks = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * Math.PI * 2 + (i % 2 ? 0.12 : -0.08)
  const r = 190 + ((i * 37) % 5) * 45
  return {
    color: COLORS[i % COLORS.length],
    dx: `${Math.cos(a) * r}px`,
    dy: `${Math.sin(a) * r}px`,
    size: `${10 + (i % 3) * 5}px`,
    delay: `${(i % 4) * 30}ms`,
  }
})
</script>

<template>
  <div class="pointer-events-none absolute inset-0 grid place-items-center overflow-visible" aria-hidden="true" data-spark-burst>
    <div v-if="reduced" class="burst-glow size-72 rounded-full bg-yellow/20 blur-3xl" />
    <div v-else class="relative size-0">
      <span class="burst-flash absolute -left-32 -top-32 size-64 rounded-full bg-white/35 blur-3xl" />
      <span
        v-for="(s, i) in sparks"
        :key="i"
        class="spark absolute rounded-full"
        :style="{ '--dx': s.dx, '--dy': s.dy, width: s.size, height: s.size, background: s.color, boxShadow: `0 0 12px 3px ${s.color}`, animationDelay: s.delay }"
      />
    </div>
  </div>
</template>

<style scoped>
.spark {
  left: 0;
  top: 0;
  opacity: 0;
  animation: spark 900ms cubic-bezier(0.15, 0.7, 0.3, 1) both;
}
@keyframes spark {
  0% { transform: translate(-50%, -50%) scale(1.4); opacity: 1; }
  70% { opacity: 1; }
  100% { transform: translate(calc(var(--dx) - 50%), calc(var(--dy) - 50%)) scale(0.6); opacity: 0; }
}
.burst-flash { animation: burst-fade 600ms ease-out both; }
.burst-glow { animation: burst-fade 900ms ease-out both; }
@keyframes burst-fade { 0% { opacity: 0; } 25% { opacity: 1; } 100% { opacity: 0; } }
</style>

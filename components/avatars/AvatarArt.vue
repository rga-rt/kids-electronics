<script setup lang="ts">
import { computed } from 'vue'
import { avatarMarkup } from './avatars'
import type { AvatarId, Reaction } from './avatars'

const props = withDefaults(defineProps<{ id: AvatarId; reaction?: Reaction; size?: number | string }>(), {
  reaction: 'idle',
  size: '100%',
})

let counter = 0
const uid = `av${++counter}-${Math.random().toString(36).slice(2, 7)}`
const markup = computed(() => avatarMarkup(props.id, uid))
const dim = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size))
</script>

<template>
  <svg
    viewBox="0 0 120 120"
    :width="dim"
    :height="dim"
    :class="['avatar', `is-${reaction}`]"
    role="img"
    aria-hidden="true"
    focusable="false"
    v-html="markup"
  />
</template>

<style>
/* Avatars are alive: idle float + blink; reactions are classes on the root, shared by all six. */
.avatar { overflow: visible; }
.avatar .body, .avatar .eyes, .avatar .acc { transform-box: fill-box; transform-origin: center; }
.avatar .body { animation: av-float 3.2s ease-in-out infinite; }
.avatar .eyes { animation: av-blink 4.5s infinite; }
.avatar .twinkle { animation: av-tw 1.4s ease-in-out infinite; }
.avatar .wing { transform-origin: 15% 60%; animation: av-flap 0.18s ease-in-out infinite alternate; }

.avatar.is-cheer .body { animation: av-cheer 0.7s cubic-bezier(0.34, 1.56, 0.64, 1), av-float 3.2s ease-in-out 0.7s infinite; }
.avatar.is-wave .body { animation: av-wave 0.9s ease-in-out 1, av-float 3.2s ease-in-out 0.9s infinite; }
.avatar.is-curious .body { animation: av-curious 0.8s ease-out forwards; }
.avatar.is-curious .eyes { transform: scale(1.18); }
.avatar.is-oops .body { animation: av-oops 0.5s ease-in-out 1, av-float 3.2s ease-in-out 0.5s infinite; }
.avatar.is-oops .eyes { transform: scaleY(0.7); animation: none; }
.avatar.is-oops .mouth { transform: scaleY(-1); transform-box: fill-box; transform-origin: center; }

@keyframes av-float { 50% { transform: translateY(-4px); } }
@keyframes av-blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(0.1); } }
@keyframes av-tw { 50% { opacity: 0.35; } }
@keyframes av-flap { to { transform: rotate(-22deg); } }
@keyframes av-cheer {
  0% { transform: translateY(0) rotate(0); }
  35% { transform: translateY(-14px) rotate(-6deg); }
  70% { transform: translateY(0) rotate(4deg); }
  100% { transform: translateY(0) rotate(0); }
}
@keyframes av-wave { 0%, 100% { transform: rotate(0); } 25% { transform: rotate(-9deg); } 50% { transform: rotate(7deg); } 75% { transform: rotate(-5deg); } }
@keyframes av-curious { from { transform: rotate(0) translateX(0); } to { transform: rotate(-8deg) translateX(-3px); } }
@keyframes av-oops { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-4px); } 50% { transform: translateX(4px); } 80% { transform: translateX(-2px); } }

/* Reduced motion keeps the poses, drops the movement. */
@media (prefers-reduced-motion: reduce) {
  .avatar .body, .avatar .eyes, .avatar .twinkle, .avatar .wing { animation: none !important; }
  .avatar.is-cheer .body { transform: translateY(-6px) rotate(-4deg); }
  .avatar.is-wave .body { transform: rotate(-7deg); }
  .avatar.is-curious .body { transform: rotate(-8deg) translateX(-3px); }
}
</style>

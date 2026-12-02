import { onScopeDispose, ref, getCurrentScope, type Ref } from 'vue'

export function useMotion(): { reduced: Ref<boolean> } {
  const reduced = ref(false)
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced.value = mq.matches
    const onChange = (e: MediaQueryListEvent) => { reduced.value = e.matches }
    mq.addEventListener?.('change', onChange)
    if (getCurrentScope()) onScopeDispose(() => mq.removeEventListener?.('change', onChange))
  }
  return { reduced }
}

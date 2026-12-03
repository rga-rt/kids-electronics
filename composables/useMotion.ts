import { onScopeDispose, ref, getCurrentScope, type Ref } from 'vue'
import { reducedMotionQuery } from '~/lib/motion'

export function useMotion(): { reduced: Ref<boolean> } {
  const mq = reducedMotionQuery()
  const reduced = ref(mq?.matches === true)
  if (mq) {
    const onChange = (e: MediaQueryListEvent) => { reduced.value = e.matches }
    mq.addEventListener?.('change', onChange)
    if (getCurrentScope()) onScopeDispose(() => mq.removeEventListener?.('change', onChange))
  }
  return { reduced }
}

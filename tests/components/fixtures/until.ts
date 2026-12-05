import { flushPromises } from '@vue/test-utils'

/** Lets the app work (real time and promises) until `fn` holds. Gives up quietly: assert afterwards. */
export async function until(fn: () => boolean, tries = 100) {
  for (let i = 0; i < tries && !fn(); i++) {
    await new Promise((r) => setTimeout(r, 20))
    await flushPromises()
  }
}

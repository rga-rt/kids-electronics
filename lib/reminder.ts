import { ref } from 'vue'

/** "Ahora no" on the iOS reminder: kept in memory only, so it comes back next visit. */
export const reminderDismissed = ref(false)

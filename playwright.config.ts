import { defineConfig, devices } from '@playwright/test'

// Ports: 3100 = nuxt dev (UI specs), 3200 = production generate (offline spec), 3300 = generate with dev routes (perf spec).
// `npm run build:e2e` (scripts/build-e2e.mjs) builds both static outputs into .output/e2e-prod and .output/e2e-dev.
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  // On failure keep a trace (DOM snapshots, console, network) and a screenshot; CI uploads test-results/.
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'dev', testMatch: ['workbench.spec.ts', 'onboarding.spec.ts', 'map.spec.ts', 'play-world-1.spec.ts', 'play-world-2.spec.ts', 'play-world-3.spec.ts', 'phone.spec.ts', 'taller.spec.ts', 'capacitor.spec.ts', 'discovery-toast.spec.ts', 'album.spec.ts', 'discoveries.spec.ts', 'skip.spec.ts', 'backup.spec.ts', 'timer555.spec.ts', 'fast-forward.spec.ts', 'counter.spec.ts', 'reaction.spec.ts', 'two-hands.spec.ts'], use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3100' } },
    { name: 'offline', testMatch: 'offline.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3200' } },
    { name: 'perf', testMatch: 'perf.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3300' } },
  ],
  webServer: [
    {
      command: 'npx nuxt dev --port 3100',
      url: 'http://localhost:3100',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // Builds both static outputs (skipped when E2E_SKIP_BUILD is set), then serves them on 3200 and 3300.
      command: 'node scripts/serve-e2e.mjs',
      url: 'http://localhost:3300',
      reuseExistingServer: !process.env.CI,
      timeout: 600_000,
    },
  ],
})

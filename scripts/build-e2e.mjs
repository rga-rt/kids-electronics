// Builds the two static outputs the e2e projects need, into separate dirs so nothing from /dev ever lands in the shipped build:
//   .output/e2e-prod  production `nuxt generate` (no /dev routes)  -> offline spec
//   .output/e2e-dev   `nuxt generate` with CHISPA_DEV_ROUTES=1     -> perf spec
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'

for (const [name, env] of [['e2e-prod', {}], ['e2e-dev', { CHISPA_DEV_ROUTES: '1' }]]) {
  const out = `.output/${name}`
  rmSync(out, { recursive: true, force: true })
  const r = spawnSync('npx', ['nuxt', 'generate'], {
    stdio: 'inherit',
    env: { ...process.env, ...env, CHISPA_BUILD_DIR: `.nuxt-${name}`, CHISPA_OUT_DIR: out },
  })
  if (r.status !== 0 || !existsSync(`${out}/public/index.html`)) { console.error(`build ${name} failed`); process.exit(1) }
}

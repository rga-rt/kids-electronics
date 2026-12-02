import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

if (!process.env.E2E_SKIP_BUILD || !existsSync('.output/e2e-prod/public/index.html')) {
  const r = spawnSync('node', ['scripts/build-e2e.mjs'], { stdio: 'inherit' })
  if (r.status !== 0) process.exit(1)
}
const kids = [
  spawn('npx', ['serve', '.output/e2e-prod/public', '-l', '3200', '--no-clipboard'], { stdio: 'inherit' }),
  spawn('npx', ['serve', '.output/e2e-dev/public', '-l', '3300', '--no-clipboard'], { stdio: 'inherit' }),
]
const stop = () => { for (const k of kids) k.kill(); process.exit(0) }
process.on('SIGTERM', stop)
process.on('SIGINT', stop)

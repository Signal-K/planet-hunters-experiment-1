#!/usr/bin/env node
// Checks what `make dev` needs before an agent or a person spends a minute on
// a failed start. It changes nothing: it prints PASS/FAIL and the one fix.
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { execFileSync } from 'node:child_process'
import { statfsSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const ports = [4320, 8090, 8096]
const failures = []
const ok = (label, detail = '') => console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`)
const bad = (label, fix) => { failures.push({ label, fix }); console.log(`FAIL  ${label}\n      fix: ${fix}`) }

const major = Number(process.versions.node.split('.')[0])
if (major >= 24) ok('Node 24 or newer', process.versions.node)
else bad(`Node ${process.versions.node}`, 'install Node 24 (the build needs it)')

const envFiles = ['web/.env', 'web/.env.local', 'web/.env.development', 'web/.env.development.local']
  .filter(file => existsSync(`${root}/${file}`))
if (envFiles.length === 0) ok('No web/.env credentials to leak into a local stack')
for (const file of envFiles) bad(`${file} is present`, `move ${file} aside: the isolated launcher refuses to load credentials`)

try {
  const stat = statfsSync(root)
  const freeMb = Math.round((stat.bavail * stat.bsize) / (1024 * 1024))
  if (freeMb >= 512) ok('Disk space for runtime files', `${freeMb} MB free`)
  else bad(`Only ${freeMb} MB free`, 'free at least 500 MB; the Go toolchain and PocketBase need it')
} catch {
  bad('Disk space could not be read', 'check that the checkout is on a writable disk')
}

async function portFree(port) {
  return new Promise(resolve => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen(port, '127.0.0.1')
  })
}

const busy = []
for (const port of ports) if (!(await portFree(port))) busy.push(port)
if (busy.length === 0) ok('Ports 4320, 8090 and 8096 are free')
else if (busy.length === 3) ok('A Landnam stack already holds 4320, 8090 and 8096', 'open http://localhost:4320/game instead of starting a second one')
else bad(`Ports ${busy.join(', ')} are in use`, `stop the process on ${busy.length === 1 ? 'that port' : 'those ports'} (make down stops the Docker stack)`)

const binaries = existsSync(`${root}/pocketbase/.bin/shared-dev`) && existsSync(`${root}/pocketbase/.bin/landnam-pb`)
let go = false
try { execFileSync('go', ['version'], { stdio: 'ignore' }); go = true } catch { go = existsSync(`${root}/.tools/go/bin/go`) }
if (binaries) ok('PocketBase binaries are built', 'pocketbase/.bin')
else if (go) ok('Go is available', 'make dev builds the PocketBase binaries on first run')
else ok('Go is not installed', 'make dev downloads a pinned Go 1.25.6 into .tools/ (one-time, needs network)')

if (failures.length === 0) {
  console.log('\nReady. Start the game with `make dev` (local) or `make dev-cloud` (cloud preview).')
  process.exit(0)
}
console.log(`\n${failures.length} item(s) need a fix before \`make dev\` can start.`)
process.exit(1)

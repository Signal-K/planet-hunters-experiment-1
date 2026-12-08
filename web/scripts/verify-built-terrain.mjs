// Refuse a deploy bundle that dropped or changed the terrain runtime.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const assets = '.open-next/assets/takeon-go'
const manifest = JSON.parse(readFileSync(join(assets, 'parts.json'), 'utf8'))
if (!Array.isArray(manifest.files) || !manifest.files.length || manifest.files.some((file, i) => file !== `takeon.wasm.part-${String(i).padStart(2, '0')}`)) throw new Error('Invalid bundled terrain manifest')
const sums = Object.fromEntries(readFileSync('public/takeon-go/.sha256', 'utf8').trim().split('\n').map(line => { const [hash, name] = line.split(/\s+/); return [name, hash] }))
const digest = files => {
  const hash = createHash('sha256')
  for (const file of files) {
    const path = join(assets, file)
    if (!statSync(path).size) throw new Error(`Empty bundled terrain asset: ${file}`)
    hash.update(readFileSync(path))
  }
  return hash.digest('hex')
}
if (digest(['wasm_exec.js']) !== sums['wasm_exec.js'] || digest(manifest.files) !== sums['takeon.wasm']) throw new Error('Bundled terrain runtime does not match the verified build')
console.log('Verified bundled Takeon terrain runtime and all parts')

#!/usr/bin/env node
/**
 * Shared palette contrast. Reads shared/tokens/tokens.json and fails when a
 * text token is too close to a background token. This catches dark text on a
 * dark background, and light text on a light background, before it ships.
 *
 * Body and blueprint text need 4.5:1. Muted secondary text needs 3:1.
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const tokens = JSON.parse(fs.readFileSync(path.join(root, 'shared/tokens/tokens.json'), 'utf8'))
const colors = tokens.colors

const rgb = (value) => {
  const match = /^#([0-9a-f]{6})$/i.exec(value)
  if (!match) throw new Error(`Not a six-digit hex colour: ${value}`)
  return parseInt(match[1], 16)
}
const lum = (hex) => {
  const v = [16, 8, 0].map((shift) => ((hex >> shift) & 255) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
}
const ratio = (a, b) => {
  const [light, dark] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m)
  return (light + 0.05) / (dark + 0.05)
}

const surfaces = ['bg', 'surface', 'surface2', 'surface3', 'panel', 'panel2', 'shell', 'void']
const blueprintSurfaces = ['blueprintBg', 'blueprintPaper', 'blueprintPaper2']
const pairs = [
  ...surfaces.flatMap((bg) => [
    ['text', bg, 4.5],
    ['textDim', bg, 4.5],
    ['textMuted', bg, 3.0],
  ]),
  ...blueprintSurfaces.flatMap((bg) => [
    ['blueprintInk', bg, 4.5],
    ['blueprintInkDim', bg, 4.5],
    ['blueprintInkMuted', bg, 4.5],
    ['blueprintBlue', bg, 4.5],
  ]),
  ['blueprintPaper', 'blueprintInk', 4.5],
  ['textOnCyan', 'cyan', 4.5],
  ['textOnAmber', 'amber', 4.5],
  ['textInverse', 'payout', 4.5],
]

const fails = []
for (const [fg, bg, min] of pairs) {
  const value = ratio(colors[fg], colors[bg])
  if (value < min) fails.push(`--ln-${fg} on --ln-${bg}: ${value.toFixed(2)}:1 (needs ${min}:1)`)
}
if (fails.length) {
  console.error('token contrast: FAIL\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log(`token contrast: ok (${pairs.length} pairs)`)

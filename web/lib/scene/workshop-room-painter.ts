import { drawBaseScene, type BaseSite } from '@takeon/base-scene'
import { drawRocket, drawSlotPart, roundedRect } from '@/lib/scene/base-rocket-painter'
import {
  PAD_OBJECT_ID,
  PAD_SEAT,
  ROOM_OBJECT_ID,
  roomObjectX,
  siteFacilities,
  siteRocket,
  type TakeOnSiteData,
} from '@/lib/scene/takeon-site'

const SLOT_LABEL: Record<string, string> = {
  engine: 'ENGINE',
  'fuel-tank': 'FUEL',
  'cargo-hold': 'CARGO',
  'mining-laser': 'LASER',
  booster: 'BOOSTER',
  lander: 'LANDER',
}

function drawCeiling(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const ceilH = H * 0.075
  ctx.fillStyle = '#12202c'
  ctx.fillRect(0, 0, W, ceilH)
  ctx.strokeStyle = '#2b3f50'
  ctx.lineWidth = Math.max(6, H * 0.008)
  ctx.beginPath()
  ctx.moveTo(0, ceilH)
  ctx.lineTo(W, ceilH)
  ctx.stroke()
  ctx.lineWidth = Math.max(4, H * 0.006)
  for (let x = -ceilH; x < W + ceilH; x += Math.max(80, W * 0.11)) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + ceilH, ceilH)
    ctx.moveTo(x + ceilH, 0)
    ctx.lineTo(x, ceilH)
    ctx.stroke()
  }
}

function drawLamp(ctx: CanvasRenderingContext2D, x: number, topY: number, W: number) {
  const shadeW = Math.max(34, W * 0.04)
  const shadeH = Math.max(13, W * 0.014)
  ctx.strokeStyle = '#101b26'
  ctx.lineWidth = Math.max(2, W * 0.002)
  ctx.beginPath()
  ctx.moveTo(x, 0)
  ctx.lineTo(x, topY)
  ctx.stroke()
  ctx.fillStyle = '#20313f'
  ctx.strokeStyle = '#0e1822'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x - shadeW / 2, topY + shadeH)
  ctx.lineTo(x - shadeW * 0.22, topY)
  ctx.lineTo(x + shadeW * 0.22, topY)
  ctx.lineTo(x + shadeW / 2, topY + shadeH)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#ffe7b0'
  ctx.fillRect(x - shadeW * 0.32, topY + shadeH - 3, shadeW * 0.64, 4)
  const glow = ctx.createRadialGradient(x, topY + shadeH, 4, x, topY + shadeH, shadeW * 4)
  glow.addColorStop(0, 'rgba(255,224,150,.24)')
  glow.addColorStop(1, 'rgba(255,224,150,0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(x, topY + shadeH, shadeW * 4, 0, Math.PI * 2)
  ctx.fill()
}

function drawWorkshopWall(ctx: CanvasRenderingContext2D, W: number, H: number, floorY: number, windowRect: { x: number; y: number; w: number; h: number }, showBayLabel: boolean) {
  const wall = ctx.createLinearGradient(0, 0, 0, floorY)
  wall.addColorStop(0, '#1a2b3a')
  wall.addColorStop(0.65, '#243b4d')
  wall.addColorStop(1, '#1c2f3f')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, W, floorY)

  ctx.strokeStyle = 'rgba(180,215,235,.07)'
  ctx.lineWidth = 2
  const cols = Math.max(4, Math.round(W / 220))
  for (let i = 1; i < cols; i++) {
    const x = (W * i) / cols
    ctx.beginPath()
    ctx.moveTo(x, H * 0.075)
    ctx.lineTo(x, floorY - H * 0.05)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0, H * 0.42)
  ctx.lineTo(W, H * 0.42)
  ctx.stroke()

  ctx.fillStyle = 'rgba(200,225,240,.12)'
  for (let i = 1; i < cols; i++) {
    for (const y of [H * 0.11, H * 0.4, H * 0.66]) {
      if (y < floorY - 12) {
        ctx.beginPath()
        ctx.arc((W * i) / cols - 8, y, 2.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.arc((W * i) / cols + 8, y, 2.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  ctx.fillStyle = '#172633'
  ctx.fillRect(0, floorY - H * 0.05, W, H * 0.05)
  ctx.fillStyle = '#2f4457'
  ctx.fillRect(0, floorY - H * 0.05, W, 3)

  if (showBayLabel) {
    ctx.save()
    ctx.fillStyle = 'rgba(210,230,245,.28)'
    ctx.font = `700 ${Math.max(11, Math.min(16, W * 0.012))}px ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.fillText('HANGAR 01 · ASSEMBLY BAY', W * 0.06, windowRect.y + windowRect.h + H * 0.06)
    ctx.restore()
  }
}

function drawBayAlcove(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, W: number) {
  const fill = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h)
  fill.addColorStop(0, '#152433')
  fill.addColorStop(1, '#0d1721')
  ctx.fillStyle = fill
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)

  ctx.strokeStyle = 'rgba(170,205,230,.10)'
  ctx.lineWidth = 2
  for (let i = 1; i < 4; i++) {
    const x = rect.x + (rect.w * i) / 4
    ctx.beginPath()
    ctx.moveTo(x, rect.y)
    ctx.lineTo(x, rect.y + rect.h)
    ctx.stroke()
  }
  for (let i = 1; i < 3; i++) {
    const y = rect.y + (rect.h * i) / 3
    ctx.beginPath()
    ctx.moveTo(rect.x, y)
    ctx.lineTo(rect.x + rect.w, y)
    ctx.stroke()
  }

  ctx.strokeStyle = '#33475a'
  ctx.lineWidth = Math.max(8, W * 0.012)
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)

  const beamH = Math.max(16, rect.h * 0.07)
  const beamY = rect.y + rect.h - beamH
  ctx.fillStyle = '#1c2a37'
  ctx.fillRect(rect.x, beamY, rect.w, beamH)
  ctx.save()
  ctx.beginPath()
  ctx.rect(rect.x, beamY, rect.w, beamH)
  ctx.clip()
  ctx.fillStyle = '#d9a93e'
  for (let x = rect.x - beamH; x < rect.x + rect.w + beamH; x += beamH * 1.8) {
    ctx.beginPath()
    ctx.moveTo(x, rect.y + rect.h)
    ctx.lineTo(x + beamH, beamY)
    ctx.lineTo(x + beamH * 1.55, beamY)
    ctx.lineTo(x + beamH * 0.55, rect.y + rect.h)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  ctx.save()
  const signW = Math.min(rect.w * 0.5, 280)
  const signH = Math.max(22, rect.h * 0.07)
  const sx = rect.x + (rect.w - signW) / 2
  const sy = rect.y + signH * 0.55
  ctx.fillStyle = '#223648'
  ctx.strokeStyle = 'rgba(180,210,230,.35)'
  ctx.lineWidth = 2
  roundedRect(ctx, sx, sy, signW, signH, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = 'rgba(225,238,248,.75)'
  ctx.font = `700 ${Math.max(10, signH * 0.46)}px ui-monospace, SFMono-Regular, Menlo, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('ASSEMBLY BAY 01', sx + signW / 2, sy + signH / 2 + 1)
  ctx.restore()
}

function drawWorkshopFloor(ctx: CanvasRenderingContext2D, W: number, H: number, floorY: number, rocketX: number, rocketBaseY: number, rocketHeight: number) {
  const floor = ctx.createLinearGradient(0, floorY, 0, H)
  floor.addColorStop(0, '#4f5b68')
  floor.addColorStop(1, '#323e4b')
  ctx.fillStyle = floor
  ctx.fillRect(0, floorY, W, H - floorY)

  ctx.strokeStyle = 'rgba(15,25,36,.35)'
  ctx.lineWidth = 1.5
  for (let i = -8; i <= 8; i++) {
    const x0 = W * 0.5 + i * W * 0.09
    const x1 = W * 0.5 + i * W * 0.24
    ctx.beginPath()
    ctx.moveTo(x0, floorY)
    ctx.lineTo(x1, H)
    ctx.stroke()
  }
  for (const t of [0.35, 0.72]) {
    const y = floorY + (H - floorY) * t
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }

  ctx.strokeStyle = 'rgba(217,169,62,.5)'
  ctx.lineWidth = Math.max(2, rocketHeight * 0.012)
  ctx.setLineDash([Math.max(8, rocketHeight * 0.04), Math.max(6, rocketHeight * 0.028)])
  ctx.beginPath()
  ctx.ellipse(rocketX, rocketBaseY + rocketHeight * 0.01, rocketHeight * 0.36, rocketHeight * 0.07, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
}

function drawSiteWindow(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  dpr: number,
  site: BaseSite,
  assets: Record<string, HTMLImageElement | undefined>,
) {
  if (typeof document === 'undefined') return
  const off = document.createElement('canvas')
  off.width = Math.max(1, Math.round(rect.w * dpr))
  off.height = Math.max(1, Math.round(rect.h * dpr))
  const g = off.getContext('2d')
  if (!g) return
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  const pad = site.get(PAD_OBJECT_ID) as TakeOnSiteData | undefined
  const focusX = pad?.worldX ?? PAD_SEAT.worldX
  const focusZ = pad?.worldZ ?? PAD_SEAT.worldZ
  drawBaseScene(g, rect.w, rect.h, {
    seed: site.seed,
    environment: true,
    view: { focusX, focusZ, zoom: 3, anchorX: 0.36, anchorY: 0.67 },
    facilities: siteFacilities(site).filter(facility => facility.type === 'launchpad'),
    assets: assets.gantry ? { gantry: assets.gantry } : {},
  })
  ctx.drawImage(off, rect.x, rect.y, rect.w, rect.h)
}

function drawWindow(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  W: number,
  dpr: number,
  site: BaseSite,
  assets: Record<string, HTMLImageElement | undefined>,
) {
  ctx.save()
  ctx.beginPath()
  roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 2)
  ctx.clip()
  drawSiteWindow(ctx, rect, dpr, site, assets)
  ctx.fillStyle = 'rgba(160,205,225,.07)'
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  ctx.fillStyle = 'rgba(255,255,255,.06)'
  ctx.beginPath()
  ctx.moveTo(rect.x + rect.w * 0.62, rect.y)
  ctx.lineTo(rect.x + rect.w * 0.78, rect.y)
  ctx.lineTo(rect.x + rect.w * 0.42, rect.y + rect.h)
  ctx.lineTo(rect.x + rect.w * 0.26, rect.y + rect.h)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(rect.x + rect.w * 0.84, rect.y)
  ctx.lineTo(rect.x + rect.w * 0.89, rect.y)
  ctx.lineTo(rect.x + rect.w * 0.53, rect.y + rect.h)
  ctx.lineTo(rect.x + rect.w * 0.48, rect.y + rect.h)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  const frame = Math.max(8, Math.min(14, W * 0.009))
  ctx.lineWidth = frame
  ctx.strokeStyle = '#2b3d4d'
  ctx.strokeRect(rect.x - frame / 2, rect.y - frame / 2, rect.w + frame, rect.h + frame)
  ctx.lineWidth = frame * 0.35
  ctx.strokeStyle = 'rgba(170,200,220,.35)'
  ctx.strokeRect(rect.x - frame * 0.75, rect.y - frame * 0.75, rect.w + frame * 1.5, rect.h + frame * 1.5)

  const mullion = Math.max(4, W * 0.005)
  ctx.fillStyle = '#243542'
  for (const fx of [1 / 3, 2 / 3]) {
    ctx.fillRect(rect.x + rect.w * fx - mullion / 2, rect.y, mullion, rect.h)
  }
  ctx.fillRect(rect.x, rect.y + rect.h * 0.44 - mullion / 2, rect.w, mullion)

  ctx.fillStyle = '#3a4d5e'
  ctx.fillRect(rect.x - frame * 0.8, rect.y + rect.h + frame * 0.5, rect.w + frame * 1.6, frame * 0.9)
  ctx.fillStyle = 'rgba(200,225,240,.25)'
  ctx.fillRect(rect.x - frame * 0.8, rect.y + rect.h + frame * 0.5, rect.w + frame * 1.6, 2)

  const label = `SITE ${site.seed} · EARTH BASE`
  const labelFont = Math.max(9, Math.min(11, W * 0.0085))
  ctx.font = `700 ${labelFont}px ui-monospace, SFMono-Regular, Menlo, monospace`
  const labelW = ctx.measureText(label).width + 14
  const labelH = labelFont + 10
  ctx.fillStyle = 'rgba(9,20,30,.68)'
  roundedRect(ctx, rect.x + 10, rect.y + 10, labelW, labelH, 4)
  ctx.fill()
  ctx.fillStyle = 'rgba(234,243,249,.9)'
  ctx.fillText(label, rect.x + 17, rect.y + 10 + labelH - 6)
}

function drawWorkbench(ctx: CanvasRenderingContext2D, x: number, baseY: number, width: number) {
  const height = width * 0.48
  const topY = baseY - height * 0.62
  ctx.fillStyle = '#26394b'
  ctx.fillRect(x + width * 0.08, topY + 8, width * 0.06, height * 0.62)
  ctx.fillRect(x + width * 0.86, topY + 8, width * 0.06, height * 0.62)
  ctx.fillStyle = '#2f4356'
  ctx.strokeStyle = '#152331'
  ctx.lineWidth = 2
  roundedRect(ctx, x + width * 0.16, topY + 16, width * 0.68, height * 0.54, 3)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = 'rgba(180,210,230,.14)'
  ctx.fillRect(x + width * 0.2, topY + 22, width * 0.6, 4)
  ctx.fillStyle = '#5b6e80'
  roundedRect(ctx, x, topY, width, Math.max(8, height * 0.1), 3)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#c8553d'
  roundedRect(ctx, x + width * 0.14, topY - height * 0.16, width * 0.26, height * 0.16, 3)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#e8b84a'
  ctx.fillRect(x + width * 0.24, topY - height * 0.11, width * 0.06, 3)
  ctx.fillStyle = '#1b2c3c'
  roundedRect(ctx, x + width * 0.52, topY - height * 0.34, width * 0.32, height * 0.34, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = 'rgba(80,210,200,.55)'
  ctx.fillRect(x + width * 0.55, topY - height * 0.29, width * 0.26, height * 0.24)
}

function rackPartHeight(width: number, H: number): number {
  return Math.min(width * 0.95, H * 0.28)
}

function drawTrolley(ctx: CanvasRenderingContext2D, cx: number, floorY: number, width: number, H: number, part: TakeOnSiteData, motion?: WorkshopFitMotion) {
  const baseH = Math.max(14, width * 0.14)
  const topY = floorY - baseH
  ctx.fillStyle = 'rgba(8,14,22,.28)'
  ctx.beginPath()
  ctx.ellipse(cx, floorY + 3, width * 0.56, baseH * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()

  for (const dx of [-width * 0.34, width * 0.34]) {
    ctx.fillStyle = '#1b2835'
    ctx.beginPath()
    ctx.arc(cx + dx, floorY - baseH * 0.1, baseH * 0.42, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#71818f'
    ctx.beginPath()
    ctx.arc(cx + dx, floorY - baseH * 0.1, baseH * 0.18, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.strokeStyle = '#405262'
  ctx.lineWidth = Math.max(3, width * 0.045)
  ctx.lineCap = 'round'
  for (const dx of [-width * 0.4, width * 0.4]) {
    ctx.beginPath()
    ctx.moveTo(cx + dx, topY)
    ctx.lineTo(cx + dx, topY - width * 0.42)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(cx - width * 0.4, topY - width * 0.42)
  ctx.lineTo(cx + width * 0.4, topY - width * 0.42)
  ctx.stroke()

  ctx.fillStyle = '#44576a'
  ctx.strokeStyle = '#172634'
  ctx.lineWidth = 2
  roundedRect(ctx, cx - width / 2, topY, width, baseH, 4)
  ctx.fill()
  ctx.stroke()
  ctx.save()
  ctx.beginPath()
  roundedRect(ctx, cx - width / 2, topY, width, baseH, 4)
  ctx.clip()
  ctx.fillStyle = '#d9a93e'
  for (let x = cx - width / 2; x < cx + width / 2; x += Math.max(12, width * 0.28)) {
    ctx.beginPath()
    ctx.moveTo(x, topY + baseH)
    ctx.lineTo(x + baseH, topY)
    ctx.lineTo(x + baseH + 6, topY)
    ctx.lineTo(x + 6, topY + baseH)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  const partHeight = rackPartHeight(width, H)
  let partVisible = !part.fitted
  let partAlpha = 1
  let partScale = 1
  if (motion && part.attachSlot) {
    if (motion.fitted) {
      const leaving = Math.min(1, motion.progress / 0.28)
      partVisible = leaving < 1
      partAlpha = 1 - leaving
      partScale = 1 - 0.12 * leaving
    } else {
      const arriving = Math.max(0, Math.min(1, (motion.progress - 0.58) / 0.42))
      partVisible = arriving > 0
      partAlpha = arriving
      partScale = 0.84 + 0.16 * arriving
    }
  }
  if (partVisible && part.attachSlot) {
    ctx.save()
    ctx.globalAlpha = partAlpha
    ctx.translate(cx, topY - 2)
    ctx.scale(partScale, partScale)
    drawSlotPart(ctx, part.attachSlot, 0, 0, partHeight)
    ctx.restore()
  } else {
    ctx.save()
    ctx.strokeStyle = part.fitted ? 'rgba(210,230,245,.24)' : 'rgba(210,230,245,.12)'
    ctx.setLineDash([7, 6])
    ctx.lineWidth = 2
    ctx.strokeRect(cx - width * 0.24, topY - partHeight - 2, width * 0.48, partHeight)
    ctx.restore()
  }
}

function drawRackLabel(ctx: CanvasRenderingContext2D, label: string, cx: number, y: number, W: number) {
  ctx.save()
  ctx.fillStyle = 'rgba(210,229,240,.55)'
  ctx.font = `700 ${Math.max(9, Math.min(11, W * 0.008))}px ui-monospace, SFMono-Regular, Menlo, monospace`
  ctx.textAlign = 'center'
  ctx.fillText(label, cx, y)
  ctx.restore()
}

function drawRocketCradle(ctx: CanvasRenderingContext2D, x: number, baseY: number, rocketHeight: number) {
  const platformW = rocketHeight * 0.62
  const platformH = Math.max(10, rocketHeight * 0.06)
  const top = baseY - platformH * 0.2
  ctx.fillStyle = 'rgba(8,14,22,.3)'
  ctx.beginPath()
  ctx.ellipse(x, top + platformH * 1.05, platformW * 0.62, platformH * 0.55, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#5b6c7d'
  ctx.lineWidth = Math.max(5, platformH * 0.42)
  ctx.lineCap = 'round'
  const hullHalf = rocketHeight * 0.135
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(x + side * platformW * 0.32, top)
    ctx.lineTo(x + side * hullHalf * 1.22, baseY - rocketHeight * 0.22)
    ctx.stroke()
  }

  for (const dx of [-platformW * 0.34, platformW * 0.34]) {
    ctx.fillStyle = '#1b2835'
    ctx.beginPath()
    ctx.arc(x + dx, top + platformH * 0.5, platformH * 0.55, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#7d8e9e'
    ctx.beginPath()
    ctx.arc(x + dx, top + platformH * 0.5, platformH * 0.22, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.fillStyle = '#4b5f72'
  ctx.strokeStyle = '#172634'
  ctx.lineWidth = 2
  roundedRect(ctx, x - platformW / 2, top, platformW, platformH, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#d9a93e'
  ctx.fillRect(x - platformW * 0.34, top + platformH * 0.28, platformW * 0.16, platformH * 0.44)
  ctx.fillRect(x + platformW * 0.18, top + platformH * 0.28, platformW * 0.16, platformH * 0.44)
}

export interface WorkshopFitMotion {
  /** The fit state the part is moving to. */
  fitted: boolean
  /** Eased transition progress, 0..1. */
  progress: number
}

export interface WorkshopRoomMotion {
  /** Hull refresh sweep, 0..1. Omitted when the hull is settled. */
  hull?: number
  /** Per-slot fit or remove animation. */
  fits?: Partial<Record<string, WorkshopFitMotion>>
  /** Roll-out lift toward the launchpad, 0..1. */
  rollout?: number
}

export interface WorkshopRoomPaintOptions {
  width: number
  height: number
  dpr: number
  portrait: boolean
  site: BaseSite
  assets: Record<string, HTMLImageElement | undefined>
  motion?: WorkshopRoomMotion
}

interface RoomGeometry {
  floorY: number
  windowRect: { x: number; y: number; w: number; h: number }
  bayRect: { x: number; y: number; w: number; h: number }
  rackWidth: number
  rackFloorY: number
}

function roomGeometry(W: number, H: number, portrait: boolean): RoomGeometry {
  const floorY = H * (portrait ? 0.7 : 0.76)
  return {
    floorY,
    windowRect: portrait
      ? { x: W * 0.06, y: H * 0.05, w: W * 0.88, h: H * 0.28 }
      : { x: W * 0.045, y: H * 0.08, w: W * 0.46, h: H * 0.56 },
    bayRect: portrait
      ? { x: W * 0.1, y: H * 0.43, w: W * 0.82, h: floorY - H * 0.43 - 4 }
      : { x: W * 0.6, y: H * 0.06, w: W * 0.37, h: floorY - H * 0.06 - 4 },
    rackWidth: Math.min(W * (portrait ? 0.085 : 0.072), portrait ? 52 : 110),
    rackFloorY: H * (portrait ? 0.78 : 0.84),
  }
}

function roomParts(site: BaseSite): TakeOnSiteData[] {
  const room = site.get(ROOM_OBJECT_ID) as TakeOnSiteData | undefined
  const roomId = room?.id ?? ROOM_OBJECT_ID
  return site.list()
    .map(object => object as TakeOnSiteData)
    .filter(part => part.kind === 'rocket-part' && part.roomPlacement?.roomId === roomId)
}

/** Static room, window and floor. Cached by the canvas so animation frames stay cheap. */
export function drawWorkshopBackdrop(ctx: CanvasRenderingContext2D, { width: W, height: H, dpr, portrait, site, assets }: WorkshopRoomPaintOptions): void {
  const geometry = roomGeometry(W, H, portrait)
  const { floorY, windowRect, bayRect } = geometry
  drawWorkshopWall(ctx, W, H, floorY, windowRect, !portrait)
  drawCeiling(ctx, W, H)
  drawBayAlcove(ctx, bayRect, W)
  drawWindow(ctx, windowRect, W, dpr, site, assets)

  const rocket = siteRocket(site)
  const rocketX = roomObjectX(rocket?.roomPlacement, portrait, W)
  const rocketBaseY = H * (portrait ? 0.78 : 0.87)
  const rocketHeight = H * (portrait ? 0.36 : 0.68)
  drawWorkshopFloor(ctx, W, H, floorY, rocketX, rocketBaseY, rocketHeight)
  if (!portrait) drawWorkbench(ctx, W * 0.02, floorY + H * 0.015, Math.min(W * 0.085, 140))

  for (const part of roomParts(site)) {
    if (!portrait && part.attachSlot) {
      const rackCx = roomObjectX(part.roomPlacement, portrait, W)
      drawRackLabel(ctx, SLOT_LABEL[part.attachSlot] ?? part.attachSlot.toUpperCase(), rackCx, geometry.rackFloorY + H * 0.055, W)
    }
  }
}

function rackSpot(part: TakeOnSiteData, portrait: boolean, W: number, H: number, geometry: RoomGeometry) {
  const baseH = Math.max(14, geometry.rackWidth * 0.14)
  return {
    x: roomObjectX(part.roomPlacement, portrait, W),
    y: geometry.rackFloorY - baseH - 2,
    size: rackPartHeight(geometry.rackWidth, H),
  }
}

const ROCKET_PART_SPOT: Record<string, { x: number; lift: number; size: number }> = {
  engine: { x: 0, lift: 0, size: 0.19 },
  'fuel-tank': { x: 0, lift: 0.43, size: 0.2 },
  'cargo-hold': { x: 0, lift: 0.29, size: 0.17 },
  'mining-laser': { x: 0, lift: 0.2, size: 0.15 },
  booster: { x: 0.12, lift: 0, size: 0.25 },
  lander: { x: 0, lift: 0.58, size: 0.19 },
}

function rocketSpot(slot: string, rocketX: number, rocketBaseY: number, rocketHeight: number) {
  const spot = ROCKET_PART_SPOT[slot] ?? { x: 0, lift: 0.3, size: 0.16 }
  return { x: rocketX + rocketHeight * spot.x, y: rocketBaseY - rocketHeight * spot.lift, size: rocketHeight * spot.size }
}

/** Trolleys, rocket, cradle, lamps and every moving part of the assembly bay. */
export function drawWorkshopActors(ctx: CanvasRenderingContext2D, { width: W, height: H, portrait, site, motion }: WorkshopRoomPaintOptions): void {
  const geometry = roomGeometry(W, H, portrait)
  const { windowRect, rackWidth, rackFloorY } = geometry
  const rocket = siteRocket(site)
  const rocketX = roomObjectX(rocket?.roomPlacement, portrait, W)
  const rocketBaseY = H * (portrait ? 0.78 : 0.87)
  const rocketHeight = H * (portrait ? 0.36 : 0.68)
  const parts = roomParts(site)
  const fits = motion?.fits

  for (const part of parts) {
    const rackCx = roomObjectX(part.roomPlacement, portrait, W)
    const fit = part.attachSlot ? fits?.[part.attachSlot] : undefined
    drawTrolley(ctx, rackCx, rackFloorY, rackWidth, H, part, fit)
  }

  if (rocket) {
    drawRocketCradle(ctx, rocketX, rocketBaseY, rocketHeight)
    const rollout = Math.max(0, Math.min(1, motion?.rollout ?? 0))
    if (rollout > 0) {
      const glow = Math.sin(Math.PI * Math.min(1, rollout * 1.15)) * 0.5
      ctx.save()
      ctx.fillStyle = `rgba(255,205,120,${glow})`
      ctx.beginPath()
      ctx.ellipse(rocketX, rocketBaseY + rocketHeight * 0.01, rocketHeight * 0.24, rocketHeight * 0.065, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    const visualFitted: string[] = []
    for (const part of parts) {
      if (!part.attachSlot) continue
      const fit = fits?.[part.attachSlot]
      const fittedNow = fit ? (fit.fitted ? fit.progress >= 0.58 : fit.progress < 0.42) : !!part.fitted
      if (fittedNow) visualFitted.push(part.attachSlot)
    }

    ctx.save()
    if (rollout > 0) {
      const step = rollout < 0.5 ? 2 * rollout * rollout : 1 - Math.pow(-2 * rollout + 2, 2) / 2
      const windowCenterX = windowRect.x + windowRect.w / 2
      const tx = (windowCenterX - rocketX) * 0.38 * step
      const ty = -rocketHeight * (0.04 + 0.12 * step)
      const scale = 1 - 0.15 * step
      ctx.globalAlpha = 1 - Math.max(0, Math.min(1, (rollout - 0.74) / 0.26))
      ctx.translate(rocketX + tx, rocketBaseY + ty)
      ctx.scale(scale, scale)
      drawRocket(ctx, { x: 0, y: 0, height: rocketHeight, fitted: visualFitted, orientation: rocket.orientation })
    } else {
      const hull = motion?.hull
      const settle = hull === undefined ? 0 : Math.sin(Math.PI * hull)
      ctx.translate(rocketX, rocketBaseY)
      const scale = 1 - settle * 0.025
      ctx.scale(scale, scale)
      drawRocket(ctx, { x: 0, y: 0, height: rocketHeight, fitted: visualFitted, orientation: rocket.orientation })
    }
    ctx.restore()

    const hull = motion?.hull
    if (rollout === 0 && hull !== undefined) {
      const edge = 0.5 - 0.5 * Math.cos(Math.PI * hull)
      const scanY = rocketBaseY - rocketHeight * (1 - edge * 0.92)
      const alpha = Math.sin(Math.PI * hull)
      ctx.save()
      const band = ctx.createLinearGradient(0, scanY - rocketHeight * 0.08, 0, scanY + rocketHeight * 0.08)
      band.addColorStop(0, 'rgba(157,231,239,0)')
      band.addColorStop(0.5, `rgba(157,231,239,${0.22 * alpha})`)
      band.addColorStop(1, 'rgba(157,231,239,0)')
      ctx.fillStyle = band
      ctx.fillRect(rocketX - rocketHeight * 0.32, scanY - rocketHeight * 0.08, rocketHeight * 0.64, rocketHeight * 0.16)
      ctx.strokeStyle = `rgba(210,248,252,${0.8 * alpha})`
      ctx.lineWidth = Math.max(1.5, W * 0.0018)
      ctx.beginPath()
      ctx.moveTo(rocketX - rocketHeight * 0.26, scanY)
      ctx.lineTo(rocketX + rocketHeight * 0.26, scanY)
      ctx.stroke()
      ctx.restore()
    }

    for (const [slot, fit] of Object.entries(fits ?? {})) {
      if (!fit) continue
      const part = parts.find(candidate => candidate.attachSlot === slot)
      if (!part) continue
      const rack = rackSpot(part, portrait, W, H, geometry)
      const target = rocketSpot(slot, rocketX, rocketBaseY, rocketHeight)
      if (fit.progress < 0.6) {
        const flight = Math.min(1, fit.progress / 0.6)
        const from = fit.fitted ? rack : target
        const to = fit.fitted ? target : rack
        const x = from.x + (to.x - from.x) * flight
        const arc = Math.sin(Math.PI * flight) * Math.min(H * 0.14, 64)
        const y = from.y + (to.y - from.y) * flight - arc
        const size = from.size + (to.size - from.size) * flight
        const alpha = flight < 0.15 ? flight / 0.15 : flight > 0.85 ? (1 - flight) / 0.15 : 1
        ctx.save()
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
        drawSlotPart(ctx, slot, x, y, size)
        ctx.restore()
      }
      if (fit.fitted && fit.progress >= 0.56) {
        const pulse = Math.max(0, Math.min(1, (fit.progress - 0.56) / 0.44))
        const radius = target.size * (0.35 + 0.5 * pulse)
        ctx.save()
        ctx.globalAlpha = (1 - pulse) * 0.85
        ctx.strokeStyle = '#9df4c8'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(target.x, target.y - target.size * 0.4, radius, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }
  }

  if (!portrait) {
    drawLamp(ctx, W * 0.64, H * 0.14, W)
    drawLamp(ctx, W * 0.9, H * 0.19, W)
  }
}

/** Draw the Workshop interior, its site window and the rocket/parts read from the site. */
export function drawWorkshopRoom(ctx: CanvasRenderingContext2D, options: WorkshopRoomPaintOptions): void {
  drawWorkshopBackdrop(ctx, options)
  drawWorkshopActors(ctx, options)
}

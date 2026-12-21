/**
 * Procedural rocket and part painters shared by the Workshop room canvas and
 * the Launchpad site view. One definition draws the hull, orientation marks
 * and every fitted part in both views.
 */

const ROCKET_ART = {
  outline: '#142635',
  blue: '#2f6fae',
  blueDark: '#1f4f82',
  teal: '#2bb3ae',
  steel: '#46586a',
  steelDark: '#2c3a48',
  amber: '#f0b449',
}

type RocketFitted = readonly string[] | ReadonlySet<string>

function hasFitted(fitted: RocketFitted, id: string): boolean {
  return Array.isArray(fitted)
    ? (fitted as readonly string[]).includes(id)
    : (fitted as ReadonlySet<string>).has(id)
}

export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

function drawBoosterUnit(ctx: CanvasRenderingContext2D, side: number, topY: number, bottomY: number, width: number): void {
  const cx = side * 20
  const half = width / 2
  const bodyTop = topY + 12
  ctx.fillStyle = ROCKET_ART.steelDark
  ctx.strokeStyle = ROCKET_ART.outline
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx - half * 0.55, bottomY - 7)
  ctx.lineTo(cx - half * 0.95, bottomY)
  ctx.lineTo(cx + half * 0.95, bottomY)
  ctx.lineTo(cx + half * 0.55, bottomY - 7)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  const grad = ctx.createLinearGradient(cx - half, 0, cx + half, 0)
  grad.addColorStop(0, '#b6cee0')
  grad.addColorStop(0.35, '#f4f9fc')
  grad.addColorStop(0.75, '#dcebf5')
  grad.addColorStop(1, '#a3bfd4')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(cx - half, bottomY - 6)
  ctx.lineTo(cx - half, bodyTop + 6)
  ctx.quadraticCurveTo(cx - half, bodyTop, cx - half * 0.55, bodyTop - 4)
  ctx.quadraticCurveTo(cx, bodyTop - 14, cx + half * 0.55, bodyTop - 4)
  ctx.quadraticCurveTo(cx + half, bodyTop, cx + half, bodyTop + 6)
  ctx.lineTo(cx + half, bottomY - 6)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = ROCKET_ART.blue
  ctx.fillRect(cx - half + 1, bodyTop + 15, width - 2, 6)
  ctx.fillStyle = ROCKET_ART.teal
  ctx.fillRect(cx - half + 1, bottomY - 22, width - 2, 3)
  ctx.strokeStyle = 'rgba(20,38,53,.35)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cx - half + 1, bodyTop + 36)
  ctx.lineTo(cx + half - 1, bodyTop + 36)
  ctx.stroke()
}

interface RocketPaintOptions {
  x: number
  y: number
  height: number
  fitted: RocketFitted
  orientation?: string
}

/** Draw the full rocket at its base anchor. Parts are separate shapes from `fitted` slot ids. */
export function drawRocket(ctx: CanvasRenderingContext2D, { x, y, height, fitted, orientation = 'east' }: RocketPaintOptions): void {
  const scale = height / 100
  const has = (id: string) => hasFitted(fitted, id)
  const hatchSide = orientation === 'west' ? -1 : 1
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)

  ctx.fillStyle = 'rgba(8,14,22,.32)'
  ctx.beginPath()
  ctx.ellipse(0, 2, 25, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  if (has('booster')) {
    drawBoosterUnit(ctx, -1, -72, 0, 10)
    drawBoosterUnit(ctx, 1, -72, 0, 10)
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 3
    for (const yy of [-58, -30]) {
      ctx.beginPath()
      ctx.moveTo(-13, yy)
      ctx.lineTo(-15, yy)
      ctx.moveTo(13, yy)
      ctx.lineTo(15, yy)
      ctx.stroke()
    }
  }

  if (has('engine')) {
    ctx.fillStyle = '#3c4d5f'
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(-5, -13)
    ctx.lineTo(-9, 0)
    ctx.lineTo(9, 0)
    ctx.lineTo(5, -13)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(240,180,90,.38)'
    ctx.beginPath()
    ctx.ellipse(0, -0.6, 6.2, 1.8, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(210,230,245,.35)'
    ctx.lineWidth = 1.1
    for (const dx of [-4, 0, 4]) {
      ctx.beginPath()
      ctx.moveTo(dx * 0.7, -11)
      ctx.lineTo(dx, -1.5)
      ctx.stroke()
    }
  } else {
    // A hull without an engine upgrade still ends in a service skirt, so it sits on its mount instead of hovering above it.
    ctx.fillStyle = ROCKET_ART.steelDark
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(-12, -11)
    ctx.lineTo(-9, 0)
    ctx.lineTo(9, 0)
    ctx.lineTo(12, -11)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.steel
    ctx.beginPath()
    ctx.ellipse(0, -0.8, 7.5, 1.6, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  const hullGrad = ctx.createLinearGradient(-12, 0, 12, 0)
  hullGrad.addColorStop(0, '#b6cfe1')
  hullGrad.addColorStop(0.22, '#f2f8fc')
  hullGrad.addColorStop(0.56, '#e4eff7')
  hullGrad.addColorStop(0.86, '#bad2e4')
  hullGrad.addColorStop(1, '#9fbcd2')
  ctx.fillStyle = hullGrad
  ctx.strokeStyle = ROCKET_ART.outline
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.moveTo(-12, -10)
  ctx.lineTo(-12, -75)
  ctx.quadraticCurveTo(-12, -82, -5, -82)
  ctx.lineTo(5, -82)
  ctx.quadraticCurveTo(12, -82, 12, -75)
  ctx.lineTo(12, -10)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.save()
  ctx.beginPath()
  ctx.rect(-11, -81, 22, 72)
  ctx.clip()
  ctx.fillStyle = ROCKET_ART.blue
  ctx.fillRect(-12, -77, 24, 6)
  ctx.fillRect(-12, -24, 24, 5)
  ctx.fillStyle = ROCKET_ART.teal
  ctx.fillRect(-12, -27, 24, 2)
  ctx.fillStyle = 'rgba(255,255,255,.35)'
  ctx.fillRect(-7.5, -76, 2.2, 6)
  ctx.restore()

  ctx.strokeStyle = 'rgba(20,38,53,.32)'
  ctx.lineWidth = 1
  for (const yy of [-30, -47, -64]) {
    ctx.beginPath()
    ctx.moveTo(-11, yy)
    ctx.lineTo(11, yy)
    ctx.stroke()
  }

  if (has('fuel-tank')) {
    ctx.fillStyle = 'rgba(47,111,174,.18)'
    ctx.strokeStyle = ROCKET_ART.blue
    ctx.lineWidth = 1.4
    roundedRect(ctx, -6.5, -61, 13, 17, 3.2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.blue
    ctx.beginPath()
    ctx.arc(-2.4, -52.5, 1.7, 0, Math.PI * 2)
    ctx.arc(2.4, -52.5, 1.7, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(20,38,53,.5)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(-4.5, -58)
    ctx.lineTo(4.5, -58)
    ctx.stroke()
  }

  if (has('cargo-hold')) {
    ctx.fillStyle = '#d7e4ee'
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 1.6
    roundedRect(ctx, -8, -43, 16, 12, 3)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.amber
    ctx.fillRect(-8, -39, 16, 2.2)
    ctx.fillStyle = 'rgba(47,111,174,.4)'
    ctx.fillRect(-5, -36, 10, 3.2)
  }

  if (has('mining-laser')) {
    ctx.fillStyle = '#2c4254'
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 1.6
    roundedRect(ctx, -9, -29, 18, 7.5, 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#7ff0dc'
    ctx.fillRect(-6, -26.4, 12, 2.2)
    ctx.fillStyle = '#e8f7ff'
    ctx.beginPath()
    ctx.arc(-8.2, -25.2, 1.2, 0, Math.PI * 2)
    ctx.arc(8.2, -25.2, 1.2, 0, Math.PI * 2)
    ctx.fill()
  }

  if (has('lander')) {
    ctx.fillStyle = '#f6e2b0'
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 1.8
    roundedRect(ctx, -6.2, -74, 12.4, 12.5, 3)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.amber
    ctx.fillRect(-5.2, -66.8, 10.4, 2.4)
    ctx.fillStyle = '#2e5c7c'
    ctx.beginPath()
    ctx.arc(-2.3, -70.2, 1.15, 0, Math.PI * 2)
    ctx.arc(2.3, -70.2, 1.15, 0, Math.PI * 2)
    ctx.fill()
  }

  const noseGrad = ctx.createLinearGradient(-12, 0, 12, 0)
  noseGrad.addColorStop(0, '#b9d4e6')
  noseGrad.addColorStop(0.4, '#f4f9fc')
  noseGrad.addColorStop(0.8, '#cfe2ef')
  noseGrad.addColorStop(1, '#a8c4d8')
  ctx.fillStyle = noseGrad
  ctx.strokeStyle = ROCKET_ART.outline
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.moveTo(-12, -81)
  ctx.quadraticCurveTo(-11.5, -93, -1.6, -99.5)
  ctx.quadraticCurveTo(0, -101, 1.6, -99.5)
  ctx.quadraticCurveTo(11.5, -93, 12, -81)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(-12, -81)
  ctx.quadraticCurveTo(-11.5, -93, -1.6, -99.5)
  ctx.quadraticCurveTo(0, -101, 1.6, -99.5)
  ctx.quadraticCurveTo(11.5, -93, 12, -81)
  ctx.closePath()
  ctx.clip()
  ctx.fillStyle = ROCKET_ART.blue
  ctx.beginPath()
  ctx.moveTo(-12, -96)
  ctx.quadraticCurveTo(0, -95, 12, -96)
  ctx.lineTo(12, -110)
  ctx.lineTo(-12, -110)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = ROCKET_ART.teal
  ctx.fillRect(-11.5, -84, 23, 2.2)

  // Orientation: hatch, ladder and pennant follow the rocket's facing.
  const hx = hatchSide * 9.1
  ctx.fillStyle = ROCKET_ART.blueDark
  ctx.strokeStyle = ROCKET_ART.outline
  ctx.lineWidth = 1.6
  roundedRect(ctx, hx - 3.1, -44, 6.2, 10, 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = 'rgba(170,230,255,.75)'
  roundedRect(ctx, hx - 1.8, -42.4, 3.6, 4.2, 1)
  ctx.fill()
  ctx.strokeStyle = '#5d6f80'
  ctx.lineWidth = 1.1
  for (let i = 0; i < 7; i++) {
    const ly = -42 + i * 3.4
    ctx.beginPath()
    ctx.moveTo(hatchSide * 12.2, ly)
    ctx.lineTo(hatchSide * 14.8, ly)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(hatchSide * 13.5, -43)
  ctx.lineTo(hatchSide * 13.5, -21)
  ctx.stroke()

  ctx.strokeStyle = ROCKET_ART.outline
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(0, -101)
  ctx.lineTo(0, -109)
  ctx.stroke()
  ctx.fillStyle = ROCKET_ART.amber
  ctx.beginPath()
  ctx.moveTo(0, -109)
  ctx.lineTo(hatchSide * 9, -106)
  ctx.lineTo(0, -103)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.restore()
}

/** Draw one Workshop station part standing on its rack, in local slot coordinates. */
export function drawSlotPart(ctx: CanvasRenderingContext2D, slot: string, x: number, baseY: number, height: number): void {
  ctx.save()
  ctx.translate(x, baseY)
  if (slot === 'booster') {
    const scale = height / 74
    ctx.scale(scale, scale)
    drawBoosterUnit(ctx, -1, -72, 0, 10)
    drawBoosterUnit(ctx, 1, -72, 0, 10)
    ctx.restore()
    return
  }
  const scale = height / 70
  ctx.scale(scale, scale)
  ctx.strokeStyle = ROCKET_ART.outline
  ctx.lineWidth = 2.2
  if (slot === 'engine') {
    ctx.fillStyle = '#3c4d5f'
    ctx.beginPath()
    ctx.moveTo(-12, -42)
    ctx.lineTo(-20, 0)
    ctx.lineTo(20, 0)
    ctx.lineTo(12, -42)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(240,180,90,.38)'
    ctx.beginPath()
    ctx.ellipse(0, -1.5, 14, 3.2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#5b6e80'
    roundedRect(ctx, -16, -52, 32, 11, 3)
    ctx.fill()
    ctx.stroke()
  } else if (slot === 'fuel-tank') {
    const grad = ctx.createLinearGradient(-15, 0, 15, 0)
    grad.addColorStop(0, '#b6cee0')
    grad.addColorStop(0.35, '#f4f9fc')
    grad.addColorStop(1, '#a3bfd4')
    ctx.fillStyle = grad
    roundedRect(ctx, -15, -70, 30, 70, 10)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.blue
    ctx.fillRect(-15, -58, 30, 6)
    ctx.fillRect(-15, -20, 30, 5)
    ctx.fillStyle = ROCKET_ART.teal
    ctx.fillRect(-15, -25, 30, 2)
    ctx.fillStyle = ROCKET_ART.blue
    ctx.beginPath()
    ctx.arc(-5, -38, 3.2, 0, Math.PI * 2)
    ctx.arc(5, -38, 3.2, 0, Math.PI * 2)
    ctx.fill()
  } else if (slot === 'cargo-hold') {
    ctx.fillStyle = '#d7e4ee'
    roundedRect(ctx, -21, -58, 42, 58, 4)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.amber
    ctx.fillRect(-21, -44, 42, 6)
    ctx.fillStyle = '#2f6fae'
    ctx.fillRect(-13, -34, 26, 22)
    ctx.strokeStyle = 'rgba(20,38,53,.55)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(-9, -23)
    ctx.lineTo(9, -23)
    ctx.stroke()
  } else if (slot === 'mining-laser') {
    ctx.fillStyle = '#2c4254'
    roundedRect(ctx, -15, -68, 30, 30, 4)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#7ff0dc'
    ctx.beginPath()
    ctx.arc(0, -53, 8, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#3c5164'
    roundedRect(ctx, -18, -38, 36, 22, 5)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.teal
    ctx.fillRect(-10, -31, 20, 5)
  } else if (slot === 'lander') {
    ctx.strokeStyle = '#5b6c7d'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * 11, -24)
      ctx.lineTo(side * 24, 0)
      ctx.stroke()
    }
    ctx.strokeStyle = ROCKET_ART.outline
    ctx.lineWidth = 2.2
    ctx.fillStyle = '#f6e2b0'
    roundedRect(ctx, -16, -52, 32, 30, 7)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = ROCKET_ART.amber
    ctx.fillRect(-16, -34, 32, 4)
    ctx.fillStyle = '#2e5c7c'
    ctx.beginPath()
    ctx.arc(-6, -43, 3.4, 0, Math.PI * 2)
    ctx.arc(6, -43, 3.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#5b6c7d'
    ctx.fillRect(-25, -3, 12, 3)
    ctx.fillRect(13, -3, 12, 3)
  }
  ctx.restore()
}

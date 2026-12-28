/**
 * Practice-only art adapter for the pinned Takeon isometric renderer.
 * Decorations replace its existing deterministic decorative scatter; no
 * simulated materials, ore rolls, physics, placement or save state change.
 * Fall back to the original method if an upgraded renderer lacks the hook.
 */
const ART = ['rock_cluster', 'rock_boulder', 'scree'] as const
type Art = readonly HTMLImageElement[]
export async function loadPracticeSurfaceArt(): Promise<Art | null> {
  try {
    return await Promise.all(ART.map(async key => {
      const image = new Image()
      image.src = `/game/assets/terrain/${key}.png`
      await image.decode()
      return image
    }))
  } catch { return null }
}

type Point = { x: number; y: number }
type Project = (u: number, v: number, z: number) => Point
type ColumnPainter = (ctx: CanvasRenderingContext2D, u: number, v: number, project: Project, scale: number, cheap?: boolean) => void
interface DetailRenderer {
  kind?: string
  drawDoodad?: (ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, wx: number, wy: number, material: number, bright: number) => void
  drawColumnV?: ColumnPainter
  strokeTilePolygon?: (x:number,y:number,colour:string) => void
  toWorld?: (u: number, v: number) => Point
  heightV?: (u: number, v: number) => number
  tileCorners?: (u: number, v: number, h: number) => [number, number, number, number]
  sim?: { world?: { get: (x: number, y: number, z: number) => number } }
  terrainLayer?: { invalidateAll?: () => void }
}
export function installPracticeSurfaceDetail(renderer: unknown, art: Art): boolean {
  const r = renderer as DetailRenderer
  // This is a versioned visual-only adapter; don't touch other renderer types
  // or prototypes (account-backed fields keep the existing art).
  if (!r || r.kind !== 'iso' || typeof r.drawDoodad !== 'function' || art.length !== ART.length) return false
  const original = r.drawDoodad.bind(r)
  r.drawDoodad = (ctx, x, y, scale, wx, wy, material, bright) => {
    // Actual ore is rendered using Takeon's mineral art/palette as before.
    if (material >= 32 && material < 48) { original(ctx,x,y,scale,wx,wy,material,bright); return }
    const hash = (Math.imul(wx + 1, 73856093) ^ Math.imul(wy + 1, 19349663)) >>> 0
    const variant = hash % art.length
    const image = art[variant]
    if (!image?.naturalWidth) { original(ctx,x,y,scale,wx,wy,material,bright); return }
    const w = (variant === 2 ? 35 : 23) * (0.85 + (hash % 11) / 20) * scale
    const h = w * image.naturalHeight / image.naturalWidth
    ctx.save()
    ctx.fillStyle = 'rgba(35,31,30,.20)'
    ctx.beginPath(); ctx.ellipse(x+2*scale,y+.5*scale,w*.4,w*.13,0,0,Math.PI*2); ctx.fill()
    ctx.globalAlpha = .96
    ctx.drawImage(image,x-w/2,y-h*.78,w,h)
    ctx.restore()
  }
  // The native adjacent-facing ring can disagree with the actual remote
  // prospect selection while driving. Keep the engine's live mining pulse,
  // but remove only this redundant non-selected white ring in practice.
  if(r.strokeTilePolygon){
    const strokeTile=r.strokeTilePolygon.bind(r)
    r.strokeTilePolygon=(x,y,colour)=>{if(colour!=='rgba(255,255,255,0.35)')strokeTile(x,y,colour)}
  }
  installRegolithDetail(r)
  r.terrainLayer?.invalidateAll?.()
  return true
}

// Seeded periodic, coherent noise. This is only a raster material layer;
// it does not generate obstacles, change geometry, or identify hidden ores.
function lattice(x: number, y: number, period: number) {
  const a = ((x % period) + period) % period
  const b = ((y % period) + period) % period
  let h = (Math.imul(a + 173, 374761393) ^ Math.imul(b + 937, 668265263)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}
function noise(x: number, y: number, period: number) {
  const i = Math.floor(x), j = Math.floor(y)
  const sx = x-i, sy = y-j
  const a = sx*sx*(3-2*sx), b = sy*sy*(3-2*sy)
  const lerp = (p: number, q: number, t: number) => p+(q-p)*t
  return lerp(lerp(lattice(i,j,period),lattice(i+1,j,period),a),lerp(lattice(i,j+1,period),lattice(i+1,j+1,period),a),b) / 4294967296
}
const MAP_SIZE = 512, MAP_TILES = 32, CELL = MAP_SIZE / MAP_TILES
function regolithTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = MAP_SIZE
  const g = canvas.getContext('2d')
  if (!g) return null
  const data = g.createImageData(MAP_SIZE,MAP_SIZE)
  for (let y=0;y<MAP_SIZE;y++) for (let x=0;x<MAP_SIZE;x++) {
    const k = (p:number) => noise(x*p/MAP_SIZE,y*p/MAP_SIZE,p)-.5
    const broad = .68*k(5)+.45*k(13)+.23*k(36)
    const grain = .14*k(112)+.055*(lattice(x,y,MAP_SIZE)/4294967296-.5)
    const v = broad+grain, offset=(y*MAP_SIZE+x)*4
    const light = v>0
    data.data[offset]=light?222:59; data.data[offset+1]=light?213:54; data.data[offset+2]=light?196:49
    data.data[offset+3]=Math.round(Math.min(.37,Math.abs(v)*.92)*255)
  }
  g.putImageData(data,0,0)
  return canvas
}
function installRegolithDetail(r:DetailRenderer) {
  if (!r.drawColumnV || !r.toWorld || !r.heightV || !r.tileCorners || !r.sim?.world) return
  const texture=regolithTexture()
  if(!texture)return
  const original = r.drawColumnV.bind(r)
  r.drawColumnV = (g,u,v,proj,scale,cheap) => {
    // Suppress only the stock survey mesh in the isolated exploration field.
    // Restoration is immediate; other geometry strokes are untouched.
    const stroke = g.stroke as (this:CanvasRenderingContext2D,path?:Path2D)=>void
    g.stroke = function(path?:Path2D) {
      if (typeof g.strokeStyle==='string' && /^rgba\(\s*186,\s*214,\s*230,/.test(g.strokeStyle)) return
      if (path) stroke.call(g,path)
      else stroke.call(g)
    } as typeof g.stroke
    try { original(g,u,v,proj,scale,cheap) } finally { g.stroke=stroke }
    if(cheap)return
    const h=r.heightV!(u,v)
    if(h<0)return
    const w=r.toWorld!(u,v), m=r.sim!.world!.get(w.x,w.y,h)
    if(m>=32&&m<48)return // preserve true exposed minerals and their contrast
    const z=r.tileCorners!(u,v,h)
    const a=proj(u-.5,v-.5,z[0]), b=proj(u+.5,v-.5,z[1])
    const c=proj(u+.5,v+.5,z[2]), d=proj(u-.5,v+.5,z[3])
    const sx=((Math.round(w.x)%MAP_TILES+MAP_TILES)%MAP_TILES)*CELL
    const sy=((Math.round(w.y)%MAP_TILES+MAP_TILES)%MAP_TILES)*CELL
    g.save()
    g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.lineTo(c.x,c.y);g.lineTo(d.x,d.y);g.closePath();g.clip()
    // Project texture onto the actual smoothed surface plane. The tile
    // clip respects real terrain boundaries; low alpha keeps rocks readable.
    g.transform(b.x-a.x,b.y-a.y,d.x-a.x,d.y-a.y,a.x,a.y)
    g.drawImage(texture,sx,sy,CELL,CELL,0,0,1,1)
    g.restore()
  }
}

import { fieldProfile, notificationPriority, fieldScene, stepTurn, cruiseVelocity, seeded, oreLayout, targetAt } from './field-model.js';
export { FIELD_PROFILES, fieldProfile, notificationPriority, fieldScene, stepTurn, cruiseVelocity, seeded, oreLayout, targetAt } from './field-model.js';
/** Fictional arcade mining: renderer + local attempt simulation only.
 * The existing campaign component owns charges, onCollect, settlement and parts.
 */
const root = '/sector-mining/assets/';
const timeout = (promise, ms = 15000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(Error('Sector assets timed out')), ms);
  promise.then(v => {
    clearTimeout(timer);
    resolve(v);
  }, e => {
    clearTimeout(timer);
    reject(e);
  });
});
const image = src => timeout(new Promise((resolve, reject) => {
  const im = new Image();
  im.onload = () => resolve(im);
  im.onerror = reject;
  im.src = root + src;
}));
function externalImage(src) {
  return timeout(new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  }));
}
let cache;
async function assets() {
  if (!cache) cache = Promise.all([timeout(fetch(root + 'terrain.json').then(r => {
    if (!r.ok) throw Error('Sector data unavailable');
    return r.json();
  })), image('terrain.png'), externalImage('/art/scenes/arcade/vehicles/parts/light-upper-right.png'), ...Array.from({
    length: 12
  }, (_, i) => externalImage('/art/scenes/arcade/vehicles/exhaust/plume-' + String(i).padStart(2, '0') + '.png')), image('iron.png'), image('silicon.png'), image('silicon.png'), image('cobalt.png')]).catch(e => {
    cache = null;
    throw e;
  });
  return cache;
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function tintedSprite(src, tone) {
  const c = makeCanvas(src.width, src.height),
    g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = tone;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}
function rotateShip(src) {
  const c = makeCanvas(src.height, src.width),
    g = c.getContext('2d');
  g.translate(c.width, 0);
  g.rotate(Math.PI / 2);
  g.drawImage(src, 0, 0);
  return c;
}
function drawFieldTexture(original, base, scene, profile) {
  if (!profile) return original;
  // Preserve the approved hand-painted substrate and strata. The authored surface
  // geometry controls both where the art is rendered AND collision/ore position.
  const c = makeCanvas(base.width, base.height),
    g = c.getContext('2d');
  for (let x = 0; x < base.width; x += 2) {
    const shift = scene.profile[x] - base.profile[x];
    g.drawImage(original, x, 0, Math.min(2, base.width - x), base.height, x, shift, Math.min(2, base.width - x), base.height);
    if (shift < 0) g.drawImage(original, x, base.height - 10, Math.min(2, base.width - x), 10, x, base.height + shift, Math.min(2, base.width - x), -shift + 1);
  }
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = .47;
  g.fillStyle = profile.tone;
  g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = .26;
  const shade = g.createLinearGradient(0, base.top, 0, base.height);
  shade.addColorStop(0, 'transparent');
  shade.addColorStop(.65, profile.shade);
  shade.addColorStop(1, profile.shade);
  g.fillStyle = shade;
  g.fillRect(0, 0, c.width, c.height);
  g.restore();
  return c;
}
async function worldAssets(mission, base, original, ship, oreArt) {
  const scene = fieldScene(base, mission),
    profile = fieldProfile(mission);
  if (!profile) return {
    scene,
    terrain: original,
    ship,
    oreArt
  };
  const sprite = mission.rocket === 'surveyor' ? rotateShip(await externalImage('/art/scenes/arcade/vehicles/workshop/capsule-upper-up.png')) : mission.rocket === 'prospector' ? await externalImage('/art/scenes/arcade/vehicles/06-transfer-craft-right.png') : ship;
  const [ice, nickel] = await Promise.all([externalImage('/game/assets/mining/deposit_ice.png'), image('silicon.png')]);
  return {
    scene,
    terrain: drawFieldTexture(original, base, scene, profile),
    ship: sprite,
    oreArt: {
      ...oreArt,
      ice,
      nickel,
      copper: tintedSprite(oreArt.iron, '#4bc9c68a'),
      carbon: tintedSprite(oreArt.iron, '#303b479d')
    }
  };
}
export async function mountMining(host, opts, signal) {
  const [base, original, baseShip, ...all] = await assets(),
    mission = opts.mission;
  const flames = all.slice(0, 12),
    field = fieldProfile(mission);
  const {
    scene,
    terrain,
    ship,
    oreArt
  } = await worldAssets(mission, base, original, baseShip, {
    iron: all[12],
    silicon: all[13],
    aluminium: all[14],
    cobalt: all[15]
  });
  if (signal.aborted) return () => {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;';
  canvas.setAttribute('aria-label', 'Live mining sector');
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d'),
    cue = document.createElement('div');
  cue.className = 'sector-entry-cue';
  cue.setAttribute('role', 'status');
  cue.hidden = true;
  host.appendChild(cue);
  const notice = document.createElement('div');
  notice.className = 'sector-hazard-cue';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  host.appendChild(notice);
  const warn = document.createElement('div');
  warn.className = 'sector-hazard-warning';
  warn.setAttribute('role', 'status');
  warn.setAttribute('aria-live', 'polite');
  warn.hidden = true;
  host.appendChild(warn);
  const helm = document.createElement('div');
  helm.className = 'sector-helm-help';
  helm.setAttribute('aria-live', 'polite');
  helm.textContent = 'WASD or arrows · movement';
  host.appendChild(helm);
  host.dataset.field = field?.kind ?? 'lunar';
  host.dataset.terrain = mission.terrain;
  const rng = seeded(mission.seed ^ 0x51cb),
    ores = oreLayout(scene, mission);
  const imageGround = worldX => scene.profile[Math.max(0, Math.min(scene.width - 1, Math.floor(worldX)))];
  let w = 0,
    h = 0,
    origin = 0,
    sy = 1,
    x = mission.id === 'lunar-silicates' ? 1380 : 180,
    y = 0,
    face = 1,
    angle = 0,
    yaw = 0,
    dx = 0,
    dy = 0,
    camera = 0,
    sector = -1,
    sectorUntil = 0,
    noticeUntil = 0,
    last = 0,
    sim = 0,
    frameId = 0,
    cueKey = '',
    beamUntil = 0,
    stunUntil = 0,
    meteorNext = 4.4,
    meteorCount = 0,
    impactCount = 0,
    hitCount = 0,
    shotCount = 0,
    collectCount = 0,
    hazardGraceUntil = 0;
  let meteors = [],
    debris = [],
    impacts = [];
  const ground = worldX => origin + imageGround(worldX) * sy;
  const depth = o => o.depth * sy;
  const reach = () => (132 + Math.max(0, mission.laserTier - 1) * 35) * (h < 460 ? .78 : 1);
  const yMin = () => h < 460 ? 64 : 82;
  const ceiling = worldX => ground(worldX) - 24;
  const safeMin = worldX => Math.max(5, Math.min(yMin(), ceiling(worldX) - 35));
  const clampY = () => {
    y = Math.max(safeMin(x), Math.min(ceiling(x), y));
  };
  function resize() {
    w = host.clientWidth;
    h = host.clientHeight;
    const d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, w * d);
    canvas.height = Math.max(1, h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    sy = Math.min(1, Math.max(.35, (h - 230) / 380));
    const deepest = Math.max(...ores.map(o => imageGround(o.x) + o.depth));
    origin = Math.min(h * .58, h - (w < h ? 218 : 171) - deepest * sy);
    if (!y) y = ground(x) - (mission.descent ? 110 : 67) * (h < 460 ? .62 : 1);
    clampY();
  }
  function showNotice(text, t = sim) {
    notice.textContent = text;
    noticeUntil = t + 1.6;
  }
  function updateSector(i) {
    sector = i;
    const a = scene.sectors[i];
    cue.innerHTML = '<strong>' + a.name + '</strong><small>' + a.cue + '</small>';
    sectorUntil = sim + 2.2;
    host.dataset.sector = String(i + 1);
  }
  function moveHorizontal(nudge) {
    if (sim < stunUntil) return;
    const candidate = Math.max(48, Math.min(scene.width - 48, x + nudge));
    // Follow continuous terrain contact instead of rejecting the entire direction at a ridge.
    // Sweep the short step to preserve clearance over local crests.
    const from = x,
      steps = Math.max(1, Math.ceil(Math.abs(candidate - from) / 4));
    let limit = ceiling(from);
    for (let i = 1; i <= steps; i++) limit = Math.min(limit, ceiling(from + (candidate - from) * i / steps));
    if (y > limit) {
      y = limit;
      if (sim >= noticeUntil) {
        showNotice('Surface contact · climb to gain height');
      }
    }
    x = candidate;
    clampY();
  }
  function setDir(axis, v) {
    v = Math.sign(v);
    if (v) helm.textContent = axis === 'x' ? v > 0 ? 'Travel right →' : '← Travel left' : v > 0 ? '↓ Descend · reach deeper ore' : '↑ Climb · gain clearance';else if (!dx && !dy) helm.textContent = 'WASD or arrows · movement';
    if (axis === 'x') {
      if (v && v !== dx) {
        face = v;
        moveHorizontal(v * 32);
      }
      dx = v;
    } else {
      if (v && v !== dy) {
        y += v * 17;
        clampY();
        if (v > 0 && y >= ceiling(x) - .1) showNotice('Surface contact · climb to gain height');
      }
      dy = v;
    }
  }

  // targetAt expects CSS depth, while authored depths scale with the viewport.
  const alignment = mission.seed > 10000 ? 34 : 42;
  function currentTarget() {
    const needed = new Set(opts.neededMineralsRef?.current);
    needed.alignmentTolerance = alignment;
    return targetAt(ores.map(o => ({
      ...o,
      depth: depth(o)
    })), x, y, ground, reach(), needed);
  }
  function fire() {
    if (signal.aborted) return;
    shotCount++;
    beamUntil = sim + .18;
    const targets = ores.filter(o => o.active && Math.abs(o.x - x) <= alignment && ground(o.x) + depth(o) - y <= reach()).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    const hit = targets[0];
    if (hit) {
      hit.active = false;
      collectCount++;
      opts.onCollect(hit.mineral);
      showNotice('+' + (opts.mineralMeta[hit.mineral]?.sym ?? hit.mineral));
    } else showNotice('No seam in range');
  }
  opts.steerRef.current = v => setDir('x', v);
  opts.altitudeRef.current = v => setDir('y', v);
  opts.scrollRef.current = v => setDir('x', v);
  opts.fireRef.current = fire;
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  let rand = 325;
  const random = () => (rand = Math.imul(rand, 1664525) + 1013904223 >>> 0) / 4294967296;
  const stars = Array.from({
    length: 230
  }, () => [random(), random(), .5 + random() * 1.1, .18 + random() * .40]);
  function meteor() {
    // Telegraph ahead; early tutorial never targets the launch position or an essential visible seam.
    const space = mission.descent || mission.seed > 10000 ? 1 : 0;
    const lower = Math.max(80, camera + 32),
      upper = Math.min(scene.width - 80, camera + w - 32),
      candidates = [];
    for (let q = lower; q <= upper; q += 12) {
      const d = (q - x) * face;
      if (d >= 120 && d <= Math.min(350, w * .64) && !ores.some(o => o.active && Math.abs(o.x - q) < 54)) candidates.push(q);
    }
    if (!candidates.length) return;
    const desired = x + face * Math.min(230, w * .48),
      target = candidates.sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired))[0];
    const life = (field?.life ?? 2.8) + rng() * .6,
      gust = field?.kind === 'dust';
    meteors.push({
      x: Math.max(lower, Math.min(upper, target + face * (gust ? 155 : 65))),
      y: Math.max(24, ground(target) - (gust ? 67 : 180)),
      target,
      born: sim,
      life,
      phase: rng() * 6.2,
      gust
    });
    meteorCount++;
    meteorNext = sim + (field ? field.meteor - (mission.seed > 10000 ? .65 : 0) : space ? 3.9 : 6.5) + rng() * 1.7;
  }
  function hitHazard(hx, hy, r, object) {
    if (object.hit || sim < hazardGraceUntil || sim < stunUntil || Math.abs(hx - x) > 36 + r || Math.abs(hy - y) > 13 + r) return;
    object.hit = true;
    hitCount++;
    stunUntil = sim + .65;
    hazardGraceUntil = sim + 1.35;
    showNotice(object.gust ? 'Gust contact · drive paused' : 'Debris hit · drive paused');
  }
  function stepHazards(dt) {
    if (sim >= meteorNext) {
      meteor();
      if (sim >= meteorNext) meteorNext = sim + 2;
    }
    meteors = meteors.filter(m => {
      const progress = Math.min(1, (sim - m.born) / m.life);
      m.cx = m.x + (m.target - m.x) * progress;
      m.cy = m.gust ? m.y + Math.sin(progress * Math.PI) * 8 : m.y + (ground(m.target) - m.y) * progress;
      hitHazard(m.cx, m.cy, m.gust ? 13 : 8, m);
      if (progress < 1) return true;
      impactCount++;
      if (m.gust) return false;
      impacts.push({
        x: m.target,
        born: sim
      });
      for (let i = 0; i < 5; i++) debris.push({
        x: m.target,
        y: ground(m.target) - 5,
        vx: (i - 2) * 29 + (rng() - .5) * 16,
        vy: -65 - rng() * 75,
        born: sim,
        r: 3 + rng() * 4
      });
      return false;
    });
    debris = debris.filter(m => {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vy += 105 * dt;
      hitHazard(m.x, m.y, m.r, m);
      return sim - m.born < 1.7 && m.y < ground(m.x) + 8;
    });
    impacts = impacts.filter(m => sim - m.born < .6);
  }
  function draw(t) {
    if (signal.aborted) return;
    const dt = Math.min(.05, Math.max(0, (t - last) / 1000));
    last = t;
    sim += dt;
    if (sim >= stunUntil) {
      const speed = Math.max(170, mission.steering * 1.9 + mission.speed * 1.5);
      const drift = field ? (mission.drift ?? 0) * field.wind * (field.kind === 'dust' ? .65 + .35 * Math.sin(sim * .95) : 1) : 0;
      if (dx) face = dx;
      // The field begins in motion and keeps a gentle forward glide. Full
      // steering, authored crosswind, collision and hazards retain their rates.
      const travel = dx ? dx * speed : cruiseVelocity(mission, face);
      moveHorizontal((travel + drift) * dt);
      host.dataset.travelSpeed = String(Math.round(travel + drift));
      if (dy) y += dy * (h < 460 ? 90 : 145) * dt;
      if (field && dx === 0 && dy === 0) helm.textContent = (field.kind === 'dust' ? 'Crosswind' : field.kind === 'ice' ? 'Ice-field drift' : 'Rubble-field drift') + ' ' + (drift < 0 ? '←' : '→') + ' · A/D or ← →';
      host.dataset.drift = String(Math.round(drift));
    }
    clampY();
    const targetAngle = dy * face * 14 * Math.PI / 180;
    angle = reduced ? targetAngle : angle + (targetAngle - angle) * Math.min(1, dt * 12);
    yaw = stepTurn(yaw, face, dt, reduced);
    const turnFraction = Math.sin(yaw),
      turnScale = Math.cos(yaw);
    const visualScale = Math.sign(turnScale || face) * Math.max(.18, Math.abs(turnScale));
    const bank = angle + turnFraction * .20;
    camera = Math.max(0, Math.min(scene.width - w, x - w * .27));
    const i = Math.max(0, Math.min(2, Math.floor(x / 1200)));
    if (i !== sector) updateSector(i);
    const wasPaused = sim - dt < stunUntil;
    stepHazards(dt);
    if (wasPaused && sim >= stunUntil) {
      showNotice('Drive recovered · steer again');
    }
    const warning = meteors.filter(m => !m.hit).sort((a, b) => Math.abs(a.target - x) - Math.abs(b.target - x))[0];
    const messagePriority = notificationPriority(sim, warning, noticeUntil, sectorUntil);
    cue.hidden = messagePriority !== 'sector';
    notice.hidden = messagePriority !== 'notice';
    cue.classList.toggle('show', !cue.hidden);
    notice.classList.toggle('show', !notice.hidden);
    warn.hidden = messagePriority !== 'warning';
    if (warning) {
      const seconds = Math.max(1, Math.ceil(warning.born + warning.life - sim));
      const message = '⚠ ' + (field?.notice ?? 'Meteor ahead') + ' · ' + seconds + 's · steer clear';
      if (warn.textContent !== message) warn.textContent = message;
    }
    const target = currentTarget(),
      status = target ? target.aligned && !target.within ? 'descend' : target.ready ? 'ready' : 'align' : 'none',
      key = (target?.ore.mineral ?? '') + status + (target ? target.ore.x < x ? 'left' : 'right' : '');
    const dir = target && target.ore.x < x ? 'left' : 'right';
    host.dataset.direction = dir;
    if (key !== cueKey) {
      cueKey = key;
      opts.onTargetCueRef.current?.(target?.ore.mineral ?? null, !!target?.ready, status, dir);
    }
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, field?.sky[0] ?? '#07111a');
    grad.addColorStop(.7, field?.sky[1] ?? '#111e27');
    grad.addColorStop(1, field?.sky[2] ?? '#15252e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (const [a, b, r, o] of stars) {
      let sx = ((a * (w + 200) - camera * .045) % (w + 200) + w + 200) % (w + 200) - 100;
      ctx.globalAlpha = field?.kind === 'dust' ? o * .23 : o;
      ctx.fillStyle = field?.kind === 'dust' ? '#ead8b9' : '#c6dbe4';
      ctx.beginPath();
      ctx.arc(sx, b * h * .72, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (field?.kind === 'dust') {
      // Lightweight airborne dust ribbons, not a new screen or static backdrop.
      ctx.strokeStyle = 'rgba(225,203,175,.12)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 24; i++) {
        const px = ((i * 117 + sim * 28 + camera * .1) % (w + 60) + w + 60) % (w + 60) - 30,
          py = 38 + i * 43 % Math.max(40, h * .45);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 16 + i % 8, py + 2);
        ctx.stroke();
      }
    }
    const top = origin - scene.top * sy;
    ctx.drawImage(terrain, camera, 0, Math.min(w, scene.width - camera), scene.height, 0, top, Math.min(w, scene.width - camera), scene.height * sy);
    const bottom = top + scene.height * sy;
    if (bottom < h) ctx.drawImage(terrain, camera, scene.height - 65, Math.min(w, scene.width - camera), 65, 0, bottom, Math.min(w, scene.width - camera), h - bottom);
    let maxOreY = 0;
    for (const ore of ores) {
      if (!ore.active) continue;
      const sx = ore.x - camera;
      if (sx < -30 || sx > w + 30) continue;
      const py = ground(ore.x) + depth(ore);
      maxOreY = Math.max(maxOreY, py + 15);
      ctx.fillStyle = field?.shade ?? '#425158';
      ctx.beginPath();
      ctx.ellipse(sx, py, 25, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      const im = oreArt[ore.mineral] ?? oreArt.iron;
      ctx.drawImage(im, sx - 22, py - 13, 44, 26);
      if (sx >= 0 && sx <= w) {
        const lx = Math.max(27, Math.min(w - 27, sx));
        const label = (opts.mineralMeta[ore.mineral]?.sym ?? ore.mineral) + ' ×1';
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#253642';
        ctx.strokeText(label, lx, py - 19);
        ctx.fillStyle = target?.ore.id === ore.id && target.ready ? '#b7f1d5' : '#e0edf1';
        ctx.fillText(label, lx, py - 19);
      }
    }
    for (const m of meteors) {
      const sx = m.cx - camera,
        gy = ground(m.target);
      if (m.gust) {
        // A real, telegraphed crosswind cloud drifts laterally at ship height; this
        // is not a reskinned rock. The common collision/recovery handles contact.
        ctx.save();
        ctx.strokeStyle = '#e2c6a1';
        ctx.globalAlpha = .7;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(m.target - camera, m.y, 33, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 8; i++) {
          const dx = Math.sin(i * 1.82 + m.phase) * 20,
            dy = Math.cos(i * 1.27 + m.phase) * 9;
          ctx.globalAlpha = .28;
          ctx.fillStyle = '#dfc6a6';
          ctx.beginPath();
          ctx.ellipse(sx + dx, m.cy + dy, 13 + i % 3 * 6, 3 + i % 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      ctx.strokeStyle = '#e6b784';
      ctx.lineWidth = 2;
      ctx.globalAlpha = .9;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.ellipse(m.target - camera, gy, 31, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx, m.cy + 8);
      ctx.lineTo(m.target - camera, gy - 8);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#8e9ba0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + 10 * face, m.cy - 15);
      ctx.lineTo(sx, m.cy);
      ctx.stroke();
      ctx.fillStyle = field?.kind === 'ice' ? '#9abfcb' : field?.kind === 'dust' ? '#9f765e' : '#868a88';
      ctx.beginPath();
      for (let j = 0; j < 7; j++) {
        const a = j * Math.PI * 2 / 7 + m.phase,
          r = 8 + j % 2 * 2;
        ctx[j ? 'lineTo' : 'moveTo'](sx + Math.cos(a) * r, m.cy + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#b4b5ae';
      ctx.stroke();
    }
    for (const m of impacts) {
      ctx.globalAlpha = Math.max(0, 1 - (sim - m.born) / .6);
      ctx.strokeStyle = '#c6c9bf';
      ctx.beginPath();
      ctx.ellipse(m.x - camera, ground(m.x), 10 + 32 * (sim - m.born), 3 + 12 * (sim - m.born), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const m of debris) {
      ctx.fillStyle = field?.kind === 'ice' ? '#c2e2ed' : field?.kind === 'dust' ? '#be967c' : '#a9aaa1';
      ctx.beginPath();
      ctx.arc(m.x - camera, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    const shipX = x - camera;
    ctx.strokeStyle = target?.ready ? '#b5e8d1' : '#91c0cd';
    ctx.globalAlpha = .75;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.moveTo(shipX, y + 20);
    ctx.lineTo(shipX, Math.max(y + 24, ground(x) - 6));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(shipX, y);
    ctx.rotate(bank);
    ctx.scale(visualScale, 1);
    if (sim < stunUntil && !reduced) ctx.globalAlpha = .65;
    const shipW = 88,
      shipH = shipW * ship.height / ship.width,
      frame = reduced ? 3 : Math.floor(sim * 1000 / 70) % flames.length,
      flame = flames[frame],
      active = !!dx || !!dy || sim >= stunUntil;
    ctx.save();
    ctx.translate(-shipW * .47, 0);
    ctx.rotate(Math.PI / 2);
    const fw = active ? 20 : 11,
      fl = active ? 55 : 26;
    ctx.drawImage(flame, -fw / 2, -2, fw, fl);
    ctx.restore();
    ctx.drawImage(ship, -shipW / 2, -shipH / 2, shipW, shipH);
    ctx.restore();
    if (sim < beamUntil) {
      ctx.strokeStyle = '#b5e8d1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(shipX, y + 15);
      ctx.lineTo(shipX, Math.min(y + reach(), h - 4));
      ctx.stroke();
    }
    host.dataset.groundContact = String(y >= ceiling(x) - .1);
    host.dataset.drivePaused = String(sim < stunUntil);
    host.dataset.inputX = String(dx);
    host.dataset.inputY = String(dy);
    host.dataset.x = x.toFixed(1);
    host.dataset.y = y.toFixed(1);
    host.dataset.face = String(face);
    host.dataset.angle = (angle * 180 / Math.PI).toFixed(1);
    host.dataset.turnYaw = (yaw * 180 / Math.PI).toFixed(1);
    host.dataset.visualScale = visualScale.toFixed(3);
    host.dataset.exhaustFrame = String(frame);
    host.dataset.cue = status;
    host.dataset.meteors = String(meteorCount);
    host.dataset.meteorTarget = String(meteors[0]?.target ?? '');
    host.dataset.impacts = String(impactCount);
    host.dataset.debris = String(debris.length);
    host.dataset.hits = String(hitCount);
    host.dataset.shots = String(shotCount);
    host.dataset.collected = String(collectCount);
    host.dataset.maxOreY = String(maxOreY);
    if (host.dataset.phase !== 'ready') {
      host.dataset.phase = 'ready';
      opts.onReady();
    }
    frameId = requestAnimationFrame(draw);
  }
  const releaseAll = () => {
    dx = 0;
    dy = 0;
  };
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);
  host.dataset.phase = 'loading';
  frameId = requestAnimationFrame(draw);
  return () => {
    window.removeEventListener('blur', releaseAll);
    window.removeEventListener('pagehide', releaseAll);
    document.removeEventListener('visibilitychange', releaseAll);
    cancelAnimationFrame(frameId);
    observer.disconnect();
    if (field && terrain instanceof HTMLCanvasElement) {
      terrain.width = 1;
      terrain.height = 1;
    }
    canvas.width = 1;
    canvas.height = 1;
    opts.steerRef.current = null;
    opts.altitudeRef.current = null;
    opts.scrollRef.current = null;
    opts.fireRef.current = null;
    canvas.remove();
    cue.remove();
    notice.remove();
    warn.remove();
    helm.remove();
  };
}

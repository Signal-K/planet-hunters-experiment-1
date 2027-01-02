// These surface profiles interpret the terrain value already authored in each TakeOn level.
// The approved lunar renderer and texture stay intact. No separate scene, physics,
// economy or progress system is introduced for Mars/Ceres.
export const FIELD_PROFILES = Object.freeze({
  'Rust plains': {
    world: 'mars',
    tone: '#bd846c',
    shade: '#3e2723',
    sky: ['#1a2630', '#69443d', '#a27461'],
    relief: .28,
    ridge: 6,
    period: 650,
    smooth: 36,
    wind: .54,
    meteor: 7,
    life: 3.2,
    notice: 'Dust gust ahead',
    kind: 'dust',
    sectors: [['Iron flats', 'Light crosswind'], ['Basalt rise', 'Shifting gusts'], ['Copper beds', 'Stony seams']]
  },
  'Dunes': {
    world: 'mars',
    tone: '#c5a179',
    shade: '#534032',
    sky: ['#202b31', '#775b4c', '#baa17d'],
    relief: .37,
    ridge: 10,
    period: 680,
    smooth: 48,
    wind: .67,
    meteor: 6.5,
    life: 3.2,
    notice: 'Dust gust ahead',
    kind: 'dust',
    sectors: [['Dune sea', 'Stronger crosswind'], ['Cobalt shelf', 'Deep seams'], ['Dune trough', 'Watch the gusts']]
  },
  'Dark rubble': {
    world: 'ceres',
    tone: '#56616b',
    shade: '#222c33',
    sky: ['#091019', '#14222d', '#273845'],
    relief: .36,
    ridge: 7,
    period: 580,
    smooth: 40,
    wind: .58,
    meteor: 4.8,
    life: 2.8,
    notice: 'Rubble falling ahead',
    kind: 'rubble',
    sectors: [['Carbon crust', 'Rubble showers'], ['Fractured ledge', 'Rough seams'], ['Hollow basin', 'Exposed ice']]
  },
  'Ice ridges': {
    world: 'ceres',
    tone: '#9ac6d0',
    shade: '#314c59',
    sky: ['#0b1821', '#15303c', '#315361'],
    relief: .34,
    ridge: 10,
    period: 720,
    smooth: 48,
    wind: .68,
    meteor: 4.2,
    life: 2.8,
    notice: 'Ice fragments ahead',
    kind: 'ice',
    sectors: [['Ice ridge', 'Drift over ice'], ['Frozen escarpment', 'Deep deposits'], ['Shadow basin', 'Falling fragments']]
  }
});
export function fieldProfile(mission) {
  return FIELD_PROFILES[mission.terrain] ?? null;
}
// Only one transient message at a time. Live hazards always take priority.
export function notificationPriority(sim, warning, noticeUntil, sectorUntil) {
  return warning ? 'warning' : sim < noticeUntil ? 'notice' : sim < sectorUntil ? 'sector' : null;
}
export function fieldScene(scene, mission) {
  const field = fieldProfile(mission);
  if (!field) return scene;
  // Broader, lower relief: smooth the inherited micro-ridges before adding
  // a slow local swell. Retain stratified art and collision/ore alignment.
  const sum = [0];
  for (const value of scene.profile) sum.push(sum[sum.length - 1] + value);
  const profile = scene.profile.map((_, x) => {
    const l = Math.max(0, x - field.smooth),
      r = Math.min(scene.profile.length, x + field.smooth + 1),
      roll = (sum[r] - sum[l]) / (r - l);
    return roll * field.relief + Math.sin(x * 2 * Math.PI / field.period + mission.seed * .031) * field.ridge + Math.sin(x * .004) * 3;
  });
  return {
    ...scene,
    profile,
    sectors: field.sectors.map(([name, cue], i) => ({
      name,
      cue,
      start: 1200 * i,
      end: 1200 * (i + 1)
    }))
  };
}
// A continuous banked yaw, reversible mid-animation; orient in the
// direction selected by the player without instantly reflecting the sprite.
export function stepTurn(current, face, dt, reduced = false) {
  const target = face < 0 ? Math.PI : 0;
  if (reduced) return target;
  const distance = target - current,
    step = Math.max(0, dt) * Math.PI / .30;
  return current + Math.sign(distance) * Math.min(Math.abs(distance), step);
}
export function cruiseVelocity(mission, face = 1) {
  return face * Math.min(24, Math.max(12, Number(mission.speed || 40) * .28));
}
export function seeded(seed) {
  let n = seed >>> 0;
  return () => (n = Math.imul(n, 1664525) + 1013904223 >>> 0) / 4294967296;
}
export function oreLayout(scene, mission) {
  const random = seeded(mission.seed),
    out = [],
    types = mission.minerals,
    lead = mission.lead || [],
    goal = Object.keys(mission.goal || {}),
    offset = mission.id === 'lunar-silicates' ? 1200 : 0,
    spacing = Math.max(mission.id === 'lunar-silicates' ? 245 : 110, mission.id === 'lunar-first-haul' ? mission.seed > 10000 ? 220 : 180 : mission.gap ?? 150),
    count = Math.floor((scene.width - offset - 370) / spacing);
  // Author the existing ordered lead and repeat required resources first; no random goal starvation.
  const queue = [...lead, ...goal.flatMap(k => Array.from({
    length: (mission.goal[k] || 1) + 2
  }, () => k))];
  // The old lead remains first. If a hard goal would extend beyond the traversable
  // field, replace only tail entries with missing required material, never hide an
  // impossible target beyond the last visible deposit.
  const slots = Math.floor((scene.width - 85 - offset - 250 - 11) / spacing) + 1;
  const visible = queue.slice(0, slots);
  while (visible.length < slots) visible.push(null);
  for (const k of goal) {
    let need = (mission.goal[k] || 1) - visible.filter(v => v === k).length;
    for (let j = visible.length - 1; j >= 0 && need > 0; j--) {
      let v = visible[j];
      if (v !== k && visible.filter(q => q === v).length > (mission.goal[v] ?? 0)) {
        visible[j] = k;
        need--;
      }
    }
    if (need > 0) throw Error('Field goal allocation exceeds available deposits');
  }
  for (let i = 0; i < (mission.world === 'moon' && mission.seed <= 10000 ? Math.max(count, queue.length) : slots); i++) {
    const mineral = visible[i] ?? types[Math.floor(random() * types.length)],
      x = offset + 250 + i * spacing + Math.round((random() - .5) * 22);
    const deep = mission.descent ?? 0,
      depth = Math.round(26 + random() * 20 + deep * 43 + (i % 3 === 1 ? 8 : 0));
    if (x < scene.width - 85) out.push({
      id: i,
      x,
      depth,
      mineral,
      active: true
    });
  }
  return out;
}
export function targetAt(ores, x, altitude, ground, reach, needed) {
  const near = ores.filter(o => o.active && (!needed || !needed.size || needed.has(o.mineral))).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  if (!near) return null;
  const aligned = Math.abs(near.x - x) <= (needed?.alignmentTolerance ?? 42),
    within = ground(near.x) + near.depth - altitude <= reach;
  return {
    ore: near,
    aligned,
    within,
    ready: aligned && within
  };
}

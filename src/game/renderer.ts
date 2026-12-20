import {
  BulletState,
  ExplosiveBarrelState,
  GameSnapshot,
  MudPitState,
  PickupState,
  PlayerState,
  RARITY_META,
  SKILLS,
  SkillZoneState,
  SupplyDropState,
  TrainState,
  TurretState,
  WEAPONS,
  ZombieState,
  getRankInfo,
} from '../shared/gameTypes';
import { getSmoothRgbHex, getSmoothRgbTuple, isRgbColor } from '../shared/storeCatalog';
import {
  CustomMapData,
  MAP_OBSTACLES,
  MAP_PROPS,
  MAP_ZONES,
  MapObstacle,
  MapProp,
  MapZone,
  TRAIN_CROSSING_XS,
  TRAIN_TRACK_HEIGHT,
  TRAIN_TRACK_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  hasLineOfSight,
  raycastObstacleDistance,
} from '../shared/mapData';

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  createdAt: number;
  durationMs: number;
  big?: boolean;
}

export interface SplatterDecal {
  x: number;
  y: number;
  radius: number;
  color: string;
  createdAt: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  createdAt: number;
  durationMs: number;
}

export interface RenderEffects {
  floatingTexts: FloatingText[];
  splatters: SplatterDecal[];
  shockwaves: ShockwaveRing[];
  shakeUntil: number;
  shakeIntensity: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

interface WastelandPatterns {
  scrub: CanvasPattern | null;
  asphalt: CanvasPattern | null;
  dirtRoad: CanvasPattern | null;
  yard: CanvasPattern | null;
  rustTinH: CanvasPattern | null;
  rustTinV: CanvasPattern | null;
}

let cachedPatterns: WastelandPatterns | null = null;
let lightMaskCanvas: HTMLCanvasElement | null = null;

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getPatterns(ctx: CanvasRenderingContext2D): WastelandPatterns {
  if (cachedPatterns) return cachedPatterns;

  // 1. Parched dry scrub earth & dusty weeds
  const scrubCanvas = document.createElement('canvas');
  scrubCanvas.width = 256;
  scrubCanvas.height = 256;
  const sCtx = scrubCanvas.getContext('2d')!;
  const rand1 = seededRand(101);
  sCtx.fillStyle = '#534532';
  sCtx.fillRect(0, 0, 256, 256);
  // Subtle dry patches
  for (let i = 0; i < 45; i++) {
    sCtx.fillStyle = rand1() > 0.5 ? 'rgba(67, 65, 38, 0.35)' : 'rgba(104, 83, 56, 0.28)';
    sCtx.beginPath();
    sCtx.ellipse(rand1() * 256, rand1() * 256, 12 + rand1() * 28, 8 + rand1() * 20, rand1() * Math.PI, 0, Math.PI * 2);
    sCtx.fill();
  }
  // Pebbles & dry soil grit
  for (let i = 0; i < 420; i++) {
    sCtx.fillStyle = rand1() > 0.5 ? 'rgba(28, 22, 15, 0.26)' : 'rgba(154, 129, 93, 0.2)';
    sCtx.fillRect(rand1() * 256, rand1() * 256, 1 + rand1() * 2.4, 1 + rand1() * 2.4);
  }
  // Sparse dry grass blades
  sCtx.strokeStyle = 'rgba(72, 74, 42, 0.55)';
  sCtx.lineWidth = 1.2;
  for (let i = 0; i < 60; i++) {
    const gx = rand1() * 256;
    const gy = rand1() * 256;
    sCtx.beginPath();
    sCtx.moveTo(gx, gy);
    sCtx.lineTo(gx + (rand1() - 0.5) * 9, gy - 4 - rand1() * 6);
    sCtx.stroke();
  }

  // 2. Weathered cracked asphalt highway
  const aspCanvas = document.createElement('canvas');
  aspCanvas.width = 256;
  aspCanvas.height = 256;
  const aCtx = aspCanvas.getContext('2d')!;
  const rand2 = seededRand(202);
  aCtx.fillStyle = '#3B352E';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 380; i++) {
    aCtx.fillStyle = rand2() > 0.5 ? 'rgba(18, 15, 12, 0.28)' : 'rgba(115, 102, 85, 0.18)';
    aCtx.fillRect(rand2() * 256, rand2() * 256, 1.5 + rand2() * 2.2, 1.5 + rand2() * 2.2);
  }
  // Dusty windblown dirt streaks
  for (let i = 0; i < 16; i++) {
    aCtx.fillStyle = 'rgba(112, 91, 64, 0.18)';
    aCtx.beginPath();
    aCtx.ellipse(rand2() * 256, rand2() * 256, 18 + rand2() * 34, 8 + rand2() * 14, rand2() * Math.PI, 0, Math.PI * 2);
    aCtx.fill();
  }
  // Cracks in the asphalt
  aCtx.strokeStyle = 'rgba(20, 17, 14, 0.65)';
  aCtx.lineWidth = 1.4;
  for (let c = 0; c < 6; c++) {
    let cx = rand2() * 256;
    let cy = rand2() * 256;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 6; seg++) {
      cx += (rand2() - 0.5) * 28;
      cy += (rand2() - 0.5) * 28;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }

  // 3. Packed dirt road
  const dirtCanvas = document.createElement('canvas');
  dirtCanvas.width = 256;
  dirtCanvas.height = 256;
  const dCtx = dirtCanvas.getContext('2d')!;
  const rand3 = seededRand(303);
  dCtx.fillStyle = '#6A563E';
  dCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 35; i++) {
    dCtx.fillStyle = rand3() > 0.5 ? 'rgba(84, 65, 44, 0.3)' : 'rgba(133, 109, 77, 0.25)';
    dCtx.beginPath();
    dCtx.ellipse(rand3() * 256, rand3() * 256, 16 + rand3() * 30, 8 + rand3() * 18, rand3() * Math.PI, 0, Math.PI * 2);
    dCtx.fill();
  }
  for (let i = 0; i < 420; i++) {
    dCtx.fillStyle = rand3() > 0.5 ? 'rgba(42, 31, 20, 0.24)' : 'rgba(176, 149, 111, 0.22)';
    dCtx.fillRect(rand3() * 256, rand3() * 256, 1.4 + rand3() * 2, 1.4 + rand3() * 2);
  }

  // 4. Salvage crossroads packed yard
  const yardCanvas = document.createElement('canvas');
  yardCanvas.width = 256;
  yardCanvas.height = 256;
  const yCtx = yardCanvas.getContext('2d')!;
  const rand4 = seededRand(404);
  yCtx.fillStyle = '#5D4D3A';
  yCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 30; i++) {
    yCtx.fillStyle = rand4() > 0.5 ? 'rgba(45, 38, 30, 0.25)' : 'rgba(128, 106, 79, 0.22)';
    yCtx.beginPath();
    yCtx.ellipse(rand4() * 256, rand4() * 256, 18 + rand4() * 28, 12 + rand4() * 20, rand4() * Math.PI, 0, Math.PI * 2);
    yCtx.fill();
  }
  for (let i = 0; i < 300; i++) {
    yCtx.fillStyle = rand4() > 0.5 ? 'rgba(26, 20, 14, 0.25)' : 'rgba(164, 140, 106, 0.18)';
    yCtx.fillRect(rand4() * 256, rand4() * 256, 1.6, 1.6);
  }

  // 5. Corrugated rusted tin roof (horizontal & vertical ribs)
  const makeRustTin = (vertical: boolean) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    const r = seededRand(vertical ? 505 : 606);
    g.fillStyle = '#5B4C41';
    g.fillRect(0, 0, 128, 128);
    // Rust oxidation patches
    for (let i = 0; i < 24; i++) {
      g.fillStyle = r() > 0.45 ? 'rgba(130, 62, 32, 0.45)' : 'rgba(98, 52, 30, 0.42)';
      g.beginPath();
      g.ellipse(r() * 128, r() * 128, 10 + r() * 24, 8 + r() * 20, r() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    // Corrugated ribs
    for (let pos = 0; pos < 128; pos += 8) {
      g.fillStyle = 'rgba(16, 11, 8, 0.34)';
      if (vertical) {
        g.fillRect(pos, 0, 2.5, 128);
        g.fillStyle = 'rgba(205, 178, 145, 0.14)';
        g.fillRect(pos + 3, 0, 1.5, 128);
      } else {
        g.fillRect(0, pos, 128, 2.5);
        g.fillStyle = 'rgba(205, 178, 145, 0.14)';
        g.fillRect(0, pos + 3, 128, 1.5);
      }
    }
    return ctx.createPattern(c, 'repeat');
  };

  cachedPatterns = {
    scrub: ctx.createPattern(scrubCanvas, 'repeat'),
    asphalt: ctx.createPattern(aspCanvas, 'repeat'),
    dirtRoad: ctx.createPattern(dirtCanvas, 'repeat'),
    yard: ctx.createPattern(yardCanvas, 'repeat'),
    rustTinH: makeRustTin(false),
    rustTinV: makeRustTin(true),
  };

  return cachedPatterns;
}

export function renderGameCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshot: GameSnapshot,
  localPlayerId: string,
  localPredPos: { x: number; y: number; angle: number } | null,
  camera: CameraState,
  effects: RenderEffects,
  now: number,
  mapData?: CustomMapData
): void {
  const patterns = getPatterns(ctx);
  const zones = mapData?.zones ?? MAP_ZONES;
  const obstacles = mapData?.obstacles ?? MAP_OBSTACLES;
  const props = mapData?.props ?? MAP_PROPS;
  const localPlayer = snapshot.players.find((p) => p.id === localPlayerId);

  let shakeX = 0;
  let shakeY = 0;
  if (now < effects.shakeUntil) {
    const ratio = (effects.shakeUntil - now) / 220;
    const amp = effects.shakeIntensity * Math.min(1, ratio);
    shakeX = (Math.random() - 0.5) * amp * 2;
    shakeY = (Math.random() - 0.5) * amp * 2;
  }

  ctx.save();
  ctx.fillStyle = '#241D15';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 1. Textured earth, cracked roads, and salvage yard
  drawTerrain(ctx, patterns, zones);

  // 1b. Weathered railroad tracks & crossing warning lights
  drawTrainTracks(ctx, snapshot.train ?? null, now);

  // 1c. Expanding mud / quicksand pits
  for (const pit of snapshot.mudPits ?? []) {
    drawMudPit(ctx, pit, now);
  }

  // 2. Ground blood/oil splatter decals
  for (const dec of effects.splatters) {
    const age = now - dec.createdAt;
    const alpha = Math.max(0, 0.62 * (1 - age / 18000));
    if (alpha <= 0.01) continue;
    ctx.fillStyle = dec.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.ellipse(dec.x, dec.y, dec.radius * 1.15, dec.radius * 0.85, dec.x * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 3. Ground props (tires, rubble, dry scrub beneath actors)
  for (const prop of props) {
    if (prop.kind !== 'dead_tree') {
      drawProp(ctx, prop, now);
    }
  }

  // 3b. Active Squad Skill Zones (Circle of Healing / Speed / Damage)
  for (const zone of snapshot.skillZones ?? []) {
    drawSkillZone(ctx, zone, snapshot.serverTime, now);
  }

  // 4. Weathered pickups on ground
  for (const pickup of snapshot.pickups) {
    drawPickup(ctx, pickup, localPlayer, now);
  }

  // 4a. Boss Supply Drop Crates (incoming parachute flare & landed crate)
  for (const drop of snapshot.supplyDrops ?? []) {
    drawSupplyDrop(ctx, drop, snapshot.serverTime, now);
  }

  // 4b. Deployed Artillery Turrets (180° frontal firing arc)
  for (const turret of snapshot.turrets ?? []) {
    drawTurret(ctx, turret, snapshot.serverTime, now);
  }

  // 4c. Fixed-Count Explosive Fuel Barrels
  for (const barrel of snapshot.barrels ?? []) {
    drawExplosiveBarrel(ctx, barrel, now);
  }

  // 5. Boss earth-shatter slam telegraph & dust shockwaves
  for (const z of snapshot.zombies) {
    if (z.kind === 'boss' && z.slamTelegraphUntil && now < z.slamTelegraphUntil) {
      const remaining = (z.slamTelegraphUntil - now) / 1150;
      const progress = Math.max(0, Math.min(1, 1 - remaining));
      const r = 155;
      ctx.save();
      ctx.beginPath();
      ctx.arc(z.x, z.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(148, 42, 26, ${0.14 + progress * 0.24})`;
      ctx.fill();
      ctx.setLineDash([12, 8]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(209, 98, 62, 0.9)';
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(z.x, z.y, r * progress, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(232, 185, 128, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const ring of effects.shockwaves) {
    const t = (now - ring.createdAt) / ring.durationMs;
    if (t >= 1) continue;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.maxRadius * (0.2 + t * 0.9), 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = (1 - t) * 0.85;
    ctx.lineWidth = 8 * (1 - t);
    ctx.stroke();
    ctx.restore();
  }

  // Compute local / spectated player render state for flashlight & zombie visibility
  const resolvedPlayers: Array<{ player: PlayerState; isLocal: boolean }> = snapshot.players.map((player) => {
    const isLocal = player.id === localPlayerId;
    const renderPlayer: PlayerState =
      isLocal && localPredPos && player.alive
        ? { ...player, x: localPredPos.x, y: localPredPos.y, angle: localPredPos.angle }
        : player;
    return { player: renderPlayer, isLocal };
  });

  const activeLocal = resolvedPlayers.find((p) => p.isLocal && p.player.alive)?.player;
  const beamPlayer = activeLocal ?? resolvedPlayers.find((p) => p.player.alive)?.player ?? null;

  // 5b. Weapon-specific flashlight aim beam for local player (wide cone for shotgun, narrow max-range beam for rifles)
  if (beamPlayer && beamPlayer.alive) {
    drawWeaponFlashlightBeam(ctx, beamPlayer, obstacles, now);
  }

  // 6. Bullets & muzzle tracers
  for (const bullet of snapshot.bullets) {
    drawBullet(ctx, bullet, now);
  }

  // 7. Zombies (regular then boss) — faded in the dark until revealed by flashlight, close proximity, or firelight
  for (const z of snapshot.zombies) {
    if (z.kind !== 'boss') {
      const vis = computeZombieVisibility(z, beamPlayer, obstacles, props, snapshot.train ?? null, now);
      drawZombie(ctx, z, now, vis);
    }
  }
  for (const z of snapshot.zombies) {
    if (z.kind === 'boss') {
      const vis = computeZombieVisibility(z, beamPlayer, obstacles, props, snapshot.train ?? null, now);
      drawZombie(ctx, z, now, vis);
    }
  }

  // 8. Survivors (top-of-head aerial view)
  const isRankedMode = snapshot.mode === 'ranked';
  for (const { player: renderPlayer, isLocal } of resolvedPlayers) {
    drawPlayer(ctx, renderPlayer, isLocal, now, snapshot.serverTime, localPlayer, isRankedMode);
  }

  // 8b. Creeping branches wrapping any player snared by a leafless dead tree
  for (const { player: renderPlayer } of resolvedPlayers) {
    if (
      renderPlayer.alive &&
      (renderPlayer.snaredUntil ?? 0) > snapshot.serverTime &&
      renderPlayer.snaredByX !== undefined &&
      renderPlayer.snaredByY !== undefined
    ) {
      drawTreeSnareTendrils(ctx, renderPlayer, now, snapshot.serverTime);
    }
  }

  // 9. Structures, ruined brick walls, rusted trucks, crates & sandbags (on top for aerial depth)
  for (const obs of obstacles) {
    drawObstacle(ctx, obs, patterns);
  }

  // 9b. Moving Armored Freight Train (thundering along the tracks)
  if (snapshot.train && snapshot.train.active) {
    drawTrain(ctx, snapshot.train, now);
  }

  // 10. Dead gnarled tree canopies on top (twitch subtly when a survivor approaches)
  for (const prop of props) {
    if (prop.kind === 'dead_tree') {
      const nearDist = beamPlayer ? Math.hypot(beamPlayer.x - prop.x, beamPlayer.y - prop.y) : 999;
      drawProp(ctx, prop, now, nearDist);
    }
  }

  ctx.restore();

  // 10b. Eerie dusk darkness veil with raycast flashlight beam & environmental light cutouts
  drawEerieDarknessMask(
    ctx,
    width,
    height,
    camera,
    shakeX,
    shakeY,
    beamPlayer,
    resolvedPlayers,
    obstacles,
    props,
    snapshot,
    effects,
    now
  );

  // Re-enter world space for crisp colored flashlight glow highlight, snare warning tags, and floating combat text
  ctx.save();
  ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // Subtle colored flashlight tint over lit corridor so custom store flashlight colors pop in the gloom
  if (beamPlayer && beamPlayer.alive) {
    drawFlashlightColorOverlay(ctx, beamPlayer, obstacles, now);
  }

  // Snare & quicksand stuck countdown badges stay readable above darkness
  for (const { player: renderPlayer } of resolvedPlayers) {
    if (!renderPlayer.alive) continue;
    const isTreeSnared = (renderPlayer.snaredUntil ?? 0) > snapshot.serverTime;
    const isMudStuck = (renderPlayer.mudStuckUntil ?? 0) > snapshot.serverTime;
    if (isTreeSnared || isMudStuck) {
      const until = isTreeSnared ? (renderPlayer.snaredUntil ?? 0) : (renderPlayer.mudStuckUntil ?? 0);
      const remSec = Math.max(0.1, (until - snapshot.serverTime) / 1000);
      ctx.save();
      ctx.font = '700 11px "Oswald", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(12, 8, 5, 0.96)';
      const tag = isTreeSnared ? `TRAPPED ${remSec.toFixed(1)}s` : `STUCK ${remSec.toFixed(1)}s`;
      ctx.strokeText(tag, renderPlayer.x, renderPlayer.y - 43);
      ctx.fillStyle = isTreeSnared ? '#F0A85B' : '#DFB26E';
      ctx.fillText(tag, renderPlayer.x, renderPlayer.y - 43);
      ctx.restore();
    }
  }

  // 11. Floating weathered combat & pickup stencil text (always crisp above twilight)
  for (const ft of effects.floatingTexts) {
    const age = now - ft.createdAt;
    const progress = age / ft.durationMs;
    if (progress >= 1) continue;
    const rise = progress * 42;
    const alpha = progress < 0.72 ? 1 : (1 - progress) / 0.28;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = ft.big
      ? '700 18px "Oswald", sans-serif'
      : '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(18, 13, 9, 0.94)';
    ctx.strokeText(ft.text, ft.x, ft.y - rise);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y - rise);
    ctx.restore();
  }

  ctx.restore();

  // 12. Eerie twilight perimeter vignette
  const duskGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.22,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  duskGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  duskGrad.addColorStop(0.65, 'rgba(8, 10, 14, 0.16)');
  duskGrad.addColorStop(1, 'rgba(5, 6, 9, 0.52)');
  ctx.fillStyle = duskGrad;
  ctx.fillRect(0, 0, width, height);

  // 13. Off-screen Boss compass pointer
  const bosses = snapshot.zombies.filter((z) => z.kind === 'boss');
  for (const boss of bosses) {
    const screenX = (boss.x - camera.x) * camera.zoom + width / 2;
    const screenY = (boss.y - camera.y) * camera.zoom + height / 2;
    const pad = 54;
    if (screenX < pad || screenX > width - pad || screenY < pad || screenY > height - pad) {
      const ang = Math.atan2(screenY - height / 2, screenX - width / 2);
      const edgeX = Math.max(pad, Math.min(width - pad, width / 2 + Math.cos(ang) * (width * 0.44)));
      const edgeY = Math.max(pad + 30, Math.min(height - pad, height / 2 + Math.sin(ang) * (height * 0.4)));

      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.rotate(ang);
      ctx.fillStyle = '#B83A27';
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-10, -9);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-10, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#19130D';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = '700 11px "Oswald", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#E6B89C';
      ctx.fillText('BOSS', edgeX, edgeY + 22);
      ctx.restore();
    }
  }

  // 13b. Off-screen Supply Drop compass pointer
  for (const drop of snapshot.supplyDrops ?? []) {
    const screenX = (drop.x - camera.x) * camera.zoom + width / 2;
    const screenY = (drop.y - camera.y) * camera.zoom + height / 2;
    const pad = 54;
    if (screenX < pad || screenX > width - pad || screenY < pad || screenY > height - pad) {
      const ang = Math.atan2(screenY - height / 2, screenX - width / 2);
      const edgeX = Math.max(pad, Math.min(width - pad, width / 2 + Math.cos(ang) * (width * 0.44)));
      const edgeY = Math.max(pad + 30, Math.min(height - pad, height / 2 + Math.sin(ang) * (height * 0.4)));

      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.rotate(ang);
      ctx.fillStyle = '#D4A154';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-9, -8);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#19130D';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = '700 11px "Oswald", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F5CE85';
      ctx.fillText('SUPPLY', edgeX, edgeY + 22);
      ctx.restore();
    }
  }
}

function drawTerrain(
  ctx: CanvasRenderingContext2D,
  patterns: WastelandPatterns,
  zones: MapZone[]
): void {
  // Base parched scrub earth
  ctx.fillStyle = patterns.scrub ?? '#534532';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  for (const z of zones) {
    if (z.kind === 'cracked_asphalt') {
      ctx.fillStyle = patterns.asphalt ?? '#3B352E';
      ctx.fillRect(z.x, z.y, z.w, z.h);
      // Dusty crumbling road edges
      ctx.strokeStyle = 'rgba(116, 94, 67, 0.55)';
      ctx.lineWidth = 8;
      ctx.strokeRect(z.x, z.y, z.w, z.h);
    } else if (z.kind === 'dirt_road') {
      ctx.fillStyle = patterns.dirtRoad ?? '#6A563E';
      ctx.fillRect(z.x, z.y, z.w, z.h);
      // Twin tire ruts along dirt tracks
      ctx.strokeStyle = 'rgba(54, 41, 27, 0.34)';
      ctx.lineWidth = 10;
      if (z.w > z.h) {
        ctx.beginPath();
        ctx.moveTo(z.x, z.y + z.h * 0.36);
        ctx.lineTo(z.x + z.w, z.y + z.h * 0.36);
        ctx.moveTo(z.x, z.y + z.h * 0.64);
        ctx.lineTo(z.x + z.w, z.y + z.h * 0.64);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(z.x + z.w * 0.36, z.y);
        ctx.lineTo(z.x + z.w * 0.36, z.y + z.h);
        ctx.moveTo(z.x + z.w * 0.64, z.y);
        ctx.lineTo(z.x + z.w * 0.64, z.y + z.h);
        ctx.stroke();
      }
    } else if (z.kind === 'yard') {
      ctx.fillStyle = patterns.yard ?? '#5D4D3A';
      ctx.fillRect(z.x, z.y, z.w, z.h);
      ctx.strokeStyle = 'rgba(42, 33, 24, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(z.x, z.y, z.w, z.h);

      // Faded weathered chalk crossroads circle in central yard
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2;
      ctx.strokeStyle = 'rgba(186, 159, 118, 0.22)';
      ctx.lineWidth = 5;
      ctx.setLineDash([22, 16]);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(115, Math.min(z.w, z.h) * 0.3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Faded sun-bleached yellow road dashes on all cracked asphalt highways
  ctx.save();
  ctx.strokeStyle = 'rgba(194, 152, 74, 0.34)';
  ctx.lineWidth = 4;
  ctx.setLineDash([30, 34]);
  for (const z of zones) {
    if (z.kind !== 'cracked_asphalt') continue;
    ctx.beginPath();
    if (z.w >= z.h) {
      ctx.moveTo(z.x, z.y + z.h / 2);
      ctx.lineTo(z.x + z.w, z.y + z.h / 2);
    } else {
      ctx.moveTo(z.x + z.w / 2, z.y);
      ctx.lineTo(z.x + z.w / 2, z.y + z.h);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Rusted barbed-wire perimeter fence
  ctx.save();
  ctx.strokeStyle = '#3B2C20';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, WORLD_WIDTH - 12, WORLD_HEIGHT - 12);
  ctx.strokeStyle = '#7A4C2E';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(14, 14, WORLD_WIDTH - 28, WORLD_HEIGHT - 28);
  ctx.setLineDash([]);
  // Wooden fence posts around border
  ctx.fillStyle = '#4A3625';
  for (let x = 20; x < WORLD_WIDTH; x += 90) {
    ctx.fillRect(x - 4, 4, 8, 12);
    ctx.fillRect(x - 4, WORLD_HEIGHT - 16, 8, 12);
  }
  for (let y = 20; y < WORLD_HEIGHT; y += 90) {
    ctx.fillRect(4, y - 4, 12, 8);
    ctx.fillRect(WORLD_WIDTH - 16, y - 4, 12, 8);
  }
  ctx.restore();
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  prop: MapProp,
  now: number,
  nearestPlayerDist = 999
): void {
  ctx.save();
  ctx.translate(prop.x, prop.y);
  ctx.rotate(prop.rot);

  if (prop.kind === 'bush') {
    // Ground shadow
    ctx.fillStyle = 'rgba(18, 13, 8, 0.38)';
    ctx.beginPath();
    ctx.ellipse(6, 6, prop.r * 1.05, prop.r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Irregular dry scrub foliage clusters
    const tones = ['#4A482B', '#5C5432', '#3D3E24'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = tones[i % tones.length];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * prop.r * 0.36, Math.sin(a) * prop.r * 0.36, prop.r * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (prop.kind === 'dead_tree') {
    // Subtle eerie branch twitch when a survivor approaches too closely
    const twitchAmp = nearestPlayerDist < 135 ? (1 - nearestPlayerDist / 135) * 0.12 : 0.014;
    const sway = Math.sin(now * (nearestPlayerDist < 135 ? 0.011 : 0.0022) + prop.x * 0.03) * twitchAmp;

    // Long shadow beneath dead snare tree
    ctx.strokeStyle = 'rgba(12, 8, 5, 0.52)';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(10 + prop.r * 0.95, 10 + prop.r * 0.62);
    ctx.moveTo(10, 10);
    ctx.lineTo(10 - prop.r * 0.42, 10 + prop.r * 0.98);
    ctx.stroke();

    // Dark tangled root base
    ctx.fillStyle = '#2B2017';
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#18110C';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Gnarled reaching leafless branches
    ctx.strokeStyle = '#423123';
    ctx.lineWidth = 4.6;
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.3 + sway * (i % 2 === 0 ? 1 : -1);
      const len = prop.r * (0.8 + (i % 2) * 0.28);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const mx = Math.cos(ang) * len * 0.55;
      const my = Math.sin(ang) * len * 0.55;
      ctx.lineTo(mx, my);
      ctx.lineTo(Math.cos(ang + 0.28) * len, Math.sin(ang + 0.28) * len);
      ctx.moveTo(mx, my);
      ctx.lineTo(Math.cos(ang - 0.36) * len * 0.88, Math.sin(ang - 0.36) * len * 0.88);
      ctx.stroke();
    }
  } else if (prop.kind === 'tire') {
    ctx.fillStyle = 'rgba(14, 10, 6, 0.45)';
    ctx.beginPath();
    ctx.arc(3, 3, prop.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#23201D';
    ctx.beginPath();
    ctx.arc(0, 0, prop.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#534532';
    ctx.beginPath();
    ctx.arc(0, 0, prop.r * 0.46, 0, Math.PI * 2);
    ctx.fill();
  } else if (prop.kind === 'rubble') {
    const pieces = [
      { x: -10, y: -6, w: 12, h: 7, c: '#7A543E' },
      { x: 4, y: -9, w: 9, h: 8, c: '#5B4537' },
      { x: -4, y: 5, w: 14, h: 7, c: '#6B4936' },
      { x: 9, y: 4, w: 8, h: 6, c: '#4C3B30' },
    ];
    for (const p of pieces) {
      ctx.fillStyle = 'rgba(15, 10, 6, 0.38)';
      ctx.fillRect(p.x + 2, p.y + 2, p.w, p.h);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
  } else if (prop.kind === 'barrel_fire') {
    const flicker = 0.82 + 0.18 * Math.sin(now * 0.015 + prop.x);
    // Warm flickering firelight pool on dirt
    const fireGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, 105 * flicker);
    fireGlow.addColorStop(0, 'rgba(232, 126, 44, 0.34)');
    fireGlow.addColorStop(0.5, 'rgba(184, 78, 28, 0.12)');
    fireGlow.addColorStop(1, 'rgba(184, 78, 28, 0)');
    ctx.fillStyle = fireGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 105 * flicker, 0, Math.PI * 2);
    ctx.fill();

    // Rusted oil barrel rim
    ctx.fillStyle = 'rgba(14, 9, 5, 0.5)';
    ctx.beginPath();
    ctx.arc(4, 4, prop.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4B3426';
    ctx.beginPath();
    ctx.arc(0, 0, prop.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#261A12';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing coals & flames inside
    ctx.fillStyle = '#B8431B';
    ctx.beginPath();
    ctx.arc(0, 0, prop.r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F2B24C';
    ctx.beginPath();
    ctx.arc(Math.sin(now * 0.02) * 2, Math.cos(now * 0.025) * 2, prop.r * 0.42 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawObstacle(
  ctx: CanvasRenderingContext2D,
  obs: MapObstacle,
  patterns: WastelandPatterns
): void {
  ctx.save();

  // Long late-afternoon directional shadow (sun from upper-left)
  ctx.fillStyle = 'rgba(16, 11, 7, 0.52)';
  const isTall =
    obs.kind === 'shack' ||
    obs.kind === 'barn' ||
    obs.kind === 'depot' ||
    obs.kind === 'silo' ||
    obs.kind === 'bunker';
  const sx = isTall ? 18 : obs.kind === 'ruin' ? 14 : obs.kind === 'sandbag' ? 5 : 9;
  const sy = isTall ? 16 : obs.kind === 'ruin' ? 12 : obs.kind === 'sandbag' ? 4 : 8;
  if (obs.kind === 'silo') {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const r = Math.min(obs.w, obs.h) / 2;
    ctx.beginPath();
    ctx.arc(cx + sx, cy + sy, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(obs.x + sx, obs.y + sy, obs.w, obs.h);
  }

  if (obs.kind === 'shack') {
    const isVert = obs.roofRidge === 'vertical';
    ctx.fillStyle = (isVert ? patterns.rustTinH : patterns.rustTinV) ?? obs.color;
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Sunlit vs shaded roof half for crisp 3D pitched roof illusion
    if (isVert) {
      ctx.fillStyle = 'rgba(232, 180, 115, 0.1)';
      ctx.fillRect(obs.x, obs.y, obs.w / 2, obs.h);
      ctx.fillStyle = 'rgba(16, 11, 7, 0.34)';
      ctx.fillRect(obs.x + obs.w / 2, obs.y, obs.w / 2, obs.h);
      // Central rusted iron roof ridge beam
      ctx.fillStyle = '#382B22';
      ctx.fillRect(obs.x + obs.w / 2 - 4, obs.y, 8, obs.h);
    } else {
      ctx.fillStyle = 'rgba(232, 180, 115, 0.1)';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h / 2);
      ctx.fillStyle = 'rgba(16, 11, 7, 0.34)';
      ctx.fillRect(obs.x, obs.y + obs.h / 2, obs.w, obs.h / 2);
      ctx.fillStyle = '#382B22';
      ctx.fillRect(obs.x, obs.y + obs.h / 2 - 4, obs.w, 8);
    }

    // Patched rust tin plate
    ctx.fillStyle = obs.accent ?? '#7A4329';
    ctx.globalAlpha = 0.45;
    ctx.fillRect(obs.x + obs.w * 0.16, obs.y + obs.h * 0.18, obs.w * 0.28, obs.h * 0.32);
    ctx.globalAlpha = 1;

    // Weathered timber eaves border
    ctx.strokeStyle = '#2B2119';
    ctx.lineWidth = 4;
    ctx.strokeRect(obs.x + 2, obs.y + 2, obs.w - 4, obs.h - 4);

    if (obs.label) {
      ctx.font = '700 17px "Oswald", sans-serif';
      ctx.fillStyle = 'rgba(224, 206, 175, 0.35)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.w / 2, obs.y + obs.h / 2 + 2);
    }
  } else if (obs.kind === 'ruin') {
    // Crumbling roofless brick ruin with dusty wooden interior & exposed rafters
    ctx.fillStyle = '#342A21';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Interior dusty floorboards
    ctx.strokeStyle = 'rgba(18, 13, 9, 0.45)';
    ctx.lineWidth = 1.5;
    for (let y = obs.y + 18; y < obs.y + obs.h - 14; y += 14) {
      ctx.beginPath();
      ctx.moveTo(obs.x + 14, y);
      ctx.lineTo(obs.x + obs.w - 14, y);
      ctx.stroke();
    }

    // Thick broken brick perimeter walls
    ctx.strokeStyle = obs.color;
    ctx.lineWidth = 14;
    ctx.strokeRect(obs.x + 7, obs.y + 7, obs.w - 14, obs.h - 14);
    ctx.strokeStyle = '#2A1E16';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);

    // Exposed charred roof timber joists spanning across
    ctx.fillStyle = '#4B3626';
    for (let x = obs.x + 36; x < obs.x + obs.w - 30; x += 48) {
      ctx.fillRect(x, obs.y + 4, 8, obs.h - 8);
    }

    if (obs.label) {
      ctx.font = '700 16px "Oswald", sans-serif';
      ctx.fillStyle = 'rgba(224, 206, 175, 0.36)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.w / 2, obs.y + obs.h / 2);
    }
  } else if (obs.kind === 'barn') {
    // Weathered faded-red timber barn with pitched plank roof, whitewashed eaves & central loft cupola
    const isVert = obs.roofRidge === 'vertical';
    ctx.fillStyle = obs.color || '#78362B';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Timber plank lines across roof
    ctx.strokeStyle = 'rgba(28, 13, 9, 0.34)';
    ctx.lineWidth = 1.6;
    if (isVert) {
      for (let py = obs.y + 10; py < obs.y + obs.h; py += 12) {
        ctx.beginPath();
        ctx.moveTo(obs.x, py);
        ctx.lineTo(obs.x + obs.w, py);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(245, 196, 140, 0.12)';
      ctx.fillRect(obs.x, obs.y, obs.w / 2, obs.h);
      ctx.fillStyle = 'rgba(18, 9, 6, 0.32)';
      ctx.fillRect(obs.x + obs.w / 2, obs.y, obs.w / 2, obs.h);
      // Heavy whitewashed central ridge beam
      ctx.fillStyle = '#B8A88E';
      ctx.fillRect(obs.x + obs.w / 2 - 4, obs.y, 8, obs.h);
    } else {
      for (let px = obs.x + 10; px < obs.x + obs.w; px += 12) {
        ctx.beginPath();
        ctx.moveTo(px, obs.y);
        ctx.lineTo(px, obs.y + obs.h);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(245, 196, 140, 0.12)';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h / 2);
      ctx.fillStyle = 'rgba(18, 9, 6, 0.32)';
      ctx.fillRect(obs.x, obs.y + obs.h / 2, obs.w, obs.h / 2);
      ctx.fillStyle = '#B8A88E';
      ctx.fillRect(obs.x, obs.y + obs.h / 2 - 4, obs.w, 8);
    }

    // Weathered faded white barn trim border
    ctx.strokeStyle = 'rgba(218, 203, 176, 0.58)';
    ctx.lineWidth = 4;
    ctx.strokeRect(obs.x + 3, obs.y + 3, obs.w - 6, obs.h - 6);
    ctx.strokeStyle = '#2B1610';
    ctx.lineWidth = 2;
    ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);

    // Central raised barn cupola / hayloft vent
    const cupW = Math.min(44, obs.w * 0.24);
    const cupH = Math.min(44, obs.h * 0.24);
    const cx = obs.x + obs.w / 2 - cupW / 2;
    const cy = obs.y + obs.h / 2 - cupH / 2;
    ctx.fillStyle = 'rgba(12, 8, 5, 0.45)';
    ctx.fillRect(cx + 5, cy + 5, cupW, cupH);
    ctx.fillStyle = '#5B2A20';
    ctx.fillRect(cx, cy, cupW, cupH);
    ctx.strokeStyle = '#C9B99B';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, cy, cupW, cupH);

    if (obs.label) {
      ctx.font = '700 16px "Oswald", sans-serif';
      ctx.fillStyle = 'rgba(242, 232, 213, 0.48)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.w / 2, obs.y + obs.h - 22);
    }
  } else if (obs.kind === 'depot') {
    // Heavy industrial freight / rail depot with tarred concrete roof, loading platform & vents
    ctx.fillStyle = obs.color || '#504940';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Tarred roof panel seams
    ctx.strokeStyle = 'rgba(18, 15, 12, 0.42)';
    ctx.lineWidth = 2;
    const step = 46;
    for (let px = obs.x + step; px < obs.x + obs.w - 8; px += step) {
      ctx.beginPath();
      ctx.moveTo(px, obs.y + 10);
      ctx.lineTo(px, obs.y + obs.h - 10);
      ctx.stroke();
    }

    // Corrugated steel canopy / loading platform strip on upper edge
    ctx.fillStyle = patterns.rustTinV ?? '#6E5A48';
    ctx.fillRect(obs.x + 6, obs.y + 6, obs.w - 12, Math.min(26, obs.h * 0.18));
    ctx.fillStyle = 'rgba(16, 12, 8, 0.35)';
    ctx.fillRect(obs.x + 6, obs.y + Math.min(32, obs.h * 0.18 + 6), obs.w - 12, 5);

    // Industrial rooftop AC / exhaust boxes
    const vx1 = obs.x + obs.w * 0.2;
    const vy1 = obs.y + obs.h * 0.48;
    ctx.fillStyle = '#36312B';
    ctx.fillRect(vx1, vy1, 34, 28);
    ctx.strokeStyle = '#73685B';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(vx1, vy1, 34, 28);
    // Fan grille
    ctx.fillStyle = '#1D1A16';
    ctx.beginPath();
    ctx.arc(vx1 + 17, vy1 + 14, 9, 0, Math.PI * 2);
    ctx.fill();

    // Secondary skylight / roof hatch
    const vx2 = obs.x + obs.w * 0.68;
    const vy2 = obs.y + obs.h * 0.44;
    ctx.fillStyle = '#2B2F30';
    ctx.fillRect(vx2, vy2, 38, 24);
    ctx.strokeStyle = '#6B5C4A';
    ctx.lineWidth = 2;
    ctx.strokeRect(vx2, vy2, 38, 24);

    // Heavy concrete parapet rim
    ctx.strokeStyle = '#2A251F';
    ctx.lineWidth = 5;
    ctx.strokeRect(obs.x + 2.5, obs.y + 2.5, obs.w - 5, obs.h - 5);

    if (obs.label) {
      ctx.font = '700 16px "Oswald", sans-serif';
      ctx.fillStyle = 'rgba(235, 220, 195, 0.46)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.w / 2, obs.y + obs.h * 0.8);
    }
  } else if (obs.kind === 'silo') {
    // Cylindrical rusted steel grain silo / water tower
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const r = Math.min(obs.w, obs.h) / 2;

    // Conical radial metal roof shading
    const grad = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.28, r * 0.08, cx, cy, r);
    grad.addColorStop(0, '#8A755E');
    grad.addColorStop(0.55, obs.color || '#6A5646');
    grad.addColorStop(1, '#362A21');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Rust patch on lower-right slope
    ctx.fillStyle = obs.accent ?? '#8A4B2A';
    ctx.globalAlpha = 0.36;
    ctx.beginPath();
    ctx.arc(cx + r * 0.22, cy + r * 0.18, r * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Radial bolted roof seams
    ctx.strokeStyle = 'rgba(26, 18, 12, 0.48)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (r * 0.18), cy + Math.sin(ang) * (r * 0.18));
      ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
      ctx.stroke();
    }

    // Catwalk ring & outer iron rim
    ctx.strokeStyle = '#2B2018';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(205, 182, 148, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    // Top ventilator dome cap
    ctx.fillStyle = '#4B3C30';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1E1610';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (obs.label) {
      ctx.font = '700 14px "Oswald", sans-serif';
      ctx.fillStyle = 'rgba(235, 222, 198, 0.42)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, cx, cy + r * 0.46);
    }
  } else if (obs.kind === 'bunker') {
    // Reinforced poured-concrete military bunker with thick parapet, corner sandbags & steel hatch
    ctx.fillStyle = obs.color || '#5A554C';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Recessed inner concrete roof deck
    ctx.fillStyle = '#47433C';
    ctx.fillRect(obs.x + 14, obs.y + 14, obs.w - 28, obs.h - 28);

    // Subtle concrete expansion joints
    ctx.strokeStyle = 'rgba(20, 18, 15, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(obs.x + obs.w / 2, obs.y + 14);
    ctx.lineTo(obs.x + obs.w / 2, obs.y + obs.h - 14);
    ctx.moveTo(obs.x + 14, obs.y + obs.h / 2);
    ctx.lineTo(obs.x + obs.w - 14, obs.y + obs.h / 2);
    ctx.stroke();

    // Thick beveled concrete parapet walls
    ctx.strokeStyle = '#6E685E';
    ctx.lineWidth = 10;
    ctx.strokeRect(obs.x + 6, obs.y + 6, obs.w - 12, obs.h - 12);
    ctx.strokeStyle = '#25221E';
    ctx.lineWidth = 3;
    ctx.strokeRect(obs.x + 1.5, obs.y + 1.5, obs.w - 3, obs.h - 3);

    // Corner rooftop sandbag nests
    const bagColor = '#8A7656';
    const corners = [
      [obs.x + 14, obs.y + 14],
      [obs.x + obs.w - 36, obs.y + 14],
      [obs.x + 14, obs.y + obs.h - 26],
      [obs.x + obs.w - 36, obs.y + obs.h - 26],
    ];
    for (const [bx, by] of corners) {
      ctx.fillStyle = bagColor;
      roundRect(ctx, bx, by, 22, 12, 4);
      ctx.fill();
      ctx.strokeStyle = '#3B3022';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Heavy iron entry hatch in roof
    const hx = obs.x + obs.w * 0.28;
    const hy = obs.y + obs.h * 0.5 - 15;
    ctx.fillStyle = '#2E2B27';
    ctx.fillRect(hx, hy, 30, 30);
    ctx.strokeStyle = '#7A4A2E';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(hx, hy, 30, 30);
    // Hatch handle bar
    ctx.strokeStyle = '#A69882';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx + 7, hy + 15);
    ctx.lineTo(hx + 23, hy + 15);
    ctx.stroke();

    if (obs.label) {
      ctx.font = '700 15px "Oswald", sans-serif';
      ctx.fillStyle = 'rgba(232, 222, 200, 0.45)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.w * 0.65, obs.y + obs.h / 2);
    }
  } else if (obs.kind === 'car' || obs.kind === 'truck') {
    const horizontal = obs.w > obs.h;
    ctx.fillStyle = obs.color;
    roundRect(ctx, obs.x, obs.y, obs.w, obs.h, 7);
    ctx.fill();

    // Rust streaks on hood/roof
    ctx.fillStyle = obs.accent ?? '#5E3420';
    ctx.globalAlpha = 0.65;
    roundRect(ctx, obs.x + 4, obs.y + 4, obs.w * 0.45, obs.h * 0.55, 4);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = '#1E1611';
    ctx.lineWidth = 2.2;
    roundRect(ctx, obs.x, obs.y, obs.w, obs.h, 7);
    ctx.stroke();

    // Shattered dark windshield & truck bed / cabin
    if (horizontal) {
      // Windshield
      ctx.fillStyle = '#221E1B';
      ctx.fillRect(obs.x + obs.w * 0.24, obs.y + 6, obs.w * 0.14, obs.h - 12);
      // Cabin roof
      ctx.fillStyle = obs.color;
      ctx.fillRect(obs.x + obs.w * 0.38, obs.y + 7, obs.w * 0.24, obs.h - 14);
      // Pickup truck open rusted bed
      if (obs.kind === 'truck') {
        ctx.fillStyle = '#2E231C';
        ctx.fillRect(obs.x + obs.w * 0.65, obs.y + 6, obs.w * 0.3, obs.h - 12);
      } else {
        ctx.fillStyle = '#221E1B';
        ctx.fillRect(obs.x + obs.w * 0.63, obs.y + 7, obs.w * 0.13, obs.h - 14);
      }
    } else {
      ctx.fillStyle = '#221E1B';
      ctx.fillRect(obs.x + 6, obs.y + obs.h * 0.24, obs.w - 12, obs.h * 0.14);
      ctx.fillStyle = obs.color;
      ctx.fillRect(obs.x + 7, obs.y + obs.h * 0.38, obs.w - 14, obs.h * 0.24);
      if (obs.kind === 'truck') {
        ctx.fillStyle = '#2E231C';
        ctx.fillRect(obs.x + 6, obs.y + obs.h * 0.65, obs.w - 12, obs.h * 0.3);
      } else {
        ctx.fillStyle = '#221E1B';
        ctx.fillRect(obs.x + 7, obs.y + obs.h * 0.63, obs.w - 14, obs.h * 0.13);
      }
    }
  } else if (obs.kind === 'crate') {
    ctx.fillStyle = obs.color;
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    // Plank lines
    ctx.strokeStyle = obs.accent ?? '#46331F';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(obs.x, obs.y + obs.h * 0.33);
    ctx.lineTo(obs.x + obs.w, obs.y + obs.h * 0.33);
    ctx.moveTo(obs.x, obs.y + obs.h * 0.66);
    ctx.lineTo(obs.x + obs.w, obs.y + obs.h * 0.66);
    ctx.stroke();
    // Wooden crate frame & diagonal brace
    ctx.strokeStyle = '#362516';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(obs.x + 1.5, obs.y + 1.5, obs.w - 3, obs.h - 3);
    ctx.beginPath();
    ctx.moveTo(obs.x + 5, obs.y + 5);
    ctx.lineTo(obs.x + obs.w - 5, obs.y + obs.h - 5);
    ctx.stroke();
  } else if (obs.kind === 'sandbag') {
    const segs = Math.max(3, Math.floor(obs.w / 24));
    const segW = obs.w / segs;
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i % 2 === 0 ? obs.color : obs.accent ?? obs.color;
      roundRect(ctx, obs.x + i * segW + 1, obs.y + 1, segW - 2, obs.h - 2, 7);
      ctx.fill();
      ctx.strokeStyle = '#3D3121';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawTrainTracks(
  ctx: CanvasRenderingContext2D,
  train: TrainState | null,
  now: number
): void {
  const y = TRAIN_TRACK_Y;
  const halfBed = TRAIN_TRACK_HEIGHT / 2 + 4;

  ctx.save();

  // 1. Crushed stone gravel ballast bed spanning horizontally across the compound
  ctx.fillStyle = '#3C352E';
  ctx.fillRect(0, y - halfBed, WORLD_WIDTH, halfBed * 2);
  ctx.fillStyle = 'rgba(18, 14, 10, 0.32)';
  ctx.fillRect(0, y - halfBed, WORLD_WIDTH, 5);
  ctx.fillRect(0, y + halfBed - 5, WORLD_WIDTH, 5);

  // 2. Weathered timber crossties every 26px
  for (let tx = 8; tx < WORLD_WIDTH; tx += 26) {
    ctx.fillStyle = (tx / 26) % 2 === 0 ? '#4A3626' : '#3F2E20';
    ctx.fillRect(tx, y - 27, 10, 54);
    ctx.fillStyle = 'rgba(14, 9, 5, 0.35)';
    ctx.fillRect(tx + 8, y - 27, 2, 54);
  }

  // 3. Twin rusted steel rails with worn iron sheen
  const railOffsets = [-19, 19];
  for (const off of railOffsets) {
    ctx.fillStyle = '#2B221C';
    ctx.fillRect(0, y + off - 3, WORLD_WIDTH, 6);
    ctx.fillStyle = '#7D6E60';
    ctx.fillRect(0, y + off - 1.5, WORLD_WIDTH, 2.5);
  }

  // 4. Warning flash chevrons along the track when train is approaching
  const isWarning = Boolean(train && !train.active);
  const isTrainNear = Boolean(train);
  const flashPhase = Math.floor(now / 260) % 2 === 0;

  if (isWarning && train) {
    const pulse = 0.25 + 0.35 * Math.abs(Math.sin(now * 0.01));
    ctx.fillStyle = `rgba(217, 78, 42, ${pulse * 0.42})`;
    ctx.fillRect(0, y - 32, WORLD_WIDTH, 64);

    // Moving directional hazard chevrons showing which side the train enters from
    const shift = ((now * 0.22) % 140) * train.dir;
    ctx.strokeStyle = `rgba(245, 166, 66, ${0.4 + pulse * 0.55})`;
    ctx.lineWidth = 4;
    for (let cx = -140; cx < WORLD_WIDTH + 140; cx += 140) {
      const px = cx + shift;
      ctx.beginPath();
      ctx.moveTo(px - 16 * train.dir, y - 16);
      ctx.lineTo(px + 8 * train.dir, y);
      ctx.lineTo(px - 16 * train.dir, y + 16);
      ctx.stroke();
    }
  }

  // 5. Railroad Crossing warning posts & alternating red lights at the 3 road intersections
  for (const cx of TRAIN_CROSSING_XS) {
    const posts = [
      { x: cx - 72, y: y - halfBed - 14 },
      { x: cx + 72, y: y + halfBed + 14 },
    ];
    for (const p of posts) {
      // Crossbuck metal post base
      ctx.fillStyle = '#2A231D';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9E8D76';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Alternating dual crossing lamps
      const leftLit = isTrainNear && flashPhase;
      const rightLit = isTrainNear && !flashPhase;

      const lamps = [
        { lx: p.x - 10, ly: p.y, lit: leftLit },
        { lx: p.x + 10, ly: p.y, lit: rightLit },
      ];
      for (const lamp of lamps) {
        if (lamp.lit) {
          const glow = ctx.createRadialGradient(lamp.lx, lamp.ly, 2, lamp.lx, lamp.ly, 42);
          glow.addColorStop(0, 'rgba(239, 68, 68, 0.85)');
          glow.addColorStop(0.45, 'rgba(220, 38, 38, 0.26)');
          glow.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(lamp.lx, lamp.ly, 42, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = lamp.lit ? '#FF4D4D' : '#3B221E';
        ctx.beginPath();
        ctx.arc(lamp.lx, lamp.ly, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

function drawTrain(ctx: CanvasRenderingContext2D, train: TrainState, now: number): void {
  ctx.save();

  const x = train.x;
  const y = train.y;
  const h = train.height;
  const halfH = h / 2;

  // Massive directional drop shadow beneath the entire train consist
  ctx.fillStyle = 'rgba(10, 7, 4, 0.62)';
  ctx.fillRect(x + 12, y - halfH + 14, train.length, h);

  // Locomotive sits at the leading edge; 4 freight cars trail behind
  const locoLen = 220;
  const carCount = 4;
  const gap = 12;
  const carLen = (train.length - locoLen - gap * carCount) / carCount;
  const carColors = ['#663327', '#4B523F', '#4A4E54', '#5A402E'];

  const drawFreightCar = (cx: number, w: number, idx: number) => {
    // Iron coupler bars
    ctx.fillStyle = '#241E19';
    ctx.fillRect(cx - gap, y - 5, gap + 2, 10);
    ctx.fillRect(cx + w - 2, y - 5, gap + 2, 10);

    // Car body
    ctx.fillStyle = carColors[idx % carColors.length];
    roundRect(ctx, cx, y - halfH, w, h, 5);
    ctx.fill();

    // Sunlit upper half & shaded lower half
    ctx.fillStyle = 'rgba(245, 210, 155, 0.1)';
    ctx.fillRect(cx + 3, y - halfH + 3, w - 6, halfH - 3);
    ctx.fillStyle = 'rgba(12, 8, 5, 0.34)';
    ctx.fillRect(cx + 3, y, w - 6, halfH - 3);

    // Roof ribs & rusted plates
    ctx.strokeStyle = 'rgba(22, 16, 12, 0.5)';
    ctx.lineWidth = 2;
    for (let rx = cx + 18; rx < cx + w - 12; rx += 22) {
      ctx.beginPath();
      ctx.moveTo(rx, y - halfH + 4);
      ctx.lineTo(rx, y + halfH - 4);
      ctx.stroke();
    }

    // Center catwalk strip along freight car roof
    ctx.fillStyle = '#2B241E';
    ctx.fillRect(cx + 6, y - 6, w - 12, 12);
    ctx.strokeStyle = '#6E6254';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 6, y - 6, w - 12, 12);

    // Tanker hatches on car 3
    if (idx === 2) {
      for (const off of [0.28, 0.72]) {
        ctx.fillStyle = '#302B26';
        ctx.beginPath();
        ctx.arc(cx + w * off, y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#857766';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    ctx.strokeStyle = '#1B140F';
    ctx.lineWidth = 3;
    roundRect(ctx, cx, y - halfH, w, h, 5);
    ctx.stroke();
  };

  const drawLocomotive = (lx: number, w: number, dir: 1 | -1) => {
    // Sweeping warm halogen locomotive headlight beam ahead on the tracks
    const noseX = dir === 1 ? lx + w : lx;
    const beamLen = 380;
    const beamGrad = ctx.createLinearGradient(noseX, y, noseX + beamLen * dir, y);
    beamGrad.addColorStop(0, 'rgba(255, 232, 170, 0.55)');
    beamGrad.addColorStop(0.55, 'rgba(255, 214, 128, 0.18)');
    beamGrad.addColorStop(1, 'rgba(255, 214, 128, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(noseX, y - 14);
    ctx.lineTo(noseX + beamLen * dir, y - 82);
    ctx.lineTo(noseX + beamLen * dir, y + 82);
    ctx.lineTo(noseX, y + 14);
    ctx.closePath();
    ctx.fill();

    // Heavy angled iron cowcatcher plow at the front
    ctx.fillStyle = '#383029';
    ctx.beginPath();
    ctx.moveTo(noseX, y - halfH + 4);
    ctx.lineTo(noseX + 24 * dir, y - 10);
    ctx.lineTo(noseX + 24 * dir, y + 10);
    ctx.lineTo(noseX, y + halfH - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#D48A3B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Main armored diesel locomotive hull
    ctx.fillStyle = '#3A342E';
    roundRect(ctx, lx, y - halfH, w, h, 6);
    ctx.fill();

    // Hazard ochre/rust stripe along sides
    ctx.fillStyle = '#B86A2B';
    ctx.fillRect(lx + 8, y - halfH + 4, w - 16, 6);
    ctx.fillRect(lx + 8, y + halfH - 10, w - 16, 6);

    // Armored engineer cab (near front third)
    const cabX = dir === 1 ? lx + w - 76 : lx + 24;
    ctx.fillStyle = '#4E443B';
    ctx.fillRect(cabX, y - halfH + 7, 52, h - 14);
    ctx.strokeStyle = '#1E1712';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cabX, y - halfH + 7, 52, h - 14);

    // Diesel radiator fan grilles on rear engine hood
    const hoodStart = dir === 1 ? lx + 18 : lx + 92;
    for (let i = 0; i < 3; i++) {
      const fx = hoodStart + i * 34;
      ctx.fillStyle = '#1E1915';
      ctx.beginPath();
      ctx.arc(fx + 14, y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6E6152';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Trailing dark diesel exhaust puffs
    const stackX = dir === 1 ? lx + w - 90 : lx + 90;
    for (let i = 0; i < 4; i++) {
      const phase = ((now * 0.008 + i * 0.25) % 1);
      const px = stackX - dir * phase * 110;
      const py = y + Math.sin(now * 0.01 + i * 2) * 8;
      ctx.fillStyle = `rgba(38, 32, 26, ${(1 - phase) * 0.42})`;
      ctx.beginPath();
      ctx.arc(px, py, 8 + phase * 18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bright front headlamp bulb
    ctx.fillStyle = '#FFF5CC';
    ctx.beginPath();
    ctx.arc(noseX - dir * 5, y, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#18120D';
    ctx.lineWidth = 3.2;
    roundRect(ctx, lx, y - halfH, w, h, 6);
    ctx.stroke();
  };

  if (train.dir === 1) {
    // Moving Right: cars on left, locomotive at right
    let cursor = x;
    for (let i = 0; i < carCount; i++) {
      drawFreightCar(cursor, carLen, i);
      cursor += carLen + gap;
    }
    drawLocomotive(cursor, locoLen, 1);
  } else {
    // Moving Left: locomotive on left, cars trailing right
    drawLocomotive(x, locoLen, -1);
    let cursor = x + locoLen + gap;
    for (let i = 0; i < carCount; i++) {
      drawFreightCar(cursor, carLen, i);
      cursor += carLen + gap;
    }
  }

  ctx.restore();
}

function drawExplosiveBarrel(
  ctx: CanvasRenderingContext2D,
  barrel: ExplosiveBarrelState,
  now: number
): void {
  const pulse = 0.55 + 0.45 * Math.sin(now * 0.006 + barrel.x * 0.05);
  ctx.save();
  ctx.translate(barrel.x, barrel.y);

  // Subtle warning ground ring so players recognize shootable explosive drums
  ctx.strokeStyle = `rgba(239, 108, 45, ${0.22 + pulse * 0.22})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, barrel.radius + 5, 0, Math.PI * 2);
  ctx.stroke();

  // Directional drop shadow
  ctx.fillStyle = 'rgba(14, 9, 5, 0.55)';
  ctx.beginPath();
  ctx.arc(5, 5, barrel.radius, 0, Math.PI * 2);
  ctx.fill();

  // Rusted red steel fuel drum lid
  ctx.fillStyle = '#9E2A1E';
  ctx.beginPath();
  ctx.arc(0, 0, barrel.radius, 0, Math.PI * 2);
  ctx.fill();

  // Hazard yellow inner band
  ctx.strokeStyle = '#D99B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, barrel.radius - 3.5, 0, Math.PI * 2);
  ctx.stroke();

  // Dark weathered metal outer rim
  ctx.strokeStyle = '#2B130E';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, barrel.radius, 0, Math.PI * 2);
  ctx.stroke();

  // Fuel drum bung caps
  ctx.fillStyle = '#331D16';
  ctx.beginPath();
  ctx.arc(-5, -4, 3, 0, Math.PI * 2);
  ctx.arc(6, 5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Bright hazard flame/diamond icon in center
  ctx.fillStyle = '#FDE047';
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(4.5, 0);
  ctx.lineTo(0, 5);
  ctx.lineTo(-4.5, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawSkillZone(
  ctx: CanvasRenderingContext2D,
  zone: SkillZoneState,
  serverTime: number,
  now: number
): void {
  const cfg = SKILLS[zone.kind];
  const rgb = hexToRgb(cfg.color);
  const totalDur = Math.max(1, zone.expiresAt - zone.createdAt);
  const remainingFrac = Math.max(0, Math.min(1, (zone.expiresAt - serverTime) / totalDur));
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);

  ctx.save();
  ctx.translate(zone.x, zone.y);

  // Soft radial ground aura
  const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, zone.radius);
  grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${0.14 + pulse * 0.08})`);
  grad.addColorStop(0.75, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${0.09 + pulse * 0.05})`);
  grad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.28)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, zone.radius, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed perimeter
  ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.65)`;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, zone.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Countdown remaining ring arc
  ctx.strokeStyle = cfg.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, zone.radius - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remainingFrac);
  ctx.stroke();

  // Center tactical emblem
  ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.5)`;
  if (zone.kind === 'heal_circle') {
    ctx.fillRect(-5, -16, 10, 32);
    ctx.fillRect(-16, -5, 32, 10);
  } else if (zone.kind === 'speed_circle') {
    ctx.strokeStyle = cfg.color;
    ctx.lineWidth = 3.5;
    for (const dx of [-10, 4]) {
      ctx.beginPath();
      ctx.moveTo(dx - 6, -12);
      ctx.lineTo(dx + 6, 0);
      ctx.lineTo(dx - 6, 12);
      ctx.stroke();
    }
  } else {
    // Damage star/crosshair emblem
    ctx.strokeStyle = cfg.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.moveTo(-20, 0);
    ctx.lineTo(20, 0);
    ctx.moveTo(0, -20);
    ctx.lineTo(0, 20);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTurret(
  ctx: CanvasRenderingContext2D,
  turret: TurretState,
  serverTime: number,
  now: number
): void {
  const remainingSec = Math.max(0, (turret.expiresAt - serverTime) / 1000);
  const lifeFrac = Math.min(1, remainingSec / (SKILLS.turret.durationMs / 1000));

  ctx.save();
  ctx.translate(turret.x, turret.y);

  // Subtle 180-degree frontal sweep arc indicator
  const sweepStart = turret.baseAngle - Math.PI / 2;
  const sweepEnd = turret.baseAngle + Math.PI / 2;
  const arcGrad = ctx.createRadialGradient(0, 0, 14, 0, 0, turret.range * 0.55);
  arcGrad.addColorStop(0, 'rgba(212, 161, 84, 0.16)');
  arcGrad.addColorStop(1, 'rgba(212, 161, 84, 0.01)');
  ctx.fillStyle = arcGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, turret.range * 0.55, sweepStart, sweepEnd);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(212, 161, 84, 0.32)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, turret.range * 0.55, sweepStart, sweepEnd);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  // Shadow
  ctx.fillStyle = 'rgba(15, 10, 6, 0.5)';
  ctx.beginPath();
  ctx.ellipse(5, 6, 20, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iron tripod legs
  ctx.strokeStyle = '#3A3229';
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + turret.baseAngle;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 19, Math.sin(a) * 19);
    ctx.stroke();
  }

  // Heavy circular mounting plate
  ctx.fillStyle = '#4A4338';
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1C1610';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Rotating turret housing & twin barrels
  ctx.save();
  ctx.rotate(turret.aimAngle);

  // Ammo drum box on side
  ctx.fillStyle = '#5B623D';
  ctx.fillRect(-10, -13, 12, 7);
  ctx.strokeStyle = '#1E1912';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-10, -13, 12, 7);

  // Gun receiver
  ctx.fillStyle = '#6B5C49';
  roundRect(ctx, -11, -7, 22, 14, 3);
  ctx.fill();
  ctx.strokeStyle = '#1C150F';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Twin steel barrels
  ctx.fillStyle = '#2B2723';
  ctx.fillRect(9, -4.8, 22, 3.4);
  ctx.fillRect(9, 1.4, 22, 3.4);
  ctx.fillStyle = '#B8A98E';
  ctx.fillRect(10, -4.1, 20, 1.8);
  ctx.fillRect(10, 2.1, 20, 1.8);

  // Muzzle flash
  if (serverTime < turret.muzzleFlashUntil || now < turret.muzzleFlashUntil) {
    ctx.fillStyle = '#F7C96B';
    ctx.beginPath();
    ctx.arc(34, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#D96B27';
    ctx.beginPath();
    ctx.arc(36, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Remaining lifetime ring around base
  ctx.strokeStyle = '#D4A154';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeFrac);
  ctx.stroke();

  ctx.font = '700 10px "Oswald", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(16, 11, 7, 0.92)';
  ctx.strokeText(`TURRET ${Math.ceil(remainingSec)}s`, 0, -27);
  ctx.fillStyle = '#EBD2A0';
  ctx.fillText(`TURRET ${Math.ceil(remainingSec)}s`, 0, -27);

  ctx.restore();
}

function drawSupplyDrop(
  ctx: CanvasRenderingContext2D,
  drop: SupplyDropState,
  serverTime: number,
  now: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.009);
  ctx.save();
  ctx.translate(drop.x, drop.y);

  if (!drop.opened) {
    const totalMs = Math.max(1, drop.landAt - drop.createdAt);
    const progress = Math.max(0, Math.min(1, 1 - (drop.landAt - serverTime) / totalMs));

    // Orange flare smoke & landing zone ring
    const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 62 + pulse * 10);
    glow.addColorStop(0, 'rgba(232, 134, 48, 0.36)');
    glow.addColorStop(1, 'rgba(232, 134, 48, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 62 + pulse * 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#F5B856';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shrinking drop-in shadow & descending parachute canopy
    const altitude = (1 - progress) * 145;
    ctx.fillStyle = `rgba(14, 10, 6, ${0.22 + progress * 0.38})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 + progress * 14, 11 + progress * 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crate suspended under rustic canvas parachute
    ctx.save();
    ctx.translate(0, -altitude);
    ctx.fillStyle = '#4B5735';
    roundRect(ctx, -18, -15, 36, 30, 4);
    ctx.fill();
    ctx.strokeStyle = '#D4A154';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Parachute chords & domed burlap chute above crate
    ctx.strokeStyle = 'rgba(215, 198, 168, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(-26, -42);
    ctx.moveTo(14, -14);
    ctx.lineTo(26, -42);
    ctx.stroke();

    ctx.fillStyle = 'rgba(205, 184, 145, 0.88)';
    ctx.beginPath();
    ctx.arc(0, -40, 32, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5C4B38';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const sec = Math.max(0.1, (drop.landAt - serverTime) / 1000).toFixed(1);
    ctx.font = '700 13px "Oswald", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(14, 10, 6, 0.95)';
    ctx.strokeText(`SUPPLY DROP ${sec}s`, 0, 68);
    ctx.fillStyle = '#F5CE85';
    ctx.fillText(`SUPPLY DROP ${sec}s`, 0, 68);
  } else {
    // Landed open military airdrop crate with collapsed parachute beside it
    ctx.fillStyle = 'rgba(196, 178, 145, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-28, -14, 24, 14, -0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(14, 10, 6, 0.5)';
    ctx.fillRect(-15, -12, 38, 32);

    ctx.fillStyle = '#4B5735';
    roundRect(ctx, -20, -16, 40, 32, 4);
    ctx.fill();
    ctx.strokeStyle = '#1E2414';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Faded yellow supply bands
    ctx.fillStyle = '#D4A154';
    ctx.fillRect(-18, -3, 36, 6);
    ctx.fillStyle = '#24291A';
    ctx.fillRect(-10, -10, 20, 20);

    ctx.font = '700 11px "Oswald", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(14, 10, 6, 0.95)';
    ctx.strokeText('SUPPLY CRATE', 0, -22);
    ctx.fillStyle = '#F5CE85';
    ctx.fillText('SUPPLY CRATE', 0, -22);
  }

  ctx.restore();
}

function drawPickup(
  ctx: CanvasRenderingContext2D,
  pickup: PickupState,
  localPlayer: PlayerState | undefined,
  now: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045 + pickup.x * 0.01);
  const rarityInfo = RARITY_META[pickup.rarity ?? 'common'];
  let accent = '#D4A154';
  let label = 'AMMO';
  let rarityTag: string | null = null;

  if (pickup.kind === 'ammo') {
    accent = '#D4A154';
    label = 'AMMO TIN';
  } else if (pickup.kind === 'repair') {
    accent = '#A3B167';
    label = 'REPAIR KIT';
  } else if (pickup.kind === 'adrenaline') {
    accent = '#5ED4E8';
    label = 'ADRENALINE';
    rarityTag = 'RARE REVIVE';
  } else if (pickup.kind === 'medarmor') {
    const fullHealth = localPlayer ? localPlayer.hp >= localPlayer.maxHp : false;
    accent = fullHealth ? rarityInfo.color : '#C95443';
    label = fullHealth
      ? pickup.rarity === 'mythic'
        ? 'MYTHIC ARMOR'
        : pickup.rarity === 'rare'
        ? 'RARE ARMOR'
        : 'IRON ARMOR'
      : 'MED POUCH';
    if (fullHealth || pickup.rarity !== 'common') {
      rarityTag = rarityInfo.label;
    }
  } else if (pickup.kind === 'weapon' && pickup.weaponId) {
    const cfg = WEAPONS[pickup.weaponId];
    accent = rarityInfo.color;
    label = cfg.shortName;
    rarityTag = rarityInfo.label;
  }

  const isWonder = pickup.rarity === 'wonder' || pickup.weaponId === 'raygun';

  ctx.save();
  ctx.translate(pickup.x, pickup.y);

  // Subtle dusty burlap mat & rarity ring
  ctx.fillStyle = 'rgba(24, 18, 13, 0.48)';
  ctx.beginPath();
  ctx.ellipse(3, 3, 22, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isWonder || pickup.rarity === 'mythic' || pickup.kind === 'adrenaline') {
    const glowRgb = hexToRgb(accent);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, isWonder ? 38 : 30);
    glow.addColorStop(0, `rgba(${glowRgb.r}, ${glowRgb.g}, ${glowRgb.b}, ${isWonder ? 0.42 : 0.28})`);
    glow.addColorStop(1, `rgba(${glowRgb.r}, ${glowRgb.g}, ${glowRgb.b}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, isWonder ? 38 : 30, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(0, 0, 20 + pulse * (isWonder ? 4 : 2.5), 0, Math.PI * 2);
  ctx.strokeStyle = `${accent}${isWonder ? 'EE' : pulse > 0.5 ? 'BB' : '5C'}`;
  ctx.lineWidth = isWonder ? 2.6 : 1.8;
  ctx.setLineDash(isWonder ? [8, 3] : [5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (pickup.kind === 'ammo') {
    // Olive-drab steel ammo box
    ctx.fillStyle = '#4A5236';
    roundRect(ctx, -14, -10, 28, 20, 3);
    ctx.fill();
    ctx.strokeStyle = '#24291A';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Brass cartridge stripes
    ctx.fillStyle = '#D4A154';
    ctx.fillRect(-7, -5, 3, 10);
    ctx.fillRect(-1.5, -5, 3, 10);
    ctx.fillRect(4, -5, 3, 10);
  } else if (pickup.kind === 'repair') {
    // Rusty red-brown iron toolbox with steel wrench
    ctx.fillStyle = '#6B3424';
    roundRect(ctx, -14, -10, 28, 20, 3);
    ctx.fill();
    ctx.strokeStyle = '#29140D';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#C9C2B2';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-6, 5);
    ctx.lineTo(6, -5);
    ctx.stroke();
    ctx.fillStyle = '#C9C2B2';
    ctx.beginPath();
    ctx.arc(5, -4.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (pickup.kind === 'adrenaline') {
    // Field adrenaline syringe auto-injector
    ctx.save();
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#1E2C33';
    roundRect(ctx, -12, -5, 22, 10, 3);
    ctx.fill();
    ctx.strokeStyle = '#5ED4E8';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Glowing serum chamber
    ctx.fillStyle = '#5ED4E8';
    ctx.fillRect(-7, -2.8, 12, 5.6);
    // Plunger & needle tip
    ctx.fillStyle = '#D8E3E8';
    ctx.fillRect(-16, -2, 4, 4);
    ctx.fillRect(10, -1, 7, 2);
    ctx.restore();
  } else if (pickup.kind === 'medarmor') {
    const fullHealth = localPlayer ? localPlayer.hp >= localPlayer.maxHp : false;
    if (fullHealth) {
      // Riveted scrap armor vest plate tinted by rarity
      ctx.fillStyle =
        pickup.rarity === 'mythic' ? '#4F2D59' : pickup.rarity === 'rare' ? '#36556B' : '#53626B';
      roundRect(ctx, -13, -11, 26, 22, 4);
      ctx.fill();
      ctx.strokeStyle = rarityInfo.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#E5DEC9';
      ctx.fillRect(-8, -7, 3, 3);
      ctx.fillRect(5, -7, 3, 3);
      ctx.fillRect(-8, 4, 3, 3);
      ctx.fillRect(5, 4, 3, 3);
    } else {
      // Vintage canvas field med pouch
      ctx.fillStyle = '#C7BBA3';
      roundRect(ctx, -13, -10, 26, 20, 3);
      ctx.fill();
      ctx.strokeStyle = pickup.rarity !== 'common' ? rarityInfo.color : '#4A4033';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#A83228';
      ctx.fillRect(-2.5, -6, 5, 12);
      ctx.fillRect(-6, -2.5, 12, 5);
    }
  } else if (pickup.kind === 'weapon') {
    // Gun resting on weathered canvas rag with rarity trim
    ctx.fillStyle = rarityInfo.bg;
    roundRect(ctx, -17, -10, 34, 20, 4);
    ctx.fill();
    ctx.strokeStyle = rarityInfo.color;
    ctx.lineWidth = isWonder ? 2.4 : 1.7;
    ctx.stroke();
    if (pickup.weaponId === 'raygun') {
      // Retro Ray Gun crimson body + glowing emerald plasma emitter rings
      ctx.fillStyle = '#9E2A2B';
      ctx.fillRect(-12, -3, 14, 6);
      ctx.fillStyle = '#5EE881';
      ctx.fillRect(0, -4, 3, 8);
      ctx.fillRect(5, -3, 3, 6);
      ctx.fillRect(10, -2, 4, 4);
    } else {
      // Wooden stock + steel barrel
      ctx.fillStyle = '#7D4E2A';
      ctx.fillRect(-12, -2, 10, 5);
      ctx.fillStyle = '#B8B0A0';
      ctx.fillRect(-3, -2.5, 15, 3.5);
    }
  }

  // Rarity micro-tag above item
  if (rarityTag) {
    ctx.font = '700 10px "Oswald", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(12, 9, 6, 0.96)';
    ctx.strokeText(rarityTag, 0, -17);
    ctx.fillStyle = rarityInfo.color;
    ctx.fillText(rarityTag, 0, -17);
  }

  // Larger, clear stenciled label below pickup so it's easy to read at aerial zoom
  ctx.font = '700 14px "Oswald", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(16, 11, 7, 0.95)';
  ctx.strokeText(label, 0, 29);
  ctx.fillStyle = isWonder ? '#8FFFA8' : '#F5ECD9';
  ctx.fillText(label, 0, 29);

  // Swap hint if player already carries 2 other weapons
  if (
    pickup.kind === 'weapon' &&
    pickup.weaponId &&
    localPlayer &&
    localPlayer.alive &&
    localPlayer.weapons.length >= 2 &&
    !localPlayer.weapons.some((w) => w.weaponId === pickup.weaponId)
  ) {
    const d = Math.hypot(localPlayer.x - pickup.x, localPlayer.y - pickup.y);
    if (d < 95) {
      ctx.font = '700 14px "Oswald", sans-serif';
      ctx.strokeText('TAP TO SWAP', 0, -31);
      ctx.fillStyle = '#F5CE85';
      ctx.fillText('TAP TO SWAP', 0, -31);
    }
  }

  ctx.restore();
}

function hexToRgb(hex?: string): { r: number; g: number; b: number } {
  const clean = (hex || '#FAE8B9').replace('#', '');
  if (clean.length !== 6) return { r: 250, g: 232, b: 185 };
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return { r: 250, g: 232, b: 185 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function resolveCosmeticRgb(
  color: string | undefined,
  fallbackHex: string,
  now: number,
  phaseDeg = 0
): { r: number; g: number; b: number } {
  if (isRgbColor(color)) {
    return getSmoothRgbTuple(now, phaseDeg);
  }
  return hexToRgb(color || fallbackHex);
}

function resolveCosmeticHex(
  color: string | undefined,
  fallbackHex: string,
  now: number,
  phaseDeg = 0
): string {
  if (isRgbColor(color)) {
    return getSmoothRgbHex(now, phaseDeg);
  }
  return color || fallbackHex;
}

function drawMudPit(ctx: CanvasRenderingContext2D, pit: MudPitState, now: number): void {
  const r = pit.radius;
  const seed = ((pit.x * 31 + pit.y * 17) % 360) * (Math.PI / 180);

  ctx.save();
  ctx.translate(pit.x, pit.y);

  // Damp saturated earth apron expanding outward
  const outerGrad = ctx.createRadialGradient(0, 0, r * 0.72, 0, 0, r * 1.14);
  outerGrad.addColorStop(0, 'rgba(62, 43, 25, 0.78)');
  outerGrad.addColorStop(0.68, 'rgba(54, 38, 22, 0.36)');
  outerGrad.addColorStop(1, 'rgba(54, 38, 22, 0)');
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.14, 0, Math.PI * 2);
  ctx.fill();

  // Main quicksand basin with organic slight wobble
  ctx.beginPath();
  const lobes = 24;
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const wobble = 1 + Math.sin(a * 3 + seed) * 0.045 + Math.cos(a * 5 - seed) * 0.028;
    const px = Math.cos(a) * r * wobble;
    const py = Math.sin(a) * r * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const pitGrad = ctx.createRadialGradient(-r * 0.12, -r * 0.12, r * 0.06, 0, 0, r * 1.05);
  pitGrad.addColorStop(0, '#1D140C');
  pitGrad.addColorStop(0.38, '#362516');
  pitGrad.addColorStop(0.75, '#543B23');
  pitGrad.addColorStop(1, '#6D4F31');
  ctx.fillStyle = pitGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(34, 22, 12, 0.75)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Slow hypnotic quicksand swirl rings pulling toward the center
  const spin = now * 0.00042 + seed;
  ctx.strokeStyle = 'rgba(138, 106, 68, 0.28)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  const ringCount = r > 120 ? 4 : r > 65 ? 3 : 2;
  for (let i = 1; i <= ringCount; i++) {
    const frac = i / (ringCount + 0.6);
    const rr = r * frac;
    const startA = spin * (i % 2 === 0 ? 1 : -0.8) + i * 1.7;
    ctx.beginPath();
    ctx.arc(0, 0, rr, startA, startA + Math.PI * 1.15);
    ctx.stroke();
  }

  // Wet specular mud sheen & gentle popping bubbles
  ctx.fillStyle = 'rgba(182, 148, 104, 0.11)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.24, -r * 0.22, r * 0.34, r * 0.17, -0.5, 0, Math.PI * 2);
  ctx.fill();

  const bubbleCount = r > 130 ? 6 : r > 70 ? 4 : 2;
  for (let b = 0; b < bubbleCount; b++) {
    const cycle = ((now * 0.00075 + b * 0.37 + seed) % 1);
    const ba = seed + b * 2.15;
    const bd = r * (0.18 + ((b * 0.29) % 0.56));
    const bx = Math.cos(ba) * bd;
    const by = Math.sin(ba) * bd;
    const br = (2.2 + cycle * 4.5) * Math.min(1.4, r / 75);
    const alpha = cycle < 0.75 ? 0.36 : (1 - cycle) * 1.4;
    ctx.strokeStyle = `rgba(176, 142, 98, ${Math.max(0, alpha * 0.75)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawWeaponFlashlightBeam(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  obstacles: MapObstacle[],
  now: number
): void {
  const activeWeapon = player.weapons[player.activeSlot];
  const cfg = activeWeapon ? WEAPONS[activeWeapon.weaponId] : WEAPONS.pistol;

  const muzzleDist = cfg.barrelLength + 4;
  const ox = player.x + Math.cos(player.angle) * muzzleDist;
  const oy = player.y + Math.sin(player.angle) * muzzleDist;

  // Build raycast-clipped cone polygon matching exact gun spread & range
  const steps = cfg.id === 'shotgun' ? 18 : 14;
  const halfAngle = cfg.beamHalfAngleRad;
  const range = cfg.range;
  const isRainbow = isRgbColor(player.flashlightColor);
  const rgb = resolveCosmeticRgb(player.flashlightColor, '#FAE8B9', now, 180);
  const rgbOuter = isRainbow ? getSmoothRgbTuple(now, 218) : rgb;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rayAngle = player.angle - halfAngle + t * halfAngle * 2;
    const dist = raycastObstacleDistance(ox, oy, rayAngle, range, obstacles);
    ctx.lineTo(ox + Math.cos(rayAngle) * dist, oy + Math.sin(rayAngle) * dist);
  }
  ctx.closePath();

  const locked = player.targetLocked && !activeWeapon?.broken;
  const grad = ctx.createRadialGradient(ox, oy, 10, ox, oy, range);
  if (locked) {
    grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.44)`);
    grad.addColorStop(0.55, `rgba(${rgbOuter.r}, ${rgbOuter.g}, ${rgbOuter.b}, 0.23)`);
    grad.addColorStop(1, `rgba(${rgbOuter.r}, ${rgbOuter.g}, ${rgbOuter.b}, 0.03)`);
  } else {
    grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.28)`);
    grad.addColorStop(0.6, `rgba(${rgbOuter.r}, ${rgbOuter.g}, ${rgbOuter.b}, 0.13)`);
    grad.addColorStop(1, `rgba(${rgbOuter.r}, ${rgbOuter.g}, ${rgbOuter.b}, 0.01)`);
  }

  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function drawFlashlightColorOverlay(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  obstacles: MapObstacle[],
  now: number
): void {
  const activeWeapon = player.weapons[player.activeSlot];
  const cfg = activeWeapon ? WEAPONS[activeWeapon.weaponId] : WEAPONS.pistol;

  const muzzleDist = cfg.barrelLength + 2;
  const ox = player.x + Math.cos(player.angle) * muzzleDist;
  const oy = player.y + Math.sin(player.angle) * muzzleDist;
  const halfAngle = Math.max(cfg.beamHalfAngleRad * 1.38, 0.22);
  const range = cfg.range + 35;
  const isRainbow = isRgbColor(player.flashlightColor);
  const rgb = resolveCosmeticRgb(player.flashlightColor, '#FAE8B9', now, 180);
  const rgbOuter = isRainbow ? getSmoothRgbTuple(now, 218) : rgb;
  const steps = 16;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rayAngle = player.angle - halfAngle + t * halfAngle * 2;
    const dist = raycastObstacleDistance(ox, oy, rayAngle, range, obstacles);
    ctx.lineTo(ox + Math.cos(rayAngle) * dist, oy + Math.sin(rayAngle) * dist);
  }
  ctx.closePath();

  const locked = player.targetLocked && !activeWeapon?.broken;
  const grad = ctx.createRadialGradient(ox, oy, 8, ox, oy, range);
  grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${locked ? 0.30 : 0.22})`);
  grad.addColorStop(0.55, `rgba(${rgbOuter.r}, ${rgbOuter.g}, ${rgbOuter.b}, ${locked ? 0.15 : 0.10})`);
  grad.addColorStop(1, `rgba(${rgbOuter.r}, ${rgbOuter.g}, ${rgbOuter.b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function computeZombieVisibility(
  z: ZombieState,
  beamPlayer: PlayerState | null,
  obstacles: MapObstacle[],
  props: MapProp[],
  train: TrainState | null,
  now: number
): number {
  // Base eerie dusk visibility: faint dark silhouette outside light so zombies surprise you
  let vis = z.kind === 'boss' ? 0.34 : 0.16;

  // Hit-flash briefly reveals wounded zombies in the dark
  if (now < z.hitFlashUntil + 320) {
    vis = Math.max(vis, 0.88);
  }

  if (beamPlayer && beamPlayer.alive) {
    const dx = z.x - beamPlayer.x;
    const dy = z.y - beamPlayer.y;
    const dist = Math.hypot(dx, dy);

    // Close personal proximity reveal (lunging out of the shadows right as they close in!)
    if (dist < 170) {
      const closeAlpha = Math.max(0, Math.min(1, (170 - dist) / 76));
      vis = Math.max(vis, 0.16 + closeAlpha * 0.84);
    }

    // Main reveal: local player's flashlight cone + line of sight
    const activeWeapon = beamPlayer.weapons[beamPlayer.activeSlot];
    const cfg = activeWeapon ? WEAPONS[activeWeapon.weaponId] : WEAPONS.pistol;
    const flashRange = cfg.range + 65;
    if (dist <= flashRange + z.radius) {
      const flashHalf = Math.max(cfg.beamHalfAngleRad * 1.48, 0.25);
      const angToZombie = Math.atan2(dy, dx);
      let diff = angToZombie - beamPlayer.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const angularPad = Math.atan2(z.radius * 0.9, Math.max(24, dist));
      const absDiff = Math.abs(diff);

      if (absDiff <= flashHalf + angularPad) {
        if (hasLineOfSight(beamPlayer.x, beamPlayer.y, z.x, z.y, obstacles)) {
          const edgeRatio = Math.max(0, Math.min(1, (absDiff - flashHalf * 0.72) / (flashHalf * 0.36 + angularPad + 0.01)));
          const distRatio = Math.max(0, Math.min(1, (dist - flashRange * 0.72) / (flashRange * 0.32)));
          const beamAlpha = (1 - edgeRatio * 0.65) * (1 - distRatio * 0.7);
          vis = Math.max(vis, Math.min(1, 0.25 + beamAlpha * 0.85));
        }
      }
    }
  }

  // Burn barrel firelight reveals nearby zombies
  for (const prop of props) {
    if (prop.kind !== 'barrel_fire') continue;
    const d = Math.hypot(z.x - prop.x, z.y - prop.y);
    if (d < 150) {
      vis = Math.max(vis, 0.16 + (1 - d / 150) * 0.78);
    }
  }

  // Train locomotive headlight reveals zombies on the tracks ahead
  if (train && train.active) {
    const noseX = train.dir === 1 ? train.x + train.length : train.x;
    const ahead = (z.x - noseX) * train.dir;
    if (ahead > -20 && ahead < 400 && Math.abs(z.y - train.y) < 105) {
      vis = Math.max(vis, 0.85);
    }
  }

  return Math.max(0.16, Math.min(1, vis));
}

function drawEerieDarknessMask(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraState,
  shakeX: number,
  shakeY: number,
  beamPlayer: PlayerState | null,
  resolvedPlayers: Array<{ player: PlayerState; isLocal: boolean }>,
  obstacles: MapObstacle[],
  props: MapProp[],
  snapshot: GameSnapshot,
  effects: RenderEffects,
  now: number
): void {
  const cw = Math.max(1, Math.ceil(width));
  const ch = Math.max(1, Math.ceil(height));
  if (!lightMaskCanvas) {
    lightMaskCanvas = document.createElement('canvas');
  }
  if (lightMaskCanvas.width !== cw || lightMaskCanvas.height !== ch) {
    lightMaskCanvas.width = cw;
    lightMaskCanvas.height = ch;
  }

  const lCtx = lightMaskCanvas.getContext('2d');
  if (!lCtx) return;

  lCtx.save();
  lCtx.globalCompositeOperation = 'source-over';
  lCtx.clearRect(0, 0, cw, ch);

  // Eerie twilight darkness — dark enough to make the flashlight essential, NOT pitch black
  lCtx.fillStyle = 'rgba(6, 8, 12, 0.72)';
  lCtx.fillRect(0, 0, cw, ch);

  // Punch light holes in world space
  lCtx.translate(width / 2 + shakeX, height / 2 + shakeY);
  lCtx.scale(camera.zoom, camera.zoom);
  lCtx.translate(-camera.x, -camera.y);
  lCtx.globalCompositeOperation = 'destination-out';

  const punchCircle = (cx: number, cy: number, radius: number, strength: number) => {
    const g = lCtx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.58, `rgba(0,0,0,${strength * 0.56})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    lCtx.fill();
  };

  // 1. Primary flashlight cone + tight personal halo for local (or spectated) player
  if (beamPlayer && beamPlayer.alive) {
    punchCircle(beamPlayer.x, beamPlayer.y, 155, 0.94);

    const activeWeapon = beamPlayer.weapons[beamPlayer.activeSlot];
    const cfg = activeWeapon ? WEAPONS[activeWeapon.weaponId] : WEAPONS.pistol;
    const ox = beamPlayer.x + Math.cos(beamPlayer.angle) * (cfg.barrelLength + 2);
    const oy = beamPlayer.y + Math.sin(beamPlayer.angle) * (cfg.barrelLength + 2);
    const range = cfg.range + 55;
    const halfAngle = Math.max(cfg.beamHalfAngleRad * 1.48, 0.25);
    const steps = 18;

    lCtx.beginPath();
    lCtx.moveTo(ox, oy);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const rayAngle = beamPlayer.angle - halfAngle + t * halfAngle * 2;
      const dist = raycastObstacleDistance(ox, oy, rayAngle, range, obstacles);
      lCtx.lineTo(ox + Math.cos(rayAngle) * dist, oy + Math.sin(rayAngle) * dist);
    }
    lCtx.closePath();

    const coneGrad = lCtx.createRadialGradient(ox, oy, 14, ox, oy, range);
    coneGrad.addColorStop(0, 'rgba(0,0,0,0.98)');
    coneGrad.addColorStop(0.68, 'rgba(0,0,0,0.88)');
    coneGrad.addColorStop(0.92, 'rgba(0,0,0,0.42)');
    coneGrad.addColorStop(1, 'rgba(0,0,0,0)');
    lCtx.fillStyle = coneGrad;
    lCtx.fill();
  }

  // 2. Softer personal halos & short flashlights for teammates
  for (const { player } of resolvedPlayers) {
    if (!player.alive) continue;
    if (beamPlayer && player.id === beamPlayer.id) {
      if (now < player.muzzleFlashUntil) {
        punchCircle(player.x + Math.cos(player.angle) * 28, player.y + Math.sin(player.angle) * 28, 130, 0.72);
      }
      continue;
    }
    punchCircle(player.x, player.y, 105, 0.65);
    if (now < player.muzzleFlashUntil) {
      punchCircle(player.x + Math.cos(player.angle) * 24, player.y + Math.sin(player.angle) * 24, 105, 0.6);
    }
  }

  // 3. Burn barrels firelight
  for (const prop of props) {
    if (prop.kind !== 'barrel_fire') continue;
    const flicker = 0.9 + 0.1 * Math.sin(now * 0.015 + prop.x);
    punchCircle(prop.x, prop.y, 152 * flicker, 0.88);
  }

  // 4. Active skill zones & supply drops
  for (const zone of snapshot.skillZones ?? []) {
    punchCircle(zone.x, zone.y, zone.radius * 0.95, 0.52);
  }
  for (const drop of snapshot.supplyDrops ?? []) {
    punchCircle(drop.x, drop.y, drop.opened ? 70 : 95, 0.55);
  }

  // 5. Shockwave blasts (explosive barrels / raygun blasts)
  for (const ring of effects.shockwaves) {
    const t = (now - ring.createdAt) / ring.durationMs;
    if (t >= 1) continue;
    punchCircle(ring.x, ring.y, ring.maxRadius * (0.4 + t * 0.9), (1 - t) * 0.85);
  }

  // 6. Active freight train headlamp sweeps across the tracks
  if (snapshot.train && snapshot.train.active) {
    const tr = snapshot.train;
    const noseX = tr.dir === 1 ? tr.x + tr.length : tr.x;
    const beamLen = 400;
    const tGrad = lCtx.createLinearGradient(noseX, tr.y, noseX + beamLen * tr.dir, tr.y);
    tGrad.addColorStop(0, 'rgba(0,0,0,0.94)');
    tGrad.addColorStop(0.65, 'rgba(0,0,0,0.62)');
    tGrad.addColorStop(1, 'rgba(0,0,0,0)');
    lCtx.fillStyle = tGrad;
    lCtx.beginPath();
    lCtx.moveTo(noseX, tr.y - 18);
    lCtx.lineTo(noseX + beamLen * tr.dir, tr.y - 94);
    lCtx.lineTo(noseX + beamLen * tr.dir, tr.y + 94);
    lCtx.lineTo(noseX, tr.y + 18);
    lCtx.closePath();
    lCtx.fill();
  }

  lCtx.restore();

  // Composite the twilight mask onto the main canvas
  ctx.save();
  ctx.drawImage(lightMaskCanvas, 0, 0, width, height);
  ctx.restore();
}

function drawTreeSnareTendrils(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  now: number,
  serverTime: number
): void {
  if (player.snaredByX === undefined || player.snaredByY === undefined) return;
  const remFrac = Math.max(0, Math.min(1, (player.snaredUntil - serverTime) / 2400));
  const wiggle = Math.sin(now * 0.018) * 4;

  ctx.save();
  // Three gnarled dark wood tendrils stretching from tree trunk to wrap the survivor
  const offsets = [-8, 0, 8];
  for (let i = 0; i < offsets.length; i++) {
    const off = offsets[i];
    const midX = (player.snaredByX + player.x) / 2 + off * 1.4 + (i === 1 ? wiggle : -wiggle * 0.6);
    const midY = (player.snaredByY + player.y) / 2 - off * 1.2 + wiggle * 0.5;

    ctx.strokeStyle = '#261A11';
    ctx.lineWidth = i === 1 ? 5.2 : 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(player.snaredByX, player.snaredByY);
    ctx.quadraticCurveTo(midX, midY, player.x + off * 0.7, player.y - off * 0.6);
    ctx.stroke();

    ctx.strokeStyle = '#573F2A';
    ctx.lineWidth = i === 1 ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(player.snaredByX, player.snaredByY);
    ctx.quadraticCurveTo(midX, midY, player.x + off * 0.7, player.y - off * 0.6);
    ctx.stroke();
  }

  // Coiled thorny bramble loop binding the survivor's waist/shoulders
  ctx.strokeStyle = '#3B281A';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(player.x, player.y, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#755336';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([7, 4]);
  ctx.beginPath();
  ctx.arc(player.x, player.y, 17, now * 0.002, now * 0.002 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Remaining snare countdown ring
  ctx.strokeStyle = '#E59A54';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(player.x, player.y, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remFrac);
  ctx.stroke();

  ctx.restore();
}

function drawRankStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  fillColor: string
): void {
  const innerR = outerR * 0.45;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(12, 9, 6, 0.95)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  isLocal: boolean,
  now: number,
  serverTime: number,
  localPlayer?: PlayerState,
  isRankedMode = false
): void {
  const activeWeapon = player.weapons[player.activeSlot];
  const weaponCfg = activeWeapon ? WEAPONS[activeWeapon.weaponId] : WEAPONS.pistol;
  const rank = getRankInfo(player.rankedPoints, player.rankedLeaderboardRank);
  const isRankedEnemy = isRankedMode && !isLocal;

  ctx.save();
  ctx.translate(player.x, player.y);

  if (!player.alive) {
    const canBeRevived = Boolean(
      !isRankedMode && localPlayer && localPlayer.alive && localPlayer.adrenaline > 0 && !isLocal
    );
    if (canBeRevived) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
      ctx.strokeStyle = `rgba(94, 212, 232, ${0.45 + pulse * 0.5})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 28 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#3B2F26';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#A83228';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-7, -7);
    ctx.lineTo(7, 7);
    ctx.moveTo(7, -7);
    ctx.lineTo(-7, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = '700 12px "Oswald", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(16, 11, 7, 0.95)';
    const downLabel = canBeRevived
      ? `${player.name} — NEEDLE REVIVE`
      : isRankedMode
      ? `${player.name} (OUT)`
      : `${player.name} (DOWN)`;
    ctx.strokeText(downLabel, 0, -24);
    ctx.fillStyle = canBeRevived ? '#7FE8F7' : '#E6B89C';
    ctx.fillText(downLabel, 0, -24);
    ctx.restore();
    return;
  }

  // Ranked PvP rival threat indicator ring
  if (isRankedEnemy) {
    const pulse = 0.55 + 0.45 * Math.sin(now * 0.008);
    ctx.strokeStyle = `rgba(239, 68, 68, ${0.52 + pulse * 0.35})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active buff aura rings (Speed / Damage / Dev God Mode)
  const hasSpeed = (player.speedBoostUntil ?? 0) > serverTime;
  const hasDamage = (player.damageBoostUntil ?? 0) > serverTime;
  if (hasSpeed) {
    ctx.strokeStyle = 'rgba(103, 200, 224, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (hasDamage) {
    ctx.strokeStyle = 'rgba(224, 90, 71, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, hasSpeed ? 26 : 22, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (player.godMode) {
    ctx.strokeStyle = 'rgba(245, 206, 133, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active mud wading ripples & quicksand stuck ring
  const mudDepth = player.inMudDepth ?? 0;
  const isMudStuck = (player.mudStuckUntil ?? 0) > serverTime;
  if (mudDepth > 0.05 || isMudStuck) {
    const ripple = (now * 0.003) % 1;
    ctx.strokeStyle = isMudStuck ? 'rgba(217, 160, 91, 0.78)' : 'rgba(130, 96, 58, 0.58)';
    ctx.lineWidth = isMudStuck ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 15 + ripple * 10, 0, Math.PI * 2);
    ctx.stroke();

    // Sinking meter ring (or stuck countdown ring)
    const arcFrac = isMudStuck
      ? Math.max(0, Math.min(1, ((player.mudStuckUntil ?? 0) - serverTime) / 2100))
      : Math.min(1, mudDepth);
    ctx.strokeStyle = isMudStuck ? '#DFB26E' : 'rgba(182, 134, 76, 0.82)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * arcFrac);
    ctx.stroke();
  }

  // Long late-afternoon shadow cast beneath survivor
  ctx.fillStyle = 'rgba(15, 10, 6, 0.45)';
  ctx.beginPath();
  ctx.ellipse(6, 7, 17, 14, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(player.angle);

  // Dusty leather boots striding
  const stride = Math.sin(player.walkPhase) * 5;
  ctx.fillStyle = '#2B1F16';
  ctx.beginPath();
  ctx.ellipse(stride, -8, 5.5, 3.5, 0, 0, Math.PI * 2);
  ctx.ellipse(-stride, 8, 5.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Weathered canvas backpack slung behind shoulders
  ctx.fillStyle = '#524231';
  roundRect(ctx, -16, -9, 9, 18, 3);
  ctx.fill();
  ctx.strokeStyle = '#241B13';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Worn duster / jacket shoulders (supports smooth flashy RGB prism finish!)
  const isRainbowSkin = isRgbColor(player.color);
  if (isRainbowSkin) {
    const skinGrad = ctx.createLinearGradient(-10, -14, 8, 14);
    skinGrad.addColorStop(0, getSmoothRgbHex(now, 0));
    skinGrad.addColorStop(1, getSmoothRgbHex(now, 48));
    ctx.fillStyle = skinGrad;
    ctx.save();
    ctx.shadowColor = getSmoothRgbHex(now, 24);
    ctx.shadowBlur = 11;
    roundRect(ctx, -10, -14, 18, 28, 7);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = getSmoothRgbHex(now, 95);
    ctx.lineWidth = 1.8;
    roundRect(ctx, -10, -14, 18, 28, 7);
    ctx.stroke();
  } else {
    ctx.fillStyle = player.color;
    roundRect(ctx, -10, -14, 18, 28, 7);
    ctx.fill();
    ctx.strokeStyle = '#1C150F';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Scrap iron armor shoulder plates when armor > 0
  if (player.armor > 0) {
    ctx.fillStyle = '#6E7F88';
    roundRect(ctx, -6, -15, 11, 5, 2);
    ctx.fill();
    roundRect(ctx, -6, 10, 11, 5, 2);
    ctx.fill();
    ctx.strokeStyle = '#252C30';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-6, -15, 11, 5);
    ctx.strokeRect(-6, 10, 11, 5);
  }

  // Arms gripping firearm
  ctx.strokeStyle = '#C99B74';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, 10);
  ctx.lineTo(14, 5);
  ctx.moveTo(2, -9);
  ctx.lineTo(15, 2);
  ctx.stroke();

  // Weapon stock & custom-finished steel barrel/receiver (supports smooth flashy RGB prism finish!)
  const isRainbowWeapon = !activeWeapon?.broken && isRgbColor(player.weaponColor);
  const weaponFinish = activeWeapon?.broken
    ? '#B83A27'
    : resolveCosmeticHex(player.weaponColor, '#9E9484', now, 55);
  if (weaponCfg.id === 'raygun') {
    if (isRainbowWeapon) {
      const wg = ctx.createLinearGradient(6, 1, 28, 7);
      wg.addColorStop(0, getSmoothRgbHex(now, 55));
      wg.addColorStop(1, getSmoothRgbHex(now, 115));
      ctx.fillStyle = wg;
    } else {
      ctx.fillStyle = activeWeapon?.broken ? '#5C3028' : '#8F2626';
    }
    ctx.fillRect(6, 1.2, 14, 6.2);
    ctx.fillStyle = activeWeapon?.broken ? '#555' : '#5EE881';
    ctx.fillRect(15, 0.4, 3, 7.6);
    ctx.fillRect(20, 1.4, 3, 5.6);
    ctx.fillRect(24, 2.3, 4, 3.8);
  } else {
    if (weaponCfg.woodStock) {
      ctx.fillStyle = '#6E4121';
      ctx.fillRect(5, 1.3, 10, 5.4);
    }
    const bx = weaponCfg.woodStock ? 13 : 6.5;
    const bw = weaponCfg.barrelLength - (weaponCfg.woodStock ? 7.5 : 1.5);
    ctx.fillStyle = activeWeapon?.broken ? '#5C3028' : '#24201C';
    ctx.fillRect(
      weaponCfg.woodStock ? 12 : 5,
      1.5,
      weaponCfg.barrelLength - (weaponCfg.woodStock ? 6 : 0) + 1.5,
      5.2
    );
    if (isRainbowWeapon) {
      const wg = ctx.createLinearGradient(bx, 2, bx + bw, 6);
      wg.addColorStop(0, getSmoothRgbHex(now, 55));
      wg.addColorStop(1, getSmoothRgbHex(now, 115));
      ctx.save();
      ctx.shadowColor = getSmoothRgbHex(now, 80);
      ctx.shadowBlur = 9;
      ctx.fillStyle = wg;
      ctx.fillRect(bx, 2.1, bw, 3.8);
      ctx.restore();
    } else {
      ctx.fillStyle = weaponFinish;
      ctx.fillRect(bx, 2.2, bw, 3.6);
    }
  }

  // Warm black-powder muzzle flash (or emerald plasma flash for Ray Gun)
  if (now < player.muzzleFlashUntil) {
    if (weaponCfg.id === 'raygun') {
      ctx.fillStyle = 'rgba(94, 232, 129, 0.45)';
      ctx.beginPath();
      ctx.arc(weaponCfg.barrelLength + 10, 4, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B8FFCA';
      ctx.beginPath();
      ctx.arc(weaponCfg.barrelLength + 9, 4, 7.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(210, 195, 170, 0.4)';
      ctx.beginPath();
      ctx.arc(weaponCfg.barrelLength + 12, 4, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F7C96B';
      ctx.beginPath();
      ctx.arc(weaponCfg.barrelLength + 8, 4, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D96B27';
      ctx.beginPath();
      ctx.arc(weaponCfg.barrelLength + 11, 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // TOP OF HEAD: Natural hair / weathered canvas field cap looking straight down
  ctx.fillStyle = '#3B2B20';
  ctx.beginPath();
  ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1B130D';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Sunlit crown of cap/hair & brim pointing forward
  ctx.fillStyle = '#574231';
  ctx.beginPath();
  ctx.arc(-1, -1, 5.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3D3024';
  ctx.beginPath();
  ctx.ellipse(7.5, 0, 4, 6.2, 0, -Math.PI / 2, Math.PI / 2);
  ctx.fill();

  ctx.restore();

  // Auto-reloading brass progress ring around survivor
  if (player.reloadingUntil > now) {
    const total = weaponCfg.reloadMs;
    const progress = 1 - Math.max(0, player.reloadingUntil - now) / total;
    ctx.strokeStyle = '#D4A154';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
  }

  // Overhead Rank Star + Division Tag + Name (visible to everyone across ALL modes!) & HP/Armor bar
  ctx.font = '600 11px "Oswald", sans-serif';
  const nameLabel = player.name;
  const rankTag = rank.shortTag;
  const nameWidth = ctx.measureText(nameLabel).width;
  ctx.font = '700 9px "JetBrains Mono", monospace';
  const rankTagWidth = ctx.measureText(rankTag).width;
  const starR = 5.2;
  const totalWidth = starR * 2 + 2 + rankTagWidth + 4 + nameWidth;
  const startX = -totalWidth / 2;

  drawRankStar(ctx, startX + starR, -34, starR, rank.starColor);

  ctx.textAlign = 'left';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(18, 13, 9, 0.94)';
  ctx.font = '700 9px "JetBrains Mono", monospace';
  ctx.strokeText(rankTag, startX + starR * 2 + 2, -31);
  ctx.fillStyle = rank.starColor;
  ctx.fillText(rankTag, startX + starR * 2 + 2, -31);

  ctx.font = '600 11px "Oswald", sans-serif';
  const nameX = startX + starR * 2 + 2 + rankTagWidth + 4;
  ctx.strokeText(nameLabel, nameX, -30);
  ctx.fillStyle = isRankedEnemy ? '#FCA5A5' : isLocal ? '#F2E8D5' : '#CBBFA9';
  ctx.fillText(nameLabel, nameX, -30);

  const barW = 34;
  ctx.fillStyle = 'rgba(20, 15, 11, 0.85)';
  ctx.fillRect(-barW / 2, -25, barW, 4);
  ctx.fillStyle = isRankedEnemy
    ? '#E0483B'
    : player.hp > 35
    ? '#7E9652'
    : '#B83A27';
  ctx.fillRect(-barW / 2, -25, barW * (player.hp / player.maxHp), 4);
  if (player.armor > 0) {
    ctx.fillStyle = '#8FA9B8';
    ctx.fillRect(-barW / 2, -20.5, barW * (player.armor / player.maxArmor), 2.5);
  }

  ctx.restore();
}

function drawZombie(
  ctx: CanvasRenderingContext2D,
  z: ZombieState,
  now: number,
  visibilityAlpha = 1
): void {
  const isHit = now < z.hitFlashUntil;
  const sway = Math.sin(z.walkPhase) * (z.kind === 'boss' ? 4.5 : 3);

  ctx.save();
  ctx.translate(z.x, z.y);
  ctx.globalAlpha = visibilityAlpha;

  // Boss ominous cracked-dust ring
  if (z.kind === 'boss') {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
    ctx.beginPath();
    ctx.arc(0, 0, z.radius + 14 + pulse * 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(84, 24, 18, 0.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(166, 56, 38, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Long shadow
  ctx.fillStyle = 'rgba(15, 10, 6, 0.45)';
  ctx.beginPath();
  ctx.ellipse(6, 7, z.radius * 1.08, z.radius * 0.92, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(z.angle);

  const skinColor = isHit
    ? '#F2E8D5'
    : z.kind === 'boss'
    ? '#5C3A33'
    : z.kind === 'brute'
    ? '#525742'
    : z.kind === 'runner'
    ? '#7A4C3E'
    : '#6B7259';

  const ragColor = isHit
    ? '#DDD2BE'
    : z.kind === 'boss'
    ? '#33241F'
    : z.kind === 'brute'
    ? '#363329'
    : z.kind === 'runner'
    ? '#4D2B24'
    : '#3F3A31';

  // Outstretched gnarled arms
  const armLen = z.radius * 1.24;
  const armThick = z.kind === 'boss' ? 12 : z.kind === 'brute' ? 7 : 4.8;
  ctx.strokeStyle = skinColor;
  ctx.lineWidth = armThick;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -z.radius * 0.68);
  ctx.lineTo(armLen, -z.radius * 0.44 + sway);
  ctx.moveTo(0, z.radius * 0.68);
  ctx.lineTo(armLen, z.radius * 0.44 - sway);
  ctx.stroke();

  // Tattered hunched shoulders
  ctx.fillStyle = ragColor;
  roundRect(ctx, -z.radius * 0.66, -z.radius * 0.92, z.radius * 1.26, z.radius * 1.84, z.radius * 0.45);
  ctx.fill();
  ctx.strokeStyle = '#1B140E';
  ctx.lineWidth = z.kind === 'boss' ? 3 : 1.8;
  ctx.stroke();

  // Boss riveted scrap-iron shoulder plates & rebar spikes
  if (z.kind === 'boss') {
    ctx.fillStyle = isHit ? '#E6DCC8' : '#634332';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-8, side * (z.radius * 0.78));
      ctx.lineTo(8, side * (z.radius * 1.24));
      ctx.lineTo(15, side * (z.radius * 0.72));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1F130D';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }

  // Decaying top-of-head crown
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(z.radius * 0.12, 0, z.radius * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1B140E';
  ctx.lineWidth = z.kind === 'boss' ? 3 : 1.6;
  ctx.stroke();

  // Dried blood & patchy dark hair on top of skull
  ctx.fillStyle = 'rgba(58, 22, 16, 0.55)';
  ctx.beginPath();
  ctx.arc(-z.radius * 0.04, z.radius * 0.1, z.radius * 0.28, 0, Math.PI * 2);
  ctx.fill();

  // Boss, Runner, or Last-Zombie Rushing eerie eyes (glint faintly even in shadows)
  if (z.kind === 'boss' || z.kind === 'runner' || z.rushing) {
    ctx.globalAlpha = Math.max(0.45, visibilityAlpha);
    ctx.fillStyle = z.kind === 'boss' || z.rushing ? '#FF4B33' : '#D99B38';
    const eyeX = z.radius * 0.46;
    const eyeY = z.radius * 0.2;
    const eyeR = z.kind === 'boss' ? 3.8 : z.rushing ? 2.6 : 2;
    ctx.beginPath();
    ctx.arc(eyeX, -eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = visibilityAlpha;
  }

  ctx.restore();

  // Health bar only shown when zombie is illuminated (so hidden zombies in the dark stay surprising!)
  if ((z.hp < z.maxHp && visibilityAlpha >= 0.48) || z.kind === 'boss') {
    const bw = z.kind === 'boss' ? 88 : z.radius * 2;
    const bh = z.kind === 'boss' ? 7 : 4;
    const by = -z.radius - 14;
    ctx.fillStyle = 'rgba(20, 14, 10, 0.88)';
    ctx.fillRect(-bw / 2, by, bw, bh);
    ctx.fillStyle = z.kind === 'boss' ? '#B83A27' : '#8A9954';
    ctx.fillRect(-bw / 2, by, bw * Math.max(0, z.hp / z.maxHp), bh);
  }

  ctx.restore();
}

function drawBullet(ctx: CanvasRenderingContext2D, b: BulletState, now: number): void {
  const isRay = b.weaponId === 'raygun';
  const isRainbow = !isRay && isRgbColor(b.color);
  const rgbTail = isRainbow
    ? getSmoothRgbTuple(now, 110)
    : hexToRgb(isRay ? '#5EE881' : b.color || '#E6B86A');
  const rgbHead = isRainbow ? getSmoothRgbTuple(now, 165) : rgbTail;
  const speed = Math.hypot(b.vx, b.vy) || 1;
  const trailLen = isRay ? 44 : isRainbow ? 38 : b.weaponId === 'sniper' ? 42 : b.weaponId === 'shotgun' ? 20 : 28;
  const tailX = b.x - (b.vx / speed) * trailLen;
  const tailY = b.y - (b.vy / speed) * trailLen;

  ctx.save();
  const grad = ctx.createLinearGradient(tailX, tailY, b.x, b.y);
  grad.addColorStop(0, `rgba(${rgbTail.r}, ${rgbTail.g}, ${rgbTail.b}, 0)`);
  grad.addColorStop(0.5, `rgba(${rgbTail.r}, ${rgbTail.g}, ${rgbTail.b}, ${isRay ? 0.85 : isRainbow ? 0.82 : 0.65})`);
  grad.addColorStop(1, `rgba(${rgbHead.r}, ${rgbHead.g}, ${rgbHead.b}, 1)`);

  ctx.strokeStyle = grad;
  ctx.lineWidth = isRay ? 6.5 : b.weaponId === 'sniper' ? 3.8 : isRainbow ? 3.2 : 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  if (isRay) {
    ctx.fillStyle = 'rgba(94, 232, 129, 0.38)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#DCFFE4';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    if (isRainbow) {
      ctx.fillStyle = `rgba(${rgbHead.r}, ${rgbHead.g}, ${rgbHead.b}, 0.38)`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FFF9EA';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.weaponId === 'sniper' ? 3 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function renderMinimap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshot: GameSnapshot,
  localPlayerId: string,
  mapData?: CustomMapData
): void {
  const zones = mapData?.zones ?? MAP_ZONES;
  const obstacles = mapData?.obstacles ?? MAP_OBSTACLES;
  const sx = width / WORLD_WIDTH;
  const sy = height / WORLD_HEIGHT;

  // Weathered parchment-iron tactical map
  ctx.fillStyle = '#231D16';
  ctx.fillRect(0, 0, width, height);

  // Roads
  ctx.fillStyle = '#3B3227';
  for (const z of zones) {
    if (z.kind !== 'scrub') {
      ctx.fillRect(z.x * sx, z.y * sy, z.w * sx, z.h * sy);
    }
  }

  // Buildings
  ctx.fillStyle = '#634E3C';
  for (const obs of obstacles) {
    if (
      obs.kind === 'shack' ||
      obs.kind === 'ruin' ||
      obs.kind === 'barn' ||
      obs.kind === 'depot' ||
      obs.kind === 'silo' ||
      obs.kind === 'bunker'
    ) {
      ctx.fillRect(obs.x * sx, obs.y * sy, obs.w * sx, obs.h * sy);
    }
  }

  // Skill zones & turrets
  for (const z of snapshot.skillZones ?? []) {
    ctx.strokeStyle = SKILLS[z.kind].color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(z.x * sx, z.y * sy, Math.max(3, z.radius * sx), 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const t of snapshot.turrets ?? []) {
    ctx.fillStyle = '#D4A154';
    ctx.fillRect(t.x * sx - 2, t.y * sy - 2, 4, 4);
  }

  // Railroad track line & active/warning train on minimap
  ctx.fillStyle = 'rgba(130, 114, 96, 0.45)';
  ctx.fillRect(0, TRAIN_TRACK_Y * sy - 1.5, width, 3);
  if (snapshot.train) {
    if (snapshot.train.active) {
      ctx.fillStyle = '#F97316';
      ctx.fillRect(
        snapshot.train.x * sx,
        snapshot.train.y * sy - 3,
        snapshot.train.length * sx,
        6
      );
    } else {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.fillRect(0, TRAIN_TRACK_Y * sy - 2, width, 4);
    }
  }

  // Expanding mud / quicksand pits on minimap
  for (const pit of snapshot.mudPits ?? []) {
    ctx.fillStyle = 'rgba(116, 84, 50, 0.72)';
    ctx.beginPath();
    ctx.arc(pit.x * sx, pit.y * sy, Math.max(2.2, pit.radius * sx), 0, Math.PI * 2);
    ctx.fill();
  }

  // Explosive barrels on minimap
  for (const b of snapshot.barrels ?? []) {
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(b.x * sx, b.y * sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Supply drops on minimap
  for (const d of snapshot.supplyDrops ?? []) {
    ctx.fillStyle = '#F5B856';
    ctx.fillRect(d.x * sx - 3, d.y * sy - 3, 6, 6);
  }

  // Pickups
  for (const p of snapshot.pickups) {
    ctx.fillStyle =
      p.rarity === 'wonder'
        ? '#5EE881'
        : p.rarity === 'mythic'
        ? '#D47AE6'
        : p.kind === 'adrenaline'
        ? '#5ED4E8'
        : p.kind === 'ammo'
        ? '#D4A154'
        : p.kind === 'repair'
        ? '#A3B167'
        : p.kind === 'medarmor'
        ? '#8FA9B8'
        : '#E6B89C';
    ctx.fillRect(p.x * sx - 1.5, p.y * sy - 1.5, 3, 3);
  }

  // Zombies
  for (const z of snapshot.zombies) {
    ctx.fillStyle = z.kind === 'boss' ? '#C9442D' : 'rgba(138, 153, 84, 0.85)';
    const r = z.kind === 'boss' ? 4.5 : 1.7;
    ctx.beginPath();
    ctx.arc(z.x * sx, z.y * sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Players
  const nowMini = Date.now();
  const isRankedMini = snapshot.mode === 'ranked';
  for (const p of snapshot.players) {
    if (!p.alive) continue;
    const isLocal = p.id === localPlayerId;
    ctx.fillStyle = isLocal
      ? '#F2E8D5'
      : isRankedMini
      ? '#FF4B4B'
      : resolveCosmeticHex(p.color, '#A85532', nowMini, 0);
    ctx.beginPath();
    ctx.arc(p.x * sx, p.y * sy, isLocal ? 3.5 : isRankedMini ? 3.3 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function renderMapEditorCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mapData: CustomMapData,
  selected: { layer: 'obstacle' | 'zone' | 'prop'; index: number } | null,
  now: number
): void {
  const patterns = getPatterns(ctx);
  const scale = Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
  const offsetX = (width - WORLD_WIDTH * scale) / 2;
  const offsetY = (height - WORLD_HEIGHT * scale) / 2;

  ctx.save();
  ctx.fillStyle = '#14100C';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  drawTerrain(ctx, patterns, mapData.zones);
  drawTrainTracks(ctx, null, now);

  // Subtle tactical construction grid
  ctx.strokeStyle = 'rgba(245, 236, 217, 0.06)';
  ctx.lineWidth = 3;
  for (let gx = 0; gx <= WORLD_WIDTH; gx += 400) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, WORLD_HEIGHT);
    ctx.stroke();
  }
  for (let gy = 0; gy <= WORLD_HEIGHT; gy += 400) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(WORLD_WIDTH, gy);
    ctx.stroke();
  }

  // Spawn center reference ring
  ctx.strokeStyle = 'rgba(94, 232, 129, 0.38)';
  ctx.lineWidth = 6;
  ctx.setLineDash([24, 16]);
  ctx.beginPath();
  ctx.arc(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 165, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const prop of mapData.props) {
    if (prop.kind !== 'dead_tree') drawProp(ctx, prop, now);
  }
  for (const obs of mapData.obstacles) {
    drawObstacle(ctx, obs, patterns);
  }
  for (const prop of mapData.props) {
    if (prop.kind === 'dead_tree') drawProp(ctx, prop, now);
  }

  // Highlight selected item
  if (selected) {
    ctx.save();
    ctx.strokeStyle = '#5EE881';
    ctx.lineWidth = 8;
    ctx.setLineDash([18, 10]);
    if (selected.layer === 'obstacle') {
      const obs = mapData.obstacles[selected.index];
      if (obs) {
        ctx.strokeRect(obs.x - 6, obs.y - 6, obs.w + 12, obs.h + 12);
      }
    } else if (selected.layer === 'zone') {
      const z = mapData.zones[selected.index];
      if (z) {
        ctx.strokeRect(z.x - 4, z.y - 4, z.w + 8, z.h + 8);
      }
    } else if (selected.layer === 'prop') {
      const p = mapData.props[selected.index];
      if (p) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

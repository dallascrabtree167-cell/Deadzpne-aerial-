import type { CustomMapData } from './mapData';

export type WeaponId = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'lmg' | 'raygun';

export type ItemRarity = 'common' | 'rare' | 'mythic' | 'wonder';

export type SkillId = 'turret' | 'heal_circle' | 'speed_circle' | 'damage_circle';

export type GameMode = 'multiplayer' | 'singleplayer' | 'ranked';

export interface ControlPosition {
  x: number; // viewport % (0..100)
  y: number; // viewport % (0..100)
}

export interface ControlsConfig {
  handedness: 'right' | 'left';
  scale: number; // 0.8 to 1.5
  movePos: ControlPosition;
  aimPos: ControlPosition;
  skillPos: ControlPosition;
}

export const DEFAULT_CONTROLS_RIGHT: ControlsConfig = {
  handedness: 'right',
  scale: 1,
  movePos: { x: 11, y: 78 },
  aimPos: { x: 89, y: 78 },
  skillPos: { x: 89, y: 52 },
};

export const DEFAULT_CONTROLS_LEFT: ControlsConfig = {
  handedness: 'left',
  scale: 1,
  movePos: { x: 89, y: 78 },
  aimPos: { x: 11, y: 78 },
  skillPos: { x: 11, y: 52 },
};

export type RankFamily = 'recruit' | 'sergeant' | 'sniper' | 'general' | 'dictator';

export const DICTATOR_MIN_POINTS = 1800;
export const DICTATOR_TOP_LIMIT = 100;

export const RANK_FAMILY_PAYOUTS: Record<RankFamily, readonly [number, number, number, number]> = {
  recruit: [50, 30, 20, 0],
  sergeant: [45, 25, 5, -15],
  sniper: [40, 15, -15, -40],
  general: [35, 10, -45, -80],
  dictator: [30, 5, -60, -100],
};

export interface RankTierDef {
  minPoints: number;
  level: number;
  family: RankFamily;
  division: 1 | 2 | 3 | null;
  tierName: string;
  shortTag: string;
  starColor: string;
  badgeBg: string;
}

export const RANK_TIERS: readonly RankTierDef[] = [
  { minPoints: 0, level: 1, family: 'recruit', division: 1, tierName: 'Recruit 1', shortTag: 'R1', starColor: '#B5A894', badgeBg: '#2A231C' },
  { minPoints: 60, level: 2, family: 'recruit', division: 2, tierName: 'Recruit 2', shortTag: 'R2', starColor: '#C9B89E', badgeBg: '#2F261D' },
  { minPoints: 130, level: 3, family: 'recruit', division: 3, tierName: 'Recruit 3', shortTag: 'R3', starColor: '#DECBA8', badgeBg: '#34291E' },
  { minPoints: 210, level: 4, family: 'sergeant', division: 1, tierName: 'Sergeant 1', shortTag: 'S1', starColor: '#7EC864', badgeBg: '#1C2B18' },
  { minPoints: 310, level: 5, family: 'sergeant', division: 2, tierName: 'Sergeant 2', shortTag: 'S2', starColor: '#91D975', badgeBg: '#1E3019' },
  { minPoints: 420, level: 6, family: 'sergeant', division: 3, tierName: 'Sergeant 3', shortTag: 'S3', starColor: '#A8EB8B', badgeBg: '#21361B' },
  { minPoints: 550, level: 7, family: 'sniper', division: 1, tierName: 'Sniper 1', shortTag: 'SN1', starColor: '#56CFE1', badgeBg: '#142A30' },
  { minPoints: 700, level: 8, family: 'sniper', division: 2, tierName: 'Sniper 2', shortTag: 'SN2', starColor: '#6EE2F5', badgeBg: '#163038' },
  { minPoints: 870, level: 9, family: 'sniper', division: 3, tierName: 'Sniper 3', shortTag: 'SN3', starColor: '#94EEFF', badgeBg: '#183740' },
  { minPoints: 1060, level: 10, family: 'general', division: 1, tierName: 'General 1', shortTag: 'G1', starColor: '#F2C14E', badgeBg: '#332814' },
  { minPoints: 1280, level: 11, family: 'general', division: 2, tierName: 'General 2', shortTag: 'G2', starColor: '#F7D065', badgeBg: '#3A2C14' },
  { minPoints: 1520, level: 12, family: 'general', division: 3, tierName: 'General 3', shortTag: 'G3', starColor: '#FFDF80', badgeBg: '#423114' },
  { minPoints: DICTATOR_MIN_POINTS, level: 13, family: 'dictator', division: null, tierName: 'Dictator', shortTag: 'D', starColor: '#FF4D3D', badgeBg: '#3B1410' },
];

export interface RankInfo {
  level: number;
  family: RankFamily;
  division: 1 | 2 | 3 | null;
  tierName: string;
  shortTag: string;
  starColor: string;
  badgeBg: string;
  points: number;
  nextThreshold: number | null;
  nextTierName: string | null;
  progress: number; // 0..1
  payouts: readonly [number, number, number, number];
  isDictator: boolean;
  leaderboardRank?: number;
}

export function getRankInfo(
  rawPoints: number | undefined,
  leaderboardRank?: number
): RankInfo {
  const points = Math.max(0, Math.floor(rawPoints ?? 0));
  const qualifiesForDictator =
    points >= DICTATOR_MIN_POINTS &&
    (leaderboardRank === undefined || (leaderboardRank >= 1 && leaderboardRank <= DICTATOR_TOP_LIMIT));

  if (qualifiesForDictator) {
    const dictatorTier = RANK_TIERS[RANK_TIERS.length - 1];
    return {
      level: dictatorTier.level,
      family: 'dictator',
      division: null,
      tierName: leaderboardRank ? `Dictator #${leaderboardRank}` : 'Dictator',
      shortTag: leaderboardRank ? `#${leaderboardRank}` : 'D',
      starColor: dictatorTier.starColor,
      badgeBg: dictatorTier.badgeBg,
      points,
      nextThreshold: null,
      nextTierName: null,
      progress: 1,
      payouts: RANK_FAMILY_PAYOUTS.dictator,
      isDictator: true,
      leaderboardRank,
    };
  }

  // Standard tiers Recruit 1 .. General 3 (index 0 .. 11)
  const maxStandardIdx = RANK_TIERS.length - 2;
  let tierIdx = 0;
  for (let i = maxStandardIdx; i >= 0; i--) {
    if (points >= RANK_TIERS[i].minPoints) {
      tierIdx = i;
      break;
    }
  }
  const tier = RANK_TIERS[tierIdx];
  const nextTier = RANK_TIERS[tierIdx + 1];
  const span = Math.max(1, nextTier.minPoints - tier.minPoints);

  return {
    level: tier.level,
    family: tier.family,
    division: tier.division,
    tierName: tier.tierName,
    shortTag: tier.shortTag,
    starColor: tier.starColor,
    badgeBg: tier.badgeBg,
    points,
    nextThreshold: nextTier.minPoints,
    nextTierName: nextTier.family === 'dictator' ? 'Dictator (Top 100)' : nextTier.tierName,
    progress: Math.max(0, Math.min(1, (points - tier.minPoints) / span)),
    payouts: RANK_FAMILY_PAYOUTS[tier.family],
    isDictator: false,
    leaderboardRank,
  };
}

export interface RankedPlacementEntry {
  playerId: string;
  name: string;
  isBot?: boolean;
  place: number; // 1..4
  pointsAwarded: number; // signed delta based on player's rank family
  totalRankedPoints: number;
  leaderboardRank?: number;
  kills: number;
  playerKills: number;
}

export interface SkillConfig {
  id: SkillId;
  name: string;
  shortName: string;
  cooldownMs: number;
  durationMs: number;
  radius: number;
  color: string;
  description: string;
}

export const SKILLS: Record<SkillId, SkillConfig> = {
  turret: {
    id: 'turret',
    name: 'Artillery Turret',
    shortName: 'TURRET',
    cooldownMs: 60000,
    durationMs: 25000,
    radius: 420,
    color: '#D4A154',
    description: 'Deploy an automated turret that sweeps and guns down zombies in a 180° frontal arc. (60s cooldown)',
  },
  heal_circle: {
    id: 'heal_circle',
    name: 'Circle of Healing',
    shortName: 'HEAL RING',
    cooldownMs: 10000,
    durationMs: 4500,
    radius: 135,
    color: '#7EC864',
    description: 'Drop a field healing zone that steadily restores health for you and teammates inside. (10s cooldown)',
  },
  speed_circle: {
    id: 'speed_circle',
    name: 'Circle of Speed',
    shortName: 'SPEED RING',
    cooldownMs: 15000,
    durationMs: 3000,
    radius: 145,
    color: '#67C8E0',
    description: 'Create a 3-second overdrive circle that boosts movement speed for you and teammates. (15s cooldown)',
  },
  damage_circle: {
    id: 'damage_circle',
    name: 'Circle of Damage',
    shortName: 'DMG RING',
    cooldownMs: 18000,
    durationMs: 5000,
    radius: 145,
    color: '#E05A47',
    description: 'Project a combat aura that supercharges bullet damage by +65% for teammates inside. (18s cooldown)',
  },
};

export const SKILL_ORDER: SkillId[] = ['turret', 'heal_circle', 'speed_circle', 'damage_circle'];

export const RARITY_META: Record<ItemRarity, { label: string; color: string; bg: string }> = {
  common: { label: 'COMMON', color: '#C9BFA9', bg: '#2B241D' },
  rare: { label: 'RARE', color: '#6AA4CC', bg: '#1B2833' },
  mythic: { label: 'MYTHIC', color: '#D47AE6', bg: '#2C1B33' },
  wonder: { label: 'LEGENDARY', color: '#5EE881', bg: '#152E1E' },
};

export const RARITY_RANK: Record<ItemRarity, number> = {
  common: 0,
  rare: 1,
  mythic: 2,
  wonder: 3,
};

export const CORE_WEAPON_IDS: WeaponId[] = [
  'pistol',
  'smg',
  'shotgun',
  'rifle',
  'sniper',
  'lmg',
];

export interface DropRatesConfig {
  raygunPct: number; // Greedy legendary drop rate target (~1-2% in late rounds)
  mythicPct: number; // Mythic weapon variation %
  rarePct: number; // Rare weapon variation %
  commonPct: number; // Common weapon variation %
  zombieDropChancePct: number; // % chance zombie drops loot
  maxMapPickups: number; // Max ground pickups across 2x map
  maxMapArmorPickups: number; // Max armor packs on map
}

export const DEFAULT_DROP_RATES: DropRatesConfig = {
  raygunPct: 1.5,
  mythicPct: 16,
  rarePct: 32.5,
  commonPct: 50,
  zombieDropChancePct: 14,
  maxMapPickups: 14,
  maxMapArmorPickups: 3,
};

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  shortName: string;
  rarity: ItemRarity;
  damage: number;
  splashRadius?: number;
  fireRateMs: number;
  magSize: number;
  maxReserve: number;
  startReserve: number;
  reloadMs: number;
  spreadRad: number;
  beamHalfAngleRad: number;
  pellets: number;
  bulletSpeed: number;
  range: number;
  piercing: number;
  knockback: number;
  durabilityLossPerShot: number;
  barrelLength: number;
  color: string;
  woodStock: boolean;
  minRoundToSpawn: number;
}

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  pistol: {
    id: 'pistol',
    name: 'Weathered .45 Revolver',
    shortName: '.45 REVOLVER',
    rarity: 'common',
    damage: 32,
    fireRateMs: 270,
    magSize: 12,
    maxReserve: 120,
    startReserve: 72,
    reloadMs: 1100,
    spreadRad: 0.04,
    beamHalfAngleRad: 0.09,
    pellets: 1,
    bulletSpeed: 1020,
    range: 640,
    piercing: 1,
    knockback: 30,
    durabilityLossPerShot: 0.6,
    barrelLength: 19,
    color: '#C7B89B',
    woodStock: true,
    minRoundToSpawn: 1,
  },
  sniper: {
    id: 'sniper',
    name: 'Bolt-Action Hunting Rifle',
    shortName: 'SNIPER',
    rarity: 'common',
    damage: 125,
    fireRateMs: 840,
    magSize: 6,
    maxReserve: 42,
    startReserve: 24,
    reloadMs: 1900,
    spreadRad: 0.01,
    beamHalfAngleRad: 0.032,
    pellets: 1,
    bulletSpeed: 1620,
    range: 1180,
    piercing: 3,
    knockback: 95,
    durabilityLossPerShot: 2.4,
    barrelLength: 36,
    color: '#C9BFA9',
    woodStock: true,
    minRoundToSpawn: 1,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Pump Trench Shotgun',
    shortName: 'SHOTGUN',
    rarity: 'rare',
    damage: 27,
    fireRateMs: 720,
    magSize: 8,
    maxReserve: 56,
    startReserve: 24,
    reloadMs: 1700,
    spreadRad: 0.34,
    beamHalfAngleRad: 0.24,
    pellets: 6,
    bulletSpeed: 900,
    range: 410,
    piercing: 1,
    knockback: 78,
    durabilityLossPerShot: 2.2,
    barrelLength: 28,
    color: '#6AA4CC',
    woodStock: true,
    minRoundToSpawn: 1,
  },
  lmg: {
    id: 'lmg',
    name: 'Salvaged Belt-Fed MG',
    shortName: 'HEAVY MG',
    rarity: 'rare',
    damage: 34,
    fireRateMs: 108,
    magSize: 75,
    maxReserve: 300,
    startReserve: 150,
    reloadMs: 2300,
    spreadRad: 0.08,
    beamHalfAngleRad: 0.095,
    pellets: 1,
    bulletSpeed: 1100,
    range: 820,
    piercing: 1,
    knockback: 38,
    durabilityLossPerShot: 0.7,
    barrelLength: 34,
    color: '#6AA4CC',
    woodStock: false,
    minRoundToSpawn: 2,
  },
  smg: {
    id: 'smg',
    name: 'Grease Gun SMG',
    shortName: 'SMG',
    rarity: 'common',
    damage: 26,
    fireRateMs: 92,
    magSize: 32,
    maxReserve: 224,
    startReserve: 128,
    reloadMs: 1200,
    spreadRad: 0.075,
    beamHalfAngleRad: 0.14,
    pellets: 1,
    bulletSpeed: 1040,
    range: 610,
    piercing: 1,
    knockback: 22,
    durabilityLossPerShot: 0.72,
    barrelLength: 23,
    color: '#D47AE6',
    woodStock: false,
    minRoundToSpawn: 1,
  },
  rifle: {
    id: 'rifle',
    name: 'M14 Assault Rifle',
    shortName: 'M14 RIFLE',
    rarity: 'common',
    damage: 40,
    fireRateMs: 132,
    magSize: 28,
    maxReserve: 224,
    startReserve: 112,
    reloadMs: 1450,
    spreadRad: 0.038,
    beamHalfAngleRad: 0.055,
    pellets: 1,
    bulletSpeed: 1240,
    range: 880,
    piercing: 1,
    knockback: 42,
    durabilityLossPerShot: 0.85,
    barrelLength: 31,
    color: '#D47AE6',
    woodStock: true,
    minRoundToSpawn: 1,
  },
  raygun: {
    id: 'raygun',
    name: 'Prototype Ray Gun',
    shortName: 'RAY GUN',
    rarity: 'wonder',
    damage: 230,
    splashRadius: 118,
    fireRateMs: 440,
    magSize: 15,
    maxReserve: 60,
    startReserve: 30,
    reloadMs: 3600, // Slow plasma recharge
    spreadRad: 0.015,
    beamHalfAngleRad: 0.075,
    pellets: 1,
    bulletSpeed: 1320,
    range: 920,
    piercing: 1,
    knockback: 110,
    durabilityLossPerShot: 0.85,
    barrelLength: 25,
    color: '#5EE881',
    woodStock: false,
    minRoundToSpawn: 1,
  },
};

export interface EffectiveWeaponStats {
  damage: number;
  splashRadius?: number;
  fireRateMs: number;
  magSize: number;
  maxReserve: number;
  startReserve: number;
  reloadMs: number;
  spreadRad: number;
  beamHalfAngleRad: number;
  pellets: number;
  bulletSpeed: number;
  range: number;
  piercing: number;
  knockback: number;
  durabilityLossPerShot: number;
}

const RARITY_STAT_MULT: Record<
  ItemRarity,
  { dmg: number; mag: number; reserve: number; durLoss: number; fireRate: number }
> = {
  common: { dmg: 1.0, mag: 1.0, reserve: 1.0, durLoss: 1.0, fireRate: 1.0 },
  rare: { dmg: 1.24, mag: 1.25, reserve: 1.3, durLoss: 0.7, fireRate: 1.0 },
  mythic: { dmg: 1.45, mag: 1.5, reserve: 1.55, durLoss: 0.46, fireRate: 0.82 },
  wonder: { dmg: 1.75, mag: 1.8, reserve: 1.9, durLoss: 0.25, fireRate: 0.72 },
};

export function getEffectiveWeaponStats(
  weaponId: WeaponId,
  rarity: ItemRarity
): EffectiveWeaponStats {
  const base = WEAPONS[weaponId];
  if (weaponId === 'raygun') {
    return {
      damage: base.damage,
      splashRadius: base.splashRadius,
      fireRateMs: base.fireRateMs,
      magSize: base.magSize,
      maxReserve: base.maxReserve,
      startReserve: base.startReserve,
      reloadMs: base.reloadMs,
      spreadRad: base.spreadRad,
      beamHalfAngleRad: base.beamHalfAngleRad,
      pellets: base.pellets,
      bulletSpeed: base.bulletSpeed,
      range: base.range,
      piercing: base.piercing,
      knockback: base.knockback,
      durabilityLossPerShot: base.durabilityLossPerShot,
    };
  }
  const m = RARITY_STAT_MULT[rarity] ?? RARITY_STAT_MULT.common;
  return {
    damage: Math.round(base.damage * m.dmg),
    splashRadius: base.splashRadius,
    fireRateMs: Math.max(48, Math.round(base.fireRateMs * m.fireRate)),
    magSize: Math.max(base.magSize, Math.round(base.magSize * m.mag)),
    maxReserve: Math.max(base.maxReserve, Math.round(base.maxReserve * m.reserve)),
    startReserve: Math.max(base.startReserve, Math.round(base.startReserve * m.reserve)),
    reloadMs: base.reloadMs,
    spreadRad: base.spreadRad,
    beamHalfAngleRad: base.beamHalfAngleRad,
    pellets: base.pellets,
    bulletSpeed: base.bulletSpeed,
    range: base.range,
    piercing: base.piercing,
    knockback: base.knockback,
    durabilityLossPerShot: Math.max(0.12, +(base.durabilityLossPerShot * m.durLoss).toFixed(2)),
  };
}

export interface PlayerWeaponState {
  weaponId: WeaponId;
  rarity: ItemRarity;
  mag: number;
  reserve: number;
  durability: number; // 0 to 100
  broken: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot?: boolean;
  color: string;
  weaponColor: string;
  bulletColor: string;
  flashlightColor: string;
  revives: number;
  skips: number;
  adrenaline: number;
  skillId: SkillId | null;
  skillReady: boolean;
  skillCooldownUntil: number;
  speedBoostUntil: number;
  damageBoostUntil: number;
  godMode?: boolean;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  score: number;
  kills: number;
  playerKills: number;
  rankedPoints: number;
  rankedLeaderboardRank?: number;
  weapons: PlayerWeaponState[];
  activeSlot: number;
  reloadingUntil: number;
  muzzleFlashUntil: number;
  walkPhase: number;
  speed: number;
  targetLocked: boolean;
  snaredUntil: number;
  snaredByX?: number;
  snaredByY?: number;
  mudStuckUntil?: number;
  inMudDepth?: number;
}

export interface SkillZoneState {
  id: string;
  kind: 'heal_circle' | 'speed_circle' | 'damage_circle';
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  expiresAt: number;
  createdAt: number;
}

export interface TurretState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  baseAngle: number; // Center of its 180-degree coverage arc
  aimAngle: number;
  range: number;
  expiresAt: number;
  muzzleFlashUntil: number;
}

export type ZombieKind = 'shambler' | 'runner' | 'brute' | 'boss';

export interface ZombieState {
  id: string;
  kind: ZombieKind;
  x: number;
  y: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  hitFlashUntil: number;
  walkPhase: number;
  slamTelegraphUntil?: number;
  slamTargetX?: number;
  slamTargetY?: number;
  bossName?: string;
  rushing?: boolean;
}

export interface BulletState {
  id: string;
  ownerId: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  color: string;
}

export type PickupKind = 'ammo' | 'repair' | 'medarmor' | 'weapon' | 'adrenaline';

export interface PickupState {
  id: string;
  kind: PickupKind;
  rarity: ItemRarity;
  x: number;
  y: number;
  weaponId?: WeaponId;
  createdAt: number;
}

export interface SupplyDropState {
  id: string;
  x: number;
  y: number;
  createdAt: number;
  landAt: number;
  opened: boolean;
  round: number;
}

export interface TrainState {
  active: boolean;
  warningUntil: number;
  x: number;
  y: number;
  length: number;
  height: number;
  dir: 1 | -1;
  speed: number;
}

export interface ExplosiveBarrelState {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface MudPitState {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
}

export type MatchPhase = 'SKILL_SELECT' | 'PLAYING' | 'WAVE_INTERMISSION' | 'GAME_OVER';

export interface GameSnapshot {
  roomCode: string;
  mode: GameMode;
  mapVersion: number;
  mapName: string;
  serverTime: number;
  phase: MatchPhase;
  skillDraftEndsAt: number;
  round: number;
  isBossRound: boolean;
  zombiesRemaining: number;
  intermissionEndsAt: number;
  reviveWindowEndsAt: number;
  bossesDefeated: number;
  dropRates: DropRatesConfig;
  train: TrainState | null;
  barrels: ExplosiveBarrelState[];
  mudPits: MudPitState[];
  players: PlayerState[];
  zombies: ZombieState[];
  bullets: BulletState[];
  pickups: PickupState[];
  supplyDrops: SupplyDropState[];
  skillZones: SkillZoneState[];
  turrets: TurretState[];
  rankedPlacements?: RankedPlacementEntry[];
}

export type GameEventType =
  | 'shot'
  | 'reload_start'
  | 'ray_blast'
  | 'skill_cast'
  | 'hit'
  | 'zombie_death'
  | 'boss_spawn'
  | 'boss_slam'
  | 'boss_death'
  | 'supply_drop_incoming'
  | 'supply_drop_landed'
  | 'train_warning'
  | 'train_pass'
  | 'train_hit'
  | 'barrel_explode'
  | 'pickup'
  | 'weapon_broken'
  | 'weapon_empty'
  | 'player_hurt'
  | 'player_down'
  | 'player_kill'
  | 'player_revive'
  | 'tree_snare'
  | 'mud_stuck'
  | 'wave_skip'
  | 'wave_start'
  | 'wave_clear'
  | 'game_start'
  | 'game_over';

export interface GameEvent {
  id: string;
  type: GameEventType;
  x?: number;
  y?: number;
  playerId?: string;
  weaponId?: WeaponId;
  skillId?: SkillId;
  label?: string;
  color?: string;
  radius?: number;
  round?: number;
}

export interface RoomSummary {
  code: string;
  mode: GameMode;
  players: number;
  maxPlayers: number;
  round: number;
  phase: MatchPhase;
}

export interface LeaderboardEntry {
  gamertag: string;
  bestKills: number;
  totalKills: number;
  bestRound: number;
  rankedPoints: number;
  leaderboardRank?: number;
  updatedAt: number;
}

export interface GameSettings {
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number; // 0 to 1
  gunSoundsEnabled: boolean;
  gunVolume: number; // 0 to 1
  combatSfxEnabled: boolean;
  uiSoundsEnabled: boolean;
  zoom: number;
  showMinimap: boolean;
  coatColor: string;
  controls: ControlsConfig;
}

export type DevActionPayload =
  | { kind: 'give_weapon'; weaponId: WeaponId; rarity?: ItemRarity }
  | { kind: 'set_wave'; round: number }
  | { kind: 'kill_all_zombies' }
  | { kind: 'toggle_god_mode' }
  | { kind: 'max_vitals' }
  | { kind: 'refill_weapons' }
  | { kind: 'reset_skill_cd' }
  | { kind: 'spawn_supply_drop' }
  | { kind: 'give_adrenaline' }
  | { kind: 'trigger_train' }
  | { kind: 'set_custom_map'; map: CustomMapData | null }
  | { kind: 'update_drop_rates'; rates: Partial<DropRatesConfig> };

// Client -> Server messages
export type ClientMessage =
  | { type: 'list_rooms' }
  | {
      type: 'join';
      name: string;
      color: string;
      weaponColor?: string;
      bulletColor?: string;
      flashlightColor?: string;
      revives?: number;
      skips?: number;
      rankedPoints?: number;
      mode?: GameMode;
      fillBots?: boolean;
      roomCode?: string;
      createNew?: boolean;
      customMap?: CustomMapData;
    }
  | { type: 'set_custom_map'; map: CustomMapData | null }
  | { type: 'select_skill'; skillId: SkillId }
  | { type: 'ready_skill' }
  | { type: 'activate_skill' }
  | {
      type: 'input';
      dx: number;
      dy: number;
      angle: number;
      interact: boolean;
    }
  | { type: 'switch_weapon'; slot: number }
  | { type: 'use_revive' }
  | { type: 'use_skip' }
  | { type: 'revive_teammate'; targetId?: string }
  | { type: 'give_up' }
  | { type: 'dev_action'; token: string; action: DevActionPayload }
  | { type: 'restart' }
  | { type: 'leave' };

// Server -> Client messages
export type ServerMessage =
  | { type: 'room_list'; rooms: RoomSummary[] }
  | { type: 'welcome'; playerId: string; roomCode: string; snapshot: GameSnapshot; map: CustomMapData }
  | { type: 'map_data'; mapVersion: number; map: CustomMapData }
  | { type: 'state'; snapshot: GameSnapshot; events: GameEvent[] }
  | { type: 'error'; message: string };

export const SURVIVOR_COLORS = [
  { id: 'rust', label: 'Rust Duster', hex: '#A85532' },
  { id: 'olive', label: 'Field Olive', hex: '#637349' },
  { id: 'rawhide', label: 'Rawhide Tan', hex: '#B58A4A' },
  { id: 'oxblood', label: 'Oxblood', hex: '#8F3434' },
  { id: 'denim', label: 'Worn Slate', hex: '#58707D' },
  { id: 'ochre', label: 'Ochre Coat', hex: '#C28E3A' },
] as const;

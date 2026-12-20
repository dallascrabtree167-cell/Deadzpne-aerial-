import type { WebSocket } from 'ws';
import type {
  BulletState,
  ClientMessage,
  DevActionPayload,
  DropRatesConfig,
  ExplosiveBarrelState,
  GameEvent,
  GameMode,
  GameSnapshot,
  ItemRarity,
  MatchPhase,
  MudPitState,
  PickupKind,
  PickupState,
  PlayerState,
  PlayerWeaponState,
  RankedPlacementEntry,
  RoomSummary,
  ServerMessage,
  SkillId,
  SkillZoneState,
  SupplyDropState,
  TrainState,
  TurretState,
  WeaponId,
  ZombieKind,
  ZombieState,
} from '../src/shared/gameTypes.ts';
import {
  CORE_WEAPON_IDS,
  DEFAULT_DROP_RATES,
  RARITY_META,
  RARITY_RANK,
  SKILL_ORDER,
  SKILLS,
  WEAPONS,
  getEffectiveWeaponStats,
  getRankInfo,
} from '../src/shared/gameTypes.ts';
import type { CustomMapData } from '../src/shared/mapData.ts';
import {
  LOOT_SPAWN_POINTS,
  PLAYER_SPAWNS,
  TRAIN_TRACK_HEIGHT,
  TRAIN_TRACK_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZOMBIE_SPAWN_PERIMETER,
  getDefaultMapData,
  hasLineOfSight,
  pointHitsBulletObstacle,
  resolveWorldCollisions,
  sanitizeMapData,
} from '../src/shared/mapData.ts';
import { LeaderboardStore } from './leaderboard.ts';

export const DEV_PIN = (process.env.DEV_PIN || '2026').trim();

const TICK_RATE_HZ = 30;
const TICK_MS = 1000 / TICK_RATE_HZ;
const MAX_PLAYERS_PER_ROOM = 4; // 4-player squad lobby (1 unique skill per player)
const BOT_FILL_TARGET = 3; // Solo gets 2 bots (less clutter), duo gets 1 bot, 3-4 humans get 0 bots
const PLAYER_RADIUS = 16;
const PLAYER_SPEED = 245;
const SKILL_DRAFT_MS = 25000;

const MATCH_BARREL_COUNT = 18; // Fixed count per game across 2x map — never respawns until a new game!
const BARREL_RADIUS = 16;
const BARREL_BLAST_RADIUS = 180;
const TRAIN_LENGTH = 1240;
const TRAIN_SPEED = 920;
const TRAIN_WARNING_MS = 3200;

const MATCH_MUD_PIT_COUNT = 7; // Starts really small, grows excessively big, capped so map stays playable
const MUD_GROWTH_PER_SEC = 2.6;
const MUD_SINK_TIME_MS = 2500;
const MUD_STUCK_DURATION_MS = 2100;
const MUD_ESCAPE_GRACE_MS = 3200;

const BOSS_NAMES = [
  'IRON JUGGERNAUT',
  'RUST BEHEMOTH',
  'ASH TITAN',
  'WASTELAND GOLIATH',
  'GRAVE OVERLORD',
];

const RANKED_PLAYER_COUNT = 4;

const RANKED_SPAWNS = [
  { x: 520, y: 520 },
  { x: WORLD_WIDTH - 520, y: 520 },
  { x: 520, y: WORLD_HEIGHT - 520 },
  { x: WORLD_WIDTH - 520, y: WORLD_HEIGHT - 520 },
];

const BOT_PROFILES = [
  { name: '[BOT] Cole', color: '#637349', rankedPoints: 140 }, // Recruit 3
  { name: '[BOT] Vance', color: '#58707D', rankedPoints: 340 }, // Sergeant 2
  { name: '[BOT] Miller', color: '#B58A4A', rankedPoints: 740 }, // Sniper 2
  { name: '[BOT] Boone', color: '#8F3434', rankedPoints: 1120 }, // General 1
];

interface PlayerInputState {
  dx: number;
  dy: number;
  angle: number;
  interact: boolean;
}

interface ServerPlayer {
  socket: WebSocket | null;
  isBot: boolean;
  botStrafeDir: number;
  botNextFlipAt: number;
  botAimAngle: number;
  botMistakeUntil: number;
  botNextMistakeAt: number;
  botNextSkillCheckAt: number;
  botPatrolX: number;
  botPatrolY: number;
  botPatrolUntil: number;
  state: PlayerState;
  input: PlayerInputState;
  lastShotAt: number;
  lastEmptyClickAt: number;
  lastInteractAt: number;
  lastTrainTouchAt: number;
  treeSnareCooldownUntil: number;
  mudSinkTimeMs: number;
  mudEscapeGraceUntil: number;
  gaveUp: boolean;
}

interface ServerBullet extends BulletState {
  damage: number;
  splashRadius?: number;
  remainingRange: number;
  piercingLeft: number;
  knockback: number;
  hitZombieIds: Set<string>;
}

interface ServerZombie extends ZombieState {
  attackDamage: number;
  lastAttackAt: number;
  nextSlamAt: number;
  slamExecuted: boolean;
}

interface ServerTurret extends TurretState {
  lastShotAt: number;
}

let globalIdCounter = 1;
function nextId(prefix: string): string {
  globalIdCounter += 1;
  return `${prefix}_${globalIdCounter}`;
}

function createWeaponState(weaponId: WeaponId, rarity?: ItemRarity): PlayerWeaponState {
  const effectiveRarity: ItemRarity = weaponId === 'raygun' ? 'wonder' : rarity ?? 'common';
  const stats = getEffectiveWeaponStats(weaponId, effectiveRarity);
  return {
    weaponId,
    rarity: effectiveRarity,
    mag: stats.magSize,
    reserve: stats.startReserve,
    durability: 100,
    broken: false,
  };
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function normalizeAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

function stepAngleToward(current: number, target: number, maxStep: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

class GameRoom {
  public readonly code: string;
  public readonly mode: GameMode;
  public readonly fillBots: boolean;
  public mapData: CustomMapData;
  public mapVersion = 1;
  public phase: MatchPhase = 'SKILL_SELECT';
  public skillDraftEndsAt = 0;
  public round = 1;
  public bossesDefeated = 0;
  public intermissionEndsAt = 0;
  public reviveWindowEndsAt = 0;
  public dropRates: DropRatesConfig = { ...DEFAULT_DROP_RATES };

  private readonly leaderboard: LeaderboardStore;
  private players = new Map<string, ServerPlayer>();
  private zombies = new Map<string, ServerZombie>();
  private bullets = new Map<string, ServerBullet>();
  private pickups = new Map<string, PickupState>();
  private supplyDrops = new Map<string, SupplyDropState>();
  private skillZones = new Map<string, SkillZoneState>();
  private turrets = new Map<string, ServerTurret>();
  private barrels = new Map<string, ExplosiveBarrelState>();
  private mudPits = new Map<string, MudPitState>();
  private train: TrainState | null = null;
  private nextTrainAt = 0;
  private nextTrainDir: 1 | -1 = 1;

  private zombiesToSpawn: ZombieKind[] = [];
  private nextSpawnAt = 0;
  private lastLootRefreshAt = 0;
  private lastZombieTargetId: string | null = null;
  private supplyDropSpawnedForRound = 0;
  private rankedEliminatedIds: string[] = [];
  private rankedPlacements?: RankedPlacementEntry[];
  private events: GameEvent[] = [];
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickTime = Date.now();

  constructor(
    code: string,
    leaderboard: LeaderboardStore,
    opts?: { mode?: GameMode; fillBots?: boolean; initialMap?: CustomMapData }
  ) {
    this.code = code;
    this.mode = opts?.mode ?? 'multiplayer';
    this.fillBots =
      this.mode === 'ranked'
        ? true
        : this.mode === 'singleplayer'
        ? Boolean(opts?.fillBots)
        : false;
    this.leaderboard = leaderboard;
    this.mapData = (opts?.initialMap ? sanitizeMapData(opts.initialMap) : null) ?? getDefaultMapData();
    this.skillDraftEndsAt = Date.now() + (this.mode === 'ranked' ? 15000 : SKILL_DRAFT_MS);
    this.seedInitialLoot();
    this.spawnMatchBarrels();
    this.spawnMatchMudPits();
    this.startLoop();
  }

  public applyCustomMap(rawMap: CustomMapData | null): void {
    const nextMap = rawMap ? sanitizeMapData(rawMap) : getDefaultMapData();
    if (!nextMap) return;
    this.mapData = nextMap;
    this.mapVersion += 1;

    // Push any players, zombies, or pickups clear of newly placed obstacles
    for (const p of this.players.values()) {
      const pos = this.resolvePos(p.state.x, p.state.y, PLAYER_RADIUS);
      p.state.x = pos.x;
      p.state.y = pos.y;
    }
    for (const z of this.zombies.values()) {
      const pos = this.resolvePos(z.x, z.y, z.radius);
      z.x = pos.x;
      z.y = pos.y;
    }
    for (const pk of this.pickups.values()) {
      const pos = this.resolvePos(pk.x, pk.y, 18);
      pk.x = pos.x;
      pk.y = pos.y;
    }
    for (const b of this.barrels.values()) {
      const pos = this.resolvePos(b.x, b.y, BARREL_RADIUS + 4);
      b.x = pos.x;
      b.y = pos.y;
    }

    const msg: ServerMessage = {
      type: 'map_data',
      mapVersion: this.mapVersion,
      map: this.mapData,
    };
    const encoded = JSON.stringify(msg);
    for (const player of this.players.values()) {
      if (player.socket && player.socket.readyState === 1) {
        player.socket.send(encoded);
      }
    }
  }

  private resolvePos(x: number, y: number, radius: number): { x: number; y: number } {
    return resolveWorldCollisions(x, y, radius, this.mapData.obstacles);
  }

  private hasLOS(x1: number, y1: number, x2: number, y2: number): boolean {
    return hasLineOfSight(x1, y1, x2, y2, this.mapData.obstacles);
  }

  public get playerCount(): number {
    return this.players.size;
  }

  public get humanCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) count += 1;
    }
    return count;
  }

  public getSummary(): RoomSummary {
    return {
      code: this.code,
      mode: this.mode,
      players: this.humanCount,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      round: this.round,
      phase: this.phase,
    };
  }

  private startLoop(): void {
    this.lastTickTime = Date.now();
    this.tickTimer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.08, (now - this.lastTickTime) / 1000);
      this.lastTickTime = now;
      this.tick(now, dt);
    }, TICK_MS);
  }

  public destroy(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private pushEvent(ev: Omit<GameEvent, 'id'>): void {
    this.events.push({ ...ev, id: nextId('ev') });
  }

  private getClaimedSkills(excludePlayerId?: string): Set<SkillId> {
    const claimed = new Set<SkillId>();
    for (const p of this.players.values()) {
      if (p.state.id !== excludePlayerId && p.state.skillId) {
        claimed.add(p.state.skillId);
      }
    }
    return claimed;
  }

  private getFirstAvailableSkill(excludePlayerId?: string): SkillId {
    const claimed = this.getClaimedSkills(excludePlayerId);
    return SKILL_ORDER.find((s) => !claimed.has(s)) ?? 'heal_circle';
  }

  private removeOneBot(): SkillId | null {
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) {
        const freedSkill = p.state.skillId;
        this.players.delete(id);
        return freedSkill;
      }
    }
    return null;
  }

  private getSpawnPointForSlot(slotIdx: number): { x: number; y: number } {
    if (this.mode === 'ranked') {
      const base = RANKED_SPAWNS[slotIdx % RANKED_SPAWNS.length];
      return this.resolvePos(
        base.x + (Math.random() - 0.5) * 60,
        base.y + (Math.random() - 0.5) * 60,
        PLAYER_RADIUS
      );
    }
    const base = PLAYER_SPAWNS[slotIdx % PLAYER_SPAWNS.length];
    return this.resolvePos(
      base.x + (Math.random() - 0.5) * 60,
      base.y + (Math.random() - 0.5) * 60,
      PLAYER_RADIUS
    );
  }

  private createStartingLoadout(): PlayerWeaponState[] {
    if (this.mode === 'ranked') {
      return [createWeaponState('rifle', 'mythic'), createWeaponState('pistol', 'rare')];
    }
    return [createWeaponState('pistol')];
  }

  private fillSquadWithBots(): void {
    if (!this.fillBots) return;
    const targetCount = this.mode === 'ranked' ? RANKED_PLAYER_COUNT : BOT_FILL_TARGET;
    const usedNames = new Set(Array.from(this.players.values()).map((p) => p.state.name));
    let profileIdx = 0;
    const now = Date.now();

    while (this.players.size < targetCount) {
      let profile = BOT_PROFILES[profileIdx % BOT_PROFILES.length];
      while (usedNames.has(profile.name) && profileIdx < BOT_PROFILES.length * 2) {
        profileIdx += 1;
        profile = BOT_PROFILES[profileIdx % BOT_PROFILES.length];
      }
      profileIdx += 1;
      usedNames.add(profile.name);

      const id = nextId('bot');
      const spawn = this.getSpawnPointForSlot(this.players.size);
      const assignedSkill =
        this.mode === 'ranked'
          ? SKILL_ORDER[Math.floor(Math.random() * SKILL_ORDER.length)]
          : this.getFirstAvailableSkill(id);
      const patrolSpot = LOOT_SPAWN_POINTS[Math.floor(Math.random() * LOOT_SPAWN_POINTS.length)];

      const state: PlayerState = {
        id,
        name: profile.name,
        isBot: true,
        color: profile.color,
        weaponColor: '#8B8273',
        bulletColor: '#E6B86A',
        flashlightColor: '#FAE8B9',
        revives: 0,
        skips: 0,
        adrenaline: 0,
        skillId: assignedSkill,
        skillReady: true,
        skillCooldownUntil: 0,
        speedBoostUntil: 0,
        damageBoostUntil: 0,
        godMode: false,
        x: spawn.x,
        y: spawn.y,
        angle: Math.random() * Math.PI * 2,
        hp: 100,
        maxHp: 100,
        armor: this.mode === 'ranked' ? 75 : 10,
        maxArmor: 100,
        alive: true,
        score: 0,
        kills: 0,
        playerKills: 0,
        rankedPoints: profile.rankedPoints,
        weapons: this.createStartingLoadout(),
        activeSlot: 0,
        reloadingUntil: 0,
        muzzleFlashUntil: 0,
        walkPhase: 0,
        speed: Math.round(PLAYER_SPEED * (this.mode === 'ranked' ? 0.9 : 0.84)),
        targetLocked: false,
        snaredUntil: 0,
        mudStuckUntil: 0,
        inMudDepth: 0,
      };

      this.players.set(id, {
        socket: null,
        isBot: true,
        botStrafeDir: Math.random() < 0.5 ? 1 : -1,
        botNextFlipAt: now + 2000 + Math.random() * 2500,
        botAimAngle: state.angle,
        botMistakeUntil: 0,
        botNextMistakeAt: now + 3500 + Math.random() * 4000,
        botNextSkillCheckAt: now + 2000 + Math.random() * 2000,
        botPatrolX: patrolSpot.x,
        botPatrolY: patrolSpot.y,
        botPatrolUntil: now + 6000 + Math.random() * 5000,
        state,
        input: { dx: 0, dy: 0, angle: state.angle, interact: false },
        lastShotAt: 0,
        lastEmptyClickAt: 0,
        lastInteractAt: 0,
        lastTrainTouchAt: 0,
        treeSnareCooldownUntil: 0,
        mudSinkTimeMs: 0,
        mudEscapeGraceUntil: 0,
        gaveUp: false,
      });
    }
  }

  public addPlayer(
    socket: WebSocket,
    rawName: string,
    rawColor: string,
    opts?: {
      weaponColor?: string;
      bulletColor?: string;
      flashlightColor?: string;
      revives?: number;
      skips?: number;
      rankedPoints?: number;
    }
  ): string {
    // If bots are filling slots, yield one bot slot to the incoming human player
    let inheritedSkill: SkillId | null = null;
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      inheritedSkill = this.removeOneBot();
    }

    const id = nextId('p');
    const cleanName = (rawName || 'Drifter').trim().slice(0, 18) || 'Drifter';
    const isValidColor = (v?: string) => Boolean(v && (v === 'rainbow' || /^#[0-9A-Fa-f]{6}$/.test(v)));
    const safeColor = isValidColor(rawColor) ? rawColor : '#A85532';
    const safeWeaponColor = isValidColor(opts?.weaponColor) ? opts!.weaponColor! : '#9E9484';
    const safeBulletColor = isValidColor(opts?.bulletColor) ? opts!.bulletColor! : '#E6B86A';
    const safeFlashlightColor = isValidColor(opts?.flashlightColor) ? opts!.flashlightColor! : '#FAE8B9';
    const safeRevives =
      typeof opts?.revives === 'number' && Number.isFinite(opts.revives)
        ? Math.max(0, Math.min(999, Math.floor(opts.revives)))
        : 0;
    const safeSkips =
      typeof opts?.skips === 'number' && Number.isFinite(opts.skips)
        ? Math.max(0, Math.min(999, Math.floor(opts.skips)))
        : 0;
    const mergedRankedPoints = this.leaderboard.syncMinRankedPoints(
      cleanName,
      typeof opts?.rankedPoints === 'number' && Number.isFinite(opts.rankedPoints)
        ? opts.rankedPoints
        : 0
    );

    const spawn = this.getSpawnPointForSlot(this.players.size);

    const now = Date.now();
    if (this.humanCount === 0 && this.phase === 'SKILL_SELECT') {
      this.skillDraftEndsAt = now + (this.mode === 'ranked' ? 15000 : SKILL_DRAFT_MS);
    }

    // If joining an active match already underway, assign the freed/next unclaimed skill automatically
    const autoSkill =
      this.phase !== 'SKILL_SELECT'
        ? inheritedSkill ?? this.getFirstAvailableSkill(id)
        : null;

    const state: PlayerState = {
      id,
      name: cleanName,
      isBot: false,
      color: safeColor,
      weaponColor: safeWeaponColor,
      bulletColor: safeBulletColor,
      flashlightColor: safeFlashlightColor,
      revives: safeRevives,
      skips: safeSkips,
      adrenaline: 0,
      skillId: autoSkill,
      skillReady: this.phase !== 'SKILL_SELECT',
      skillCooldownUntil: 0,
      speedBoostUntil: 0,
      damageBoostUntil: 0,
      godMode: false,
      x: spawn.x,
      y: spawn.y,
      angle: 0,
      hp: 100,
      maxHp: 100,
      armor: this.mode === 'ranked' ? 75 : 15,
      maxArmor: 100,
      alive: this.phase !== 'GAME_OVER',
      score: 0,
      kills: 0,
      playerKills: 0,
      rankedPoints: mergedRankedPoints,
      rankedLeaderboardRank: this.leaderboard.getRankedPosition(cleanName),
      weapons: this.createStartingLoadout(),
      activeSlot: 0,
      reloadingUntil: 0,
      muzzleFlashUntil: 0,
      walkPhase: 0,
      speed: PLAYER_SPEED,
      targetLocked: false,
      snaredUntil: 0,
      mudStuckUntil: 0,
      inMudDepth: 0,
    };

    this.players.set(id, {
      socket,
      isBot: false,
      botStrafeDir: 1,
      botNextFlipAt: 0,
      botAimAngle: 0,
      botMistakeUntil: 0,
      botNextMistakeAt: 0,
      botNextSkillCheckAt: 0,
      botPatrolX: spawn.x,
      botPatrolY: spawn.y,
      botPatrolUntil: 0,
      state,
      input: { dx: 0, dy: 0, angle: 0, interact: false },
      lastShotAt: 0,
      lastEmptyClickAt: 0,
      lastInteractAt: 0,
      lastTrainTouchAt: 0,
      treeSnareCooldownUntil: 0,
      mudSinkTimeMs: 0,
      mudEscapeGraceUntil: 0,
      gaveUp: false,
    });

    this.leaderboard.recordProgress(cleanName, 0, this.mode === 'ranked' ? 1 : this.round);

    const welcome: ServerMessage = {
      type: 'welcome',
      playerId: id,
      roomCode: this.code,
      snapshot: this.buildSnapshot(now),
      map: this.mapData,
    };
    this.sendTo(socket, welcome);
    return id;
  }

  public removePlayer(playerId: string): void {
    const p = this.players.get(playerId);
    if (p) {
      if (!p.isBot && this.mode !== 'ranked') {
        this.leaderboard.recordProgress(p.state.name, p.state.kills, this.round);
      }
      if (this.mode === 'ranked' && this.phase === 'PLAYING' && p.state.alive) {
        p.state.alive = false;
        this.recordRankedElimination(p.state.id);
      }
    }
    this.players.delete(playerId);
  }

  private recordRankedElimination(playerId: string): void {
    if (this.mode !== 'ranked') return;
    if (!this.rankedEliminatedIds.includes(playerId)) {
      this.rankedEliminatedIds.push(playerId);
    }
  }

  private finalizeRankedMatch(now: number): void {
    if (this.phase === 'GAME_OVER') return;
    const allPlayers = Array.from(this.players.values());
    const alive = allPlayers.filter((p) => p.state.alive);
    const eliminatedOrder = [...this.rankedEliminatedIds];

    // Any dead player not yet in eliminatedOrder gets appended
    for (const p of allPlayers) {
      if (!p.state.alive && !eliminatedOrder.includes(p.state.id)) {
        eliminatedOrder.push(p.state.id);
      }
    }

    // Build ranking from 1st (last alive / last eliminated) to 4th (first eliminated)
    const orderedIds: string[] = [
      ...alive.map((p) => p.state.id),
      ...[...eliminatedOrder].reverse(),
    ];

    const placements: RankedPlacementEntry[] = [];
    for (let idx = 0; idx < orderedIds.length; idx++) {
      const pid = orderedIds[idx];
      const p = this.players.get(pid);
      if (!p) continue;
      const place = idx + 1;
      const preMatchRank = getRankInfo(p.state.rankedPoints, p.state.rankedLeaderboardRank);
      const pointsAwarded =
        place >= 1 && place <= preMatchRank.payouts.length
          ? preMatchRank.payouts[place - 1]
          : 0;

      let totalRankedPoints = Math.max(0, p.state.rankedPoints + pointsAwarded);
      if (!p.isBot) {
        totalRankedPoints = this.leaderboard.addRankedPoints(p.state.name, pointsAwarded);
      }
      p.state.rankedPoints = totalRankedPoints;

      placements.push({
        playerId: p.state.id,
        name: p.state.name,
        isBot: p.isBot,
        place,
        pointsAwarded,
        totalRankedPoints,
        kills: p.state.kills,
        playerKills: p.state.playerKills,
      });
    }

    // Refresh Top-100 Dictator leaderboard ranks after every combatant's trophies are settled
    for (const entry of placements) {
      const p = this.players.get(entry.playerId);
      if (p && !p.isBot) {
        const pos = this.leaderboard.getRankedPosition(p.state.name);
        p.state.rankedLeaderboardRank = pos;
        entry.leaderboardRank = pos;
      }
    }

    this.rankedPlacements = placements;
    this.reviveWindowEndsAt = 0;
    this.phase = 'GAME_OVER';
    const winner = placements[0];
    const winnerDelta = winner
      ? `${winner.pointsAwarded >= 0 ? '+' : ''}${winner.pointsAwarded} Trophies`
      : '';
    this.pushEvent({
      type: 'game_over',
      round: this.round,
      label: winner ? `${winner.name} WINS RANKED (${winnerDelta})` : 'RANKED MATCH OVER',
    });
    void now;
  }

  private startCombatFromDraft(now: number): void {
    if (this.phase !== 'SKILL_SELECT') return;
    for (const p of this.players.values()) {
      if (!p.state.skillId) {
        p.state.skillId =
          this.mode === 'ranked'
            ? SKILL_ORDER[Math.floor(Math.random() * SKILL_ORDER.length)]
            : this.getFirstAvailableSkill(p.state.id);
      }
      p.state.skillReady = true;
      p.state.skillCooldownUntil = 0;
    }
    // Fill bots according to game mode (Single Player w/ Bots or Ranked PvP to 4 solo players)
    this.fillSquadWithBots();
    this.rankedEliminatedIds = [];
    this.rankedPlacements = undefined;

    if (this.mode === 'ranked') {
      // Spread all 4 solo combatants to distant map corners
      let slot = 0;
      for (const p of this.players.values()) {
        const sp = this.getSpawnPointForSlot(slot);
        slot += 1;
        p.state.x = sp.x;
        p.state.y = sp.y;
        p.state.hp = 100;
        p.state.armor = 75;
        p.state.alive = true;
        p.state.playerKills = 0;
      }
      this.prepareWave(100);
      this.nextTrainAt = now + 26000 + Math.random() * 12000;
      this.pushEvent({
        type: 'game_start',
        round: 100,
        label: 'RANKED PVP — LEVEL 100 SWARM',
      });
    } else {
      this.prepareWave(1);
      this.nextTrainAt = now + 22000 + Math.random() * 10000;
      this.pushEvent({ type: 'game_start', round: 1 });
    }
    this.lastLootRefreshAt = now;
  }

  public handlePlayerMessage(playerId: string, msg: ClientMessage): void {
    const player = this.players.get(playerId);
    if (!player) return;

    const now = Date.now();
    switch (msg.type) {
      case 'select_skill': {
        if (this.phase !== 'SKILL_SELECT' && player.state.skillId !== null) return;
        if (!SKILL_ORDER.includes(msg.skillId)) return;
        // In co-op modes, enforce first-come exclusive skills; in Ranked PvP solo, anyone can pick any skill
        if (this.mode !== 'ranked') {
          const claimedByOthers = this.getClaimedSkills(player.state.id);
          if (claimedByOthers.has(msg.skillId)) return;
        }
        player.state.skillId = msg.skillId;
        break;
      }
      case 'ready_skill': {
        if (this.phase !== 'SKILL_SELECT') return;
        if (!player.state.skillId) {
          player.state.skillId =
            this.mode === 'ranked'
              ? SKILL_ORDER[0]
              : this.getFirstAvailableSkill(player.state.id);
        }
        player.state.skillReady = true;
        const allReady = Array.from(this.players.values()).every((p) => p.state.skillReady);
        if (allReady && this.players.size > 0) {
          this.startCombatFromDraft(now);
        }
        break;
      }
      case 'activate_skill': {
        if (this.phase === 'SKILL_SELECT' || this.phase === 'GAME_OVER') return;
        this.tryActivateSkill(player, now);
        break;
      }
      case 'input': {
        const mag = Math.hypot(msg.dx, msg.dy);
        player.input.dx = mag > 1 ? msg.dx / mag : msg.dx;
        player.input.dy = mag > 1 ? msg.dy / mag : msg.dy;
        if (Number.isFinite(msg.angle)) {
          player.input.angle = msg.angle;
        }
        player.input.interact = Boolean(msg.interact);
        break;
      }
      case 'switch_weapon': {
        if (!player.state.alive) return;
        const slot = Math.floor(msg.slot);
        if (slot >= 0 && slot < player.state.weapons.length && slot !== player.state.activeSlot) {
          player.state.activeSlot = slot;
          player.state.reloadingUntil = 0;
        }
        break;
      }
      case 'use_revive': {
        if (this.mode === 'ranked') return;
        if (this.phase === 'GAME_OVER' || this.phase === 'SKILL_SELECT') return;
        if (player.state.alive || player.state.revives <= 0) return;
        player.state.revives -= 1;
        player.state.alive = true;
        player.state.hp = player.state.maxHp;
        player.state.armor = Math.max(player.state.armor, 35);
        player.state.reloadingUntil = 0;
        player.state.snaredUntil = 0;
        player.state.snaredByX = undefined;
        player.state.snaredByY = undefined;
        player.state.mudStuckUntil = 0;
        player.state.inMudDepth = 0;
        player.mudSinkTimeMs = 0;
        player.mudEscapeGraceUntil = now + 2600;
        player.treeSnareCooldownUntil = now + 3500;
        player.gaveUp = false;
        this.reviveWindowEndsAt = 0;

        for (const z of this.zombies.values()) {
          const dx = z.x - player.state.x;
          const dy = z.y - player.state.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < 220) {
            const push = 220 - dist + 75;
            const resolved = this.resolvePos(
              z.x + (dx / dist) * push,
              z.y + (dy / dist) * push,
              z.radius
            );
            z.x = resolved.x;
            z.y = resolved.y;
          }
        }

        this.pushEvent({
          type: 'player_revive',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          label: `${player.state.name} REVIVED`,
        });
        break;
      }
      case 'use_skip': {
        if (this.mode === 'ranked') return;
        if (this.phase !== 'PLAYING' || !player.state.alive || player.state.skips <= 0) return;
        player.state.skips -= 1;
        this.zombiesToSpawn = [];
        this.zombies.clear();
        this.pushEvent({
          type: 'wave_skip',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          round: this.round,
          label: `WAVE ${this.round} SKIPPED!`,
        });
        break;
      }
      case 'revive_teammate': {
        if (this.mode === 'ranked') return;
        if (this.phase === 'GAME_OVER' || this.phase === 'SKILL_SELECT') return;
        this.tryReviveTeammateWithAdrenaline(player, msg.targetId);
        break;
      }
      case 'give_up': {
        if (!player.state.alive) {
          player.gaveUp = true;
        }
        break;
      }
      case 'set_custom_map': {
        if (!player.isBot) {
          this.applyCustomMap(msg.map);
        }
        break;
      }
      case 'dev_action': {
        if (msg.pin !== DEV_PIN) return;
        this.handleDevAction(player, msg.action, now);
        break;
      }
      case 'restart': {
        if (this.phase === 'GAME_OVER') {
          this.resetMatch(now);
        }
        break;
      }
      default:
        break;
    }
  }

  private tryReviveTeammateWithAdrenaline(reviver: ServerPlayer, targetId?: string): boolean {
    if (!reviver.state.alive || reviver.state.adrenaline <= 0) return false;

    let target: ServerPlayer | null = null;
    let bestDist = 85;
    for (const candidate of this.players.values()) {
      if (candidate.state.id === reviver.state.id || candidate.state.alive) continue;
      if (targetId && candidate.state.id !== targetId) continue;
      const d = Math.hypot(candidate.state.x - reviver.state.x, candidate.state.y - reviver.state.y);
      if (d <= bestDist) {
        bestDist = d;
        target = candidate;
      }
    }

    if (!target) return false;

    reviver.state.adrenaline -= 1;
    target.state.alive = true;
    target.state.hp = Math.round(target.state.maxHp * 0.75);
    target.state.armor = Math.max(target.state.armor, 25);
    target.state.reloadingUntil = 0;
    target.state.snaredUntil = 0;
    target.state.snaredByX = undefined;
    target.state.snaredByY = undefined;
    target.state.mudStuckUntil = 0;
    target.state.inMudDepth = 0;
    target.mudSinkTimeMs = 0;
    target.mudEscapeGraceUntil = Date.now() + 2600;
    target.treeSnareCooldownUntil = Date.now() + 3500;
    target.gaveUp = false;
    this.reviveWindowEndsAt = 0;

    // Knock back zombies crowding the revived survivor
    for (const z of this.zombies.values()) {
      const dx = z.x - target.state.x;
      const dy = z.y - target.state.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 190) {
        const push = 190 - dist + 60;
        const resolved = this.resolvePos(
          z.x + (dx / dist) * push,
          z.y + (dy / dist) * push,
          z.radius
        );
        z.x = resolved.x;
        z.y = resolved.y;
      }
    }

    this.pushEvent({
      type: 'player_revive',
      playerId: target.state.id,
      x: target.state.x,
      y: target.state.y,
      label: `${target.state.name} REVIVED (ADRENALINE)`,
    });
    return true;
  }

  private handleDevAction(player: ServerPlayer, action: DevActionPayload, now: number): void {
    switch (action.kind) {
      case 'give_weapon': {
        const wId = action.weaponId;
        if (!WEAPONS[wId]) return;
        const rarity: ItemRarity = wId === 'raygun' ? 'wonder' : action.rarity ?? 'common';
        const fresh = createWeaponState(wId, rarity);
        const existingIdx = player.state.weapons.findIndex((w) => w.weaponId === wId);
        if (existingIdx !== -1) {
          player.state.weapons[existingIdx] = fresh;
          player.state.activeSlot = existingIdx;
        } else if (player.state.weapons.length < 2) {
          player.state.weapons.push(fresh);
          player.state.activeSlot = player.state.weapons.length - 1;
        } else {
          player.state.weapons[player.state.activeSlot] = fresh;
        }
        player.state.reloadingUntil = 0;
        this.pushEvent({
          type: 'pickup',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          label: `DEV: ${RARITY_META[rarity].label} ${WEAPONS[wId].shortName}`,
          color: RARITY_META[rarity].color,
        });
        break;
      }
      case 'set_wave': {
        const target = Math.max(1, Math.min(999, Math.floor(action.round)));
        this.zombies.clear();
        this.bullets.clear();
        if (this.phase === 'SKILL_SELECT') {
          for (const p of this.players.values()) {
            if (!p.state.skillId) p.state.skillId = this.getFirstAvailableSkill(p.state.id);
            p.state.skillReady = true;
          }
          this.fillSquadWithBots();
        }
        this.prepareWave(target);
        break;
      }
      case 'kill_all_zombies': {
        this.zombiesToSpawn = [];
        for (const z of Array.from(this.zombies.values())) {
          this.handleZombieDeath(z, player.state.id, now);
        }
        break;
      }
      case 'toggle_god_mode': {
        player.state.godMode = !player.state.godMode;
        if (player.state.godMode) {
          player.state.hp = player.state.maxHp;
        }
        break;
      }
      case 'max_vitals': {
        player.state.alive = true;
        player.state.hp = player.state.maxHp;
        player.state.maxArmor = 150;
        player.state.armor = 150;
        break;
      }
      case 'refill_weapons': {
        for (const w of player.state.weapons) {
          const stats = getEffectiveWeaponStats(w.weaponId, w.rarity);
          w.mag = stats.magSize;
          w.reserve = stats.maxReserve;
          w.durability = 100;
          w.broken = false;
        }
        break;
      }
      case 'reset_skill_cd': {
        player.state.skillCooldownUntil = 0;
        break;
      }
      case 'spawn_supply_drop': {
        const dropPos = this.resolvePos(
          player.state.x + Math.cos(player.state.angle) * 145,
          player.state.y + Math.sin(player.state.angle) * 145,
          30
        );
        this.spawnSupplyDrop(dropPos.x, dropPos.y, now);
        break;
      }
      case 'give_adrenaline': {
        player.state.adrenaline = Math.min(5, player.state.adrenaline + 2);
        this.pushEvent({
          type: 'pickup',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          label: 'DEV: +2 ADRENALINE',
          color: '#5ED4E8',
        });
        break;
      }
      case 'trigger_train': {
        this.triggerTrain(now);
        break;
      }
      case 'set_custom_map': {
        this.applyCustomMap(action.map);
        break;
      }
      case 'update_drop_rates': {
        const r = action.rates;
        if (typeof r.raygunPct === 'number') this.dropRates.raygunPct = Math.max(0, Math.min(100, r.raygunPct));
        if (typeof r.mythicPct === 'number') this.dropRates.mythicPct = Math.max(0, Math.min(100, r.mythicPct));
        if (typeof r.rarePct === 'number') this.dropRates.rarePct = Math.max(0, Math.min(100, r.rarePct));
        if (typeof r.commonPct === 'number') this.dropRates.commonPct = Math.max(0, Math.min(100, r.commonPct));
        if (typeof r.zombieDropChancePct === 'number') {
          this.dropRates.zombieDropChancePct = Math.max(0, Math.min(100, r.zombieDropChancePct));
        }
        if (typeof r.maxMapPickups === 'number') {
          this.dropRates.maxMapPickups = Math.max(1, Math.min(30, Math.floor(r.maxMapPickups)));
        }
        if (typeof r.maxMapArmorPickups === 'number') {
          this.dropRates.maxMapArmorPickups = Math.max(0, Math.min(12, Math.floor(r.maxMapArmorPickups)));
        }
        break;
      }
    }
  }

  private tryActivateSkill(player: ServerPlayer, now: number): void {
    if (!player.state.alive || !player.state.skillId) return;
    if (player.state.skillCooldownUntil > now) return;

    const skillId = player.state.skillId;
    const cfg = SKILLS[skillId];
    player.state.skillCooldownUntil = now + cfg.cooldownMs;

    if (skillId === 'turret') {
      const placePos = this.resolvePos(
        player.state.x + Math.cos(player.state.angle) * 34,
        player.state.y + Math.sin(player.state.angle) * 34,
        18
      );
      const id = nextId('tur');
      this.turrets.set(id, {
        id,
        ownerId: player.state.id,
        x: placePos.x,
        y: placePos.y,
        baseAngle: player.state.angle,
        aimAngle: player.state.angle,
        range: cfg.radius,
        expiresAt: now + cfg.durationMs,
        muzzleFlashUntil: 0,
        lastShotAt: 0,
      });
    } else {
      const id = nextId('zone');
      this.skillZones.set(id, {
        id,
        kind: skillId,
        ownerId: player.state.id,
        x: player.state.x,
        y: player.state.y,
        radius: cfg.radius,
        createdAt: now,
        expiresAt: now + cfg.durationMs,
      });
      if (skillId === 'speed_circle') {
        player.state.speedBoostUntil = Math.max(player.state.speedBoostUntil, now + cfg.durationMs);
      }
    }

    this.pushEvent({
      type: 'skill_cast',
      playerId: player.state.id,
      skillId,
      x: player.state.x,
      y: player.state.y,
      radius: cfg.radius,
      color: cfg.color,
      label: cfg.shortName,
    });
  }

  private resetMatch(now: number): void {
    this.round = this.mode === 'ranked' ? 100 : 1;
    this.bossesDefeated = 0;
    this.supplyDropSpawnedForRound = 0;
    this.lastZombieTargetId = null;
    this.rankedEliminatedIds = [];
    this.rankedPlacements = undefined;
    this.phase = 'SKILL_SELECT';
    this.skillDraftEndsAt = now + (this.mode === 'ranked' ? 15000 : SKILL_DRAFT_MS);
    this.intermissionEndsAt = 0;
    this.reviveWindowEndsAt = 0;
    this.zombies.clear();
    this.bullets.clear();
    this.pickups.clear();
    this.supplyDrops.clear();
    this.skillZones.clear();
    this.turrets.clear();
    this.train = null;
    this.nextTrainAt = 0;

    // Remove bots during Skill Draft so humans can draft cleanly; bots will auto-fill again on deploy
    for (const [id, p] of Array.from(this.players.entries())) {
      if (p.isBot) this.players.delete(id);
    }

    let idx = 0;
    for (const player of this.players.values()) {
      const spawn = this.getSpawnPointForSlot(idx);
      idx += 1;
      player.state.x = spawn.x;
      player.state.y = spawn.y;
      player.state.hp = 100;
      player.state.armor = this.mode === 'ranked' ? 75 : 15;
      player.state.maxArmor = 100;
      player.state.adrenaline = 0;
      player.state.alive = true;
      player.state.score = 0;
      player.state.kills = 0;
      player.state.playerKills = 0;
      player.state.weapons = this.createStartingLoadout();
      player.state.activeSlot = 0;
      player.state.reloadingUntil = 0;
      player.state.targetLocked = false;
      player.state.skillId = null;
      player.state.skillReady = false;
      player.state.skillCooldownUntil = 0;
      player.state.speedBoostUntil = 0;
      player.state.damageBoostUntil = 0;
      player.state.snaredUntil = 0;
      player.state.snaredByX = undefined;
      player.state.snaredByY = undefined;
      player.state.mudStuckUntil = 0;
      player.state.inMudDepth = 0;
      player.lastTrainTouchAt = 0;
      player.treeSnareCooldownUntil = 0;
      player.mudSinkTimeMs = 0;
      player.mudEscapeGraceUntil = 0;
      player.gaveUp = false;
    }

    this.seedInitialLoot();
    this.spawnMatchBarrels();
    this.spawnMatchMudPits();
    this.lastLootRefreshAt = now;
  }

  private spawnMatchBarrels(): void {
    this.barrels.clear();
    let attempts = 0;
    const minSpacing = 280;
    const centerX = WORLD_WIDTH / 2;
    const centerY = WORLD_HEIGHT / 2;
    while (this.barrels.size < MATCH_BARREL_COUNT && attempts < 900) {
      attempts += 1;
      const rx = 180 + Math.random() * (WORLD_WIDTH - 360);
      const ry = 180 + Math.random() * (WORLD_HEIGHT - 360);

      // Stay clear of the railroad tracks corridor
      if (Math.abs(ry - TRAIN_TRACK_Y) < 92) continue;
      // Stay clear of the central squad spawn cluster
      if (Math.hypot(rx - centerX, ry - centerY) < 240) continue;

      // Must sit cleanly in open space without colliding with any building/car/crate
      const check = this.resolvePos(rx, ry, BARREL_RADIUS + 14);
      if (Math.hypot(check.x - rx, check.y - ry) > 1.5) continue;

      // Keep barrels spaced apart across the 2x compound
      let tooClose = false;
      const spacing = attempts > 550 ? 140 : minSpacing;
      for (const existing of this.barrels.values()) {
        if (Math.hypot(existing.x - rx, existing.y - ry) < spacing) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const id = nextId('brl');
      this.barrels.set(id, {
        id,
        x: Math.round(rx),
        y: Math.round(ry),
        radius: BARREL_RADIUS,
      });
    }
  }

  private spawnMatchMudPits(): void {
    this.mudPits.clear();
    let attempts = 0;
    const minSpacing = 740;
    const centerX = WORLD_WIDTH / 2;
    const centerY = WORLD_HEIGHT / 2;

    while (this.mudPits.size < MATCH_MUD_PIT_COUNT && attempts < 1000) {
      attempts += 1;
      const rx = 320 + Math.random() * (WORLD_WIDTH - 640);
      const ry = 320 + Math.random() * (WORLD_HEIGHT - 640);

      // Keep clear of the railroad tracks corridor even when pits expand to full size
      if (Math.abs(ry - TRAIN_TRACK_Y) < 265) continue;
      // Keep clear of central squad spawn cluster
      if (Math.hypot(rx - centerX, ry - centerY) < 380) continue;

      // Must start on clean open ground (not inside a building/crate)
      const check = this.resolvePos(rx, ry, 58);
      if (Math.hypot(check.x - rx, check.y - ry) > 2) continue;

      let tooClose = false;
      const spacing = attempts > 650 ? 520 : minSpacing;
      for (const existing of this.mudPits.values()) {
        if (Math.hypot(existing.x - rx, existing.y - ry) < spacing) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const id = nextId('mud');
      const initialRadius = Math.round(28 + Math.random() * 10); // Really small at match start
      const maxRadius = Math.round(195 + Math.random() * 50); // Excessively big (390-490px wide) without choking the map
      this.mudPits.set(id, {
        id,
        x: Math.round(rx),
        y: Math.round(ry),
        radius: initialRadius,
        maxRadius,
      });
    }
  }

  private updateMudPits(dt: number): void {
    for (const pit of this.mudPits.values()) {
      if (pit.radius < pit.maxRadius) {
        pit.radius = Math.min(pit.maxRadius, pit.radius + MUD_GROWTH_PER_SEC * dt);
      }
    }
  }

  private detonateBarrel(barrel: ExplosiveBarrelState, ownerId: string, now: number): void {
    if (!this.barrels.has(barrel.id)) return;
    this.barrels.delete(barrel.id);

    const bx = barrel.x;
    const by = barrel.y;

    this.pushEvent({
      type: 'barrel_explode',
      x: bx,
      y: by,
      radius: BARREL_BLAST_RADIUS,
      color: '#F97316',
      label: 'BOOM!',
    });

    // Heavy explosive damage + knockback to all zombies inside the blast radius
    for (const z of Array.from(this.zombies.values())) {
      const dx = z.x - bx;
      const dy = z.y - by;
      const dist = Math.hypot(dx, dy);
      if (dist <= BARREL_BLAST_RADIUS + z.radius) {
        const falloff = 1 - Math.min(0.45, (dist / (BARREL_BLAST_RADIUS + z.radius)) * 0.45);
        const baseDmg = z.kind === 'boss' || z.kind === 'brute' ? 420 : 250;
        const dmg = Math.round(baseDmg * falloff);
        z.hp -= dmg;
        z.hitFlashUntil = now + 130;

        const kbScale = z.kind === 'boss' ? 0.14 : z.kind === 'brute' ? 0.5 : 1.25;
        const dSafe = dist || 1;
        const pushed = this.resolvePos(
          z.x + (dx / dSafe) * 62 * kbScale,
          z.y + (dy / dSafe) * 62 * kbScale,
          z.radius
        );
        z.x = pushed.x;
        z.y = pushed.y;

        if (z.hp <= 0) {
          this.handleZombieDeath(z, ownerId, now);
        }
      }
    }

    // Mild splash damage if a player stands right beside an exploding barrel
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      const dist = Math.hypot(p.state.x - bx, p.state.y - by);
      if (dist <= BARREL_BLAST_RADIUS * 0.78) {
        const ratio = 1 - dist / (BARREL_BLAST_RADIUS * 0.78);
        const selfDmg = Math.max(12, Math.round(42 * ratio));
        const killerCredit =
          this.mode === 'ranked' && ownerId !== p.state.id && this.players.has(ownerId)
            ? ownerId
            : undefined;
        this.applyDamageToPlayer(p, selfDmg, killerCredit);
      }
    }

    // Chain-detonate any other explosive barrels caught in the blast
    for (const other of Array.from(this.barrels.values())) {
      if (Math.hypot(other.x - bx, other.y - by) <= BARREL_BLAST_RADIUS + other.radius) {
        this.detonateBarrel(other, ownerId, now);
      }
    }
  }

  private triggerTrain(now: number): void {
    if (this.train) return;
    const dir = this.nextTrainDir;
    this.nextTrainDir = dir === 1 ? -1 : 1;
    this.train = {
      active: false,
      warningUntil: now + TRAIN_WARNING_MS,
      x: dir === 1 ? -TRAIN_LENGTH - 30 : WORLD_WIDTH + 30,
      y: TRAIN_TRACK_Y,
      length: TRAIN_LENGTH,
      height: TRAIN_TRACK_HEIGHT,
      dir,
      speed: TRAIN_SPEED,
    };
    this.pushEvent({
      type: 'train_warning',
      x: dir === 1 ? 180 : WORLD_WIDTH - 180,
      y: TRAIN_TRACK_Y,
      label: dir === 1 ? 'TRAIN APPROACHING →' : '← TRAIN APPROACHING',
      color: '#F59E0B',
    });
  }

  private updateTrain(now: number, dt: number): void {
    if (this.phase === 'SKILL_SELECT' || this.phase === 'GAME_OVER') return;

    if (!this.train) {
      if (this.nextTrainAt === 0) {
        this.nextTrainAt = now + 24000 + Math.random() * 10000;
      } else if (now >= this.nextTrainAt) {
        this.triggerTrain(now);
      }
      return;
    }

    // Wait out the crossing-lights + horn warning period before entering the map
    if (!this.train.active) {
      if (now >= this.train.warningUntil) {
        this.train.active = true;
        this.pushEvent({
          type: 'train_pass',
          x: this.train.dir === 1 ? 0 : WORLD_WIDTH,
          y: TRAIN_TRACK_Y,
        });
      }
      return;
    }

    this.train.x += this.train.dir * this.train.speed * dt;

    const left = this.train.x;
    const right = this.train.x + this.train.length;
    const halfH = this.train.height / 2;
    const top = this.train.y - halfH;
    const bottom = this.train.y + halfH;

    // 1. Train obliterates any zombie on the tracks
    for (const z of Array.from(this.zombies.values())) {
      const pad = z.radius * 0.72;
      if (z.x + pad >= left && z.x - pad <= right && z.y + pad >= top && z.y - pad <= bottom) {
        this.handleZombieDeath(z, 'train', now);
      }
    }

    // 2. Player collisions:
    //    - Hit by the front of the train -> INSTANTLY DOWNED
    //    - Touching the side of the train -> Small graze damage (8 pts) & pushed safely off side
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      const closestX = Math.max(left, Math.min(p.state.x, right));
      const closestY = Math.max(top, Math.min(p.state.y, bottom));
      const dx = p.state.x - closestX;
      const dy = p.state.y - closestY;
      if (dx * dx + dy * dy > PLAYER_RADIUS * PLAYER_RADIUS) continue;

      const isFrontHit =
        (this.train.dir === 1
          ? p.state.x >= right - 78
          : p.state.x <= left + 78) &&
        Math.abs(p.state.y - this.train.y) <= halfH + PLAYER_RADIUS - 4;

      // Push player cleanly north or south of the tracks so they never get trapped inside the train
      const pushDirY = p.state.y < this.train.y ? -1 : 1;
      const safeY = this.train.y + pushDirY * (halfH + PLAYER_RADIUS + (isFrontHit ? 18 : 8));
      const pushed = this.resolvePos(p.state.x, safeY, PLAYER_RADIUS);
      p.state.x = pushed.x;
      p.state.y = pushed.y;

      if (isFrontHit) {
        if (!p.state.godMode) {
          this.pushEvent({
            type: 'train_hit',
            playerId: p.state.id,
            x: p.state.x,
            y: p.state.y,
            label: 'HIT BY TRAIN!',
            color: '#EF4444',
          });
          // Instant down (bypasses armor so getting hit head-on always downs the player)
          p.state.armor = 0;
          this.applyDamageToPlayer(p, p.state.maxHp + 50);
        }
      } else if (now - p.lastTrainTouchAt >= 550) {
        p.lastTrainTouchAt = now;
        this.applyDamageToPlayer(p, 8);
      }
    }

    // Clear train once it completely exits the opposite edge of the map
    if (
      (this.train.dir === 1 && this.train.x > WORLD_WIDTH + 120) ||
      (this.train.dir === -1 && this.train.x + this.train.length < -120)
    ) {
      this.train = null;
      this.nextTrainAt = now + 28000 + Math.random() * 14000;
    }
  }

  private getEffectiveWeaponRates(): {
    raygunPct: number;
    mythicPct: number;
    rarePct: number;
    commonPct: number;
  } {
    const r = this.dropRates;
    // Greedy Legendary curve:
    // - Early rounds (1-20): ultra-tiny (~0.18% at Wave 1 -> ~0.65% at Wave 20)
    // - Mid-to-late rounds (21-100+): greedy 1% to ~2% chance unless dev explicitly raised it
    let raygunPct = r.raygunPct;
    let mythicPct = r.mythicPct;
    let rarePct = r.rarePct;
    let commonPct = r.commonPct;

    const isDefaultGreedy = r.raygunPct <= 2.5;
    if (this.round <= 20) {
      if (isDefaultGreedy) {
        const earlyFactor = 0.12 + ((this.round - 1) / 19) * 0.32; // ~0.18% -> ~0.66%
        raygunPct = r.raygunPct * earlyFactor;
      }
    } else {
      const progress = Math.min(1, (this.round - 20) / 80); // 0 at R20 -> 1 at R100+
      if (isDefaultGreedy) {
        raygunPct = Math.min(2.2, Math.max(0.7, r.raygunPct * (0.55 + progress * 0.85))); // ~0.8% -> ~2.1%
      } else {
        raygunPct = Math.min(45, r.raygunPct + progress * 8);
      }
      mythicPct = Math.min(44, r.mythicPct + progress * 20);
      rarePct = Math.min(44, r.rarePct + progress * 8);
      commonPct = Math.max(14, r.commonPct - progress * 34);
    }

    return { raygunPct, mythicPct, rarePct, commonPct };
  }

  private pickVariedCoreWeapon(excludeWeaponIds?: Set<WeaponId>): WeaponId {
    const onGround = new Set<WeaponId>();
    for (const pk of this.pickups.values()) {
      if (pk.kind === 'weapon' && pk.weaponId) {
        onGround.add(pk.weaponId);
      }
    }

    // 1st preference: not in explicit exclusions AND not already lying on the ground
    const freshPool = CORE_WEAPON_IDS.filter(
      (id) => !excludeWeaponIds?.has(id) && !onGround.has(id)
    );
    if (freshPool.length > 0) {
      return freshPool[Math.floor(Math.random() * freshPool.length)];
    }

    // 2nd preference: not in explicit exclusions
    const nonExcluded = CORE_WEAPON_IDS.filter((id) => !excludeWeaponIds?.has(id));
    if (nonExcluded.length > 0) {
      return nonExcluded[Math.floor(Math.random() * nonExcluded.length)];
    }

    return CORE_WEAPON_IDS[Math.floor(Math.random() * CORE_WEAPON_IDS.length)];
  }

  private rollWeaponByRarity(
    supplyDropMode = false,
    excludeWeaponIds?: Set<WeaponId>
  ): { weaponId: WeaponId; rarity: ItemRarity } {
    let rarity: ItemRarity = 'common';

    if (supplyDropMode) {
      // Boss supply drops deliver Rare, Mythic, or greedy Legendary variations (no Common junk)
      const lateBonus = Math.min(5, Math.max(0, (this.round - 10) / 90) * 5);
      const legendaryChance = 8 + lateBonus; // 8% at R10 -> 13% at R100
      const mythicChance = 46;
      const roll = Math.random() * 100;
      if (roll < legendaryChance) rarity = 'wonder';
      else if (roll < legendaryChance + mythicChance) rarity = 'mythic';
      else rarity = 'rare';
    } else {
      const eff = this.getEffectiveWeaponRates();
      const total = Math.max(0.01, eff.raygunPct + eff.mythicPct + eff.rarePct + eff.commonPct);
      const roll = Math.random() * total;
      if (roll < eff.raygunPct) rarity = 'wonder';
      else if (roll < eff.raygunPct + eff.mythicPct) rarity = 'mythic';
      else if (roll < eff.raygunPct + eff.mythicPct + eff.rarePct) rarity = 'rare';
      else rarity = 'common';
    }

    // Legendary roll: 25% Prototype Ray Gun, 75% Legendary variation of any of the 6 core guns
    if (rarity === 'wonder' && !excludeWeaponIds?.has('raygun') && Math.random() < 0.25) {
      return { weaponId: 'raygun', rarity: 'wonder' };
    }

    const weaponId = this.pickVariedCoreWeapon(excludeWeaponIds);
    return { weaponId, rarity };
  }

  private rollArmorRarity(supplyDropMode = false): ItemRarity {
    const roll = Math.random() * 100;
    if (supplyDropMode) {
      return roll < 42 ? 'mythic' : 'rare';
    }
    if (roll < 7 + Math.min(14, this.round * 0.15)) return 'mythic';
    if (roll < 32 + Math.min(20, this.round * 0.2)) return 'rare';
    return 'common';
  }

  private findSpreadDropPosition(
    cx: number,
    cy: number,
    baseAngle: number,
    baseDist: number,
    placed: Array<{ x: number; y: number }>
  ): { x: number; y: number } {
    const minSep = 105;
    let fallback = this.resolvePos(
      cx + Math.cos(baseAngle) * baseDist,
      cy + Math.sin(baseAngle) * baseDist,
      20
    );

    const distOffsets = [0, 38, -28, 76, 112];
    const angleOffsets = [0, 0.35, -0.35, 0.72, -0.72, 1.15, -1.15];

    for (const dOff of distOffsets) {
      for (const aOff of angleOffsets) {
        const dist = Math.max(95, baseDist + dOff);
        const ang = baseAngle + aOff;
        const rx = cx + Math.cos(ang) * dist;
        const ry = cy + Math.sin(ang) * dist;
        const resolved = this.resolvePos(rx, ry, 20);

        // Make sure it wasn't slammed heavily inside a building wall
        if (Math.hypot(resolved.x - rx, resolved.y - ry) > 36) continue;
        // Stay reasonably clear of the crate center itself
        if (Math.hypot(resolved.x - cx, resolved.y - cy) < 88) continue;

        let clearOfOthers = true;
        for (const p of placed) {
          if (Math.hypot(resolved.x - p.x, resolved.y - p.y) < minSep) {
            clearOfOthers = false;
            break;
          }
        }
        if (clearOfOthers) {
          return resolved;
        }
        fallback = resolved;
      }
    }
    return fallback;
  }

  private spawnSupplyDrop(x: number, y: number, now: number): void {
    const pos = this.resolvePos(x, y, 28);
    const id = nextId('drop');
    this.supplyDrops.set(id, {
      id,
      x: pos.x,
      y: pos.y,
      createdAt: now,
      landAt: now + 2300,
      opened: false,
      round: this.round,
    });
    this.pushEvent({
      type: 'supply_drop_incoming',
      x: pos.x,
      y: pos.y,
      round: this.round,
      label: `WAVE ${this.round} SUPPLY DROP INCOMING`,
      color: '#D4A154',
    });
  }

  private updateSupplyDrops(now: number): void {
    for (const [id, drop] of this.supplyDrops.entries()) {
      if (!drop.opened && now >= drop.landAt) {
        drop.opened = true;
        this.pushEvent({
          type: 'supply_drop_landed',
          x: drop.x,
          y: drop.y,
          radius: 190,
          color: '#D4A154',
          label: 'SUPPLY DROP LANDED!',
        });

        // Spread boss supply drop loot widely so every item label is easy to read & pick up!
        const rot = Math.random() * Math.PI * 2;
        const items: Array<{ kind: PickupKind; angle: number; dist: number }> = [
          { kind: 'weapon', angle: rot + 0, dist: 148 },
          { kind: 'weapon', angle: rot + Math.PI, dist: 148 },
          { kind: 'medarmor', angle: rot + Math.PI * 0.5, dist: 158 },
          { kind: 'medarmor', angle: rot + Math.PI * 1.5, dist: 158 },
          { kind: 'ammo', angle: rot + Math.PI * 0.25, dist: 192 },
          { kind: 'ammo', angle: rot + Math.PI * 1.25, dist: 192 },
          { kind: 'adrenaline', angle: rot + Math.PI * 0.75, dist: 175 },
        ];
        // 30% chance for a second bonus Adrenaline Needle in the drop
        if (Math.random() < 0.3) {
          items.push({ kind: 'adrenaline', angle: rot + Math.PI * 1.75, dist: 175 });
        }

        const placed: Array<{ x: number; y: number }> = [];
        const usedWeapons = new Set<WeaponId>();

        for (const entry of items) {
          const resolved = this.findSpreadDropPosition(
            drop.x,
            drop.y,
            entry.angle,
            entry.dist,
            placed
          );
          placed.push(resolved);
          const pid = nextId('loot');

          if (entry.kind === 'weapon') {
            const rolled = this.rollWeaponByRarity(true, usedWeapons);
            usedWeapons.add(rolled.weaponId);
            this.pickups.set(pid, {
              id: pid,
              kind: 'weapon',
              rarity: rolled.rarity,
              weaponId: rolled.weaponId,
              x: resolved.x,
              y: resolved.y,
              createdAt: now,
            });
          } else if (entry.kind === 'medarmor') {
            this.pickups.set(pid, {
              id: pid,
              kind: 'medarmor',
              rarity: this.rollArmorRarity(true),
              x: resolved.x,
              y: resolved.y,
              createdAt: now,
            });
          } else if (entry.kind === 'adrenaline') {
            this.pickups.set(pid, {
              id: pid,
              kind: 'adrenaline',
              rarity: 'rare',
              x: resolved.x,
              y: resolved.y,
              createdAt: now,
            });
          } else {
            this.pickups.set(pid, {
              id: pid,
              kind: entry.kind,
              rarity: 'common',
              x: resolved.x,
              y: resolved.y,
              createdAt: now,
            });
          }
        }
      } else if (drop.opened && now - drop.landAt > 15000) {
        this.supplyDrops.delete(id);
      }
    }
  }

  private seedInitialLoot(): void {
    // Scarce initial map loot so survival feels earned and tense
    const initial: Array<{ kind: PickupKind; ptIndex: number }> = [
      { kind: 'weapon', ptIndex: 0 },
      { kind: 'weapon', ptIndex: 5 },
      { kind: 'ammo', ptIndex: 2 },
      { kind: 'ammo', ptIndex: 10 },
      { kind: 'repair', ptIndex: 3 },
      { kind: 'repair', ptIndex: 12 },
      { kind: 'medarmor', ptIndex: 6 },
      { kind: 'adrenaline', ptIndex: 8 },
    ];

    const now = Date.now();
    for (const item of initial) {
      const rawPt = LOOT_SPAWN_POINTS[item.ptIndex % LOOT_SPAWN_POINTS.length];
      const pt = this.resolvePos(rawPt.x, rawPt.y, 18);
      const id = nextId('loot');
      if (item.kind === 'weapon') {
        const rolled = this.rollWeaponByRarity();
        this.pickups.set(id, {
          id,
          kind: 'weapon',
          rarity: rolled.rarity,
          weaponId: rolled.weaponId,
          x: pt.x,
          y: pt.y,
          createdAt: now,
        });
      } else if (item.kind === 'medarmor') {
        this.pickups.set(id, {
          id,
          kind: 'medarmor',
          rarity: 'common',
          x: pt.x,
          y: pt.y,
          createdAt: now,
        });
      } else if (item.kind === 'adrenaline') {
        this.pickups.set(id, {
          id,
          kind: 'adrenaline',
          rarity: 'rare',
          x: pt.x,
          y: pt.y,
          createdAt: now,
        });
      } else {
        this.pickups.set(id, {
          id,
          kind: item.kind,
          rarity: 'common',
          x: pt.x,
          y: pt.y,
          createdAt: now,
        });
      }
    }
  }

  private buildRankedSwarmBatch(count: number): ZombieKind[] {
    const queue: ZombieKind[] = [];
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      if (roll < 0.24) queue.push('brute');
      else if (roll < 0.72) queue.push('runner');
      else queue.push('shambler');
    }
    return queue;
  }

  private prepareWave(roundNum: number): void {
    this.round = roundNum;
    this.lastZombieTargetId = null;
    if (roundNum % 10 === 0) {
      this.supplyDropSpawnedForRound = 0;
    }
    this.phase = 'PLAYING';

    if (this.mode === 'ranked') {
      // Relentless Level 100 Zombie Swarm — non-stop high-density infected swarming all 4 solo players
      this.zombiesToSpawn = this.buildRankedSwarmBatch(120);
      this.nextSpawnAt = Date.now() + 200;
      this.pushEvent({
        type: 'wave_start',
        round: 100,
        label: 'RANKED PVP — LEVEL 100 SWARM',
      });
      return;
    }

    const isBoss = roundNum % 10 === 0;
    const botsCount = Math.max(0, this.players.size - this.humanCount);
    const effectiveSquadScale = 1 + Math.max(0, this.humanCount - 1) * 0.42 + botsCount * 0.25;
    // Brisk, approachable early waves that ramp steadily into intense high rounds
    const baseCount = Math.round((7 + roundNum * 2.9) * effectiveSquadScale);

    const queue: ZombieKind[] = [];
    for (let i = 0; i < baseCount; i++) {
      const roll = Math.random();
      if (roundNum >= 5 && roll < Math.min(0.24, 0.05 + roundNum * 0.011)) {
        queue.push('brute');
      } else if (roundNum >= 2 && roll < Math.min(0.55, 0.20 + roundNum * 0.018)) {
        queue.push('runner');
      } else {
        queue.push('shambler');
      }
    }

    if (isBoss) {
      const bossCount = Math.max(1, Math.floor(roundNum / 20) + 1);
      for (let b = 0; b < bossCount; b++) {
        queue.unshift('boss');
      }
    }

    this.zombiesToSpawn = queue;
    this.nextSpawnAt = Date.now() + 350;

    for (const p of this.players.values()) {
      if (!p.isBot) {
        this.leaderboard.recordProgress(p.state.name, p.state.kills, roundNum);
      }
    }

    this.pushEvent({
      type: isBoss ? 'boss_spawn' : 'wave_start',
      round: roundNum,
      label: isBoss ? `WAVE ${roundNum} — BOSS` : `WAVE ${roundNum}`,
    });
  }

  private spawnZombie(kind: ZombieKind, now: number): void {
    const alivePlayers = Array.from(this.players.values()).filter((p) => p.state.alive);
    let chosen = ZOMBIE_SPAWN_PERIMETER[Math.floor(Math.random() * ZOMBIE_SPAWN_PERIMETER.length)];

    // On the giant 2x map, spawn zombies at off-screen perimeter rings (~820-1260px from players)
    // so waves stay brisk and relentless wherever the squad explores!
    let foundNearRing = false;
    if (alivePlayers.length > 0 && Math.random() < 0.85) {
      const anchor = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
      for (let attempt = 0; attempt < 16; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 820 + Math.random() * 440;
        const sx = Math.max(90, Math.min(WORLD_WIDTH - 90, anchor.state.x + Math.cos(ang) * dist));
        const sy = Math.max(90, Math.min(WORLD_HEIGHT - 90, anchor.state.y + Math.sin(ang) * dist));
        if (Math.abs(sy - TRAIN_TRACK_Y) < 75) continue;

        let tooCloseToPlayer = false;
        for (const p of alivePlayers) {
          if (Math.hypot(sx - p.state.x, sy - p.state.y) < 620) {
            tooCloseToPlayer = true;
            break;
          }
        }
        if (tooCloseToPlayer) continue;

        const test = this.resolvePos(sx, sy, 28);
        if (Math.hypot(test.x - sx, test.y - sy) < 6) {
          chosen = { x: test.x, y: test.y };
          foundNearRing = true;
          break;
        }
      }
    }

    if (!foundNearRing && alivePlayers.length > 0) {
      const ranked = ZOMBIE_SPAWN_PERIMETER.map((pt) => {
        let minDist = Infinity;
        for (const p of alivePlayers) {
          const d = Math.hypot(pt.x - p.state.x, pt.y - p.state.y);
          if (d < minDist) minDist = d;
        }
        return { pt, minDist };
      })
        .filter((entry) => entry.minDist > 480)
        .sort((a, b) => a.minDist - b.minDist);

      if (ranked.length > 0) {
        const topPool = ranked.slice(0, Math.min(6, ranked.length));
        chosen = topPool[Math.floor(Math.random() * topPool.length)].pt;
      }
    }

    // Smooth progressive difficulty: forgiving early rounds, serious scaling into waves 20-100+
    const roundScaleHp =
      1 + (this.round - 1) * 0.11 + Math.pow(Math.max(0, this.round - 10), 1.2) * 0.016;
    const roundScaleSpeed = 1 + Math.min(0.55, (this.round - 1) * 0.014);
    const squadHpScale = 1 + Math.max(0, this.humanCount - 1) * 0.25 + Math.max(0, this.players.size - this.humanCount) * 0.12;

    let radius = 16;
    let maxHp = Math.round(58 * roundScaleHp);
    let speed = Math.round(104 * roundScaleSpeed);
    let attackDamage = Math.round(12 + Math.min(18, this.round * 0.25));
    let bossName: string | undefined;

    if (kind === 'runner') {
      radius = 14;
      maxHp = Math.round(38 * roundScaleHp);
      speed = Math.round(164 * roundScaleSpeed);
      attackDamage = Math.round(10 + Math.min(14, this.round * 0.2));
    } else if (kind === 'brute') {
      radius = 23;
      maxHp = Math.round(165 * roundScaleHp);
      speed = Math.round(82 * roundScaleSpeed);
      attackDamage = Math.round(22 + Math.min(22, this.round * 0.3));
    } else if (kind === 'boss') {
      radius = 44;
      maxHp = Math.round((1250 + this.round * 150) * squadHpScale);
      speed = Math.round(104 * roundScaleSpeed);
      attackDamage = Math.round(32 + Math.min(26, this.round * 0.3));
      const bossTier = Math.max(0, Math.floor(this.round / 10) - 1);
      bossName = BOSS_NAMES[bossTier % BOSS_NAMES.length];
    }

    const id = nextId('z');
    const resolved = this.resolvePos(
      chosen.x + (Math.random() - 0.5) * 60,
      chosen.y + (Math.random() - 0.5) * 60,
      radius
    );

    this.zombies.set(id, {
      id,
      kind,
      x: resolved.x,
      y: resolved.y,
      angle: 0,
      radius,
      hp: maxHp,
      maxHp,
      speed,
      hitFlashUntil: 0,
      walkPhase: Math.random() * Math.PI * 2,
      attackDamage,
      lastAttackAt: 0,
      nextSlamAt: now + 4500,
      slamExecuted: false,
      bossName,
    });
  }

  private hasZombieInAimBeam(player: ServerPlayer): boolean {
    const weapon = player.state.weapons[player.state.activeSlot];
    if (!weapon) return false;
    const cfg = WEAPONS[weapon.weaponId];

    for (const z of this.zombies.values()) {
      const dx = z.x - player.state.x;
      const dy = z.y - player.state.y;
      const dist = Math.hypot(dx, dy);
      if (dist > cfg.range + z.radius) continue;

      const angleToZombie = Math.atan2(dy, dx);
      const bodyAngularHalf = Math.atan2(z.radius + 5, Math.max(20, dist));
      const diff = normalizeAngleDiff(player.state.angle, angleToZombie);

      if (diff <= cfg.beamHalfAngleRad + bodyAngularHalf) {
        if (this.hasLOS(player.state.x, player.state.y, z.x, z.y)) {
          return true;
        }
      }
    }

    // In Ranked PvP, auto-aim beam also locks onto enemy living players!
    if (this.mode === 'ranked') {
      for (const other of this.players.values()) {
        if (other.state.id === player.state.id || !other.state.alive) continue;
        const dx = other.state.x - player.state.x;
        const dy = other.state.y - player.state.y;
        const dist = Math.hypot(dx, dy);
        if (dist > cfg.range + PLAYER_RADIUS) continue;

        const angleToPlayer = Math.atan2(dy, dx);
        const bodyAngularHalf = Math.atan2(PLAYER_RADIUS + 6, Math.max(20, dist));
        const diff = normalizeAngleDiff(player.state.angle, angleToPlayer);
        if (diff <= cfg.beamHalfAngleRad + bodyAngularHalf) {
          if (this.hasLOS(player.state.x, player.state.y, other.state.x, other.state.y)) {
            return true;
          }
        }
      }
    }

    // Allow human players to intentionally aim at an explosive barrel (at safe distance) to detonate it!
    if (!player.isBot) {
      for (const barrel of this.barrels.values()) {
        const dx = barrel.x - player.state.x;
        const dy = barrel.y - player.state.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 85 || dist > cfg.range + barrel.radius) continue;
        const angleToBarrel = Math.atan2(dy, dx);
        const bodyAngularHalf = Math.atan2(barrel.radius + 3, Math.max(20, dist));
        const diff = normalizeAngleDiff(player.state.angle, angleToBarrel);
        if (diff <= Math.min(cfg.beamHalfAngleRad, 0.14) + bodyAngularHalf) {
          if (this.hasLOS(player.state.x, player.state.y, barrel.x, barrel.y)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private tryStartReload(player: ServerPlayer, now: number): void {
    if (!player.state.alive) return;
    if (player.state.reloadingUntil > now) return;
    const weapon = player.state.weapons[player.state.activeSlot];
    if (!weapon || weapon.broken) return;
    const stats = getEffectiveWeaponStats(weapon.weaponId, weapon.rarity);
    if (weapon.mag >= stats.magSize || weapon.reserve <= 0) return;

    player.state.reloadingUntil = now + stats.reloadMs;
    this.pushEvent({
      type: 'reload_start',
      playerId: player.state.id,
      weaponId: weapon.weaponId,
      x: player.state.x,
      y: player.state.y,
    });
  }

  private updateAutoReload(player: ServerPlayer, now: number): void {
    const weapon = player.state.weapons[player.state.activeSlot];
    if (!weapon || weapon.broken) return;
    const stats = getEffectiveWeaponStats(weapon.weaponId, weapon.rarity);

    if (player.state.reloadingUntil > 0 && now >= player.state.reloadingUntil) {
      player.state.reloadingUntil = 0;
      const needed = stats.magSize - weapon.mag;
      const load = Math.min(needed, weapon.reserve);
      weapon.mag += load;
      weapon.reserve -= load;
      return;
    }

    if (player.state.reloadingUntil > now) return;

    if (weapon.mag <= 0 && weapon.reserve > 0) {
      this.tryStartReload(player, now);
      return;
    }

    if (
      !player.state.targetLocked &&
      weapon.mag < stats.magSize &&
      weapon.reserve > 0 &&
      now - player.lastShotAt >= 1500
    ) {
      this.tryStartReload(player, now);
    }
  }

  private tryAutoFireWeapon(player: ServerPlayer, now: number): void {
    if (!player.state.alive || !player.state.targetLocked) return;

    const weapon = player.state.weapons[player.state.activeSlot];
    if (!weapon) return;
    const cfg = WEAPONS[weapon.weaponId];
    const stats = getEffectiveWeaponStats(weapon.weaponId, weapon.rarity);

    if (player.state.reloadingUntil > now) {
      if (weapon.mag > 0) {
        player.state.reloadingUntil = 0;
      } else {
        return;
      }
    }

    const effectiveFireRate = player.isBot ? Math.round(stats.fireRateMs * 1.32) : stats.fireRateMs;
    if (now - player.lastShotAt < effectiveFireRate) return;

    if (weapon.broken || weapon.durability <= 0) {
      if (now - player.lastEmptyClickAt > 850) {
        player.lastEmptyClickAt = now;
        this.pushEvent({
          type: 'weapon_broken',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          label: 'GUN BROKEN — REPAIR KIT',
        });
      }
      return;
    }

    if (weapon.mag <= 0) {
      if (weapon.reserve > 0) {
        this.tryStartReload(player, now);
      } else if (now - player.lastEmptyClickAt > 850) {
        player.lastEmptyClickAt = now;
        this.pushEvent({
          type: 'weapon_empty',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          label: 'OUT OF AMMO',
        });
      }
      return;
    }

    player.lastShotAt = now;
    weapon.mag -= 1;
    weapon.durability = Math.max(0, Number((weapon.durability - stats.durabilityLossPerShot).toFixed(2)));

    if (weapon.durability <= 0) {
      weapon.broken = true;
      this.pushEvent({
        type: 'weapon_broken',
        playerId: player.state.id,
        x: player.state.x,
        y: player.state.y,
        label: `${cfg.shortName} BROKE!`,
      });
    }

    player.state.muzzleFlashUntil = now + 55;
    const muzzleDist = cfg.barrelLength + 6;
    const muzzleX = player.state.x + Math.cos(player.state.angle) * muzzleDist;
    const muzzleY = player.state.y + Math.sin(player.state.angle) * muzzleDist;
    const dmgMultiplier = now < player.state.damageBoostUntil ? 1.65 : 1;

    for (let i = 0; i < stats.pellets; i++) {
      const spreadOffset = (Math.random() - 0.5) * stats.spreadRad;
      const fireAngle = player.state.angle + spreadOffset;
      const id = nextId('b');
      this.bullets.set(id, {
        id,
        ownerId: player.state.id,
        weaponId: cfg.id,
        x: muzzleX,
        y: muzzleY,
        prevX: muzzleX,
        prevY: muzzleY,
        vx: Math.cos(fireAngle) * stats.bulletSpeed,
        vy: Math.sin(fireAngle) * stats.bulletSpeed,
        color: cfg.id === 'raygun' ? '#5EE881' : player.state.bulletColor || RARITY_META[weapon.rarity].color,
        damage: Math.round(stats.damage * dmgMultiplier),
        splashRadius: stats.splashRadius,
        remainingRange: stats.range,
        piercingLeft: stats.piercing,
        knockback: stats.knockback,
        hitZombieIds: new Set(),
      });
    }

    this.pushEvent({
      type: 'shot',
      playerId: player.state.id,
      weaponId: cfg.id,
      x: muzzleX,
      y: muzzleY,
    });

    if (weapon.mag === 0 && weapon.reserve > 0 && !weapon.broken) {
      this.tryStartReload(player, now);
    }
  }

  private detonateRayBlast(x: number, y: number, radius: number, damage: number, ownerId: string, now: number): void {
    this.pushEvent({
      type: 'ray_blast',
      x,
      y,
      radius,
      color: '#5EE881',
    });

    for (const z of Array.from(this.zombies.values())) {
      const dx = z.x - x;
      const dy = z.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist <= radius + z.radius) {
        const falloff = 1 - Math.min(0.45, (dist / (radius + z.radius)) * 0.45);
        const splashDmg = Math.round(damage * falloff);
        z.hp -= splashDmg;
        z.hitFlashUntil = now + 110;

        const kbScale = z.kind === 'boss' ? 0.12 : z.kind === 'brute' ? 0.45 : 1.1;
        const dSafe = dist || 1;
        const pushed = this.resolvePos(
          z.x + (dx / dSafe) * 44 * kbScale,
          z.y + (dy / dSafe) * 44 * kbScale,
          z.radius
        );
        z.x = pushed.x;
        z.y = pushed.y;

        if (z.hp <= 0) {
          this.handleZombieDeath(z, ownerId, now);
        }
      }
    }

    // Ray Gun splash also hits enemy players in Ranked PvP!
    if (this.mode === 'ranked') {
      for (const p of this.players.values()) {
        if (!p.state.alive || p.state.id === ownerId) continue;
        const dist = Math.hypot(p.state.x - x, p.state.y - y);
        if (dist <= radius + PLAYER_RADIUS) {
          const falloff = 1 - Math.min(0.5, (dist / (radius + PLAYER_RADIUS)) * 0.5);
          const pvpSplash = Math.max(12, Math.round(damage * 0.34 * falloff));
          this.applyDamageToPlayer(p, pvpSplash, ownerId);
        }
      }
    }

    // Ray Gun blast also detonates explosive barrels caught in its plasma shockwave
    for (const barrel of Array.from(this.barrels.values())) {
      if (Math.hypot(barrel.x - x, barrel.y - y) <= radius + barrel.radius) {
        this.detonateBarrel(barrel, ownerId, now);
      }
    }
  }

  private applyDamageToPlayer(player: ServerPlayer, rawDamage: number, attackerId?: string): void {
    if (!player.state.alive || player.state.godMode) return;
    let remaining = rawDamage;

    if (player.state.armor > 0) {
      const absorbed = Math.min(player.state.armor, remaining);
      player.state.armor = Math.max(0, Math.round(player.state.armor - absorbed));
      remaining -= absorbed;
    }

    if (remaining > 0) {
      player.state.hp = Math.max(0, Math.round(player.state.hp - remaining));
    }

    this.pushEvent({
      type: 'player_hurt',
      playerId: player.state.id,
      x: player.state.x,
      y: player.state.y,
      label: `-${rawDamage}`,
    });

    if (player.state.hp <= 0) {
      player.state.alive = false;
      player.state.reloadingUntil = 0;
      player.state.targetLocked = false;
      player.state.snaredUntil = 0;
      player.state.snaredByX = undefined;
      player.state.snaredByY = undefined;
      player.state.mudStuckUntil = 0;
      player.state.inMudDepth = 0;
      player.mudSinkTimeMs = 0;

      if (this.mode === 'ranked') {
        this.recordRankedElimination(player.state.id);
      } else if (!player.isBot) {
        this.leaderboard.recordProgress(player.state.name, player.state.kills, this.round);
      }

      const killer =
        attackerId && attackerId !== player.state.id ? this.players.get(attackerId) : undefined;
      if (this.mode === 'ranked' && killer) {
        killer.state.playerKills += 1;
        killer.state.score += 500;
        this.pushEvent({
          type: 'player_kill',
          playerId: killer.state.id,
          x: player.state.x,
          y: player.state.y,
          color: '#EF4444',
          label: `${killer.state.name} ELIMINATED ${player.state.name}`,
        });
      } else {
        this.pushEvent({
          type: 'player_down',
          playerId: player.state.id,
          x: player.state.x,
          y: player.state.y,
          label: this.mode === 'ranked' ? `${player.state.name} ELIMINATED` : `${player.state.name} DOWN`,
        });
      }
    }
  }

  private countPickupsByKind(kind: PickupKind): number {
    let count = 0;
    for (const p of this.pickups.values()) {
      if (p.kind === kind) count += 1;
    }
    return count;
  }

  private spawnRandomPickupAt(x: number, y: number, now: number, forceKind?: PickupKind): void {
    if (this.pickups.size >= this.dropRates.maxMapPickups) return;

    let kind: PickupKind = forceKind ?? 'ammo';
    if (!forceKind) {
      const r = Math.random();
      const canDropArmor = this.countPickupsByKind('medarmor') < this.dropRates.maxMapArmorPickups;
      const canDropAdrenaline = this.countPickupsByKind('adrenaline') < 2;
      // Adrenaline Needle is a rare item (~30% drop chance on rare slot / 14% overall when uncapped)
      if (r < 0.28) kind = 'ammo';
      else if (r < 0.50) kind = 'repair';
      else if (r < 0.66 && canDropArmor) kind = 'medarmor';
      else if (r < 0.80 && canDropAdrenaline && Math.random() < 0.55) kind = 'adrenaline';
      else kind = 'weapon';
    }

    if (kind === 'medarmor' && this.countPickupsByKind('medarmor') >= this.dropRates.maxMapArmorPickups) {
      kind = 'ammo';
    }
    if (kind === 'adrenaline' && this.countPickupsByKind('adrenaline') >= 2) {
      kind = 'ammo';
    }

    let weaponId: WeaponId | undefined;
    let rarity: ItemRarity = 'common';
    if (kind === 'weapon') {
      const rolled = this.rollWeaponByRarity(false);
      weaponId = rolled.weaponId;
      rarity = rolled.rarity;
    } else if (kind === 'medarmor') {
      rarity = this.rollArmorRarity(false);
    } else if (kind === 'adrenaline') {
      rarity = 'rare';
    }

    const pos = this.resolvePos(x, y, 18);
    const id = nextId('loot');
    this.pickups.set(id, {
      id,
      kind,
      rarity,
      weaponId,
      x: pos.x,
      y: pos.y,
      createdAt: now,
    });
  }

  private maintainMapLoot(now: number): void {
    // Slower & sparser loot refresh so players must scavenge carefully
    if (now - this.lastLootRefreshAt < 12000) return;
    this.lastLootRefreshAt = now;

    if (this.pickups.size >= this.dropRates.maxMapPickups) return;

    const candidates = LOOT_SPAWN_POINTS.filter((pt) => {
      for (const p of this.pickups.values()) {
        if (Math.hypot(p.x - pt.x, p.y - pt.y) < 110) return false;
      }
      return true;
    });

    if (candidates.length === 0) return;
    const spot = candidates[Math.floor(Math.random() * candidates.length)];

    let ammoCount = 0;
    let repairCount = 0;
    let medCount = 0;
    let weaponCount = 0;
    let adrenalineCount = 0;
    for (const p of this.pickups.values()) {
      if (p.kind === 'ammo') ammoCount += 1;
      else if (p.kind === 'repair') repairCount += 1;
      else if (p.kind === 'medarmor') medCount += 1;
      else if (p.kind === 'weapon') weaponCount += 1;
      else if (p.kind === 'adrenaline') adrenalineCount += 1;
    }

    let forced: PickupKind | undefined;
    if (ammoCount < 2) forced = 'ammo';
    else if (repairCount < 2) forced = 'repair';
    else if (adrenalineCount < 1 && Math.random() < 0.3) forced = 'adrenaline';
    else if (weaponCount < 2) forced = 'weapon';
    else if (medCount < this.dropRates.maxMapArmorPickups) forced = 'medarmor';

    this.spawnRandomPickupAt(spot.x, spot.y, now, forced);
  }

  private handlePickups(now: number): void {
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;

      for (const [pickupId, pickup] of this.pickups.entries()) {
        const dist = Math.hypot(player.state.x - pickup.x, player.state.y - pickup.y);
        if (dist > 44) continue;

        if (pickup.kind === 'ammo') {
          let refilled = false;
          for (let i = 0; i < player.state.weapons.length; i++) {
            const w = player.state.weapons[i];
            const stats = getEffectiveWeaponStats(w.weaponId, w.rarity);
            const bonus = i === player.state.activeSlot ? stats.magSize * 2 : stats.magSize;
            if (w.reserve < stats.maxReserve) {
              w.reserve = Math.min(stats.maxReserve, w.reserve + bonus);
              refilled = true;
            }
          }
          if (refilled) {
            this.pickups.delete(pickupId);
            this.pushEvent({
              type: 'pickup',
              playerId: player.state.id,
              x: pickup.x,
              y: pickup.y,
              label: '+AMMO',
              color: '#D4A154',
            });
          }
        } else if (pickup.kind === 'repair') {
          let repairedAny = false;
          for (let i = 0; i < player.state.weapons.length; i++) {
            const w = player.state.weapons[i];
            if (w.durability < 100 || w.broken) {
              const boost = i === player.state.activeSlot ? 65 : 30;
              w.durability = Math.min(100, Math.round(w.durability + boost));
              w.broken = false;
              repairedAny = true;
            }
          }
          if (repairedAny) {
            this.pickups.delete(pickupId);
            this.pushEvent({
              type: 'pickup',
              playerId: player.state.id,
              x: pickup.x,
              y: pickup.y,
              label: 'GUN REPAIRED',
              color: '#A3B167',
            });
          }
        } else if (pickup.kind === 'medarmor') {
          const r = pickup.rarity;
          const armorCap = r === 'mythic' ? 150 : r === 'rare' ? 125 : 100;
          const armorGain = r === 'mythic' ? 55 : r === 'rare' ? 35 : 20;
          const healGain = r === 'mythic' ? 55 : r === 'rare' ? 38 : 25;

          if (player.state.hp >= player.state.maxHp) {
            const nextMaxArmor = Math.max(player.state.maxArmor, armorCap);
            if (player.state.armor < nextMaxArmor || nextMaxArmor > player.state.maxArmor) {
              player.state.maxArmor = nextMaxArmor;
              const gain = Math.min(armorGain, player.state.maxArmor - player.state.armor);
              player.state.armor += gain;
              this.pickups.delete(pickupId);
              this.pushEvent({
                type: 'pickup',
                playerId: player.state.id,
                x: pickup.x,
                y: pickup.y,
                label: `${RARITY_META[r].label} +${gain} ARMOR`,
                color: RARITY_META[r].color,
              });
            }
          } else {
            const gain = Math.min(healGain, player.state.maxHp - player.state.hp);
            player.state.hp += gain;
            this.pickups.delete(pickupId);
            this.pushEvent({
              type: 'pickup',
              playerId: player.state.id,
              x: pickup.x,
              y: pickup.y,
              label: `+${gain} HEALTH`,
              color: '#D65745',
            });
          }
        } else if (pickup.kind === 'adrenaline') {
          if (player.state.adrenaline < 5) {
            player.state.adrenaline += 1;
            this.pickups.delete(pickupId);
            this.pushEvent({
              type: 'pickup',
              playerId: player.state.id,
              x: pickup.x,
              y: pickup.y,
              label: '+1 ADRENALINE NEEDLE',
              color: '#5ED4E8',
            });
          }
        } else if (pickup.kind === 'weapon' && pickup.weaponId) {
          const cfg = WEAPONS[pickup.weaponId];
          const pkRarity: ItemRarity = pickup.weaponId === 'raygun' ? 'wonder' : pickup.rarity;
          const existingIdx = player.state.weapons.findIndex((w) => w.weaponId === pickup.weaponId);

          if (existingIdx !== -1) {
            const existing = player.state.weapons[existingIdx];
            if (RARITY_RANK[pkRarity] > RARITY_RANK[existing.rarity]) {
              // Auto-upgrade to the higher rarity variation!
              player.state.weapons[existingIdx] = createWeaponState(pickup.weaponId, pkRarity);
              player.state.reloadingUntil = 0;
              this.pickups.delete(pickupId);
              this.pushEvent({
                type: 'pickup',
                playerId: player.state.id,
                x: pickup.x,
                y: pickup.y,
                label: `UPGRADED: ${RARITY_META[pkRarity].label} ${cfg.shortName}`,
                color: RARITY_META[pkRarity].color,
              });
            } else {
              const stats = getEffectiveWeaponStats(existing.weaponId, existing.rarity);
              if (existing.reserve < stats.maxReserve || existing.durability < 95 || existing.broken) {
                existing.reserve = Math.min(stats.maxReserve, existing.reserve + stats.magSize * 2);
                existing.durability = Math.min(100, Math.round(existing.durability + 45));
                existing.broken = false;
                this.pickups.delete(pickupId);
                this.pushEvent({
                  type: 'pickup',
                  playerId: player.state.id,
                  x: pickup.x,
                  y: pickup.y,
                  label: `${cfg.shortName} RESUPPLY`,
                  color: RARITY_META[existing.rarity].color,
                });
              }
            }
          } else if (player.state.weapons.length < 2) {
            player.state.weapons.push(createWeaponState(pickup.weaponId, pkRarity));
            player.state.activeSlot = player.state.weapons.length - 1;
            player.state.reloadingUntil = 0;
            this.pickups.delete(pickupId);
            this.pushEvent({
              type: 'pickup',
              playerId: player.state.id,
              x: pickup.x,
              y: pickup.y,
              label: `${RARITY_META[pkRarity].label} ${cfg.shortName}`,
              color: RARITY_META[pkRarity].color,
            });
          } else if (player.input.interact && now - player.lastInteractAt > 400) {
            player.lastInteractAt = now;
            const replaced = player.state.weapons[player.state.activeSlot];
            player.state.weapons[player.state.activeSlot] = createWeaponState(pickup.weaponId, pkRarity);
            player.state.reloadingUntil = 0;
            this.pickups.delete(pickupId);

            if (replaced.weaponId !== 'pistol' && !replaced.broken) {
              const dropId = nextId('loot');
              this.pickups.set(dropId, {
                id: dropId,
                kind: 'weapon',
                rarity: replaced.rarity,
                weaponId: replaced.weaponId,
                x: pickup.x + 22,
                y: pickup.y + 14,
                createdAt: now,
              });
            }

            this.pushEvent({
              type: 'pickup',
              playerId: player.state.id,
              x: pickup.x,
              y: pickup.y,
              label: `SWAPPED: ${RARITY_META[pkRarity].label} ${cfg.shortName}`,
              color: RARITY_META[pkRarity].color,
            });
          }
        }
      }

      // Allow human players pressing interact (E) near a downed teammate to revive with Adrenaline
      if (!player.isBot && player.input.interact && player.state.adrenaline > 0 && now - player.lastInteractAt > 400) {
        if (this.tryReviveTeammateWithAdrenaline(player)) {
          player.lastInteractAt = now;
        }
      }
    }
  }

  private getWeaponPowerRank(wId: WeaponId, rarity: ItemRarity = 'common'): number {
    const rarityBonus = RARITY_RANK[rarity] * 3;
    switch (wId) {
      case 'raygun':
        return 16;
      case 'rifle':
        return 5 + rarityBonus;
      case 'smg':
        return 4 + rarityBonus;
      case 'lmg':
        return 4 + rarityBonus;
      case 'shotgun':
        return 3 + rarityBonus;
      case 'sniper':
        return 2 + rarityBonus;
      default:
        return 1 + rarityBonus;
    }
  }

  private updateBotAI(bot: ServerPlayer, now: number, dt: number): void {
    if (!bot.isBot || !bot.state.alive) return;

    if (now >= bot.botNextFlipAt) {
      bot.botStrafeDir = Math.random() < 0.5 ? 1 : -1;
      bot.botNextFlipAt = now + 2200 + Math.random() * 2800;
    }

    // Periodic realistic human-like mistakes (tunnel vision / overcommitting / slow reaction)
    if (now >= bot.botNextMistakeAt) {
      bot.botMistakeUntil = now + 1150 + Math.random() * 750;
      bot.botNextMistakeAt = bot.botMistakeUntil + 4200 + Math.random() * 4200;
    }
    const makingMistake = now < bot.botMistakeUntil;

    // Switch off broken or empty weapon if bot carries a working secondary
    const activeW = bot.state.weapons[bot.state.activeSlot];
    if (activeW && (activeW.broken || (activeW.mag === 0 && activeW.reserve === 0))) {
      const otherSlot = bot.state.weapons.findIndex(
        (w, idx) => idx !== bot.state.activeSlot && !w.broken && (w.mag > 0 || w.reserve > 0)
      );
      if (otherSlot !== -1) {
        bot.state.activeSlot = otherSlot;
        bot.state.reloadingUntil = 0;
      }
    }

    // 1. Find zombies independently (go hunt zombies across the map instead of shadowing humans!)
    let nearestZombie: ServerZombie | null = null;
    let nearestZombieDist = Infinity;
    let aimZombie: ServerZombie | null = null;
    let aimZombieDist = Infinity;
    let zombiesNearbyCount = 0;

    for (const z of this.zombies.values()) {
      const d = Math.hypot(z.x - bot.state.x, z.y - bot.state.y);
      if (d < 300) zombiesNearbyCount += 1;
      if (d < nearestZombieDist) {
        nearestZombieDist = d;
        nearestZombie = z;
      }
      if (d < aimZombieDist && this.hasLOS(bot.state.x, bot.state.y, z.x, z.y)) {
        aimZombieDist = d;
        aimZombie = z;
      }
    }

    // In Ranked PvP, also track nearest enemy living player with LOS as a high-priority threat!
    let aimEnemyPlayer: ServerPlayer | null = null;
    let aimEnemyPlayerDist = Infinity;
    if (this.mode === 'ranked') {
      for (const other of this.players.values()) {
        if (other.state.id === bot.state.id || !other.state.alive) continue;
        const d = Math.hypot(other.state.x - bot.state.x, other.state.y - bot.state.y);
        if (d < 680 && d < aimEnemyPlayerDist && this.hasLOS(bot.state.x, bot.state.y, other.state.x, other.state.y)) {
          aimEnemyPlayerDist = d;
          aimEnemyPlayer = other;
        }
      }
    }

    // Human-like smooth turning + slight aim sway (no instant cracked aimbot)
    const targetForAim: { x: number; y: number } | null =
      aimEnemyPlayer && (!aimZombie || aimEnemyPlayerDist < aimZombieDist * 1.15)
        ? { x: aimEnemyPlayer.state.x, y: aimEnemyPlayer.state.y }
        : aimZombie ?? nearestZombie;
    if (targetForAim) {
      const wobble = Math.sin(now * 0.0042 + bot.state.x * 0.02) * (makingMistake ? 0.22 : 0.11);
      const desiredAngle =
        Math.atan2(targetForAim.y - bot.state.y, targetForAim.x - bot.state.x) + wobble;
      const turnRate = makingMistake ? 2.6 : 4.8;
      bot.botAimAngle = stepAngleToward(bot.botAimAngle, desiredAngle, turnRate * dt);
      bot.input.angle = bot.botAimAngle;
    }

    // 2. Casual skill usage (checked every ~2.5s so bots aren't frame-perfect machines)
    if (bot.state.skillId && bot.state.skillCooldownUntil <= now && now >= bot.botNextSkillCheckAt) {
      bot.botNextSkillCheckAt = now + 2400 + Math.random() * 1400;
      if (!makingMistake) {
        if (bot.state.skillId === 'heal_circle') {
          if (bot.state.hp < bot.state.maxHp * 0.65) {
            this.tryActivateSkill(bot, now);
          }
        } else if (bot.state.skillId === 'turret') {
          if (
            zombiesNearbyCount >= 4 ||
            (aimEnemyPlayer && aimEnemyPlayerDist < 420) ||
            (nearestZombie && nearestZombie.kind === 'boss' && nearestZombieDist < 380)
          ) {
            this.tryActivateSkill(bot, now);
          }
        } else if (bot.state.skillId === 'speed_circle') {
          if (nearestZombieDist < 120 || zombiesNearbyCount >= 5) {
            this.tryActivateSkill(bot, now);
          }
        } else if (bot.state.skillId === 'damage_circle') {
          if (
            zombiesNearbyCount >= 4 ||
            (aimEnemyPlayer && aimEnemyPlayerDist < 480) ||
            (nearestZombie && nearestZombie.kind === 'boss')
          ) {
            this.tryActivateSkill(bot, now);
          }
        }
      }
    }

    // 3. Movement priority:
    // (a) In co-op modes ONLY, rush toward a downed teammate if holding an Adrenaline Needle!
    bot.input.interact = false;
    let rescueTargetX: number | null = null;
    let rescueTargetY: number | null = null;

    if (this.mode !== 'ranked' && bot.state.adrenaline > 0) {
      let downed: ServerPlayer | null = null;
      let bestDownDist = Infinity;
      for (const p of this.players.values()) {
        if (p.state.id === bot.state.id || p.state.alive) continue;
        const d = Math.hypot(p.state.x - bot.state.x, p.state.y - bot.state.y);
        if (d < bestDownDist) {
          bestDownDist = d;
          downed = p;
        }
      }
      if (downed) {
        if (bestDownDist <= 74) {
          this.tryReviveTeammateWithAdrenaline(bot, downed.state.id);
        } else {
          rescueTargetX = downed.state.x;
          rescueTargetY = downed.state.y;
        }
      }
    }

    let dx = 0;
    let dy = 0;

    if (rescueTargetX !== null && rescueTargetY !== null) {
      dx = rescueTargetX - bot.state.x;
      dy = rescueTargetY - bot.state.y;
    } else if (nearestZombie && nearestZombieDist < (makingMistake ? 58 : 112)) {
      const awayX = (bot.state.x - nearestZombie.x) / (nearestZombieDist || 1);
      const awayY = (bot.state.y - nearestZombie.y) / (nearestZombieDist || 1);
      const strafeX = -awayY * bot.botStrafeDir;
      const strafeY = awayX * bot.botStrafeDir;
      dx = awayX * 0.72 + strafeX * 0.45;
      dy = awayY * 0.72 + strafeY * 0.45;
    } else {
      let bestPickup: PickupState | null = null;
      let bestScore = 0;
      const myBestRank = Math.max(
        ...bot.state.weapons.map((w) => this.getWeaponPowerRank(w.weaponId, w.rarity))
      );
      const needsRepair = bot.state.weapons.some((w) => w.durability < 45 || w.broken);
      const needsAmmo = bot.state.weapons.some(
        (w) => w.reserve < getEffectiveWeaponStats(w.weaponId, w.rarity).magSize * 2
      );

      for (const p of this.pickups.values()) {
        const d = Math.hypot(p.x - bot.state.x, p.y - bot.state.y);
        if (d > 380) continue;
        let score = 0;
        if (this.mode !== 'ranked' && p.kind === 'adrenaline' && bot.state.adrenaline < 2) score = 96 - d * 0.16;
        else if (p.kind === 'medarmor' && (bot.state.hp < 70 || bot.state.armor < 30)) score = 84 - d * 0.16;
        else if (p.kind === 'repair' && needsRepair) score = 88 - d * 0.16;
        else if (p.kind === 'ammo' && needsAmmo) score = 80 - d * 0.16;
        else if (p.kind === 'weapon' && p.weaponId) {
          const rank = this.getWeaponPowerRank(p.weaponId, p.rarity);
          if (bot.state.weapons.length < 2 || rank > myBestRank) {
            score = 72 + rank * 4 - d * 0.15;
            if (d < 48 && bot.state.weapons.length >= 2 && rank > myBestRank) {
              bot.input.interact = true;
            }
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestPickup = p;
        }
      }

      if (bestPickup) {
        dx = bestPickup.x - bot.state.x;
        dy = bestPickup.y - bot.state.y;
      } else if (aimEnemyPlayer && aimEnemyPlayerDist < 520) {
        const toAng = Math.atan2(aimEnemyPlayer.state.y - bot.state.y, aimEnemyPlayer.state.x - bot.state.x);
        if (aimEnemyPlayerDist > 300) {
          dx = Math.cos(toAng) * 0.65 + Math.cos(toAng + (Math.PI / 2) * bot.botStrafeDir) * 0.45;
          dy = Math.sin(toAng) * 0.65 + Math.sin(toAng + (Math.PI / 2) * bot.botStrafeDir) * 0.45;
        } else {
          dx = Math.cos(toAng + (Math.PI / 2) * bot.botStrafeDir) * 0.7;
          dy = Math.sin(toAng + (Math.PI / 2) * bot.botStrafeDir) * 0.7;
        }
      } else if (nearestZombie) {
        if (nearestZombieDist > 215 || !aimZombie) {
          dx = nearestZombie.x - bot.state.x;
          dy = nearestZombie.y - bot.state.y;
        } else if (!makingMistake) {
          const toAng = Math.atan2(nearestZombie.y - bot.state.y, nearestZombie.x - bot.state.x);
          dx = Math.cos(toAng + (Math.PI / 2) * bot.botStrafeDir) * 0.45;
          dy = Math.sin(toAng + (Math.PI / 2) * bot.botStrafeDir) * 0.45;
        }
      } else {
        const patrolDist = Math.hypot(bot.botPatrolX - bot.state.x, bot.botPatrolY - bot.state.y);
        if (patrolDist < 65 || now >= bot.botPatrolUntil) {
          const spot = LOOT_SPAWN_POINTS[Math.floor(Math.random() * LOOT_SPAWN_POINTS.length)];
          const safeSpot = this.resolvePos(spot.x, spot.y, PLAYER_RADIUS);
          bot.botPatrolX = safeSpot.x;
          bot.botPatrolY = safeSpot.y;
          bot.botPatrolUntil = now + 5500 + Math.random() * 4500;
        }
        dx = bot.botPatrolX - bot.state.x;
        dy = bot.botPatrolY - bot.state.y;
      }

      // Personal-space buffer in co-op modes only so allied bots never crowd/annoy you
      if (this.mode !== 'ranked') {
        for (const p of this.players.values()) {
          if (p.isBot || !p.state.alive) continue;
          const hx = bot.state.x - p.state.x;
          const hy = bot.state.y - p.state.y;
          const hd = Math.hypot(hx, hy);
          if (hd > 1 && hd < 155) {
            const push = ((155 - hd) / 155) * 2.2;
            dx += (hx / hd) * push * 140;
            dy += (hy / hd) * push * 140;
          }
        }
      }
    }

    // Avoid standing on the railroad tracks when a train is warning or passing (unless making a mistake)
    if (this.train && !makingMistake && Math.abs(bot.state.y - TRAIN_TRACK_Y) < 76) {
      const escapeY = bot.state.y < TRAIN_TRACK_Y ? -1 : 1;
      dy += escapeY * 420;
    }

    const mag = Math.hypot(dx, dy);
    if (mag > 0.05) {
      bot.input.dx = dx / mag;
      bot.input.dy = dy / mag;
    } else {
      bot.input.dx = 0;
      bot.input.dy = 0;
    }
  }

  private updateSkillZonesAndTurrets(now: number, dt: number): void {
    // 1. Update active skill zones (Healing, Speed, Damage Boost)
    for (const [id, zone] of this.skillZones.entries()) {
      if (now >= zone.expiresAt) {
        this.skillZones.delete(id);
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.state.alive) continue;
        // In Ranked PvP, everyone is solo — your skill circle only buffs you!
        if (this.mode === 'ranked' && p.state.id !== zone.ownerId) continue;
        const dist = Math.hypot(p.state.x - zone.x, p.state.y - zone.y);
        if (dist <= zone.radius) {
          if (zone.kind === 'heal_circle') {
            p.state.hp = Math.min(p.state.maxHp, p.state.hp + 18 * dt);
          } else if (zone.kind === 'speed_circle') {
            p.state.speedBoostUntil = Math.max(p.state.speedBoostUntil, now + 3000);
          } else if (zone.kind === 'damage_circle') {
            p.state.damageBoostUntil = Math.max(p.state.damageBoostUntil, now + 400);
          }
        }
      }
    }

    // 2. Update deployed Artillery Turrets (180-degree frontal coverage)
    for (const [id, turret] of this.turrets.entries()) {
      if (now >= turret.expiresAt) {
        this.turrets.delete(id);
        continue;
      }

      let bestTarget: { x: number; y: number } | null = null;
      let bestDist = Infinity;
      for (const z of this.zombies.values()) {
        const dx = z.x - turret.x;
        const dy = z.y - turret.y;
        const dist = Math.hypot(dx, dy);
        if (dist > turret.range) continue;

        const ang = Math.atan2(dy, dx);
        if (normalizeAngleDiff(turret.baseAngle, ang) > Math.PI / 2) continue;
        if (!this.hasLOS(turret.x, turret.y, z.x, z.y)) continue;

        if (dist < bestDist) {
          bestDist = dist;
          bestTarget = { x: z.x, y: z.y };
        }
      }

      if (this.mode === 'ranked') {
        for (const p of this.players.values()) {
          if (!p.state.alive || p.state.id === turret.ownerId) continue;
          const dx = p.state.x - turret.x;
          const dy = p.state.y - turret.y;
          const dist = Math.hypot(dx, dy);
          if (dist > turret.range) continue;
          const ang = Math.atan2(dy, dx);
          if (normalizeAngleDiff(turret.baseAngle, ang) > Math.PI / 2) continue;
          if (!this.hasLOS(turret.x, turret.y, p.state.x, p.state.y)) continue;
          if (dist < bestDist) {
            bestDist = dist;
            bestTarget = { x: p.state.x, y: p.state.y };
          }
        }
      }

      if (bestTarget) {
        turret.aimAngle = Math.atan2(bestTarget.y - turret.y, bestTarget.x - turret.x);
        if (now - turret.lastShotAt >= 170) {
          turret.lastShotAt = now;
          turret.muzzleFlashUntil = now + 55;
          const mx = turret.x + Math.cos(turret.aimAngle) * 20;
          const my = turret.y + Math.sin(turret.aimAngle) * 20;
          const bid = nextId('b');
          this.bullets.set(bid, {
            id: bid,
            ownerId: turret.ownerId,
            weaponId: 'lmg',
            x: mx,
            y: my,
            prevX: mx,
            prevY: my,
            vx: Math.cos(turret.aimAngle) * 1180,
            vy: Math.sin(turret.aimAngle) * 1180,
            color: '#F2B857',
            damage: 34,
            remainingRange: turret.range + 40,
            piercingLeft: 1,
            knockback: 28,
            hitZombieIds: new Set(),
          });
          this.pushEvent({
            type: 'shot',
            playerId: turret.ownerId,
            weaponId: 'lmg',
            x: mx,
            y: my,
          });
        }
      }
    }
  }

  private tick(now: number, dt: number): void {
    if (this.players.size === 0) return;

    // Pre-game 4-player Skill Draft countdown
    if (this.phase === 'SKILL_SELECT') {
      if (now >= this.skillDraftEndsAt) {
        this.startCombatFromDraft(now);
      }
      this.broadcastSnapshot(now);
      this.events = [];
      return;
    }

    // 1. Update deployed skill zones, turrets, supply drops, mud pits, and freight train
    if (this.phase !== 'GAME_OVER') {
      this.updateSkillZonesAndTurrets(now, dt);
      this.updateSupplyDrops(now);
      this.updateMudPits(dt);
      this.updateTrain(now, dt);
    }

    // 2. Update bot AI, players & check auto-fire beam targeting
    for (const player of this.players.values()) {
      if (player.isBot && this.phase !== 'GAME_OVER') {
        this.updateBotAI(player, now, dt);
      }

      if (!player.state.alive) {
        player.state.targetLocked = false;
        continue;
      }

      const baseSpeed = player.isBot ? Math.round(PLAYER_SPEED * 0.84) : PLAYER_SPEED;
      let moveSpeed =
        now < player.state.speedBoostUntil
          ? Math.round(baseSpeed * (player.isBot ? 1.32 : 1.48))
          : baseSpeed;
      player.state.angle = player.input.angle;

      // Mud / Quicksand pits: heavily slow survivors and trap them if they stay inside too long
      let deepestMudRatio = 0;
      if (this.phase !== 'GAME_OVER') {
        for (const pit of this.mudPits.values()) {
          const dPit = Math.hypot(player.state.x - pit.x, player.state.y - pit.y);
          if (dPit < pit.radius - 4) {
            const radialDepth = Math.max(0, Math.min(1, 1 - dPit / Math.max(1, pit.radius)));
            if (radialDepth > deepestMudRatio) {
              deepestMudRatio = radialDepth;
            }
          }
        }
      }

      if (deepestMudRatio > 0) {
        const mudSpeedFactor = 0.48 - 0.2 * deepestMudRatio; // 48% speed near rim down to 28% near center
        moveSpeed = Math.max(55, Math.round(moveSpeed * mudSpeedFactor));
        if (now >= (player.state.mudStuckUntil ?? 0)) {
          if (now >= player.mudEscapeGraceUntil) {
            player.mudSinkTimeMs += dt * 1000;
            if (player.mudSinkTimeMs >= MUD_SINK_TIME_MS) {
              player.state.mudStuckUntil = now + MUD_STUCK_DURATION_MS;
              player.mudEscapeGraceUntil = now + MUD_STUCK_DURATION_MS + MUD_ESCAPE_GRACE_MS;
              player.mudSinkTimeMs = 0;
              this.pushEvent({
                type: 'mud_stuck',
                playerId: player.state.id,
                x: player.state.x,
                y: player.state.y,
                label: 'STUCK IN QUICKSAND!',
              });
            }
          }
        }
        player.state.inMudDepth =
          now < (player.state.mudStuckUntil ?? 0)
            ? 1
            : Math.max(0.18, Math.min(1, player.mudSinkTimeMs / MUD_SINK_TIME_MS));
      } else {
        player.mudSinkTimeMs = Math.max(0, player.mudSinkTimeMs - dt * 1600);
        player.state.inMudDepth =
          player.mudSinkTimeMs > 25 ? Math.min(1, player.mudSinkTimeMs / MUD_SINK_TIME_MS) : 0;
      }

      player.state.speed = moveSpeed;

      // Leafless gnarled dead trees grab and hold players still for ~2.4s if they walk too close
      if (now >= player.state.snaredUntil) {
        if (player.state.snaredByX !== undefined) {
          player.state.snaredByX = undefined;
          player.state.snaredByY = undefined;
        }
        if (this.phase !== 'GAME_OVER' && now >= player.treeSnareCooldownUntil) {
          for (const prop of this.mapData.props) {
            if (prop.kind !== 'dead_tree') continue;
            const dTree = Math.hypot(player.state.x - prop.x, player.state.y - prop.y);
            if (dTree <= prop.r + 8) {
              player.state.snaredUntil = now + 2400;
              player.state.snaredByX = prop.x;
              player.state.snaredByY = prop.y;
              player.treeSnareCooldownUntil = now + 2400 + 4600;
              this.pushEvent({
                type: 'tree_snare',
                playerId: player.state.id,
                x: player.state.x,
                y: player.state.y,
                label: 'SNARED BY BRANCHES!',
              });
              break;
            }
          }
        }
      }

      const isSnared = now < player.state.snaredUntil;
      const isMudStuck = now < (player.state.mudStuckUntil ?? 0);
      const moveX = isSnared || isMudStuck ? 0 : player.input.dx * player.state.speed * dt;
      const moveY = isSnared || isMudStuck ? 0 : player.input.dy * player.state.speed * dt;

      if (Math.abs(moveX) > 0.01 || Math.abs(moveY) > 0.01) {
        const strideRate = deepestMudRatio > 0 ? 5.5 : now < player.state.speedBoostUntil ? 16 : 11;
        player.state.walkPhase = (player.state.walkPhase + dt * strideRate) % (Math.PI * 2);
        const resolved = this.resolvePos(
          player.state.x + moveX,
          player.state.y + moveY,
          PLAYER_RADIUS
        );
        player.state.x = resolved.x;
        player.state.y = resolved.y;
      }

      player.state.targetLocked =
        this.phase !== 'GAME_OVER' ? this.hasZombieInAimBeam(player) : false;

      this.updateAutoReload(player, now);
      if (this.phase !== 'GAME_OVER') {
        this.tryAutoFireWeapon(player, now);
      }
    }

    // 3. Pickups & scarce map loot
    if (this.phase !== 'GAME_OVER') {
      this.handlePickups(now);
      this.maintainMapLoot(now);
    }

    // 4. Faster Wave progression (or relentless Level 100 swarm in Ranked PvP)
    if (this.phase === 'PLAYING') {
      if (this.mode === 'ranked') {
        if (this.zombiesToSpawn.length < 30) {
          this.zombiesToSpawn.push(...this.buildRankedSwarmBatch(60));
        }
        const maxRankedZombies = 48;
        if (this.zombiesToSpawn.length > 0 && this.zombies.size < maxRankedZombies && now >= this.nextSpawnAt) {
          const nextKind = this.zombiesToSpawn.shift()!;
          this.spawnZombie(nextKind, now);
          this.nextSpawnAt = now + 220;
        }
      } else {
        const maxActiveZombies = Math.min(52, 20 + this.round * 2 + this.players.size * 3);
        const spawnInterval = Math.max(240, 880 - this.round * 32);
        if (this.zombiesToSpawn.length > 0 && this.zombies.size < maxActiveZombies && now >= this.nextSpawnAt) {
          const nextKind = this.zombiesToSpawn.shift()!;
          this.spawnZombie(nextKind, now);
          this.nextSpawnAt = now + spawnInterval;
        }

        if (this.zombiesToSpawn.length === 0 && this.zombies.size === 0) {
          this.phase = 'WAVE_INTERMISSION';
          this.intermissionEndsAt = now + 3000;
          this.lastZombieTargetId = null;
          this.pushEvent({
            type: 'wave_clear',
            round: this.round,
            label: `WAVE ${this.round} CLEARED`,
          });

          // Record leaderboard progress only — NO free auto-revive on wave clear!
          for (const p of this.players.values()) {
            if (!p.isBot) {
              this.leaderboard.recordProgress(p.state.name, p.state.kills, this.round);
            }
          }
        }
      }
    } else if (this.phase === 'WAVE_INTERMISSION') {
      if (now >= this.intermissionEndsAt) {
        this.prepareWave(this.round + 1);
      }
    }

    // 5. Bullets & hit detection (with Ray Gun horde splash detonation + Ranked PvP player hits)
    for (const [bulletId, bullet] of this.bullets.entries()) {
      bullet.prevX = bullet.x;
      bullet.prevY = bullet.y;
      const stepX = bullet.vx * dt;
      const stepY = bullet.vy * dt;
      bullet.x += stepX;
      bullet.y += stepY;
      bullet.remainingRange -= Math.hypot(stepX, stepY);

      if (bullet.remainingRange <= 0 || pointHitsBulletObstacle(bullet.x, bullet.y, this.mapData.obstacles)) {
        if (bullet.splashRadius) {
          this.detonateRayBlast(bullet.x, bullet.y, bullet.splashRadius, bullet.damage, bullet.ownerId, now);
        }
        this.bullets.delete(bulletId);
        continue;
      }

      let removeBullet = false;

      // Check explosive barrel hits (shooting any barrel detonates it!)
      for (const barrel of Array.from(this.barrels.values())) {
        const bDist = pointToSegmentDistance(
          barrel.x,
          barrel.y,
          bullet.prevX,
          bullet.prevY,
          bullet.x,
          bullet.y
        );
        if (bDist <= barrel.radius + 5) {
          this.detonateBarrel(barrel, bullet.ownerId, now);
          removeBullet = true;
          break;
        }
      }
      if (removeBullet) {
        this.bullets.delete(bulletId);
        continue;
      }

      // Ranked PvP: bullets can hit and eliminate OTHER players!
      if (this.mode === 'ranked') {
        for (const targetPlayer of this.players.values()) {
          if (!targetPlayer.state.alive || targetPlayer.state.id === bullet.ownerId) continue;
          if (bullet.hitZombieIds.has(targetPlayer.state.id)) continue;
          const pDist = pointToSegmentDistance(
            targetPlayer.state.x,
            targetPlayer.state.y,
            bullet.prevX,
            bullet.prevY,
            bullet.x,
            bullet.y
          );
          if (pDist <= PLAYER_RADIUS + 4) {
            if (bullet.splashRadius) {
              this.detonateRayBlast(bullet.x, bullet.y, bullet.splashRadius, bullet.damage, bullet.ownerId, now);
              removeBullet = true;
              break;
            }
            bullet.hitZombieIds.add(targetPlayer.state.id);
            const pvpDamage = Math.max(7, Math.round(bullet.damage * 0.42));
            this.applyDamageToPlayer(targetPlayer, pvpDamage, bullet.ownerId);
            bullet.piercingLeft -= 1;
            if (bullet.piercingLeft <= 0) {
              removeBullet = true;
              break;
            }
          }
        }
        if (removeBullet) {
          this.bullets.delete(bulletId);
          continue;
        }
      }

      for (const [zombieId, zombie] of this.zombies.entries()) {
        if (bullet.hitZombieIds.has(zombieId)) continue;
        const dist = pointToSegmentDistance(
          zombie.x,
          zombie.y,
          bullet.prevX,
          bullet.prevY,
          bullet.x,
          bullet.y
        );
        if (dist <= zombie.radius + 4) {
          if (bullet.splashRadius) {
            this.detonateRayBlast(bullet.x, bullet.y, bullet.splashRadius, bullet.damage, bullet.ownerId, now);
            removeBullet = true;
            break;
          }

          bullet.hitZombieIds.add(zombieId);
          zombie.hp -= bullet.damage;
          zombie.hitFlashUntil = now + 85;

          const kbScale = zombie.kind === 'boss' ? 0.08 : zombie.kind === 'brute' ? 0.35 : 1;
          const bMag = Math.hypot(bullet.vx, bullet.vy) || 1;
          const kbPos = this.resolvePos(
            zombie.x + (bullet.vx / bMag) * bullet.knockback * kbScale * 0.28,
            zombie.y + (bullet.vy / bMag) * bullet.knockback * kbScale * 0.28,
            zombie.radius
          );
          zombie.x = kbPos.x;
          zombie.y = kbPos.y;

          this.pushEvent({
            type: 'hit',
            x: zombie.x,
            y: zombie.y,
            label: `${bullet.damage}`,
          });

          if (zombie.hp <= 0) {
            this.handleZombieDeath(zombie, bullet.ownerId, now);
          }

          bullet.piercingLeft -= 1;
          if (bullet.piercingLeft <= 0) {
            removeBullet = true;
            break;
          }
        }
      }

      if (removeBullet) {
        this.bullets.delete(bulletId);
      }
    }

    // 6. Update zombies (Last zombie alive always rushes a random living player!)
    const alivePlayers = Array.from(this.players.values()).filter((p) => p.state.alive);
    const zombieList = Array.from(this.zombies.values());
    const isLastZombieAlive = this.zombiesToSpawn.length === 0 && zombieList.length === 1;

    if (isLastZombieAlive && alivePlayers.length > 0) {
      const currentLocked = alivePlayers.find((p) => p.state.id === this.lastZombieTargetId);
      if (!currentLocked) {
        const picked = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
        this.lastZombieTargetId = picked.state.id;
      }
    } else {
      this.lastZombieTargetId = null;
    }

    for (const zombie of zombieList) {
      if (alivePlayers.length === 0) continue;

      let target = alivePlayers[0];
      if (isLastZombieAlive && this.lastZombieTargetId) {
        zombie.rushing = true;
        target = alivePlayers.find((p) => p.state.id === this.lastZombieTargetId) ?? alivePlayers[0];
      } else {
        zombie.rushing = false;
        let bestDist = Infinity;
        for (const p of alivePlayers) {
          const d = Math.hypot(p.state.x - zombie.x, p.state.y - zombie.y);
          if (d < bestDist) {
            bestDist = d;
            target = p;
          }
        }
      }

      const toX = target.state.x - zombie.x;
      const toY = target.state.y - zombie.y;
      const dist = Math.hypot(toX, toY) || 1;
      zombie.angle = Math.atan2(toY, toX);

      if (zombie.kind === 'boss') {
        if (zombie.slamTelegraphUntil && now >= zombie.slamTelegraphUntil && !zombie.slamExecuted) {
          zombie.slamExecuted = true;
          const slamRadius = 155;
          this.pushEvent({
            type: 'boss_slam',
            x: zombie.x,
            y: zombie.y,
            radius: slamRadius,
          });
          for (const p of alivePlayers) {
            const pd = Math.hypot(p.state.x - zombie.x, p.state.y - zombie.y);
            if (pd <= slamRadius) {
              this.applyDamageToPlayer(p, 38);
            }
          }
          zombie.slamTelegraphUntil = undefined;
          zombie.nextSlamAt = now + 5400;
        } else if (!zombie.slamTelegraphUntil && dist < 210 && now >= zombie.nextSlamAt) {
          zombie.slamTelegraphUntil = now + 1150;
          zombie.slamExecuted = false;
          zombie.slamTargetX = zombie.x;
          zombie.slamTargetY = zombie.y;
        }
      }

      const moveScale = zombie.slamTelegraphUntil && now < zombie.slamTelegraphUntil ? 0.25 : 1;
      let effectiveSpeed = zombie.rushing ? Math.max(195, zombie.speed * 1.48) : zombie.speed;
      for (const pit of this.mudPits.values()) {
        if (Math.hypot(zombie.x - pit.x, zombie.y - pit.y) < pit.radius) {
          effectiveSpeed *= 0.76;
          break;
        }
      }
      let dirX = toX / dist;
      let dirY = toY / dist;

      for (const other of zombieList) {
        if (other.id === zombie.id) continue;
        const ox = zombie.x - other.x;
        const oy = zombie.y - other.y;
        const minSep = zombie.radius + other.radius + 2;
        const odSq = ox * ox + oy * oy;
        if (odSq > 0.001 && odSq < minSep * minSep) {
          const od = Math.sqrt(odSq);
          const push = ((minSep - od) / minSep) * 1.1;
          dirX += (ox / od) * push;
          dirY += (oy / od) * push;
        }
      }

      const dMag = Math.hypot(dirX, dirY) || 1;
      const stepX = (dirX / dMag) * effectiveSpeed * moveScale * dt;
      const stepY = (dirY / dMag) * effectiveSpeed * moveScale * dt;

      const resolved = this.resolvePos(zombie.x + stepX, zombie.y + stepY, zombie.radius);
      if (
        Math.hypot(resolved.x - zombie.x, resolved.y - zombie.y) < effectiveSpeed * dt * 0.25 &&
        dist > zombie.radius + PLAYER_RADIUS + 8
      ) {
        const perpX = -toY / dist;
        const perpY = toX / dist;
        const alt = this.resolvePos(
          zombie.x + perpX * effectiveSpeed * dt,
          zombie.y + perpY * effectiveSpeed * dt,
          zombie.radius
        );
        zombie.x = alt.x;
        zombie.y = alt.y;
      } else {
        zombie.x = resolved.x;
        zombie.y = resolved.y;
      }

      zombie.walkPhase = (zombie.walkPhase + dt * (zombie.kind === 'runner' || zombie.rushing ? 15 : 8)) % (Math.PI * 2);

      const meleeDist = Math.hypot(target.state.x - zombie.x, target.state.y - zombie.y);
      const attackCooldown = zombie.kind === 'runner' ? 680 : zombie.kind === 'boss' ? 1050 : 900;
      if (meleeDist <= zombie.radius + PLAYER_RADIUS + 6 && now - zombie.lastAttackAt >= attackCooldown) {
        zombie.lastAttackAt = now;
        this.applyDamageToPlayer(target, zombie.attackDamage);
      }

      // If a zombie hits/collides with an explosive barrel, it explodes!
      if (this.zombies.has(zombie.id)) {
        for (const barrel of Array.from(this.barrels.values())) {
          const bd = Math.hypot(zombie.x - barrel.x, zombie.y - barrel.y);
          if (bd <= zombie.radius + barrel.radius + 6) {
            this.detonateBarrel(barrel, 'barrel', now);
            break;
          }
        }
      }
    }

    // 7. End-of-match check (Ranked PvP: last survivor standing; Co-op: squad wipe check)
    if (this.phase !== 'GAME_OVER' && this.players.size > 0) {
      if (this.mode === 'ranked') {
        const remainingAlive = Array.from(this.players.values()).filter((p) => p.state.alive);
        if (remainingAlive.length <= 1) {
          this.finalizeRankedMatch(now);
        }
      } else {
        const humans = Array.from(this.players.values()).filter((p) => !p.isBot);
        const allHumansGaveUp = humans.length > 0 && humans.every((p) => !p.state.alive && p.gaveUp);
        const anyAlive = Array.from(this.players.values()).some((p) => p.state.alive);
        if (allHumansGaveUp) {
          this.reviveWindowEndsAt = 0;
          this.phase = 'GAME_OVER';
          this.pushEvent({ type: 'game_over', round: this.round });
        } else if (anyAlive) {
          this.reviveWindowEndsAt = 0;
        } else {
          const canAnyRevive = Array.from(this.players.values()).some(
            (p) => !p.state.alive && p.state.revives > 0 && !p.gaveUp
          );
          if (canAnyRevive) {
            if (this.reviveWindowEndsAt === 0) {
              this.reviveWindowEndsAt = now + 10000;
            } else if (now >= this.reviveWindowEndsAt) {
              this.reviveWindowEndsAt = 0;
              this.phase = 'GAME_OVER';
              this.pushEvent({ type: 'game_over', round: this.round });
            }
          } else {
            this.reviveWindowEndsAt = 0;
            this.phase = 'GAME_OVER';
            this.pushEvent({ type: 'game_over', round: this.round });
          }
        }
      }
    }

    // 8. Broadcast snapshot and clear flushed events
    this.broadcastSnapshot(now);
    this.events = [];
  }

  private broadcastSnapshot(now: number): void {
    const message: ServerMessage = {
      type: 'state',
      snapshot: this.buildSnapshot(now),
      events: this.events,
    };
    const encoded = JSON.stringify(message);
    for (const player of this.players.values()) {
      if (player.socket && player.socket.readyState === 1) {
        player.socket.send(encoded);
      }
    }
  }

  private handleZombieDeath(zombie: ServerZombie, killerId: string, now: number): void {
    if (!this.zombies.has(zombie.id)) return;
    this.zombies.delete(zombie.id);

    const killer = this.players.get(killerId);
    const points =
      zombie.kind === 'boss'
        ? 1500
        : zombie.kind === 'brute'
        ? 220
        : zombie.kind === 'runner'
        ? 120
        : 80;

    if (killer) {
      killer.state.kills += 1;
      killer.state.score += points;
      if (!killer.isBot) {
        this.leaderboard.addKill(killer.state.name, killer.state.kills, this.round);
      }
    }

    if (zombie.kind === 'boss') {
      this.bossesDefeated += 1;
      this.pushEvent({
        type: 'boss_death',
        playerId: killerId,
        x: zombie.x,
        y: zombie.y,
        label: `${zombie.bossName ?? 'BOSS'} DEFEATED!`,
      });
      // Every 10 rounds, trigger a Boss Supply Drop right after defeating the boss!
      if (this.round % 10 === 0 && this.supplyDropSpawnedForRound !== this.round) {
        this.supplyDropSpawnedForRound = this.round;
        this.spawnSupplyDrop(zombie.x, zombie.y, now);
      }
    } else {
      this.pushEvent({
        type: 'zombie_death',
        playerId: killerId,
        x: zombie.x,
        y: zombie.y,
        radius: zombie.radius,
      });
      if (Math.random() * 100 < this.dropRates.zombieDropChancePct) {
        this.spawnRandomPickupAt(zombie.x, zombie.y, now);
      }
    }
  }

  private buildSnapshot(now: number): GameSnapshot {
    return {
      roomCode: this.code,
      mode: this.mode,
      mapVersion: this.mapVersion,
      mapName: this.mapData.name,
      serverTime: now,
      phase: this.phase,
      skillDraftEndsAt: this.skillDraftEndsAt,
      round: this.round,
      isBossRound: this.mode !== 'ranked' && this.round % 10 === 0,
      zombiesRemaining: this.zombies.size + this.zombiesToSpawn.length,
      intermissionEndsAt: this.intermissionEndsAt,
      reviveWindowEndsAt: this.reviveWindowEndsAt,
      bossesDefeated: this.bossesDefeated,
      dropRates: { ...this.dropRates },
      train: this.train ? { ...this.train } : null,
      barrels: Array.from(this.barrels.values()),
      mudPits: Array.from(this.mudPits.values()).map((pit) => ({
        ...pit,
        radius: Math.round(pit.radius * 10) / 10,
      })),
      players: Array.from(this.players.values()).map((p) => ({
        ...p.state,
        hp: Math.round(p.state.hp),
      })),
      zombies: Array.from(this.zombies.values()).map((z) => ({
        id: z.id,
        kind: z.kind,
        x: z.x,
        y: z.y,
        angle: z.angle,
        radius: z.radius,
        hp: z.hp,
        maxHp: z.maxHp,
        speed: z.speed,
        hitFlashUntil: z.hitFlashUntil,
        walkPhase: z.walkPhase,
        slamTelegraphUntil: z.slamTelegraphUntil,
        slamTargetX: z.slamTargetX,
        slamTargetY: z.slamTargetY,
        bossName: z.bossName,
        rushing: z.rushing,
      })),
      bullets: Array.from(this.bullets.values()).map((b) => ({
        id: b.id,
        ownerId: b.ownerId,
        weaponId: b.weaponId,
        x: b.x,
        y: b.y,
        prevX: b.prevX,
        prevY: b.prevY,
        vx: b.vx,
        vy: b.vy,
        color: b.color,
      })),
      pickups: Array.from(this.pickups.values()),
      supplyDrops: Array.from(this.supplyDrops.values()),
      skillZones: Array.from(this.skillZones.values()),
      turrets: Array.from(this.turrets.values()).map((t) => ({
        id: t.id,
        ownerId: t.ownerId,
        x: t.x,
        y: t.y,
        baseAngle: t.baseAngle,
        aimAngle: t.aimAngle,
        range: t.range,
        expiresAt: t.expiresAt,
        muzzleFlashUntil: t.muzzleFlashUntil,
      })),
      rankedPlacements: this.rankedPlacements,
    };
  }

  private sendTo(socket: WebSocket, msg: ServerMessage): void {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(msg));
    }
  }
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private socketToMembership = new Map<WebSocket, { room: GameRoom; playerId: string }>();
  public readonly leaderboard = new LeaderboardStore();

  public listRooms(): RoomSummary[] {
    return Array.from(this.rooms.values())
      .filter((r) => r.humanCount > 0)
      .map((r) => r.getSummary())
      .sort((a, b) => b.players - a.players);
  }

  public handleConnection(socket: WebSocket): void {
    socket.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'list_rooms') {
        this.send(socket, { type: 'room_list', rooms: this.listRooms() });
        return;
      }

      if (msg.type === 'join') {
        this.leaveCurrentRoom(socket);
        const mode: GameMode =
          msg.mode === 'singleplayer' || msg.mode === 'ranked' || msg.mode === 'multiplayer'
            ? msg.mode
            : 'multiplayer';
        const room = this.resolveRoom({
          requestedCode: msg.roomCode,
          createNew: msg.createNew,
          customMap: msg.customMap,
          mode,
          fillBots: msg.fillBots,
        });
        if (!room) {
          this.send(socket, { type: 'error', message: 'Room not found or full.' });
          return;
        }
        if (room.humanCount >= MAX_PLAYERS_PER_ROOM) {
          this.send(socket, {
            type: 'error',
            message: `Squad ${room.code} is full (${MAX_PLAYERS_PER_ROOM}/${MAX_PLAYERS_PER_ROOM}).`,
          });
          return;
        }
        const playerId = room.addPlayer(socket, msg.name, msg.color, {
          weaponColor: msg.weaponColor,
          bulletColor: msg.bulletColor,
          flashlightColor: msg.flashlightColor,
          revives: msg.revives,
          skips: msg.skips,
          rankedPoints: msg.rankedPoints,
        });
        this.socketToMembership.set(socket, { room, playerId });
        return;
      }

      if (msg.type === 'leave') {
        this.leaveCurrentRoom(socket);
        this.send(socket, { type: 'room_list', rooms: this.listRooms() });
        return;
      }

      const membership = this.socketToMembership.get(socket);
      if (membership) {
        membership.room.handlePlayerMessage(membership.playerId, msg);
      }
    });

    socket.on('close', () => {
      this.leaveCurrentRoom(socket);
    });
  }

  private resolveRoom(opts: {
    requestedCode?: string;
    createNew?: boolean;
    customMap?: CustomMapData;
    mode: GameMode;
    fillBots?: boolean;
  }): GameRoom | null {
    const cleanCode = opts.requestedCode?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

    if (cleanCode) {
      const existing = this.rooms.get(cleanCode);
      if (existing) return existing;
      const created = new GameRoom(cleanCode, this.leaderboard, {
        mode: opts.mode,
        fillBots: opts.fillBots,
        initialMap: opts.customMap,
      });
      this.rooms.set(cleanCode, created);
      return created;
    }

    // Single player ALWAYS creates a fresh private solo room (with optional bot fill)
    if (opts.mode !== 'singleplayer' && !opts.createNew && !opts.customMap) {
      for (const room of this.rooms.values()) {
        if (room.mode !== opts.mode) continue;
        if (opts.mode === 'ranked') {
          if (room.humanCount < RANKED_PLAYER_COUNT && room.phase === 'SKILL_SELECT') {
            return room;
          }
        } else if (room.humanCount < MAX_PLAYERS_PER_ROOM && room.phase !== 'GAME_OVER') {
          return room;
        }
      }
    }

    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }
    const created = new GameRoom(code, this.leaderboard, {
      mode: opts.mode,
      fillBots: opts.fillBots,
      initialMap: opts.customMap,
    });
    this.rooms.set(code, created);
    return created;
  }

  private leaveCurrentRoom(socket: WebSocket): void {
    const membership = this.socketToMembership.get(socket);
    if (!membership) return;
    membership.room.removePlayer(membership.playerId);
    this.socketToMembership.delete(socket);
    if (membership.room.humanCount === 0) {
      membership.room.destroy();
      this.rooms.delete(membership.room.code);
    }
  }

  private send(socket: WebSocket, msg: ServerMessage): void {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(msg));
    }
  }
}

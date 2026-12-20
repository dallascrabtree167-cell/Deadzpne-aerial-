import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  FastForward,
  Heart,
  HeartPulse,
  LogOut,
  RotateCcw,
  Shield,
  Skull,
  Swords,
  Syringe,
  Terminal,
  Trophy,
  Wrench,
} from 'lucide-react';
import { GameSnapshot, RARITY_META, WEAPONS } from '../shared/gameTypes';
import { CustomMapData } from '../shared/mapData';
import { renderMinimap } from '../game/renderer';
import { BannerNotice } from '../game/useGameSocket';
import { RankBadge } from './RankBadge';

interface GameHudProps {
  snapshot: GameSnapshot;
  localPlayerId: string;
  scrap: number;
  activeMap: CustomMapData;
  banner: BannerNotice | null;
  showMinimap: boolean;
  isDevUnlocked: boolean;
  onOpenDev: () => void;
  onSwitchWeapon: (slot: number) => void;
  onUseRevive: () => void;
  onUseSkip: () => void;
  onGiveUp: () => void;
  onRestart: () => void;
  onLeave: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  snapshot,
  localPlayerId,
  scrap,
  activeMap,
  banner,
  showMinimap,
  isDevUnlocked,
  onOpenDev,
  onSwitchWeapon,
  onUseRevive,
  onUseSkip,
  onGiveUp,
  onRestart,
  onLeave,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  const isRanked = snapshot.mode === 'ranked';
  const localPlayer = snapshot.players.find((p) => p.id === localPlayerId);
  const activeWeapon = localPlayer?.weapons[localPlayer.activeSlot];
  const aliveCount = snapshot.players.filter((p) => p.alive).length;
  const anyTeammateAlive = !isRanked && snapshot.players.some((p) => p.id !== localPlayerId && p.alive);

  const activeBosses = snapshot.zombies.filter((z) => z.kind === 'boss');
  const primaryBoss = activeBosses[0];

  const now = performance.now();
  const isSupplyBanner = Boolean(banner?.text.toUpperCase().includes('SUPPLY'));
  const showBanner = Boolean(
    banner && now < banner.expiresAt && (banner.tone === 'boss' || isSupplyBanner)
  );

  useEffect(() => {
    if (!showMinimap) return;
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderMinimap(ctx, canvas.width, canvas.height, snapshot, localPlayerId, activeMap);
  }, [snapshot, localPlayerId, showMinimap, activeMap]);

  const handleCopyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const intermissionSecs =
    snapshot.phase === 'WAVE_INTERMISSION'
      ? Math.max(1, Math.ceil((snapshot.intermissionEndsAt - snapshot.serverTime) / 1000))
      : 0;

  return (
    <div className="safe-area-pad pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* SINGLE CLEAN COMPACT TOP ROW */}
      <div className="flex min-w-0 items-start justify-between gap-1.5 sm:gap-2">
        {/* TOP-LEFT: Compact HP, Armor, Adrenaline & Live Scrap */}
        {localPlayer && (
          <div className="pointer-events-auto flex w-32 shrink-0 flex-col gap-0.5 rounded border border-[#4D3E2E]/85 bg-[#18130E]/82 px-2 py-1 backdrop-blur-[2px] sm:w-36">
            <div className="flex items-center gap-1.5">
              <Heart className="h-2.5 w-2.5 shrink-0 text-[#C95443]" />
              <div className="h-1.5 flex-1 overflow-hidden rounded-[2px] bg-[#0F0C09]">
                <div
                  className={`h-full transition-[width] duration-150 ${
                    localPlayer.hp <= 30 ? 'bg-[#C9442D]' : 'bg-[#7E9652]'
                  }`}
                  style={{ width: `${(localPlayer.hp / localPlayer.maxHp) * 100}%` }}
                />
              </div>
              <span className="font-mono-tabular w-6 text-right text-[10px] font-bold text-[#F2E8D5]">
                {localPlayer.hp}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Shield
                className="h-2.5 w-2.5 shrink-0"
                style={{
                  color:
                    localPlayer.maxArmor >= 150
                      ? '#D47AE6'
                      : localPlayer.maxArmor >= 125
                      ? '#6AA4CC'
                      : '#8FA9B8',
                }}
              />
              <div className="h-1 flex-1 overflow-hidden rounded-[2px] bg-[#0F0C09]">
                <div
                  className="h-full transition-[width] duration-150"
                  style={{
                    width: `${Math.min(100, (localPlayer.armor / localPlayer.maxArmor) * 100)}%`,
                    backgroundColor:
                      localPlayer.maxArmor >= 150
                        ? '#C06ED4'
                        : localPlayer.maxArmor >= 125
                        ? '#6AA4CC'
                        : '#7A94A3',
                  }}
                />
              </div>
              <span className="font-mono-tabular w-6 text-right text-[9px] font-semibold text-[#A5BCC9]">
                {localPlayer.armor}
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-[#362C22]/90 pt-0.5 text-[9px]">
              <span className="inline-flex items-center gap-1 font-display font-bold tracking-wider text-[#63D7F0] uppercase">
                <Syringe className="h-2.5 w-2.5 shrink-0" />
                <span
                  className={`font-mono-tabular ${
                    (localPlayer.adrenaline ?? 0) > 0 ? 'text-[#A8F1FF]' : 'text-[#6E5F4E]'
                  }`}
                >
                  {localPlayer.adrenaline ?? 0}
                </span>
              </span>
              <span
                className="inline-flex items-center gap-1 font-mono-tabular font-bold text-[#E6BA6E]"
                title="Scrap currency (+5 per kill)"
              >
                <Coins className="h-2.5 w-2.5 shrink-0 text-[#D4A154]" />
                {scrap}
              </span>
            </div>
          </div>
        )}

        {/* TOP-CENTER: Compact Wave Strip / Ranked PvP Counter */}
        <div className="flex flex-col items-center gap-1">
          {isRanked ? (
            <div className="pointer-events-auto flex items-center gap-2 rounded border border-[#A8402F] bg-[#26120F]/90 px-3 py-0.5 text-[11px] shadow-md backdrop-blur-[2px]">
              <Swords className="h-3 w-3 text-[#FF8C78]" />
              <span className="font-display text-xs font-bold tracking-wider text-[#FFE6DC] uppercase">
                Ranked PvP
              </span>
              <span className="text-[#7A3A2E]">·</span>
              <span className="font-mono-tabular text-[11px] font-bold text-[#F5CE85]">
                {aliveCount}/{snapshot.players.length} ALIVE
              </span>
              <span className="text-[#7A3A2E]">·</span>
              <span className="font-display text-[10px] font-bold tracking-wider text-[#FF9B85] uppercase">
                LV.100 SWARM
              </span>
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center gap-2 rounded border border-[#524334]/90 bg-[#18130E]/85 px-2.5 py-0.5 text-[11px] shadow-md backdrop-blur-[2px]">
              <span className="font-display text-xs font-bold tracking-wider text-[#F2E8D5] uppercase">
                Wave {snapshot.round}
              </span>
              <span className="text-[#5E4E3D]">·</span>
              <span className="font-mono-tabular text-[11px] font-semibold text-[#D4C4AB]">
                {snapshot.phase === 'WAVE_INTERMISSION'
                  ? `Next in ${intermissionSecs}s`
                  : `${snapshot.zombiesRemaining} left`}
              </span>
              {snapshot.mode === 'multiplayer' && (
                <>
                  <span className="hidden text-[#5E4E3D] sm:inline">·</span>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="hidden items-center gap-1 font-mono-tabular text-[10px] text-[#A8977E] transition-colors hover:text-[#F2C97D] sm:inline-flex"
                    title="Copy invite link"
                  >
                    {snapshot.roomCode}
                    {copied ? (
                      <Check className="h-2.5 w-2.5 text-[#9BB068]" />
                    ) : (
                      <Copy className="h-2.5 w-2.5" />
                    )}
                  </button>
                </>
              )}
              {localPlayer &&
                localPlayer.alive &&
                (localPlayer.skips ?? 0) > 0 &&
                snapshot.phase === 'PLAYING' && (
                  <>
                    <span className="text-[#5E4E3D]">·</span>
                    <button
                      type="button"
                      onClick={onUseSkip}
                      className="inline-flex items-center gap-1 rounded border border-[#5EA8CC] bg-[#1A3340] px-1.5 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#C7EEFF] uppercase transition-colors hover:bg-[#234556]"
                      title="Use 1 Wave Skip to instantly clear this wave"
                    >
                      <FastForward className="h-2.5 w-2.5" />
                      Skip ({localPlayer.skips})
                    </button>
                  </>
                )}
            </div>
          )}

          {/* Slim Boss Health Bar (only when Boss is on map) */}
          {primaryBoss && (
            <div className="w-52 rounded border border-[#8A3528] bg-[#1F1410]/90 px-2 py-0.5 shadow-lg">
              <div className="mb-0.5 flex items-center justify-between text-[10px]">
                <span className="font-display inline-flex items-center gap-1 font-bold tracking-wider text-[#E68A73] uppercase">
                  <Skull className="h-2.5 w-2.5" />
                  {primaryBoss.bossName ?? 'BOSS'}
                </span>
                <span className="font-mono-tabular font-bold text-[#F0D5C8]">
                  {Math.max(0, Math.ceil(primaryBoss.hp))}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-[2px] bg-[#120B08]">
                <div
                  className="h-full bg-[#B83A27] transition-[width] duration-100"
                  style={{
                    width: `${Math.max(0, Math.min(100, (primaryBoss.hp / primaryBoss.maxHp) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          {showBanner && banner && (
            <div
              className={`rounded border px-2.5 py-0.5 font-display text-xs font-bold tracking-wider uppercase ${
                isSupplyBanner
                  ? 'border-[#D4A154] bg-[#292014]/92 text-[#F7DC9E]'
                  : 'border-[#8C3728] bg-[#2B1410]/92 text-[#F2D5C8]'
              }`}
            >
              {banner.text}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Compact Weapon Switch Slots + Condition + Exit */}
        <div className="pointer-events-auto flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            {localPlayer && (
              <div className="flex items-center gap-1 rounded border border-[#4D3E2E]/85 bg-[#18130E]/84 p-0.5 backdrop-blur-[2px]">
                {[0, 1].map((slot) => {
                  const w = localPlayer.weapons[slot];
                  const isActive = localPlayer.activeSlot === slot;
                  const rarityMeta = w ? RARITY_META[w.rarity ?? WEAPONS[w.weaponId].rarity] : null;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={!w}
                      onClick={() => onSwitchWeapon(slot)}
                      className={`flex min-w-[82px] flex-col rounded-[3px] border px-2 py-0.5 text-left transition-colors ${
                        isActive
                          ? 'bg-[#30251A] text-[#FAF0DD]'
                          : w
                          ? 'border-[#45382B] bg-[#211B14] text-[#B8A78E] hover:text-[#F2E8D5]'
                          : 'border-[#2E251C] bg-[#14100C] text-[#5C4E3F]'
                      }`}
                      style={
                        isActive && rarityMeta
                          ? { borderColor: rarityMeta.color }
                          : w && rarityMeta && (w.rarity === 'wonder' || w.rarity === 'mythic')
                          ? { borderColor: `${rarityMeta.color}66` }
                          : undefined
                      }
                    >
                      {w && rarityMeta && (
                        <span
                          className="font-display text-[8px] leading-none font-bold tracking-wider uppercase"
                          style={{ color: rarityMeta.color }}
                        >
                          {rarityMeta.label}
                        </span>
                      )}
                      <span
                        className="truncate font-display text-[11px] leading-tight font-bold tracking-wide uppercase"
                        style={
                          w && rarityMeta && w.rarity !== 'common'
                            ? { color: rarityMeta.color }
                            : undefined
                        }
                      >
                        {w ? WEAPONS[w.weaponId].shortName : 'EMPTY'}
                      </span>
                      {w && (
                        <div className="flex items-center justify-between gap-1.5 text-[9px]">
                          <span className="font-mono-tabular font-bold text-[#E6B86A]">
                            {w.mag}/{w.reserve}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-mono-tabular font-semibold ${
                              w.broken
                                ? 'text-[#D65745]'
                                : w.durability <= 28
                                ? 'text-[#D4A154]'
                                : 'text-[#A3B167]'
                            }`}
                          >
                            <Wrench className="h-2 w-2" />
                            {w.broken ? 'BRK' : `${Math.round(w.durability)}%`}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {isDevUnlocked && (
              <button
                type="button"
                onClick={onOpenDev}
                className="rounded border border-[#477A52] bg-[#132417]/90 p-1.5 font-mono-tabular text-[10px] font-bold text-[#7EF09A] transition-colors hover:border-[#5EE881]"
                title="Open Developer Panel"
              >
                <Terminal className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onLeave}
              className="rounded border border-[#4D3E2E] bg-[#18130E]/85 p-1.5 text-[#C2B39B] transition-colors hover:border-[#8C3728] hover:text-[#F2C3B8]"
              title="Exit to Lobby"
              aria-label="Exit to Lobby"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeWeapon?.broken && (
            <div className="rounded border border-[#8A3528] bg-[#2B1410]/92 px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#F2B8AD] uppercase">
              Gun Broken · Find Repair Kit
            </div>
          )}

          {showMinimap && (
            <div className="overflow-hidden rounded border border-[#524334] bg-[#18130E]/90 p-0.5 shadow-lg">
              <canvas
                ref={minimapRef}
                width={120}
                height={94}
                className="rounded-[2px]"
              />
            </div>
          )}
        </div>
      </div>

      {/* DOWNED / ELIMINATED SPECTATOR OVERLAY */}
      {localPlayer && !localPlayer.alive && snapshot.phase !== 'GAME_OVER' && (
        <div className="pointer-events-auto mx-auto mb-3 flex max-w-md flex-col items-center gap-2 rounded-md border-2 border-[#7D3224] bg-[#1D1310]/94 px-4 py-3 text-center shadow-2xl">
          {isRanked ? (
            <>
              <div className="font-display text-base font-bold tracking-wider text-[#FFB5A7] uppercase">
                Eliminated · {aliveCount} Survivors Left
              </div>
              <p className="text-[11px] leading-snug text-[#B8A78E]">
                No revives in Ranked PvP. Stay to see final placements and your RP payout, or return to the lobby.
              </p>
              <button
                type="button"
                onClick={onLeave}
                className="inline-flex items-center gap-1.5 rounded border border-[#8A3528] bg-[#2E1612] px-4 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2C3B8] uppercase transition-colors hover:bg-[#3F1E18]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Return to Lobby
              </button>
            </>
          ) : (
            <>
              <div className="font-display text-base font-bold tracking-wider text-[#F2D5C8] uppercase">
                {localPlayer.revives > 0
                  ? snapshot.reviveWindowEndsAt > snapshot.serverTime
                    ? `Downed · ${Math.max(1, Math.ceil((snapshot.reviveWindowEndsAt - snapshot.serverTime) / 1000))}s to Revive`
                    : 'Downed · Field Revive Available'
                  : anyTeammateAlive
                  ? 'Downed · Needs Teammate Adrenaline Needle'
                  : 'Downed · No Revives Remaining'}
              </div>
              <p className="text-[11px] leading-snug text-[#B8A78E]">
                {anyTeammateAlive
                  ? 'No auto-revive next wave. Wait for a teammate with an Adrenaline Needle, use a Store Revive, or return to the lobby.'
                  : 'Use a Store Revive to get back up immediately, or return to the lobby to end your run.'}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {localPlayer.revives > 0 && (
                  <button
                    type="button"
                    onClick={onUseRevive}
                    className="inline-flex items-center gap-1.5 rounded border border-[#D4A154] bg-[#465E2B] px-4 py-1.5 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase shadow-lg transition-colors hover:bg-[#557334]"
                  >
                    <HeartPulse className="h-3.5 w-3.5 text-[#D9F0B8]" />
                    Use Revive ({localPlayer.revives})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onGiveUp();
                    onLeave();
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-[#8A3528] bg-[#2E1612] px-4 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2C3B8] uppercase transition-colors hover:bg-[#3F1E18]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Return to Lobby
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* GAME OVER / RANKED RESULTS MODAL */}
      {snapshot.phase === 'GAME_OVER' && (
        <div className="safe-area-modal pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0F0B08]/82 backdrop-blur-sm">
          <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-lg border-2 border-[#5C4936] bg-[#1C1712] p-4 shadow-2xl sm:p-5">
            {isRanked && snapshot.rankedPlacements ? (
              <>
                <div className="flex items-center gap-2 font-display text-xs font-semibold tracking-widest text-[#FF8C78] uppercase">
                  <Trophy className="h-3.5 w-3.5 text-[#FACC15]" />
                  Ranked PvP Results · Level 100 Swarm
                </div>
                <h2 className="font-display mt-0.5 text-3xl font-bold tracking-wide text-[#F2E8D5] uppercase">
                  {snapshot.rankedPlacements[0]?.playerId === localPlayerId
                    ? 'Victory · Last Survivor!'
                    : `${snapshot.rankedPlacements[0]?.name ?? 'Survivor'} Wins`}
                </h2>

                <div className="mt-4 divide-y divide-[#33291F] rounded border border-[#3B3025] bg-[#14100C]">
                  {snapshot.rankedPlacements.map((entry) => {
                    const isMe = entry.playerId === localPlayerId;
                    const placeColor =
                      entry.place === 1
                        ? 'text-[#FACC15]'
                        : entry.place === 2
                        ? 'text-[#E5E7EB]'
                        : entry.place === 3
                        ? 'text-[#E09165]'
                        : 'text-[#8C7B6B]';
                    return (
                      <div
                        key={entry.playerId}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                          isMe ? 'bg-[#291E15]' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`font-mono-tabular w-5 font-bold ${placeColor}`}>
                            #{entry.place}
                          </span>
                          <RankBadge
                            points={entry.totalRankedPoints}
                            leaderboardRank={entry.leaderboardRank}
                            compact
                          />
                          <span className={`truncate font-semibold ${isMe ? 'text-[#F5CE85]' : 'text-[#F2E8D5]'}`}>
                            {entry.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5 font-mono-tabular">
                          <span className="text-[11px] text-[#A8977E]">
                            {entry.playerKills} PvP · {entry.kills} Z
                          </span>
                          <span
                            className={`font-bold ${
                              entry.pointsAwarded < 0
                                ? 'text-[#F87171]'
                                : entry.pointsAwarded > 0
                                ? placeColor
                                : 'text-[#8C7B6B]'
                            }`}
                          >
                            {entry.pointsAwarded > 0
                              ? `+${entry.pointsAwarded}`
                              : `${entry.pointsAwarded}`}{' '}
                            Trophies
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p className="font-display text-xs font-semibold tracking-widest text-[#C95443] uppercase">
                  Compound Overrun
                </p>
                <h2 className="font-display mt-0.5 text-3xl font-bold tracking-wide text-[#F2E8D5] uppercase">
                  Survived to Wave {snapshot.round}
                </h2>

                <div className="mt-4 divide-y divide-[#33291F] rounded border border-[#3B3025] bg-[#14100C]">
                  {[...snapshot.players]
                    .sort((a, b) => b.kills - a.kills)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <RankBadge
                            points={p.rankedPoints}
                            leaderboardRank={p.rankedLeaderboardRank}
                            compact
                          />
                          <span className="font-semibold text-[#F2E8D5]">{p.name}</span>
                        </div>
                        <span className="font-mono-tabular text-[#D4A154]">
                          {p.kills} kills
                        </span>
                      </div>
                    ))}
                </div>
              </>
            )}

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onRestart}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded border border-[#D4A154] bg-[#A84928] px-4 py-2.5 font-display text-sm font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#BC532E] whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={onLeave}
                className="rounded border border-[#524334] bg-[#29221A] px-4 py-2.5 font-display text-sm font-semibold tracking-wider text-[#E6DCC8] uppercase transition-colors hover:bg-[#362C21] whitespace-nowrap"
              >
                Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Flame,
  Heart,
  Lock,
  LogOut,
  Swords,
  Users,
  Zap,
} from 'lucide-react';
import { GameSnapshot, SKILL_ORDER, SKILLS, SkillId } from '../shared/gameTypes';
import { RankBadge } from './RankBadge';

interface SkillDraftScreenProps {
  snapshot: GameSnapshot;
  localPlayerId: string;
  onSelectSkill: (skillId: SkillId) => void;
  onReady: () => void;
  onLeave: () => void;
}

function getSkillIcon(id: SkillId) {
  switch (id) {
    case 'turret':
      return Crosshair;
    case 'heal_circle':
      return Heart;
    case 'speed_circle':
      return Zap;
    case 'damage_circle':
      return Flame;
  }
}

export const SkillDraftScreen: React.FC<SkillDraftScreenProps> = ({
  snapshot,
  localPlayerId,
  onSelectSkill,
  onReady,
  onLeave,
}) => {
  const [copied, setCopied] = useState(false);

  const isRanked = snapshot.mode === 'ranked';
  const localPlayer = snapshot.players.find((p) => p.id === localPlayerId);
  const secondsLeft = Math.max(
    0,
    Math.ceil((snapshot.skillDraftEndsAt - snapshot.serverTime) / 1000)
  );

  const handleCopyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="safe-area-modal fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto bg-[#14100C]/96 text-[#E6DCC8]">
      {/* Top Draft Header */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 border-b border-[#3D3125] pb-2.5">
        <div className="flex items-center gap-3">
          <div>
            <p
              className={`font-display text-[11px] font-semibold tracking-[0.2em] uppercase ${
                isRanked ? 'text-[#FF8C78]' : 'text-[#D4A154]'
              }`}
            >
              {isRanked
                ? 'Ranked PvP · 4-Player Solo · Level 100 Zombie Swarm'
                : snapshot.mode === 'singleplayer'
                ? 'Single Player · Pick Your Survival Skill'
                : 'Global Co-Op · First-Come, First-Served · 1 Skill Per Survivor'}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-wide text-[#F5ECD9] uppercase sm:text-3xl">
              {isRanked ? 'Solo PvP Skill Loadout' : 'Squad Skill Draft'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {!isRanked && snapshot.mode === 'multiplayer' && (
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1.5 rounded border border-[#594836] bg-[#1F1912] px-3 py-1.5 font-mono-tabular text-xs font-semibold text-[#E6DCC8] transition-colors hover:border-[#D4A154]"
              title="Copy Squad Invite Link"
            >
              <span className="text-[#A8977E]">ROOM</span>
              <span className="font-bold text-[#F2C97D]">{snapshot.roomCode}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#7EC864]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#A8977E]" />
              )}
            </button>
          )}

          <div className="rounded border border-[#594836] bg-[#1D1711] px-3 py-1.5 font-mono-tabular text-xs font-bold text-[#F5ECD9]">
            AUTO-DEPLOY {secondsLeft}s
          </div>

          <button
            type="button"
            onClick={onLeave}
            className="rounded border border-[#4D3E2E] bg-[#1B1510] p-2 text-[#B8A78E] transition-colors hover:border-[#8C3728] hover:text-[#F2C3B8]"
            title="Leave Lobby"
            aria-label="Leave Lobby"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 4 Skills Grid */}
      <div className="mx-auto my-3 grid w-full max-w-5xl flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5">
        {SKILL_ORDER.map((skillId) => {
          const cfg = SKILLS[skillId];
          const Icon = getSkillIcon(skillId);
          const isMine = localPlayer?.skillId === skillId;
          const owner = isRanked
            ? undefined
            : snapshot.players.find((p) => p.skillId === skillId);
          const isTakenByOther = Boolean(!isRanked && owner && owner.id !== localPlayerId);

          return (
            <button
              key={skillId}
              type="button"
              disabled={isTakenByOther}
              onClick={() => onSelectSkill(skillId)}
              className={`relative flex flex-col justify-between rounded-lg border-2 p-3 text-left transition-all sm:p-4 ${
                isMine
                  ? 'border-[#D4A154] bg-[#292017] shadow-[0_0_24px_rgba(212,161,84,0.18)]'
                  : isTakenByOther
                  ? 'cursor-not-allowed border-[#2E261E] bg-[#15110D]/80 opacity-55'
                  : 'border-[#4A3B2C] bg-[#1B1611] hover:border-[#9E8058] hover:bg-[#231C15]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded border sm:h-10 sm:w-10"
                    style={{
                      borderColor: `${cfg.color}77`,
                      backgroundColor: `${cfg.color}1F`,
                      color: cfg.color,
                    }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded border border-[#45382B] bg-[#120E0A] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#D4C4AB]">
                    {Math.round(cfg.cooldownMs / 1000)}s CD
                  </span>
                </div>

                <h2 className="font-display mt-2.5 text-base font-bold tracking-wide text-[#F5ECD9] uppercase sm:text-lg">
                  {cfg.name}
                </h2>
                <p className="mt-1 text-[11px] leading-snug text-[#B8A78E] sm:text-xs">
                  {cfg.description}
                </p>
              </div>

              <div className="mt-3 border-t border-[#362C22] pt-2">
                {isMine ? (
                  <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-[#F2C97D] uppercase">
                    <Check className="h-3.5 w-3.5" />
                    Selected by You
                  </span>
                ) : isTakenByOther ? (
                  <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-[#A88F7A] uppercase">
                    <Lock className="h-3.5 w-3.5" />
                    Claimed · {owner?.name}
                  </span>
                ) : (
                  <span
                    className="font-display text-xs font-bold tracking-wider uppercase"
                    style={{ color: cfg.color }}
                  >
                    {isRanked ? 'Click to Equip' : 'Click to Claim'}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Roster + Deploy Button */}
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 border-t border-[#3D3125] pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 pr-1 font-display text-xs font-semibold tracking-wider text-[#A8977E] uppercase">
            {isRanked ? (
              <Swords className="h-4 w-4 text-[#FF8C78]" />
            ) : (
              <Users className="h-4 w-4 text-[#D4A154]" />
            )}
            {isRanked
              ? `Combatants (${snapshot.players.length}/4)`
              : `Squad (${snapshot.players.length}/4)`}
          </div>
          {[0, 1, 2, 3].map((slotIdx) => {
            const p = snapshot.players[slotIdx];
            if (!p) {
              if (snapshot.mode === 'singleplayer') return null;
              return (
                <div
                  key={slotIdx}
                  className="rounded border border-dashed border-[#3B3025] bg-[#120E0B] px-2.5 py-1 text-[11px] text-[#8A7863]"
                >
                  {isRanked ? 'Rival Auto-Fill' : 'Open Global Slot'}
                </div>
              );
            }
            const sk = p.skillId ? SKILLS[p.skillId] : null;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs ${
                  p.skillReady
                    ? 'border-[#6D8C46] bg-[#1E2616]'
                    : 'border-[#4A3B2C] bg-[#1B1611]'
                }`}
              >
                <RankBadge
                  points={p.rankedPoints}
                  leaderboardRank={p.rankedLeaderboardRank}
                  compact
                />
                <span className="font-semibold text-[#F5ECD9]">{p.name}</span>
                <span
                  className="font-display text-[10px] font-bold tracking-wider uppercase"
                  style={{ color: sk ? sk.color : '#8F7E68' }}
                >
                  {sk ? sk.shortName : 'Picking...'}
                </span>
                {p.skillReady && <Check className="h-3.5 w-3.5 text-[#7EC864]" />}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!localPlayer?.skillId || localPlayer?.skillReady}
          onClick={onReady}
          className="rounded border-2 border-[#D4A154] bg-[#A84928] px-7 py-2.5 font-display text-base font-bold tracking-wider text-[#FAF0DD] uppercase shadow-xl transition-colors hover:bg-[#BC532E] disabled:opacity-50"
        >
          {localPlayer?.skillReady
            ? isRanked
              ? 'Ready · Matching Combatants...'
              : 'Ready · Waiting on Squad...'
            : localPlayer?.skillId
            ? isRanked
              ? 'Lock In & Drop Into PvP'
              : 'Lock In & Deploy'
            : 'Pick a Skill First'}
        </button>
      </div>
    </div>
  );
};

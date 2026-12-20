import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Crosshair,
  Gamepad2,
  Globe,
  Hand,
  Loader2,
  Map as MapIcon,
  Move,
  Music,
  Play,
  RotateCcw,
  Settings,
  ShoppingBag,
  Skull,
  Sliders,
  Swords,
  Terminal,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_CONTROLS_LEFT,
  DEFAULT_CONTROLS_RIGHT,
  DICTATOR_MIN_POINTS,
  GameMode,
  GameSettings,
  LeaderboardEntry,
  RANK_FAMILY_PAYOUTS,
  getRankInfo,
} from '../shared/gameTypes';
import { soundEngine } from '../game/sound';
import { StoreBundlePack, StoreColorItem, StoreProfile } from '../shared/storeCatalog';
import { ControlsEditorModal } from './ControlsEditorModal';
import { PWAInstallButton } from './PWAInstallButton';
import { RankBadge } from './RankBadge';
import { StoreModal } from './StoreModal';

const HERO_IMAGE_PATH = '/src/assets/images/rustic_apocalypse_aerial_1797791919773.jpg';

export interface PlayLaunchOptions {
  mode: GameMode;
  fillBots?: boolean;
  roomCode?: string;
}

interface TitleScreenProps {
  connected: boolean;
  gamertag: string | null;
  rankedPoints: number;
  settings: GameSettings;
  storeProfile: StoreProfile;
  errorMsg: string | null;
  onClaimGamertag: (tag: string) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onBuyColorItem: (item: StoreColorItem) => void;
  onEquipColorItem: (item: StoreColorItem) => void;
  onBuyBundlePack: (pack: StoreBundlePack) => void;
  onBuyRevivePack: (quantity: number) => void;
  onBuySkipPack: (quantity: number) => void;
  onPlay: (opts: PlayLaunchOptions) => void;
  activeMapName: string;
  onOpenMapMaker: () => void;
  isDevUnlocked: boolean;
  onOpenDev: () => void;
}

type SettingsTab = 'profile' | 'audio' | 'controls' | 'game';

export const TitleScreen: React.FC<TitleScreenProps> = ({
  connected,
  gamertag,
  rankedPoints,
  settings,
  storeProfile,
  errorMsg,
  onClaimGamertag,
  onUpdateSettings,
  onBuyColorItem,
  onEquipColorItem,
  onBuyBundlePack,
  onBuyRevivePack,
  onBuySkipPack,
  onPlay,
  activeMapName,
  onOpenMapMaker,
  isDevUnlocked,
  onOpenDev,
}) => {
  const titleTapRef = useRef({ count: 0, lastAt: 0 });
  const handleTitleTap = () => {
    const now = Date.now();
    if (now - titleTapRef.current.lastAt > 2000) {
      titleTapRef.current.count = 1;
    } else {
      titleTapRef.current.count += 1;
    }
    titleTapRef.current.lastAt = now;
    if (titleTapRef.current.count >= 5) {
      titleTapRef.current.count = 0;
      onOpenDev();
    }
  };

  const [modal, setModal] = useState<'none' | 'play' | 'store' | 'leaderboards' | 'settings'>('none');
  const [controlsEditorOpen, setControlsEditorOpen] = useState(false);
  const [showRankLadder, setShowRankLadder] = useState(false);
  const [singlePlayerFillBots, setSinglePlayerFillBots] = useState(true);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [searchingMode, setSearchingMode] = useState<'multiplayer' | 'ranked' | null>(null);
  const searchTimerRef = useRef<number | null>(null);

  const [settingsTab, setSettingsTab] = useState<SettingsTab>('profile');
  const [lbTab, setLbTab] = useState<'kills' | 'rounds' | 'rank'>('kills');
  const [byKills, setByKills] = useState<LeaderboardEntry[]>([]);
  const [byRounds, setByRounds] = useState<LeaderboardEntry[]>([]);
  const [byRank, setByRank] = useState<LeaderboardEntry[]>([]);
  const [loadingLb, setLoadingLb] = useState(false);

  const [draftTag, setDraftTag] = useState('');
  const [renameDraft, setRenameDraft] = useState(gamertag ?? '');
  const [renameSaved, setRenameSaved] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (modal === 'settings') {
      setRenameDraft(gamertag ?? '');
      setRenameSaved(false);
    }
    if (modal !== 'play') {
      setSearchingMode(null);
      if (searchTimerRef.current) {
        window.clearTimeout(searchTimerRef.current);
        searchTimerRef.current = null;
      }
    }
  }, [modal, gamertag]);

  // Pull optional invite room code from URL query string
  const inviteRoom = new URLSearchParams(window.location.search)
    .get('room')
    ?.toUpperCase()
    .slice(0, 6);

  // Fetch leaderboard records on load and when viewing Play, Leaderboards, or Settings
  useEffect(() => {
    if (!gamertag) return;
    if (modal !== 'none' && modal !== 'play' && modal !== 'leaderboards' && modal !== 'settings') {
      return;
    }
    let active = true;
    setLoadingLb(true);
    fetch('/api/leaderboard')
      .then((res) => res.json())
      .then(
        (data: {
          byKills?: LeaderboardEntry[];
          byRounds?: LeaderboardEntry[];
          byRank?: LeaderboardEntry[];
        }) => {
          if (!active) return;
          setByKills(data.byKills ?? []);
          setByRounds(data.byRounds ?? []);
          setByRank(data.byRank ?? []);
        }
      )
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingLb(false);
      });
    return () => {
      active = false;
    };
  }, [modal, gamertag]);

  const handleSubmitTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftTag.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
    if (cleaned.length < 3) return;
    onClaimGamertag(cleaned);
  };

  const handleSaveRename = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = renameDraft.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
    if (cleaned.length < 3) return;
    onClaimGamertag(cleaned);
    setRenameDraft(cleaned);
    setRenameSaved(true);
    setTimeout(() => setRenameSaved(false), 1800);
  };

  const handleLaunchGlobalSearch = (mode: 'multiplayer' | 'ranked', roomCode?: string) => {
    if (!connected || searchingMode) return;
    if (roomCode) {
      setModal('none');
      onPlay({ mode, fillBots: mode === 'ranked', roomCode });
      return;
    }
    setSearchingMode(mode);
    searchTimerRef.current = window.setTimeout(() => {
      searchTimerRef.current = null;
      setSearchingMode(null);
      setModal('none');
      onPlay({ mode, fillBots: mode === 'ranked' });
    }, 620);
  };

  const activeLeaderboard =
    lbTab === 'kills' ? byKills : lbTab === 'rounds' ? byRounds : byRank;
  const personalRecord = gamertag
    ? byRank.find((e) => e.gamertag.toLowerCase() === gamertag.toLowerCase()) ??
      byKills.find((e) => e.gamertag.toLowerCase() === gamertag.toLowerCase()) ??
      byRounds.find((e) => e.gamertag.toLowerCase() === gamertag.toLowerCase()) ??
      null
    : null;

  const effectiveRankedPoints =
    personalRecord !== null ? personalRecord.rankedPoints ?? 0 : rankedPoints;
  const effectiveLeaderboardRank = personalRecord?.leaderboardRank;
  const rankInfo = getRankInfo(effectiveRankedPoints, effectiveLeaderboardRank);
  const rankProgressPct = Math.round(rankInfo.progress * 100);

  const cleanedRename = renameDraft.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  const canSaveRename = cleanedRename.length >= 3 && cleanedRename !== gamertag;

  return (
    <div className="safe-area-pad relative flex h-full w-full items-center justify-center overflow-x-hidden overflow-y-auto bg-[#14100C] text-[#E6DCC8]">
      {/* Full-bleed rustic apocalypse crossroads painting */}
      <div className="pointer-events-none fixed inset-0">
        {!imgError ? (
          <img
            src={HERO_IMAGE_PATH}
            alt="Wasteland crossroads compound from above"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover opacity-55"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#2B2218] via-[#1B1610] to-[#120E0B]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#14100C]/92 via-[#14100C]/65 to-[#14100C]/45" />
      </div>

      {/* Discreet Developer Panel button (visible ONLY after dev passcode is unlocked) */}
      {isDevUnlocked && (
        <button
          type="button"
          onClick={onOpenDev}
          style={{
            top: 'max(0.75rem, env(safe-area-inset-top, 0px))',
            left: 'max(1rem, env(safe-area-inset-left, 0px))',
          }}
          className="fixed z-20 inline-flex items-center gap-1.5 rounded border border-[#477A52] bg-[#132417]/90 px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-[#7EF09A] transition-colors hover:border-[#5EE881]"
        >
          <Terminal className="h-3.5 w-3.5" />
          DEV
        </button>
      )}

      {/* Survivor Gamertag Badge with Visible Rank Star (Top-Right) */}
      {gamertag && (
        <div
          style={{
            top: 'max(0.75rem, env(safe-area-inset-top, 0px))',
            right: 'max(1rem, env(safe-area-inset-right, 0px))',
          }}
          className="fixed z-20 flex flex-col items-end text-right"
        >
          <div className="text-[10px] font-semibold tracking-widest text-[#A8977E] uppercase">
            Survivor · {rankInfo.tierName}
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <RankBadge
              points={effectiveRankedPoints}
              leaderboardRank={effectiveLeaderboardRank}
            />
            <span className="font-display text-base font-bold tracking-wide text-[#F2E8D5] sm:text-lg">
              {gamertag}
            </span>
          </div>
        </div>
      )}

      {/* FIRST-TIME GAMERTAG SETUP */}
      {!gamertag ? (
        <form
          onSubmit={handleSubmitTag}
          className="relative z-20 my-auto w-full max-w-sm rounded-lg border-2 border-[#594836] bg-[#1A1510]/95 p-5 shadow-2xl sm:p-6"
        >
          <p className="font-display text-xs font-semibold tracking-[0.2em] text-[#C8964A] uppercase">
            Survivor Profile
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-wide text-[#F2E8D5] uppercase sm:text-3xl">
            Create Name
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#B5A48B]">
            Your display name for multiplayer matches and leaderboards. You can change it anytime in Settings.
          </p>

          <input
            type="text"
            value={draftTag}
            onChange={(e) => setDraftTag(e.target.value)}
            maxLength={16}
            placeholder="e.g. DustyRanger99"
            autoFocus
            className="mt-3.5 w-full rounded border border-[#5C4B38] bg-[#110D0A] px-3.5 py-2.5 text-sm font-semibold text-[#F2E8D5] outline-none focus:border-[#D4A154]"
          />

          <button
            type="submit"
            disabled={draftTag.trim().replace(/[^a-zA-Z0-9_-]/g, '').length < 3}
            className="mt-3.5 w-full rounded border border-[#D4A154] bg-[#A84928] py-2.5 font-display text-base font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#BC532E] disabled:opacity-45"
          >
            Continue
          </button>
        </form>
      ) : (
        /* CLEAN MAIN LOBBY HUD: PLAY · STORE · LEADERBOARDS · SETTINGS (Compact on short landscape screens) */
        <div className="relative z-10 my-auto flex w-full max-w-4xl flex-col items-start justify-center px-5 py-3 sm:px-10 [@media(max-height:480px)]:py-2">
          <h1
            onClick={handleTitleTap}
            className="font-display select-none text-4xl font-bold tracking-tight text-[#F5ECD9] drop-shadow-lg sm:text-6xl lg:text-7xl [@media(max-height:480px)]:text-4xl"
          >
            DEAD ZONE SURVIVAL
          </h1>

          {errorMsg && (
            <div className="mt-2 rounded border border-[#8A3528] bg-[#361611]/90 px-3.5 py-1.5 text-xs text-[#F2C3B8]">
              {errorMsg}
            </div>
          )}

          <div className="mt-5 flex w-64 flex-col gap-2.5 [@media(max-height:480px)]:mt-3 [@media(max-height:480px)]:grid [@media(max-height:480px)]:w-full [@media(max-height:480px)]:max-w-lg [@media(max-height:480px)]:grid-cols-2 [@media(max-height:480px)]:gap-2">
            <button
              type="button"
              disabled={!connected}
              onClick={() => {
                if (inviteRoom) {
                  onPlay({ mode: 'multiplayer', fillBots: false, roomCode: inviteRoom });
                } else {
                  setModal('play');
                }
              }}
              className="inline-flex items-center justify-center gap-2.5 rounded border-2 border-[#D4A154] bg-[#A84928] px-6 py-3 font-display text-xl font-bold tracking-wider text-[#FAF0DD] uppercase shadow-xl transition-colors hover:bg-[#BC532E] disabled:opacity-50 [@media(max-height:480px)]:col-span-2 [@media(max-height:480px)]:py-2.5 [@media(max-height:480px)]:text-lg"
            >
              <Play className="h-5 w-5 fill-current" />
              {connected ? (inviteRoom ? `Join Squad (${inviteRoom})` : 'Play') : 'Connecting...'}
            </button>

            <button
              type="button"
              onClick={() => setModal('store')}
              className="inline-flex items-center justify-center gap-2.5 rounded border border-[#594836] bg-[#1C1611]/90 px-6 py-2.5 font-display text-lg font-semibold tracking-wider text-[#E6DCC8] uppercase transition-colors hover:border-[#D4A154] hover:bg-[#292119] [@media(max-height:480px)]:py-2 [@media(max-height:480px)]:text-base"
            >
              <ShoppingBag className="h-4 w-4 text-[#D4A154]" />
              Store
            </button>

            <button
              type="button"
              onClick={() => setModal('leaderboards')}
              className="inline-flex items-center justify-center gap-2.5 rounded border border-[#594836] bg-[#1C1611]/90 px-6 py-2.5 font-display text-lg font-semibold tracking-wider text-[#E6DCC8] uppercase transition-colors hover:border-[#8F785D] hover:bg-[#292119] [@media(max-height:480px)]:py-2 [@media(max-height:480px)]:text-base"
            >
              <Trophy className="h-4 w-4 text-[#D4A154]" />
              Leaderboards
            </button>

            <button
              type="button"
              onClick={() => setModal('settings')}
              className="inline-flex items-center justify-center gap-2.5 rounded border border-[#594836] bg-[#1C1611]/90 px-6 py-2.5 font-display text-lg font-semibold tracking-wider text-[#E6DCC8] uppercase transition-colors hover:border-[#8F785D] hover:bg-[#292119] [@media(max-height:480px)]:py-2 [@media(max-height:480px)]:text-base"
            >
              <Settings className="h-4 w-4 text-[#B5A48B]" />
              Settings
            </button>

            <div className="[@media(max-height:480px)]:flex [@media(max-height:480px)]:items-stretch [&>button]:w-full">
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}

      {/* PLAY MODE SELECTION HUD (Multiplayer Global · Single Player + Bot Fill · Ranked PvP) */}
      {modal === 'play' && (
        <div className="safe-area-modal fixed inset-0 z-30 flex items-center justify-center bg-[#0D0A07]/86 backdrop-blur-sm">
          <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border-2 border-[#594836] bg-[#1B1611] shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-[#3D3125] bg-[#16120D] px-5 py-3">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl font-bold tracking-wider text-[#F2E8D5] uppercase">
                  Select Play Mode
                </h2>
                <RankBadge
                  points={effectiveRankedPoints}
                  leaderboardRank={effectiveLeaderboardRank}
                  showTierName
                />
              </div>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded p-1 text-[#A8977E] hover:text-[#F2E8D5]"
                aria-label="Close Play Menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto p-4 md:grid-cols-3">
              {/* 1. MULTIPLAYER GLOBAL SEARCH */}
              <div className="flex flex-col justify-between rounded-lg border-2 border-[#4F5D3A] bg-[#15130F] p-4 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded border border-[#6E8A4A] bg-[#212A17] text-[#A8D66E]">
                      <Globe className="h-5 w-5" />
                    </div>
                    <span className="rounded border border-[#4D6136] bg-[#1C2414] px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#B6DC84] uppercase">
                      Global Co-Op
                    </span>
                  </div>
                  <h3 className="font-display mt-3 text-xl font-bold tracking-wide text-[#F5ECD9] uppercase">
                    Multiplayer
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#B5A48B]">
                    Search globally and squad up with other real players online to survive endless zombie waves together.
                  </p>

                  {/* Optional friend room code */}
                  <div className="mt-3.5 flex gap-1.5">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) =>
                        setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                      }
                      placeholder="Room code (optional)"
                      className="min-w-0 flex-1 rounded border border-[#45392C] bg-[#100D0A] px-2.5 py-1.5 font-mono-tabular text-xs font-semibold text-[#F2E8D5] placeholder:text-[#786A59] outline-none focus:border-[#A8D66E]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!connected || Boolean(searchingMode)}
                  onClick={() =>
                    handleLaunchGlobalSearch(
                      'multiplayer',
                      joinCodeInput.trim().length >= 4 ? joinCodeInput.trim() : undefined
                    )
                  }
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded border-2 border-[#7FA352] bg-[#364A21] px-4 py-2.5 font-display text-sm font-bold tracking-wider text-[#F4FCE8] uppercase transition-colors hover:bg-[#425B28] disabled:opacity-55"
                >
                  {searchingMode === 'multiplayer' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Searching Global Players...
                    </>
                  ) : (
                    <>
                      <Users className="h-4 w-4" />
                      {joinCodeInput.trim().length >= 4
                        ? `Join Room ${joinCodeInput.trim()}`
                        : 'Search Global Lobby'}
                    </>
                  )}
                </button>
              </div>

              {/* 2. SINGLE PLAYER WITH BOT-FILL TOGGLE */}
              <div className="flex flex-col justify-between rounded-lg border-2 border-[#5C4B38] bg-[#15130F] p-4 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded border border-[#8A6D48] bg-[#261E15] text-[#E6BA6E]">
                      <User className="h-5 w-5" />
                    </div>
                    <span className="rounded border border-[#594836] bg-[#211A13] px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#D4A154] uppercase">
                      Private Run
                    </span>
                  </div>
                  <h3 className="font-display mt-3 text-xl font-bold tracking-wide text-[#F5ECD9] uppercase">
                    Single Player
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#B5A48B]">
                    Deploy into your own private wasteland match. Choose whether to go completely solo or fill your squad with bots.
                  </p>

                  {/* Explicit Fill Lobby With Bots Toggle */}
                  <div className="mt-3.5 flex items-center justify-between rounded border border-[#45382B] bg-[#110E0B] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-[#D4A154]" />
                      <div>
                        <div className="font-display text-xs font-bold tracking-wider text-[#F2E8D5] uppercase">
                          Fill Lobby with Bots
                        </div>
                        <div className="text-[10px] text-[#9E8D74]">
                          {singlePlayerFillBots ? 'You + 2 AI squadmates' : 'Pure solo (1 survivor)'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSinglePlayerFillBots((v) => !v)}
                      className={`rounded border px-2.5 py-1 font-display text-[11px] font-bold tracking-wider uppercase transition-colors ${
                        singlePlayerFillBots
                          ? 'border-[#D4A154] bg-[#362819] text-[#FAF0DD]'
                          : 'border-[#4A3D2F] bg-[#1A1510] text-[#9E8D74]'
                      }`}
                    >
                      {singlePlayerFillBots ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!connected || Boolean(searchingMode)}
                  onClick={() => {
                    setModal('none');
                    onPlay({ mode: 'singleplayer', fillBots: singlePlayerFillBots });
                  }}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded border-2 border-[#D4A154] bg-[#A84928] px-4 py-2.5 font-display text-sm font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#BC532E] disabled:opacity-55"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start Single Player
                </button>
              </div>

              {/* 3. RANKED PVP (4-PLAYER SOLO · LEVEL 100 SWARM) */}
              <div className="flex flex-col justify-between rounded-lg border-2 border-[#943B2B] bg-gradient-to-b from-[#231411] to-[#15110E] p-4 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded border border-[#C74A36] bg-[#361611] text-[#FF8C78]">
                      <Swords className="h-5 w-5" />
                    </div>
                    <span className="rounded border border-[#A8402F] bg-[#361611] px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#FFB5A7] uppercase">
                      4-Player Solo · PvP
                    </span>
                  </div>
                  <h3 className="font-display mt-3 text-xl font-bold tracking-wide text-[#FFF0E6] uppercase">
                    Ranked PvP
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#D4B8AE]">
                    Every survivor is solo. Shoot rival players AND a nonstop <span className="font-bold text-[#FF9B85]">Level 100</span> zombie swarm. Last survivor standing wins.
                  </p>

                  {/* Rank Progress + Dynamic Per-Rank Trophy Stakes */}
                  <div className="mt-3 rounded border border-[#592A22] bg-[#140D0B] p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className="font-display font-bold tracking-wider uppercase"
                        style={{ color: rankInfo.starColor }}
                      >
                        {rankInfo.tierName}
                      </span>
                      <span className="font-mono-tabular font-bold text-[#E6DCC8]">
                        {rankInfo.nextThreshold !== null
                          ? `${effectiveRankedPoints} / ${rankInfo.nextThreshold} Trophies`
                          : `${effectiveRankedPoints} Trophies · Top 100`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-[#291915]">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${rankProgressPct}%`,
                          backgroundColor: rankInfo.starColor,
                        }}
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1 text-center font-mono-tabular text-[10px]">
                      {rankInfo.payouts.map((delta, i) => {
                        const placeLabel = i === 0 ? '1st' : i === 1 ? '2nd' : i === 2 ? '3rd' : '4th';
                        const colorCls =
                          delta < 0
                            ? 'bg-[#361614] text-[#F87171] font-bold'
                            : i === 0
                            ? 'bg-[#261D12] text-[#FACC15] font-bold'
                            : delta > 0
                            ? 'bg-[#1F1D1B] text-[#D6D3D1] font-bold'
                            : 'bg-[#1A1513] text-[#8A7A6B]';
                        return (
                          <div key={placeLabel} className={`rounded py-1 ${colorCls}`}>
                            {placeLabel} {delta > 0 ? `+${delta}` : delta}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-[#B59A90]">
                      <span>
                        {rankInfo.nextTierName
                          ? `Next: ${rankInfo.nextTierName}`
                          : 'Top 100 Elite · Defend Your Crown'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRankLadder(true)}
                        className="font-display font-bold tracking-wider text-[#F5CE85] uppercase underline decoration-[#F5CE85]/50 hover:text-white"
                      >
                        Rank Stakes
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!connected || Boolean(searchingMode)}
                  onClick={() => handleLaunchGlobalSearch('ranked')}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded border-2 border-[#E06A54] bg-[#9E2B1E] px-4 py-2.5 font-display text-sm font-bold tracking-wider text-[#FFF4EE] uppercase transition-colors hover:bg-[#B83324] disabled:opacity-55"
                >
                  {searchingMode === 'ranked' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Matching 4 Ranked Players...
                    </>
                  ) : (
                    <>
                      <Swords className="h-4 w-4" />
                      Enter Ranked PvP
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STORE MODAL */}
      {modal === 'store' && (
        <StoreModal
          profile={storeProfile}
          onBuyColorItem={onBuyColorItem}
          onEquipColorItem={onEquipColorItem}
          onBuyBundlePack={onBuyBundlePack}
          onBuyRevivePack={onBuyRevivePack}
          onBuySkipPack={onBuySkipPack}
          onClose={() => setModal('none')}
        />
      )}

      {/* LEADERBOARDS MODAL */}
      {modal === 'leaderboards' && (
        <div className="safe-area-modal fixed inset-0 z-30 flex items-center justify-center bg-[#0D0A07]/82 backdrop-blur-sm">
          <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-lg border-2 border-[#594836] bg-[#1B1611] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#3D3125] px-5 py-3.5">
              <h2 className="font-display text-2xl font-bold tracking-wider text-[#F2E8D5] uppercase">
                Leaderboards
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded p-1 text-[#A8977E] hover:text-[#F2E8D5]"
                aria-label="Close Leaderboards"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2 border-b border-[#3D3125] px-5 py-3">
              <button
                type="button"
                onClick={() => setLbTab('kills')}
                className={`flex-1 rounded border py-2 font-display text-xs sm:text-sm font-bold tracking-wider uppercase transition-colors ${
                  lbTab === 'kills'
                    ? 'border-[#D4A154] bg-[#302419] text-[#FAF0DD]'
                    : 'border-[#45382B] bg-[#14100C] text-[#A8977E] hover:text-[#E6DCC8]'
                }`}
              >
                Zombies Killed
              </button>
              <button
                type="button"
                onClick={() => setLbTab('rounds')}
                className={`flex-1 rounded border py-2 font-display text-xs sm:text-sm font-bold tracking-wider uppercase transition-colors ${
                  lbTab === 'rounds'
                    ? 'border-[#D4A154] bg-[#302419] text-[#FAF0DD]'
                    : 'border-[#45382B] bg-[#14100C] text-[#A8977E] hover:text-[#E6DCC8]'
                }`}
              >
                Rounds Survived
              </button>
              <button
                type="button"
                onClick={() => setLbTab('rank')}
                className={`flex-1 rounded border py-2 font-display text-xs sm:text-sm font-bold tracking-wider uppercase transition-colors ${
                  lbTab === 'rank'
                    ? 'border-[#E06A54] bg-[#361A15] text-[#FFF0E6]'
                    : 'border-[#45382B] bg-[#14100C] text-[#A8977E] hover:text-[#E6DCC8]'
                }`}
              >
                Ranked PvP
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loadingLb ? (
                <p className="py-8 text-center text-sm text-[#A8977E]">Loading records...</p>
              ) : activeLeaderboard.length === 0 ? (
                <div className="flex flex-col items-center py-8 text-center text-sm text-[#A8977E]">
                  <Skull className="mb-2 h-6 w-6 text-[#6B5A46]" />
                  No survivor records yet. Jump in and set the first record.
                </div>
              ) : (
                <div className="divide-y divide-[#33291F] rounded border border-[#3B3025] bg-[#130F0B]">
                  {activeLeaderboard.map((entry, idx) => (
                    <div
                      key={entry.gamertag}
                      className="flex items-center justify-between px-4 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-tabular w-6 text-xs font-bold text-[#A8977E]">
                          #{idx + 1}
                        </span>
                        <RankBadge
                          points={entry.rankedPoints}
                          leaderboardRank={entry.leaderboardRank ?? (lbTab === 'rank' ? idx + 1 : undefined)}
                          compact
                        />
                        <span
                          className={`font-semibold ${
                            entry.gamertag.toLowerCase() === gamertag?.toLowerCase()
                              ? 'text-[#F2C97D]'
                              : 'text-[#F2E8D5]'
                          }`}
                        >
                          {entry.gamertag}
                        </span>
                      </div>
                      <div className="font-mono-tabular text-xs font-bold text-[#D4A154]">
                        {lbTab === 'kills'
                          ? `${entry.totalKills} kills`
                          : lbTab === 'rounds'
                          ? `Wave ${entry.bestRound}`
                          : `${entry.rankedPoints ?? 0} Trophies · ${
                              getRankInfo(entry.rankedPoints, entry.leaderboardRank ?? idx + 1)
                                .tierName
                            }`}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS MODAL (Profile & Name · Sound & Audio · Game Settings — Zero Radio Picker) */}
      {modal === 'settings' && (
        <div className="safe-area-modal fixed inset-0 z-30 flex items-center justify-center bg-[#0D0A07]/84 backdrop-blur-sm">
          <div className="flex h-[92dvh] max-h-[560px] w-full max-w-2xl flex-col overflow-hidden rounded-lg border-2 border-[#594836] bg-[#1B1611] shadow-2xl">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-[#3D3125] bg-[#18130E] px-5 py-3">
              <h2 className="font-display text-2xl font-bold tracking-wider text-[#F2E8D5] uppercase">
                Settings
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded p-1 text-[#A8977E] hover:text-[#F2E8D5]"
                aria-label="Close Settings"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Split Layout: Left Navigation -> Right Controls */}
            <div className="flex min-h-0 flex-1">
              <aside className="flex w-36 sm:w-44 shrink-0 flex-col gap-1 border-r border-[#3D3125] bg-[#14100C] p-3">
                {[
                  { id: 'profile' as const, label: 'Profile', icon: <User className="h-3.5 w-3.5" /> },
                  { id: 'audio' as const, label: 'Sound & Audio', icon: <Volume2 className="h-3.5 w-3.5" /> },
                  { id: 'controls' as const, label: 'Controls', icon: <Sliders className="h-3.5 w-3.5" /> },
                  { id: 'game' as const, label: 'Game Settings', icon: <Gamepad2 className="h-3.5 w-3.5" /> },
                ].map((nav) => (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => setSettingsTab(nav.id)}
                    className={`flex items-center gap-2 rounded border px-3 py-2 text-left font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                      settingsTab === nav.id
                        ? 'border-[#D4A154] bg-[#2D2218] text-[#FAF0DD]'
                        : 'border-transparent text-[#A8977E] hover:border-[#3A2E23] hover:bg-[#1C1610] hover:text-[#E6DCC8]'
                    }`}
                  >
                    {nav.icon}
                    <span>{nav.label}</span>
                  </button>
                ))}
              </aside>

              <div className="flex-1 overflow-y-auto p-5 text-sm">
                {/* PROFILE & PERSONAL INFO TAB */}
                {settingsTab === 'profile' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="font-display text-base font-bold tracking-wider text-[#F2E8D5] uppercase">
                        Change Name
                      </h3>
                      <p className="mt-0.5 text-xs text-[#9E8D74]">
                        Update your survivor display name (3–16 letters, numbers, _ or -).
                      </p>
                      <form onSubmit={handleSaveRename} className="mt-3 flex gap-2">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => {
                            setRenameDraft(e.target.value);
                            setRenameSaved(false);
                          }}
                          maxLength={16}
                          placeholder="Survivor name"
                          className="min-w-0 flex-1 rounded border border-[#5C4B38] bg-[#120E0A] px-3 py-2 text-sm font-semibold text-[#F2E8D5] outline-none focus:border-[#D4A154]"
                        />
                        <button
                          type="submit"
                          disabled={!canSaveRename}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded border border-[#D4A154] bg-[#A84928] px-4 py-2 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#BC532E] disabled:border-[#3D3125] disabled:bg-[#1C1712] disabled:text-[#786A59]"
                        >
                          {renameSaved ? <Check className="h-3.5 w-3.5" /> : null}
                          {renameSaved ? 'Saved' : 'Save Name'}
                        </button>
                      </form>
                    </div>

                    <div className="border-t border-[#33291F] pt-4">
                      <h3 className="font-display text-base font-bold tracking-wider text-[#F2E8D5] uppercase">
                        Personal Info
                      </h3>
                      <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Display Name
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <RankBadge
                              points={effectiveRankedPoints}
                              leaderboardRank={effectiveLeaderboardRank}
                              compact
                            />
                            <span className="truncate font-display text-base font-bold text-[#F2E8D5]">
                              {gamertag}
                            </span>
                          </div>
                        </div>
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Ranked Trophies
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <RankBadge
                              points={effectiveRankedPoints}
                              leaderboardRank={effectiveLeaderboardRank}
                              showTierName
                              compact
                            />
                            <span className="font-mono-tabular text-xs font-bold text-[#E6BA6E]">
                              {effectiveRankedPoints}
                            </span>
                          </div>
                        </div>
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Scrap Balance
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-base font-bold text-[#E6BA6E]">
                            {storeProfile.scrap.toLocaleString()}
                          </div>
                        </div>
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Field Revives
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-base font-bold text-[#A9C77A]">
                            {storeProfile.revives}
                          </div>
                        </div>
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Wave Skips
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-base font-bold text-[#78C6E8]">
                            {storeProfile.skips}
                          </div>
                        </div>
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Career Kills
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-base font-bold text-[#F2E8D5]">
                            {personalRecord ? personalRecord.totalKills.toLocaleString() : '0'}
                          </div>
                        </div>
                        <div className="rounded border border-[#3B3025] bg-[#14100C] p-3">
                          <div className="text-[10px] font-semibold tracking-widest text-[#9E8D74] uppercase">
                            Best Wave
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-base font-bold text-[#D4A154]">
                            Wave {personalRecord ? personalRecord.bestRound : 1}
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-[#33291F] pt-3 text-xs text-[#9E8D74]">
                        <span>Zero personal data collected.</span>
                        <a
                          href="/privacy.html"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-display font-bold tracking-wider text-[#D4A154] uppercase underline decoration-[#D4A154]/50 hover:text-[#F5CE85]"
                        >
                          Privacy Policy
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {/* AUDIO & SOUND SETTINGS TAB */}
                {settingsTab === 'audio' && (
                  <div className="space-y-4">
                    {/* Master All-Sound Toggle */}
                    <div className="flex items-center justify-between gap-3 rounded border border-[#4D3E2E] bg-[#14100C] px-3.5 py-3">
                      <div>
                        <div className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                          All Game Sounds
                        </div>
                        <div className="text-xs text-[#9E8D74]">
                          Master toggle for every sound in Dead Zone Survival
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ muted: !settings.muted })}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-3.5 py-1.5 font-display text-xs font-bold tracking-wider uppercase ${
                          settings.muted
                            ? 'border-[#6E443B] bg-[#2E1A16] text-[#E09B8E]'
                            : 'border-[#6D7D47] bg-[#242B18] text-[#D8E6B8]'
                        }`}
                      >
                        {settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                        {settings.muted ? 'Muted' : 'On'}
                      </button>
                    </div>

                    {/* Music Settings */}
                    <div
                      className={`rounded border border-[#3B3025] bg-[#14100C] p-3.5 transition-opacity ${
                        settings.muted ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-2 font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                          <Music className="h-4 w-4 text-[#D4A154]" />
                          Music
                        </div>
                        <button
                          type="button"
                          disabled={settings.muted}
                          onClick={() => onUpdateSettings({ musicEnabled: !settings.musicEnabled })}
                          className={`rounded border px-3 py-1 font-display text-xs font-bold tracking-wider uppercase ${
                            settings.musicEnabled
                              ? 'border-[#6D7D47] bg-[#242B18] text-[#D8E6B8]'
                              : 'border-[#524334] bg-[#1B1611] text-[#9E8D74]'
                          }`}
                        >
                          {settings.musicEnabled ? 'On' : 'Off'}
                        </button>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <span className="w-14 text-[11px] text-[#A8977E]">Volume</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          disabled={settings.muted || !settings.musicEnabled}
                          value={Math.round(settings.musicVolume * 100)}
                          onChange={(e) =>
                            onUpdateSettings({ musicVolume: Number(e.target.value) / 100 })
                          }
                          className="h-1.5 flex-1 cursor-pointer accent-[#D4A154] disabled:opacity-40"
                        />
                        <span className="font-mono-tabular w-9 text-right text-xs font-bold text-[#E6BA6E]">
                          {Math.round(settings.musicVolume * 100)}%
                        </span>
                      </div>
                    </div>

                    {/* Gun Sound Settings */}
                    <div
                      className={`rounded border border-[#3B3025] bg-[#14100C] p-3.5 transition-opacity ${
                        settings.muted ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-2 font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                          <Crosshair className="h-4 w-4 text-[#D4A154]" />
                          Gun Sounds
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={settings.muted || !settings.gunSoundsEnabled}
                            onClick={() => {
                              soundEngine.unlock();
                              soundEngine.playShot('rifle', 0.9);
                            }}
                            className="rounded border border-[#594836] bg-[#211A13] px-2.5 py-1 font-display text-[11px] font-bold tracking-wider text-[#E6DCC8] uppercase hover:border-[#D4A154] disabled:opacity-40"
                          >
                            Test
                          </button>
                          <button
                            type="button"
                            disabled={settings.muted}
                            onClick={() =>
                              onUpdateSettings({ gunSoundsEnabled: !settings.gunSoundsEnabled })
                            }
                            className={`rounded border px-3 py-1 font-display text-xs font-bold tracking-wider uppercase ${
                              settings.gunSoundsEnabled
                                ? 'border-[#6D7D47] bg-[#242B18] text-[#D8E6B8]'
                                : 'border-[#524334] bg-[#1B1611] text-[#9E8D74]'
                            }`}
                          >
                            {settings.gunSoundsEnabled ? 'On' : 'Off'}
                          </button>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <span className="w-14 text-[11px] text-[#A8977E]">Volume</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          disabled={settings.muted || !settings.gunSoundsEnabled}
                          value={Math.round(settings.gunVolume * 100)}
                          onChange={(e) =>
                            onUpdateSettings({ gunVolume: Number(e.target.value) / 100 })
                          }
                          className="h-1.5 flex-1 cursor-pointer accent-[#D4A154] disabled:opacity-40"
                        />
                        <span className="font-mono-tabular w-9 text-right text-xs font-bold text-[#E6BA6E]">
                          {Math.round(settings.gunVolume * 100)}%
                        </span>
                      </div>
                    </div>

                    {/* Combat & World SFX Toggle */}
                    <div
                      className={`flex items-center justify-between gap-3 rounded border border-[#3B3025] bg-[#14100C] px-3.5 py-2.5 transition-opacity ${
                        settings.muted ? 'opacity-50' : ''
                      }`}
                    >
                      <div>
                        <div className="font-display text-xs font-bold tracking-wider text-[#F2E8D5] uppercase">
                          Combat &amp; World SFX
                        </div>
                        <div className="text-[11px] text-[#9E8D74]">
                          Zombie hits, bosses, explosions, train, skills &amp; hazards
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={settings.muted}
                        onClick={() =>
                          onUpdateSettings({ combatSfxEnabled: !settings.combatSfxEnabled })
                        }
                        className={`shrink-0 rounded border px-3 py-1 font-display text-xs font-bold tracking-wider uppercase ${
                          settings.combatSfxEnabled
                            ? 'border-[#6D7D47] bg-[#242B18] text-[#D8E6B8]'
                            : 'border-[#524334] bg-[#1B1611] text-[#9E8D74]'
                        }`}
                      >
                        {settings.combatSfxEnabled ? 'On' : 'Off'}
                      </button>
                    </div>

                    {/* UI & Event Sounds Toggle */}
                    <div
                      className={`flex items-center justify-between gap-3 rounded border border-[#3B3025] bg-[#14100C] px-3.5 py-2.5 transition-opacity ${
                        settings.muted ? 'opacity-50' : ''
                      }`}
                    >
                      <div>
                        <div className="font-display text-xs font-bold tracking-wider text-[#F2E8D5] uppercase">
                          UI &amp; Menu Sounds
                        </div>
                        <div className="text-[11px] text-[#9E8D74]">
                          Button switches, pickups, revives &amp; round cues
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={settings.muted}
                        onClick={() =>
                          onUpdateSettings({ uiSoundsEnabled: !settings.uiSoundsEnabled })
                        }
                        className={`shrink-0 rounded border px-3 py-1 font-display text-xs font-bold tracking-wider uppercase ${
                          settings.uiSoundsEnabled
                            ? 'border-[#6D7D47] bg-[#242B18] text-[#D8E6B8]'
                            : 'border-[#524334] bg-[#1B1611] text-[#9E8D74]'
                        }`}
                      >
                        {settings.uiSoundsEnabled ? 'On' : 'Off'}
                      </button>
                    </div>
                  </div>
                )}

                {/* CONTROLS CUSTOMIZATION TAB (Left/Right Handed · Resize · Drag Layout) */}
                {settingsTab === 'controls' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                        Control Handedness
                      </h3>
                      <p className="mt-0.5 text-xs text-[#9E8D74]">
                        Swap Move and Aim joysticks for Left-Handed or Right-Handed play.
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              controls: {
                                ...DEFAULT_CONTROLS_LEFT,
                                scale: settings.controls.scale,
                              },
                            })
                          }
                          className={`inline-flex items-center justify-center gap-2 rounded border py-2.5 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                            settings.controls.handedness === 'left'
                              ? 'border-[#D4A154] bg-[#302419] text-[#FAF0DD]'
                              : 'border-[#45382B] bg-[#14100C] text-[#A8977E] hover:text-[#E6DCC8]'
                          }`}
                        >
                          <Hand className="h-4 w-4 -scale-x-100" />
                          Left-Handed
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              controls: {
                                ...DEFAULT_CONTROLS_RIGHT,
                                scale: settings.controls.scale,
                              },
                            })
                          }
                          className={`inline-flex items-center justify-center gap-2 rounded border py-2.5 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                            settings.controls.handedness === 'right'
                              ? 'border-[#D4A154] bg-[#302419] text-[#FAF0DD]'
                              : 'border-[#45382B] bg-[#14100C] text-[#A8977E] hover:text-[#E6DCC8]'
                          }`}
                        >
                          <Hand className="h-4 w-4" />
                          Right-Handed
                        </button>
                      </div>
                    </div>

                    <div className="border-t border-[#33291F] pt-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                            Control Size
                          </div>
                          <div className="text-xs text-[#9E8D74]">
                            Scale joysticks and skill button larger or smaller (80%–150%)
                          </div>
                        </div>
                        <span className="font-mono-tabular text-sm font-bold text-[#E6BA6E]">
                          {Math.round(settings.controls.scale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={80}
                        max={150}
                        step={5}
                        value={Math.round(settings.controls.scale * 100)}
                        onChange={(e) =>
                          onUpdateSettings({
                            controls: {
                              ...settings.controls,
                              scale: Number(e.target.value) / 100,
                            },
                          })
                        }
                        className="mt-3 h-1.5 w-full cursor-pointer accent-[#D4A154]"
                      />
                    </div>

                    <div className="border-t border-[#33291F] pt-4">
                      <div className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                        Custom Screen Positions
                      </div>
                      <p className="mt-0.5 text-xs text-[#9E8D74]">
                        Drag Move, Aim, and Skill controls anywhere on screen to fit your thumbs.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setControlsEditorOpen(true)}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded border border-[#D4A154] bg-[#A84928] px-4 py-2.5 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#BC532E]"
                        >
                          <Move className="h-4 w-4" />
                          Edit &amp; Drag Layout
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              controls:
                                settings.controls.handedness === 'left'
                                  ? { ...DEFAULT_CONTROLS_LEFT }
                                  : { ...DEFAULT_CONTROLS_RIGHT },
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded border border-[#524334] bg-[#14100C] px-3.5 py-2.5 font-display text-xs font-bold tracking-wider text-[#C4B49B] uppercase hover:border-[#8F785D] hover:text-[#F2E8D5]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* GAME SETTINGS TAB */}
                {settingsTab === 'game' && (
                  <div className="space-y-5">
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                          Camera View
                        </span>
                        <span className="font-mono-tabular text-xs text-[#D4A154]">
                          {Math.round(settings.zoom * 100)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { label: 'Wide', val: 0.56 },
                          { label: 'Standard', val: 0.68 },
                          { label: 'Close', val: 0.84 },
                        ].map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => onUpdateSettings({ zoom: opt.val })}
                            className={`rounded border py-2 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                              Math.abs(settings.zoom - opt.val) < 0.03
                                ? 'border-[#D4A154] bg-[#302419] text-[#FAF0DD]'
                                : 'border-[#45382B] bg-[#14100C] text-[#A8977E] hover:text-[#E6DCC8]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#33291F] pt-4">
                      <div>
                        <div className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                          Corner Radar
                        </div>
                        <div className="text-xs text-[#9E8D74]">
                          Display the tactical minimap during matches
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ showMinimap: !settings.showMinimap })}
                        className={`rounded border px-3.5 py-1.5 font-display text-xs font-bold tracking-wider uppercase ${
                          settings.showMinimap
                            ? 'border-[#D4A154] bg-[#302419] text-[#FAF0DD]'
                            : 'border-[#45382B] bg-[#14100C] text-[#A8977E]'
                        }`}
                      >
                        {settings.showMinimap ? 'Shown' : 'Hidden'}
                      </button>
                    </div>

                    <div className="border-t border-[#33291F] pt-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
                          Battlefield Map
                        </span>
                        <span className="font-mono-tabular text-xs text-[#D4A154]">
                          {activeMapName}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModal('none');
                          onOpenMapMaker();
                        }}
                        className="inline-flex w-full items-center justify-center gap-2 rounded border border-[#D4A154] bg-[#2B2114] px-4 py-2 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#3A2C1B]"
                      >
                        <MapIcon className="h-4 w-4 text-[#D4A154]" />
                        Map Maker (Copy &amp; Paste)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RANKED LADDER & TROPHY STAKES MODAL */}
      {showRankLadder && (
        <div className="safe-area-modal fixed inset-0 z-40 flex items-center justify-center bg-[#0D0A07]/88 backdrop-blur-sm">
          <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-lg border-2 border-[#7A3528] bg-[#1B1511] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#3D2E25] bg-[#16100D] px-5 py-3">
              <div>
                <h3 className="font-display text-xl font-bold tracking-wider text-[#FFF0E6] uppercase">
                  Ranked Tiers &amp; Trophy Stakes
                </h3>
                <p className="text-[11px] text-[#B89F94]">
                  Higher ranks lose heavy trophies for 3rd and 4th place. Dictator is reserved for Top 100 players ({DICTATOR_MIN_POINTS}+ Trophies).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRankLadder(false)}
                className="rounded p-1 text-[#A8977E] hover:text-[#F2E8D5]"
                aria-label="Close Rank Stakes"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-4">
              <div className="divide-y divide-[#332720] rounded border border-[#423228] bg-[#130E0B]">
                {(
                  [
                    {
                      family: 'recruit' as const,
                      label: 'Recruit 1 · 2 · 3',
                      range: '0 – 209 Trophies',
                      color: '#DECBA8',
                    },
                    {
                      family: 'sergeant' as const,
                      label: 'Sergeant 1 · 2 · 3',
                      range: '210 – 549 Trophies',
                      color: '#91D975',
                    },
                    {
                      family: 'sniper' as const,
                      label: 'Sniper 1 · 2 · 3',
                      range: '550 – 1,059 Trophies',
                      color: '#6EE2F5',
                    },
                    {
                      family: 'general' as const,
                      label: 'General 1 · 2 · 3',
                      range: '1,060 – 1,799 Trophies',
                      color: '#F7D065',
                    },
                    {
                      family: 'dictator' as const,
                      label: 'Dictator (Top 100)',
                      range: `${DICTATOR_MIN_POINTS.toLocaleString()}+ & Top 100`,
                      color: '#FF4D3D',
                    },
                  ] as const
                ).map((row) => {
                  const payouts = RANK_FAMILY_PAYOUTS[row.family];
                  const isCurrent = rankInfo.family === row.family;
                  return (
                    <div
                      key={row.family}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${
                        isCurrent ? 'bg-[#291C16]' : ''
                      }`}
                    >
                      <div>
                        <div
                          className="font-display text-sm font-bold tracking-wide uppercase"
                          style={{ color: row.color }}
                        >
                          {row.label} {isCurrent ? '· YOU' : ''}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#9E8D74]">
                          {row.range}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 font-mono-tabular text-[11px]">
                        {payouts.map((val, idx) => (
                          <span
                            key={idx}
                            className={`rounded px-2 py-0.5 text-center font-bold ${
                              val < 0
                                ? 'bg-[#381614] text-[#F87171]'
                                : val > 0
                                ? 'bg-[#1D2818] text-[#B8E986]'
                                : 'bg-[#211C17] text-[#9E8D74]'
                            }`}
                          >
                            #{idx + 1} {val > 0 ? `+${val}` : val}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE CONTROLS LAYOUT EDITOR */}
      {controlsEditorOpen && (
        <ControlsEditorModal
          controls={settings.controls}
          onChange={(nextControls) => onUpdateSettings({ controls: nextControls })}
          onClose={() => setControlsEditorOpen(false)}
        />
      )}
    </div>
  );
};

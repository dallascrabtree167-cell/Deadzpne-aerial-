import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { DevPanelModal } from './components/DevPanelModal';
import { GameHud } from './components/GameHud';
import { MapMakerModal } from './components/MapMakerModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { SkillDraftScreen } from './components/SkillDraftScreen';
import { PlayLaunchOptions, TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { CameraState, renderGameCanvas } from './game/renderer';
import { soundEngine } from './game/sound';
import { useGameSocket } from './game/useGameSocket';
import {
  BulletState,
  DEFAULT_CONTROLS_RIGHT,
  DevActionPayload,
  GameSettings,
  GameSnapshot,
  PlayerState,
  RARITY_META,
  SURVIVOR_COLORS,
  WEAPONS,
  ZombieState,
} from './shared/gameTypes';
import {
  CustomMapData,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getDefaultMapData,
  resolveWorldCollisions,
  sanitizeMapData,
} from './shared/mapData';
import {
  RGB_SENTINEL,
  StoreBundlePack,
  StoreColorItem,
  StoreProfile,
  loadStoreProfile,
  saveStoreProfile,
} from './shared/storeCatalog';

const DEFAULT_SETTINGS: GameSettings = {
  muted: false,
  musicEnabled: true,
  musicVolume: 0.55,
  gunSoundsEnabled: true,
  gunVolume: 0.85,
  combatSfxEnabled: true,
  uiSoundsEnabled: true,
  zoom: 0.68,
  showMinimap: false,
  coatColor: SURVIVOR_COLORS[0].hex,
  controls: DEFAULT_CONTROLS_RIGHT,
};

function lerpAngle(current: number, target: number, factor: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * factor;
}

export default function App() {
  const {
    connected,
    playerId,
    errorMsg,
    hudSnapshot,
    banner,
    activeMap,
    activeMapRef,
    snapshotRef,
    effectsRef,
    sendMessage,
    joinMatch,
    setCustomMap,
    leaveMatch,
    restartMatch,
    useRevive,
    useSkip,
    reviveTeammate,
    giveUp,
    selectSkill,
    readySkill,
    activateSkill,
    sendDevAction,
  } = useGameSocket();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Saved Custom Map (Copy & Paste Map Maker)
  const [savedCustomMap, setSavedCustomMap] = useState<CustomMapData | null>(() => {
    try {
      const raw = localStorage.getItem('dz_custom_map');
      if (raw) return sanitizeMapData(JSON.parse(raw));
    } catch {
      // ignore
    }
    return null;
  });
  const [mapMakerOpen, setMapMakerOpen] = useState(false);

  const handleSaveAndApplyMap = useCallback(
    (nextMap: CustomMapData) => {
      const clean = sanitizeMapData(nextMap) ?? getDefaultMapData();
      try {
        localStorage.setItem('dz_custom_map', JSON.stringify(clean));
      } catch {
        // ignore
      }
      setSavedCustomMap(clean);
      if (playerId) {
        setCustomMap(clean);
      }
    },
    [playerId, setCustomMap]
  );

  const handleResetDefaultMap = useCallback(() => {
    try {
      localStorage.removeItem('dz_custom_map');
    } catch {
      // ignore
    }
    setSavedCustomMap(null);
    if (playerId) {
      setCustomMap(null);
    }
  }, [playerId, setCustomMap]);

  // Private Developer Panel session token (kept strictly in React memory, never in web storage)
  const [devToken, setDevToken] = useState<string | null>(null);
  const [devModalOpen, setDevModalOpen] = useState(false);

  const handleUnlockDev = useCallback((token: string) => {
    setDevToken(token);
  }, []);

  const handleLockDev = useCallback(() => {
    if (devToken) {
      fetch('/api/dev/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${devToken}` },
      }).catch(() => {});
    }
    setDevToken(null);
  }, [devToken]);

  const handleDevAction = useCallback(
    (action: DevActionPayload) => {
      if (!devToken) return;
      sendDevAction(devToken, action);
    },
    [devToken, sendDevAction]
  );

  // Global private developer shortcut (Ctrl+Shift+D or F9)
  useEffect(() => {
    const onDevShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') || e.key === 'F9') {
        e.preventDefault();
        setDevModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onDevShortcut);
    return () => window.removeEventListener('keydown', onDevShortcut);
  }, []);

  // Permanent locked gamertag stored in localStorage
  const [gamertag, setGamertag] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem('dz_gamertag_locked');
      return saved && saved.trim().length >= 3 ? saved.trim() : null;
    } catch {
      return null;
    }
  });

  const [rankedPoints, setRankedPoints] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('dz_ranked_points');
      const num = raw ? Number(raw) : 0;
      return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('dz_ranked_points', String(rankedPoints));
    } catch {
      // ignore
    }
  }, [rankedPoints]);

  const [settings, setSettings] = useState<GameSettings>(() => {
    try {
      const raw = localStorage.getItem('dz_settings');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings>;
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          controls: {
            ...DEFAULT_CONTROLS_RIGHT,
            ...(parsed.controls ?? {}),
          },
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  // Landscape orientation guard
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const [dismissPortraitWarn, setDismissPortraitWarn] = useState(false);

  const [uiAngle, setUiAngle] = useState(0);
  const zoomRef = useRef(settings.zoom);

  // Sync all audio settings & zoom ref with soundEngine
  useEffect(() => {
    soundEngine.applyAudioSettings({
      muted: settings.muted,
      musicEnabled: settings.musicEnabled,
      musicVolume: settings.musicVolume,
      gunSoundsEnabled: settings.gunSoundsEnabled,
      gunVolume: settings.gunVolume,
      combatSfxEnabled: settings.combatSfxEnabled,
      uiSoundsEnabled: settings.uiSoundsEnabled,
    });
    zoomRef.current = settings.zoom;
    try {
      localStorage.setItem('dz_settings', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Play atmospheric survival music during active rounds when Music is enabled
  const inActiveRound = Boolean(
    playerId &&
      hudSnapshot &&
      (hudSnapshot.phase === 'PLAYING' || hudSnapshot.phase === 'WAVE_INTERMISSION')
  );
  useEffect(() => {
    soundEngine.setMusicActive(inActiveRound);
  }, [inActiveRound, settings.musicEnabled, settings.musicVolume, settings.muted]);

  useEffect(() => {
    return () => {
      soundEngine.stopMusic();
    };
  }, []);

  // Play chosen Heavy Metal Toggle Switch sound on all UI button clicks
  useEffect(() => {
    const onGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button');
      if (btn && !btn.disabled) {
        soundEngine.playButtonClick();
      }
    };
    document.addEventListener('click', onGlobalClick, true);
    return () => document.removeEventListener('click', onGlobalClick, true);
  }, []);

  // Watch orientation, fullscreen, and visualViewport changes to enforce landscape cleanly
  useEffect(() => {
    const checkOrientation = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const portrait = vh > vw;
      setIsPortrait(portrait);
      if (!portrait) setDismissPortraitWarn(false);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    document.addEventListener('fullscreenchange', checkOrientation);
    document.addEventListener('webkitfullscreenchange', checkOrientation);
    window.visualViewport?.addEventListener('resize', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
      document.removeEventListener('fullscreenchange', checkOrientation);
      document.removeEventListener('webkitfullscreenchange', checkOrientation);
      window.visualViewport?.removeEventListener('resize', checkOrientation);
    };
  }, []);

  const [storeProfile, setStoreProfile] = useState<StoreProfile>(() => loadStoreProfile());
  const matchRewardTrackRef = useRef<{
    kills: number;
    round: number;
    bosses: number;
    revives: number | null;
    skips: number | null;
  }>({
    kills: 0,
    round: 1,
    bosses: 0,
    revives: null,
    skips: null,
  });

  useEffect(() => {
    saveStoreProfile(storeProfile);
  }, [storeProfile]);

  const handleBuyColorItem = useCallback((item: StoreColorItem) => {
    setStoreProfile((prev) => {
      if (prev.ownedIds.includes(item.id)) return prev;
      // Real-money USD RGB cosmetics never deduct Scrap
      if (!item.usdPrice && prev.scrap < item.price) return prev;
      const nextEquipped = { ...prev.equipped };
      if (item.category === 'weapon') nextEquipped.weaponColor = item.hex;
      else if (item.category === 'bullet') nextEquipped.bulletColor = item.hex;
      else if (item.category === 'flashlight') nextEquipped.flashlightColor = item.hex;
      else nextEquipped.coatColor = item.hex;

      return {
        ...prev,
        scrap: item.usdPrice ? prev.scrap : prev.scrap - item.price,
        ownedIds: [...prev.ownedIds, item.id],
        equipped: nextEquipped,
      };
    });
  }, []);

  const handleEquipColorItem = useCallback((item: StoreColorItem) => {
    setStoreProfile((prev) => {
      const owned = item.usdPrice
        ? prev.ownedIds.includes(item.id)
        : item.price === 0 || prev.ownedIds.includes(item.id);
      if (!owned) return prev;
      const nextEquipped = { ...prev.equipped };
      if (item.category === 'weapon') nextEquipped.weaponColor = item.hex;
      else if (item.category === 'bullet') nextEquipped.bulletColor = item.hex;
      else if (item.category === 'flashlight') nextEquipped.flashlightColor = item.hex;
      else nextEquipped.coatColor = item.hex;
      return { ...prev, equipped: nextEquipped };
    });
  }, []);

  const handleBuyBundlePack = useCallback((pack: StoreBundlePack) => {
    setStoreProfile((prev) => {
      const ownedSet = new Set(prev.ownedIds);
      for (const id of pack.grants.unlockItemIds ?? []) {
        ownedSet.add(id);
      }
      const nextEquipped = pack.grants.equipRgbAll
        ? {
            coatColor: RGB_SENTINEL,
            weaponColor: RGB_SENTINEL,
            bulletColor: RGB_SENTINEL,
            flashlightColor: RGB_SENTINEL,
          }
        : prev.equipped;
      return {
        ...prev,
        scrap: prev.scrap + (pack.grants.scrap ?? 0),
        revives: prev.revives + (pack.grants.revives ?? 0),
        skips: prev.skips + (pack.grants.skips ?? 0),
        ownedIds: Array.from(ownedSet),
        equipped: nextEquipped,
      };
    });
  }, []);

  const handleBuyRevivePack = useCallback((quantity: number) => {
    setStoreProfile((prev) => ({
      ...prev,
      revives: prev.revives + quantity,
    }));
  }, []);

  const handleBuySkipPack = useCallback((quantity: number) => {
    setStoreProfile((prev) => ({
      ...prev,
      skips: prev.skips + quantity,
    }));
  }, []);

  const handleGrantScrap = useCallback((amount: number) => {
    setStoreProfile((prev) => ({ ...prev, scrap: prev.scrap + amount }));
  }, []);

  const handleGrantRevives = useCallback((amount: number) => {
    setStoreProfile((prev) => ({ ...prev, revives: prev.revives + amount }));
  }, []);

  const handleClaimGamertag = useCallback((tag: string) => {
    try {
      localStorage.setItem('dz_gamertag_locked', tag);
    } catch {
      // ignore
    }
    setGamertag(tag);
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handlePlay = useCallback(
    (opts: PlayLaunchOptions) => {
      if (!gamertag) return;
      // Request landscape orientation lock on mobile devices
      try {
        const orient = screen.orientation as ScreenOrientation & {
          lock?: (type: string) => Promise<void>;
        };
        orient?.lock?.('landscape').catch(() => {});
      } catch {
        // Not supported on desktop browsers
      }
      matchRewardTrackRef.current = {
        kills: 0,
        round: opts.mode === 'ranked' ? 100 : 1,
        bosses: 0,
        revives: storeProfile.revives,
        skips: storeProfile.skips,
      };
      joinMatch({
        name: gamertag,
        color: storeProfile.equipped.coatColor,
        weaponColor: storeProfile.equipped.weaponColor,
        bulletColor: storeProfile.equipped.bulletColor,
        flashlightColor: storeProfile.equipped.flashlightColor,
        revives: storeProfile.revives,
        skips: storeProfile.skips,
        rankedPoints,
        mode: opts.mode,
        fillBots: opts.fillBots,
        roomCode: opts.roomCode,
        customMap: savedCustomMap ?? undefined,
      });
    },
    [gamertag, storeProfile, rankedPoints, savedCustomMap, joinMatch]
  );

  // Input & smooth interpolation refs
  const keysRef = useRef<Set<string>>(new Set());
  const moveStickRef = useRef({ dx: 0, dy: 0 });
  const aimAngleRef = useRef(0);
  const canvasAimPointerIdRef = useRef<number | null>(null);
  const interactUntilRef = useRef(0);

  const cameraRef = useRef<CameraState>({
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2,
    zoom: settings.zoom,
  });
  const predPosRef = useRef<{ x: number; y: number; angle: number } | null>(null);

  // Smoothly interpolated entities (eliminates 30Hz server tick jitter!)
  const smoothZombiesRef = useRef<Map<string, { x: number; y: number; angle: number }>>(new Map());
  const smoothPlayersRef = useRef<Map<string, { x: number; y: number; angle: number }>>(new Map());
  const smoothBulletsRef = useRef<Map<string, { x: number; y: number; prevX: number; prevY: number }>>(new Map());
  const smoothTrainXRef = useRef<number | null>(null);

  const handleSwitchWeapon = useCallback(
    (slot: number) => {
      sendMessage({ type: 'switch_weapon', slot });
    },
    [sendMessage]
  );

  const handleMoveVector = useCallback((dx: number, dy: number) => {
    moveStickRef.current = { dx, dy };
  }, []);

  const handleAimAngle = useCallback((angle: number) => {
    aimAngleRef.current = angle;
    setUiAngle(angle);
  }, []);

  const handleInteractTap = useCallback(() => {
    interactUntilRef.current = performance.now() + 260;
  }, []);

  // Reset refs when exiting match
  useEffect(() => {
    if (!playerId) {
      predPosRef.current = null;
      keysRef.current.clear();
      moveStickRef.current = { dx: 0, dy: 0 };
      interactUntilRef.current = 0;
      canvasAimPointerIdRef.current = null;
      smoothZombiesRef.current.clear();
      smoothPlayersRef.current.clear();
      smoothBulletsRef.current.clear();
      smoothTrainXRef.current = null;
    }
  }, [playerId]);

  // Optional keyboard shortcuts (WASD move, 1/2/Q switch weapon, E swap ground weapon)
  useEffect(() => {
    if (!playerId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        e.preventDefault();
      }
      keysRef.current.add(key);

      if (key === '1') {
        sendMessage({ type: 'switch_weapon', slot: 0 });
      } else if (key === '2') {
        sendMessage({ type: 'switch_weapon', slot: 1 });
      } else if (key === 'q') {
        const snap = snapshotRef.current;
        const me = snap?.players.find((p) => p.id === playerId);
        if (me && me.weapons.length > 1) {
          sendMessage({ type: 'switch_weapon', slot: me.activeSlot === 0 ? 1 : 0 });
        }
      } else if (key === 'e') {
        const snap = snapshotRef.current;
        const me = snap?.players.find((p) => p.id === playerId);
        if (snap && snap.mode !== 'ranked' && me && me.alive && (me.adrenaline ?? 0) > 0) {
          const downed = snap.players.find(
            (p) => p.id !== me.id && !p.alive && Math.hypot(p.x - me.x, p.y - me.y) <= 95
          );
          if (downed) {
            reviveTeammate(downed.id);
            return;
          }
        }
        interactUntilRef.current = performance.now() + 260;
      } else if (key === ' ' || key === 'f') {
        if (snapshotRef.current?.phase === 'PLAYING' || snapshotRef.current?.phase === 'WAVE_INTERMISSION') {
          e.preventDefault();
          activateSkill();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
      moveStickRef.current = { dx: 0, dy: 0 };
      interactUntilRef.current = 0;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [playerId, sendMessage, snapshotRef, activateSkill, reviveTeammate]);

  // Tapping directly on a nearby weapon pickup swaps to it; otherwise dragging aims smoothly
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundEngine.unlock();
    const canvas = canvasRef.current;
    const snap = snapshotRef.current;
    const pred = predPosRef.current;
    if (!canvas || !snap || !pred) return;

    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    const worldX = (e.clientX - rect.left - rect.width / 2) / cam.zoom + cam.x;
    const worldY = (e.clientY - rect.top - rect.height / 2) / cam.zoom + cam.y;

    // Check if player tapped directly on a nearby downed teammate (with adrenaline) or ground weapon
    const me = snap.players.find((p) => p.id === playerId);
    if (me && me.alive) {
      if (snap.mode !== 'ranked' && (me.adrenaline ?? 0) > 0) {
        for (const mate of snap.players) {
          if (
            mate.id !== me.id &&
            !mate.alive &&
            Math.hypot(worldX - mate.x, worldY - mate.y) < 44 &&
            Math.hypot(pred.x - mate.x, pred.y - mate.y) < 95
          ) {
            reviveTeammate(mate.id);
            return;
          }
        }
      }
      for (const pickup of snap.pickups) {
        if (pickup.kind === 'weapon' && Math.hypot(worldX - pickup.x, worldY - pickup.y) < 42) {
          if (Math.hypot(pred.x - pickup.x, pred.y - pickup.y) < 95) {
            interactUntilRef.current = performance.now() + 260;
            return;
          }
        }
      }
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    canvasAimPointerIdRef.current = e.pointerId;
    const ang = Math.atan2(worldY - pred.y, worldX - pred.x);
    aimAngleRef.current = ang;
    setUiAngle(ang);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (canvasAimPointerIdRef.current !== e.pointerId) return;
    const canvas = canvasRef.current;
    const pred = predPosRef.current;
    if (!canvas || !pred) return;
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    const worldX = (e.clientX - rect.left - rect.width / 2) / cam.zoom + cam.x;
    const worldY = (e.clientY - rect.top - rect.height / 2) / cam.zoom + cam.y;
    const ang = Math.atan2(worldY - pred.y, worldX - pred.x);
    aimAngleRef.current = ang;
    setUiAngle(ang);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (canvasAimPointerIdRef.current !== e.pointerId) return;
    canvasAimPointerIdRef.current = null;
  };

  // Buttery-smooth 60fps Canvas Loop with Entity Interpolation + Jitter-Free Prediction
  useEffect(() => {
    if (!playerId) return;

    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastInputSentAt = 0;

    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return { viewW: window.innerWidth, viewH: window.innerHeight, dpr: 1 };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width || window.visualViewport?.width || window.innerWidth));
      const cssH = Math.max(1, Math.round(rect.height || window.visualViewport?.height || window.innerHeight));
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      return { viewW: cssW, viewH: cssH, dpr };
    };

    const resize = () => {
      syncCanvasSize();
      // Re-sync after fullscreen/orientation layout settles on mobile browsers
      window.requestAnimationFrame(() => syncCanvasSize());
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    document.addEventListener('fullscreenchange', resize);
    document.addEventListener('webkitfullscreenchange', resize);
    window.visualViewport?.addEventListener('resize', resize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && canvasRef.current
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    if (resizeObserver && canvasRef.current) {
      resizeObserver.observe(canvasRef.current);
    }

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const canvas = canvasRef.current;
      const snap = snapshotRef.current;
      if (canvas && snap) {
        const { viewW, viewH, dpr } = syncCanvasSize();

        // Combine circular Move Joystick + optional WASD keys
        const keys = keysRef.current;
        let kdx = 0;
        let kdy = 0;
        if (keys.has('w') || keys.has('arrowup')) kdy -= 1;
        if (keys.has('s') || keys.has('arrowdown')) kdy += 1;
        if (keys.has('a') || keys.has('arrowleft')) kdx -= 1;
        if (keys.has('d') || keys.has('arrowright')) kdx += 1;

        const stick = moveStickRef.current;
        const stickActive = Math.hypot(stick.dx, stick.dy) > 0.02;
        let dx = stickActive ? stick.dx : kdx;
        let dy = stickActive ? stick.dy : kdy;
        const mag = Math.hypot(dx, dy);
        if (mag > 1) {
          dx /= mag;
          dy /= mag;
        }

        const me = snap.players.find((p) => p.id === playerId);
        const isMoving = mag > 0.02;

        // Jitter-free local prediction: move cleanly at 60fps, freeze immediately when snared by dead-tree branches
        if (me && me.alive && snap.phase !== 'SKILL_SELECT') {
          if (!predPosRef.current) {
            predPosRef.current = { x: me.x, y: me.y, angle: me.angle };
          }
          const pred = predPosRef.current;
          const isTrapped =
            (me.snaredUntil ?? 0) > snap.serverTime || (me.mudStuckUntil ?? 0) > snap.serverTime;
          const effDx = isTrapped ? 0 : dx;
          const effDy = isTrapped ? 0 : dy;
          const moved = resolveWorldCollisions(
            pred.x + effDx * me.speed * dt,
            pred.y + effDy * me.speed * dt,
            16,
            activeMapRef.current.obstacles
          );
          const drift = Math.hypot(me.x - moved.x, me.y - moved.y);
          if (drift > 110) {
            pred.x = me.x;
            pred.y = me.y;
          } else if (drift > 26 || !isMoving || isTrapped) {
            const corr = 1 - Math.exp(-(isMoving && !isTrapped ? 4 : 10) * dt);
            pred.x = moved.x + (me.x - moved.x) * corr;
            pred.y = moved.y + (me.y - moved.y) * corr;
          } else {
            pred.x = moved.x;
            pred.y = moved.y;
          }
          pred.angle = aimAngleRef.current;

          // Frame-rate-independent smooth camera follow (auto-scales cleanly on short landscape viewports)
          const cam = cameraRef.current;
          const responsiveScale = viewH < 560 ? Math.max(0.72, viewH / 560) : 1;
          const targetZoom = zoomRef.current * responsiveScale;
          const lookAheadX = Math.cos(pred.angle) * 44;
          const lookAheadY = Math.sin(pred.angle) * 44;
          const camAlpha = 1 - Math.exp(-8.5 * dt);
          cam.x += (pred.x + lookAheadX - cam.x) * camAlpha;
          cam.y += (pred.y + lookAheadY - cam.y) * camAlpha;
          cam.zoom += (targetZoom - cam.zoom) * (1 - Math.exp(-10 * dt));

          // Send input to server at ~30Hz
          if (now - lastInputSentAt >= 32) {
            lastInputSentAt = now;
            sendMessage({
              type: 'input',
              dx,
              dy,
              angle: pred.angle,
              interact: now < interactUntilRef.current,
            });
          }
        } else {
          const spectateTarget = snap.players.find((p) => p.alive);
          if (spectateTarget) {
            const cam = cameraRef.current;
            const responsiveScale = viewH < 560 ? Math.max(0.72, viewH / 560) : 1;
            const targetZoom = zoomRef.current * responsiveScale;
            const camAlpha = 1 - Math.exp(-6 * dt);
            cam.x += (spectateTarget.x - cam.x) * camAlpha;
            cam.y += (spectateTarget.y - cam.y) * camAlpha;
            cam.zoom += (targetZoom - cam.zoom) * (1 - Math.exp(-10 * dt));
          }
        }

        // Smooth 60fps interpolation for all zombies, teammates, and bullets
        const entityAlpha = 1 - Math.exp(-18 * dt);

        const activeZombieIds = new Set<string>();
        const smoothedZombies: ZombieState[] = snap.zombies.map((z) => {
          activeZombieIds.add(z.id);
          const prev = smoothZombiesRef.current.get(z.id);
          if (!prev || Math.hypot(z.x - prev.x, z.y - prev.y) > 140) {
            smoothZombiesRef.current.set(z.id, { x: z.x, y: z.y, angle: z.angle });
            return z;
          }
          prev.x += (z.x - prev.x) * entityAlpha;
          prev.y += (z.y - prev.y) * entityAlpha;
          prev.angle = lerpAngle(prev.angle, z.angle, entityAlpha);
          return { ...z, x: prev.x, y: prev.y, angle: prev.angle };
        });
        for (const id of smoothZombiesRef.current.keys()) {
          if (!activeZombieIds.has(id)) smoothZombiesRef.current.delete(id);
        }

        const activePlayerIds = new Set<string>();
        const smoothedPlayers: PlayerState[] = snap.players.map((p) => {
          activePlayerIds.add(p.id);
          if (p.id === playerId) return p;
          const prev = smoothPlayersRef.current.get(p.id);
          if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 140) {
            smoothPlayersRef.current.set(p.id, { x: p.x, y: p.y, angle: p.angle });
            return p;
          }
          prev.x += (p.x - prev.x) * entityAlpha;
          prev.y += (p.y - prev.y) * entityAlpha;
          prev.angle = lerpAngle(prev.angle, p.angle, entityAlpha);
          return { ...p, x: prev.x, y: prev.y, angle: prev.angle };
        });
        for (const id of smoothPlayersRef.current.keys()) {
          if (!activePlayerIds.has(id)) smoothPlayersRef.current.delete(id);
        }

        const activeBulletIds = new Set<string>();
        const smoothedBullets: BulletState[] = snap.bullets.map((b) => {
          activeBulletIds.add(b.id);
          const prev = smoothBulletsRef.current.get(b.id);
          if (!prev) {
            smoothBulletsRef.current.set(b.id, {
              x: b.x,
              y: b.y,
              prevX: b.prevX,
              prevY: b.prevY,
            });
            return b;
          }
          const nx = prev.x + b.vx * dt;
          const ny = prev.y + b.vy * dt;
          prev.prevX = prev.x;
          prev.prevY = prev.y;
          prev.x = nx + (b.x - nx) * 0.35;
          prev.y = ny + (b.y - ny) * 0.35;
          return { ...b, x: prev.x, y: prev.y, prevX: prev.prevX, prevY: prev.prevY };
        });
        for (const id of smoothBulletsRef.current.keys()) {
          if (!activeBulletIds.has(id)) smoothBulletsRef.current.delete(id);
        }

        let smoothedTrain = snap.train;
        if (snap.train && snap.train.active) {
          if (
            smoothTrainXRef.current === null ||
            Math.abs(snap.train.x - smoothTrainXRef.current) > 220
          ) {
            smoothTrainXRef.current = snap.train.x;
          } else {
            const predX = smoothTrainXRef.current + snap.train.dir * snap.train.speed * dt;
            smoothTrainXRef.current = predX + (snap.train.x - predX) * 0.35;
          }
          smoothedTrain = { ...snap.train, x: smoothTrainXRef.current };
        } else {
          smoothTrainXRef.current = null;
        }

        const renderSnap: GameSnapshot = {
          ...snap,
          train: smoothedTrain,
          players: smoothedPlayers,
          zombies: smoothedZombies,
          bullets: smoothedBullets,
        };

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderGameCanvas(
            ctx,
            viewW,
            viewH,
            renderSnap,
            playerId,
            predPosRef.current,
            cameraRef.current,
            effectsRef.current,
            now,
            activeMapRef.current
          );
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      document.removeEventListener('fullscreenchange', resize);
      document.removeEventListener('webkitfullscreenchange', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      resizeObserver?.disconnect();
    };
  }, [playerId, snapshotRef, activeMapRef, effectsRef, sendMessage]);

  const localPlayer = useMemo(
    () => hudSnapshot?.players.find((p) => p.id === playerId) ?? null,
    [hudSnapshot, playerId]
  );

  // Sync Ranked Trophies directly from authoritative server snapshots & placements (supports both gains & losses)
  useEffect(() => {
    if (!localPlayer) return;
    const placementEntry = hudSnapshot?.rankedPlacements?.find((e) => e.playerId === localPlayer.id);
    const serverPoints =
      placementEntry !== undefined
        ? placementEntry.totalRankedPoints
        : typeof localPlayer.rankedPoints === 'number'
        ? localPlayer.rankedPoints
        : null;
    if (serverPoints !== null && serverPoints !== rankedPoints) {
      setRankedPoints(serverPoints);
    }
  }, [localPlayer, hudSnapshot, rankedPoints]);

  // Award Scrap in real time for zombie kills, boss kills, and waves cleared; sync spent Revives & Skips
  useEffect(() => {
    if (!hudSnapshot || !localPlayer) return;
    const tr = matchRewardTrackRef.current;

    // Reset baseline if match restarted to wave 1 with 0 kills
    if (hudSnapshot.round < tr.round || localPlayer.kills < tr.kills) {
      tr.kills = localPlayer.kills;
      tr.round = hudSnapshot.round;
      tr.bosses = hudSnapshot.bossesDefeated;
      tr.revives = localPlayer.revives;
      tr.skips = localPlayer.skips ?? 0;
      return;
    }

    let scrapEarned = 0;
    if (localPlayer.kills > tr.kills) {
      scrapEarned += (localPlayer.kills - tr.kills) * 5;
      tr.kills = localPlayer.kills;
    }
    if (hudSnapshot.mode !== 'ranked' && hudSnapshot.round > tr.round) {
      scrapEarned += (hudSnapshot.round - tr.round) * 40;
      tr.round = hudSnapshot.round;
    } else if (hudSnapshot.mode === 'ranked') {
      tr.round = hudSnapshot.round;
    }
    if (hudSnapshot.bossesDefeated > tr.bosses) {
      scrapEarned += (hudSnapshot.bossesDefeated - tr.bosses) * 100;
      tr.bosses = hudSnapshot.bossesDefeated;
    }

    const revivesSpent =
      tr.revives !== null && localPlayer.revives < tr.revives
        ? tr.revives - localPlayer.revives
        : 0;
    if (revivesSpent > 0) {
      tr.revives = localPlayer.revives;
    }

    const currSkips = localPlayer.skips ?? 0;
    const skipsSpent = tr.skips !== null && currSkips < tr.skips ? tr.skips - currSkips : 0;
    if (skipsSpent > 0) {
      tr.skips = currSkips;
    }

    if (scrapEarned > 0 || revivesSpent > 0 || skipsSpent > 0) {
      setStoreProfile((prev) => ({
        ...prev,
        scrap: prev.scrap + scrapEarned,
        revives: Math.max(0, prev.revives - revivesSpent),
        skips: Math.max(0, prev.skips - skipsSpent),
      }));
    }
  }, [hudSnapshot, localPlayer]);

  const nearbySwapWeapon = useMemo(() => {
    if (!hudSnapshot || !localPlayer || !localPlayer.alive || localPlayer.weapons.length < 2) {
      return null;
    }
    for (const p of hudSnapshot.pickups) {
      if (
        p.kind === 'weapon' &&
        p.weaponId &&
        !localPlayer.weapons.some((w) => w.weaponId === p.weaponId)
      ) {
        if (Math.hypot(localPlayer.x - p.x, localPlayer.y - p.y) < 95) {
          const rTag = p.rarity && p.rarity !== 'common' ? `${RARITY_META[p.rarity].label} ` : '';
          return `${rTag}${WEAPONS[p.weaponId].shortName}`;
        }
      }
    }
    return null;
  }, [hudSnapshot, localPlayer]);

  const skillCooldownSec = useMemo(() => {
    if (!hudSnapshot || !localPlayer) return 0;
    const remMs = (localPlayer.skillCooldownUntil ?? 0) - hudSnapshot.serverTime;
    return remMs > 0 ? Math.ceil(remMs / 1000) : 0;
  }, [hudSnapshot, localPlayer]);

  const nearbyDownedTeammate = useMemo(() => {
    if (
      !hudSnapshot ||
      hudSnapshot.mode === 'ranked' ||
      !localPlayer ||
      !localPlayer.alive ||
      (localPlayer.adrenaline ?? 0) <= 0
    ) {
      return null;
    }
    let closest: { id: string; name: string } | null = null;
    let bestDist = 90;
    for (const p of hudSnapshot.players) {
      if (p.id === localPlayer.id || p.alive) continue;
      const d = Math.hypot(p.x - localPlayer.x, p.y - localPlayer.y);
      if (d <= bestDist) {
        bestDist = d;
        closest = { id: p.id, name: p.name };
      }
    }
    return closest;
  }, [hudSnapshot, localPlayer]);

  // Enforce Landscape Orientation Overlay on Portrait Screens
  if (isPortrait && !dismissPortraitWarn) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#14100C] p-6 text-center text-[#E6DCC8]">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#6B5742] bg-[#211A13]">
          <RotateCw className="h-8 w-8 text-[#D4A154]" />
        </div>
        <h1 className="font-display text-3xl font-bold tracking-wider text-[#F2E8D5] uppercase">
          Rotate to Landscape
        </h1>
        <p className="mt-2 max-w-xs text-sm text-[#B5A48B]">
          Turn your device sideways for the full aerial landscape battlefield and twin-stick controls.
        </p>
        <button
          type="button"
          onClick={() => setDismissPortraitWarn(true)}
          className="mt-6 rounded border border-[#524334] bg-[#241D16] px-4 py-2 font-display text-xs font-semibold tracking-wider text-[#B8A78E] uppercase hover:text-[#F2E8D5]"
        >
          Continue Anyway
        </button>
      </div>
    );
  }

  if (!playerId || !hudSnapshot) {
    return (
      <>
        <TitleScreen
          connected={connected}
          gamertag={gamertag}
          rankedPoints={rankedPoints}
          settings={settings}
          storeProfile={storeProfile}
          errorMsg={errorMsg}
          onClaimGamertag={handleClaimGamertag}
          onUpdateSettings={handleUpdateSettings}
          onBuyColorItem={handleBuyColorItem}
          onEquipColorItem={handleEquipColorItem}
          onBuyBundlePack={handleBuyBundlePack}
          onBuyRevivePack={handleBuyRevivePack}
          onBuySkipPack={handleBuySkipPack}
          onPlay={handlePlay}
          activeMapName={savedCustomMap?.name ?? 'Rustic Crossroads XL'}
          onOpenMapMaker={() => setMapMakerOpen(true)}
          isDevUnlocked={Boolean(devToken)}
          onOpenDev={() => setDevModalOpen(true)}
        />
        {devModalOpen && (
          <DevPanelModal
            devToken={devToken}
            snapshot={null}
            localPlayerId={null}
            onUnlock={handleUnlockDev}
            onLock={handleLockDev}
            onDevAction={handleDevAction}
            onGrantScrap={handleGrantScrap}
            onGrantRevives={handleGrantRevives}
            onOpenMapMaker={() => setMapMakerOpen(true)}
            onClose={() => setDevModalOpen(false)}
          />
        )}
        {mapMakerOpen && (
          <MapMakerModal
            initialMap={savedCustomMap ?? getDefaultMapData()}
            inMatch={false}
            onSaveAndApply={handleSaveAndApplyMap}
            onResetDefault={handleResetDefaultMap}
            onClose={() => setMapMakerOpen(false)}
          />
        )}
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="fixed inset-0 h-full w-full overflow-hidden bg-[#16120E]">
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className="block h-full w-full cursor-crosshair"
      />
      {hudSnapshot.phase === 'SKILL_SELECT' ? (
        <SkillDraftScreen
          snapshot={hudSnapshot}
          localPlayerId={playerId}
          onSelectSkill={selectSkill}
          onReady={readySkill}
          onLeave={leaveMatch}
        />
      ) : (
        <>
          <GameHud
            snapshot={hudSnapshot}
            localPlayerId={playerId}
            scrap={storeProfile.scrap}
            activeMap={activeMap}
            banner={banner}
            showMinimap={settings.showMinimap}
            isDevUnlocked={Boolean(devToken)}
            onOpenDev={() => setDevModalOpen(true)}
            onSwitchWeapon={handleSwitchWeapon}
            onUseRevive={useRevive}
            onUseSkip={useSkip}
            onGiveUp={giveUp}
            onRestart={restartMatch}
            onLeave={leaveMatch}
          />
          {hudSnapshot.phase !== 'GAME_OVER' && localPlayer?.alive && (
            <TouchControls
              controls={settings.controls}
              onMoveVector={handleMoveVector}
              onAimAngle={handleAimAngle}
              onInteractTap={handleInteractTap}
              onActivateSkill={activateSkill}
              onReviveTeammate={reviveTeammate}
              currentAngle={uiAngle}
              canSwapGroundWeapon={Boolean(nearbySwapWeapon)}
              swapWeaponLabel={nearbySwapWeapon ?? undefined}
              nearbyDownedTeammate={nearbyDownedTeammate}
              skillId={localPlayer.skillId}
              skillCooldownSec={skillCooldownSec}
            />
          )}
        </>
      )}
      {devModalOpen && (
        <DevPanelModal
          devToken={devToken}
          snapshot={hudSnapshot}
          localPlayerId={playerId}
          onUnlock={handleUnlockDev}
          onLock={handleLockDev}
          onDevAction={handleDevAction}
          onGrantScrap={handleGrantScrap}
          onGrantRevives={handleGrantRevives}
          onOpenMapMaker={() => setMapMakerOpen(true)}
          onClose={() => setDevModalOpen(false)}
        />
      )}
      {mapMakerOpen && (
        <MapMakerModal
          initialMap={activeMap}
          inMatch={true}
          onSaveAndApply={handleSaveAndApplyMap}
          onResetDefault={handleResetDefaultMap}
          onClose={() => setMapMakerOpen(false)}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}

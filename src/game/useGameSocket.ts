import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClientMessage,
  DevActionPayload,
  GameEvent,
  GameMode,
  GameSnapshot,
  RoomSummary,
  ServerMessage,
  SkillId,
} from '../shared/gameTypes';
import { CustomMapData, getDefaultMapData } from '../shared/mapData';
import { RenderEffects } from './renderer';
import { soundEngine } from './sound';

export interface BannerNotice {
  text: string;
  subtext?: string;
  tone: 'neutral' | 'boss' | 'clear';
  expiresAt: number;
}

export function useGameSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastJoinRef = useRef<{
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
    customMap?: CustomMapData;
  } | null>(null);

  const [connected, setConnected] = useState(false);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hudSnapshot, setHudSnapshot] = useState<GameSnapshot | null>(null);
  const [banner, setBanner] = useState<BannerNotice | null>(null);
  const [activeMap, setActiveMap] = useState<CustomMapData>(() => getDefaultMapData());

  const snapshotRef = useRef<GameSnapshot | null>(null);
  const activeMapRef = useRef<CustomMapData>(getDefaultMapData());
  const playerIdRef = useRef<string | null>(null);
  const lastHudUpdateRef = useRef(0);

  const effectsRef = useRef<RenderEffects>({
    floatingTexts: [],
    splatters: [],
    shockwaves: [],
    shakeUntil: 0,
    shakeIntensity: 0,
  });

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const processEvents = useCallback((events: GameEvent[], now: number) => {
    const fx = effectsRef.current;
    const myId = playerIdRef.current;
    const hasReviveInTick = events.some((e) => e.type === 'player_revive');
    let playedReviveInTick = false;

    for (const ev of events) {
      if (ev.type === 'shot' && ev.weaponId) {
        const isMe = ev.playerId === myId;
        soundEngine.playShot(ev.weaponId, isMe ? 1 : 0.35);
        if (
          isMe &&
          (ev.weaponId === 'shotgun' ||
            ev.weaponId === 'sniper' ||
            ev.weaponId === 'lmg' ||
            ev.weaponId === 'raygun')
        ) {
          fx.shakeUntil = now + 115;
          fx.shakeIntensity = ev.weaponId === 'shotgun' || ev.weaponId === 'raygun' ? 6 : 4;
        }
      } else if (ev.type === 'reload_start' && ev.playerId === myId && ev.weaponId) {
        soundEngine.playReload(ev.weaponId);
      } else if (ev.type === 'ray_blast' && ev.x !== undefined && ev.y !== undefined) {
        soundEngine.playRayBlast();
        fx.shockwaves.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius ?? 118,
          color: '#5EE881',
          createdAt: now,
          durationMs: 360,
        });
        if (ev.playerId === myId) {
          fx.shakeUntil = now + 160;
          fx.shakeIntensity = 7;
        }
      } else if (ev.type === 'skill_cast' && ev.skillId) {
        soundEngine.playSkillCast(ev.skillId);
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.radius ?? 140,
            color: ev.color ?? '#D4A154',
            createdAt: now,
            durationMs: 480,
          });
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 32,
            text: ev.label ?? 'SKILL ACTIVE',
            color: ev.color ?? '#F5ECD9',
            createdAt: now,
            durationMs: 1450,
            big: true,
          });
        }
      } else if (ev.type === 'weapon_empty' && ev.playerId === myId) {
        soundEngine.playDryClick();
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 26,
            text: ev.label ?? 'OUT OF AMMO',
            color: '#F59E0B',
            createdAt: now,
            durationMs: 950,
          });
        }
      } else if (ev.type === 'weapon_broken' && ev.playerId === myId) {
        soundEngine.playGunBreak();
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 30,
            text: ev.label ?? 'GUN BROKEN',
            color: '#EF4444',
            createdAt: now,
            durationMs: 1400,
            big: true,
          });
        }
      } else if (ev.type === 'hit' && ev.x !== undefined && ev.y !== undefined) {
        fx.splatters.push({
          x: ev.x + (Math.random() - 0.5) * 14,
          y: ev.y + (Math.random() - 0.5) * 14,
          radius: 4 + Math.random() * 5,
          color: '#7F1D1D',
          createdAt: now,
        });
      } else if (ev.type === 'zombie_death' && ev.x !== undefined && ev.y !== undefined) {
        fx.splatters.push({
          x: ev.x,
          y: ev.y,
          radius: (ev.radius ?? 16) * 0.85,
          color: '#450A0A',
          createdAt: now,
        });
        if (ev.playerId && ev.playerId === myId) {
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 16,
            text: '+5 SCRAP',
            color: '#F2C97D',
            createdAt: now,
            durationMs: 1050,
          });
        }
      } else if (ev.type === 'boss_spawn') {
        soundEngine.playBossSiren();
        fx.shakeUntil = now + 350;
        fx.shakeIntensity = 7;
        setBanner({
          text: ev.label ?? `ROUND ${ev.round ?? 10} — BOSS WAVE`,
          subtext: 'Heavy armored infected detected on perimeter',
          tone: 'boss',
          expiresAt: now + 4000,
        });
      } else if (ev.type === 'boss_slam' && ev.x !== undefined && ev.y !== undefined) {
        soundEngine.playBossSlam();
        fx.shockwaves.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius ?? 155,
          color: '#EF4444',
          createdAt: now,
          durationMs: 420,
        });
        fx.shakeUntil = now + 260;
        fx.shakeIntensity = 11;
      } else if (ev.type === 'boss_death' && ev.x !== undefined && ev.y !== undefined) {
        soundEngine.playPickup('weapon');
        fx.shockwaves.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 190,
          color: '#F59E0B',
          createdAt: now,
          durationMs: 550,
        });
        fx.floatingTexts.push({
          x: ev.x,
          y: ev.y - 34,
          text: ev.label ?? 'BOSS DEFEATED!',
          color: '#FBBF24',
          createdAt: now,
          durationMs: 2200,
          big: true,
        });
        fx.floatingTexts.push({
          x: ev.x,
          y: ev.y - 12,
          text: '+100 SCRAP',
          color: '#F2C97D',
          createdAt: now,
          durationMs: 1800,
        });
      } else if (ev.type === 'supply_drop_incoming') {
        soundEngine.playSupplyDropIncoming();
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 120,
            color: '#F59E0B',
            createdAt: now,
            durationMs: 650,
          });
        }
        setBanner({
          text: ev.label ?? 'SUPPLY DROP INCOMING',
          subtext: 'High-tier weapons, armor, ammo & adrenaline dropping now',
          tone: 'clear',
          expiresAt: now + 3800,
        });
      } else if (ev.type === 'supply_drop_landed' && ev.x !== undefined && ev.y !== undefined) {
        soundEngine.playSupplyDropLanded();
        fx.shockwaves.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius ?? 170,
          color: '#D4A154',
          createdAt: now,
          durationMs: 520,
        });
        fx.shakeUntil = now + 220;
        fx.shakeIntensity = 7;
        fx.floatingTexts.push({
          x: ev.x,
          y: ev.y - 34,
          text: ev.label ?? 'SUPPLY DROP LANDED!',
          color: '#F5CE85',
          createdAt: now,
          durationMs: 2000,
          big: true,
        });
      } else if (ev.type === 'train_warning') {
        soundEngine.playTrainHorn();
      } else if (ev.type === 'train_pass') {
        soundEngine.playTrainRumble();
        fx.shakeUntil = now + 450;
        fx.shakeIntensity = 5;
      } else if (ev.type === 'train_hit' && ev.x !== undefined && ev.y !== undefined) {
        soundEngine.playHurt();
        fx.shakeUntil = now + 320;
        fx.shakeIntensity = 13;
        fx.floatingTexts.push({
          x: ev.x,
          y: ev.y - 34,
          text: ev.label ?? 'HIT BY TRAIN!',
          color: '#EF4444',
          createdAt: now,
          durationMs: 1800,
          big: true,
        });
      } else if (ev.type === 'barrel_explode' && ev.x !== undefined && ev.y !== undefined) {
        soundEngine.playBarrelExplosion();
        fx.shockwaves.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius ?? 175,
          color: '#F97316',
          createdAt: now,
          durationMs: 480,
        });
        fx.shockwaves.push({
          x: ev.x,
          y: ev.y,
          maxRadius: (ev.radius ?? 175) * 0.62,
          color: '#FDE047',
          createdAt: now,
          durationMs: 320,
        });
        fx.splatters.push({
          x: ev.x,
          y: ev.y,
          radius: 42,
          color: '#17120E',
          createdAt: now,
        });
        fx.shakeUntil = now + 260;
        fx.shakeIntensity = 10;
        fx.floatingTexts.push({
          x: ev.x,
          y: ev.y - 28,
          text: ev.label ?? 'BOOM!',
          color: '#FDBA74',
          createdAt: now,
          durationMs: 1100,
          big: true,
        });
      } else if (ev.type === 'pickup' && ev.x !== undefined && ev.y !== undefined) {
        if (ev.playerId === myId) {
          const lbl = ev.label ?? '';
          if (lbl.includes('ARMOR')) soundEngine.playPickup('armor');
          else if (lbl.includes('HEALTH')) soundEngine.playPickup('health');
          else if (lbl.includes('REPAIR')) soundEngine.playPickup('repair');
          else if (lbl.includes('AMMO')) soundEngine.playPickup('ammo');
          else soundEngine.playPickup('weapon');
        }
        fx.floatingTexts.push({
          x: ev.x,
          y: ev.y - 22,
          text: ev.label ?? 'PICKUP',
          color: ev.color ?? '#F8FAFC',
          createdAt: now,
          durationMs: 1200,
          big: ev.playerId === myId,
        });
      } else if (ev.type === 'player_kill') {
        soundEngine.playHurt();
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 95,
            color: '#EF4444',
            createdAt: now,
            durationMs: 420,
          });
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 34,
            text: ev.label ?? 'PLAYER ELIMINATED',
            color: '#FCA5A5',
            createdAt: now,
            durationMs: 2200,
            big: true,
          });
        }
        setBanner({
          text: ev.label ?? 'RIVAL ELIMINATED',
          subtext: 'Ranked PvP Elimination',
          tone: 'boss',
          expiresAt: now + 2600,
        });
      } else if (ev.type === 'player_hurt' && ev.playerId === myId) {
        soundEngine.playHurt();
        fx.shakeUntil = now + 180;
        fx.shakeIntensity = 8;
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 26,
            text: ev.label ?? '-DMG',
            color: '#FCA5A5',
            createdAt: now,
            durationMs: 850,
          });
        }
      } else if (ev.type === 'player_revive') {
        if (!playedReviveInTick) {
          playedReviveInTick = true;
          soundEngine.playRevive();
        }
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 210,
            color: '#F5E1A4',
            createdAt: now,
            durationMs: 600,
          });
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 28,
            text: ev.label ?? 'REVIVED',
            color: '#F5E1A4',
            createdAt: now,
            durationMs: 1800,
            big: true,
          });
        }
      } else if (ev.type === 'tree_snare') {
        if (ev.playerId === myId) {
          soundEngine.playBranchGrab();
          fx.shakeUntil = now + 220;
          fx.shakeIntensity = 6;
        }
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 30,
            text: ev.label ?? 'SNARED BY BRANCHES!',
            color: '#E59A54',
            createdAt: now,
            durationMs: 1650,
            big: ev.playerId === myId,
          });
        }
      } else if (ev.type === 'mud_stuck') {
        if (ev.playerId === myId) {
          soundEngine.playMudStuck();
          fx.shakeUntil = now + 210;
          fx.shakeIntensity = 5;
        }
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 32,
            text: ev.label ?? 'STUCK IN QUICKSAND!',
            color: '#D9A05B',
            createdAt: now,
            durationMs: 1750,
            big: ev.playerId === myId,
          });
        }
      } else if (ev.type === 'wave_skip') {
        soundEngine.playWaveSkip();
        if (ev.x !== undefined && ev.y !== undefined) {
          fx.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 240,
            color: '#F2C97D',
            createdAt: now,
            durationMs: 560,
          });
          fx.floatingTexts.push({
            x: ev.x,
            y: ev.y - 34,
            text: ev.label ?? 'WAVE SKIPPED!',
            color: '#F2C97D',
            createdAt: now,
            durationMs: 1850,
            big: true,
          });
        }
      } else if (ev.type === 'game_start') {
        soundEngine.playGameStart();
      } else if (ev.type === 'game_over') {
        soundEngine.playGameOver();
      } else if (ev.type === 'wave_start') {
        setBanner({
          text: ev.label ?? `ROUND ${ev.round ?? 1}`,
          subtext:
            ev.round && ev.round % 10 === 9
              ? 'Warning: Boss arrives next round — stock up on repair kits & armor'
              : 'Hold the quarantine compound and scavenge supplies',
          tone: 'neutral',
          expiresAt: now + 2600,
        });
      } else if (ev.type === 'wave_clear') {
        if (!hasReviveInTick) {
          soundEngine.playPickup('health');
        }
        setBanner({
          text: ev.label ?? 'ROUND CLEARED',
          subtext: '+40 Scrap · Next wave incoming',
          tone: 'clear',
          expiresAt: now + 3500,
        });
      }
    }

    // Prune expired effects cleanly
    fx.floatingTexts = fx.floatingTexts.filter((t) => now - t.createdAt < t.durationMs);
    fx.shockwaves = fx.shockwaves.filter((s) => now - s.createdAt < s.durationMs);
    if (fx.splatters.length > 90) {
      fx.splatters = fx.splatters.slice(fx.splatters.length - 90);
    }
  }, []);

  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setErrorMsg(null);
        ws.send(JSON.stringify({ type: 'list_rooms' } satisfies ClientMessage));

        // Auto-rejoin room if reconnecting mid-match
        if (lastJoinRef.current) {
          ws.send(
            JSON.stringify({
              type: 'join',
              name: lastJoinRef.current.name,
              color: lastJoinRef.current.color,
              weaponColor: lastJoinRef.current.weaponColor,
              bulletColor: lastJoinRef.current.bulletColor,
              flashlightColor: lastJoinRef.current.flashlightColor,
              revives: lastJoinRef.current.revives,
              skips: lastJoinRef.current.skips,
              rankedPoints: lastJoinRef.current.rankedPoints,
              mode: lastJoinRef.current.mode,
              fillBots: lastJoinRef.current.fillBots,
              roomCode: lastJoinRef.current.roomCode,
              customMap: lastJoinRef.current.customMap,
            } satisfies ClientMessage)
          );
        }
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        const now = performance.now();
        if (msg.type === 'room_list') {
          setRooms(msg.rooms);
        } else if (msg.type === 'welcome') {
          const isFreshJoin = !playerIdRef.current;
          playerIdRef.current = msg.playerId;
          setPlayerId(msg.playerId);
          setRoomCode(msg.roomCode);
          setErrorMsg(null);
          if (msg.map) {
            activeMapRef.current = msg.map;
            setActiveMap(msg.map);
          }
          snapshotRef.current = msg.snapshot;
          setHudSnapshot(msg.snapshot);
          if (
            isFreshJoin &&
            (msg.snapshot.phase === 'PLAYING' || msg.snapshot.phase === 'WAVE_INTERMISSION')
          ) {
            soundEngine.playGameStart();
          }
          if (lastJoinRef.current) {
            lastJoinRef.current = { ...lastJoinRef.current, roomCode: msg.roomCode };
          }
        } else if (msg.type === 'map_data') {
          activeMapRef.current = msg.map;
          setActiveMap(msg.map);
        } else if (msg.type === 'state') {
          snapshotRef.current = msg.snapshot;
          if (msg.events.length > 0) {
            processEvents(msg.events, now);
          }
          // Throttle React HUD state updates to ~12Hz while Canvas runs at 60fps
          if (now - lastHudUpdateRef.current > 80) {
            lastHudUpdateRef.current = now;
            setHudSnapshot(msg.snapshot);
          }
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!disposed) {
          reconnectTimerRef.current = setTimeout(connect, 1500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [processEvents]);

  const refreshRooms = useCallback(() => {
    sendMessage({ type: 'list_rooms' });
  }, [sendMessage]);

  const joinMatch = useCallback(
    (opts: {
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
    }) => {
      soundEngine.unlock();
      setErrorMsg(null);
      lastJoinRef.current = {
        name: opts.name,
        color: opts.color,
        weaponColor: opts.weaponColor,
        bulletColor: opts.bulletColor,
        flashlightColor: opts.flashlightColor,
        revives: opts.revives,
        skips: opts.skips,
        rankedPoints: opts.rankedPoints,
        mode: opts.mode,
        fillBots: opts.fillBots,
        roomCode: opts.roomCode,
        customMap: opts.customMap,
      };
      sendMessage({
        type: 'join',
        name: opts.name,
        color: opts.color,
        weaponColor: opts.weaponColor,
        bulletColor: opts.bulletColor,
        flashlightColor: opts.flashlightColor,
        revives: opts.revives,
        skips: opts.skips,
        rankedPoints: opts.rankedPoints,
        mode: opts.mode,
        fillBots: opts.fillBots,
        roomCode: opts.roomCode,
        createNew: opts.createNew,
        customMap: opts.customMap,
      });
    },
    [sendMessage]
  );

  const setCustomMap = useCallback(
    (map: CustomMapData | null) => {
      sendMessage({ type: 'set_custom_map', map });
    },
    [sendMessage]
  );

  const leaveMatch = useCallback(() => {
    lastJoinRef.current = null;
    playerIdRef.current = null;
    snapshotRef.current = null;
    setPlayerId(null);
    setRoomCode(null);
    setHudSnapshot(null);
    setBanner(null);
    sendMessage({ type: 'leave' });
  }, [sendMessage]);

  const restartMatch = useCallback(() => {
    sendMessage({ type: 'restart' });
  }, [sendMessage]);

  const useRevive = useCallback(() => {
    sendMessage({ type: 'use_revive' });
  }, [sendMessage]);

  const useSkip = useCallback(() => {
    sendMessage({ type: 'use_skip' });
  }, [sendMessage]);

  const reviveTeammate = useCallback(
    (targetId?: string) => {
      sendMessage({ type: 'revive_teammate', targetId });
    },
    [sendMessage]
  );

  const giveUp = useCallback(() => {
    sendMessage({ type: 'give_up' });
  }, [sendMessage]);

  const selectSkill = useCallback(
    (skillId: SkillId) => {
      sendMessage({ type: 'select_skill', skillId });
    },
    [sendMessage]
  );

  const readySkill = useCallback(() => {
    sendMessage({ type: 'ready_skill' });
  }, [sendMessage]);

  const activateSkill = useCallback(() => {
    sendMessage({ type: 'activate_skill' });
  }, [sendMessage]);

  const sendDevAction = useCallback(
    (token: string, action: DevActionPayload) => {
      sendMessage({ type: 'dev_action', token, action });
    },
    [sendMessage]
  );

  return {
    connected,
    rooms,
    playerId,
    roomCode,
    errorMsg,
    hudSnapshot,
    banner,
    activeMap,
    activeMapRef,
    snapshotRef,
    effectsRef,
    sendMessage,
    refreshRooms,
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
  };
}

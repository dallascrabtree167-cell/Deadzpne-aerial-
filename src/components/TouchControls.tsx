import React, { useCallback, useRef, useState } from 'react';
import { Crosshair, Flame, Heart, Repeat, Syringe, Zap } from 'lucide-react';
import {
  ControlsConfig,
  DEFAULT_CONTROLS_RIGHT,
  SKILLS,
  SkillId,
} from '../shared/gameTypes';

interface TouchControlsProps {
  controls?: ControlsConfig;
  onMoveVector: (dx: number, dy: number) => void;
  onAimAngle: (angle: number) => void;
  onInteractTap: () => void;
  onActivateSkill: () => void;
  onReviveTeammate?: (targetId: string) => void;
  currentAngle: number;
  canSwapGroundWeapon: boolean;
  swapWeaponLabel?: string;
  nearbyDownedTeammate?: { id: string; name: string } | null;
  skillId: SkillId | null;
  skillCooldownSec: number;
}

const BASE_STICK_MAX_RADIUS = 38;

export const TouchControls: React.FC<TouchControlsProps> = ({
  controls = DEFAULT_CONTROLS_RIGHT,
  onMoveVector,
  onAimAngle,
  onInteractTap,
  onActivateSkill,
  onReviveTeammate,
  currentAngle,
  canSwapGroundWeapon,
  swapWeaponLabel,
  nearbyDownedTeammate,
  skillId,
  skillCooldownSec,
}) => {
  const scale = Math.max(0.75, Math.min(1.55, controls.scale || 1));
  const stickMaxRadius = BASE_STICK_MAX_RADIUS;

  // Move Joystick
  const moveRef = useRef<HTMLDivElement | null>(null);
  const movePointerId = useRef<number | null>(null);
  const [moveDot, setMoveDot] = useState({ x: 0, y: 0, active: false });

  // Aim Joystick (Auto-fire fires automatically when beam hits a zombie or ranked rival)
  const aimRef = useRef<HTMLDivElement | null>(null);
  const aimPointerId = useRef<number | null>(null);
  const [aimDot, setAimDot] = useState({ x: 0, y: 0, active: false });

  const updateMoveFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = moveRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // Normalize pointer offset back into unscaled local joystick space
      const rx = (clientX - cx) / scale;
      const ry = (clientY - cy) / scale;
      const dist = Math.hypot(rx, ry);

      if (dist < 4) {
        setMoveDot({ x: 0, y: 0, active: true });
        onMoveVector(0, 0);
        return;
      }

      const clamped = Math.min(dist, stickMaxRadius);
      const nx = rx / dist;
      const ny = ry / dist;
      const strength = Math.min(1, dist / stickMaxRadius);

      setMoveDot({ x: nx * clamped, y: ny * clamped, active: true });
      onMoveVector(nx * strength, ny * strength);
    },
    [onMoveVector, scale, stickMaxRadius]
  );

  const handleMoveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    movePointerId.current = e.pointerId;
    updateMoveFromClient(e.clientX, e.clientY);
  };

  const handleMoveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateMoveFromClient(e.clientX, e.clientY);
  };

  const handleMoveUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    movePointerId.current = null;
    setMoveDot({ x: 0, y: 0, active: false });
    onMoveVector(0, 0);
  };

  const updateAimFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = aimRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const rx = (clientX - cx) / scale;
      const ry = (clientY - cy) / scale;
      const dist = Math.hypot(rx, ry);

      if (dist > 5) {
        const ang = Math.atan2(ry, rx);
        onAimAngle(ang);
        const clamped = Math.min(dist, stickMaxRadius);
        setAimDot({
          x: Math.cos(ang) * clamped,
          y: Math.sin(ang) * clamped,
          active: true,
        });
      }
    },
    [onAimAngle, scale, stickMaxRadius]
  );

  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    aimPointerId.current = e.pointerId;
    updateAimFromClient(e.clientX, e.clientY);
  };

  const handleAimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateAimFromClient(e.clientX, e.clientY);
  };

  const handleAimUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    aimPointerId.current = null;
    setAimDot({ x: 0, y: 0, active: false });
  };

  const restingAimX = aimDot.active ? aimDot.x : Math.cos(currentAngle) * 15;
  const restingAimY = aimDot.active ? aimDot.y : Math.sin(currentAngle) * 15;

  const halfStickPad = Math.round(56 * scale + 8);
  const topStickClearance = Math.round(56 * scale + 42);
  const halfSkillW = Math.round(48 * scale + 8);
  const halfSkillH = Math.round(24 * scale + 8);

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* MOVE JOYSTICK (customizable position & scale, clamped inside safe-area viewport) */}
      <div
        ref={moveRef}
        onPointerDown={handleMoveDown}
        onPointerMove={handleMoveDrag}
        onPointerUp={handleMoveUp}
        onPointerCancel={handleMoveUp}
        style={{
          left: `clamp(calc(env(safe-area-inset-left, 0px) + ${halfStickPad}px), ${controls.movePos.x}%, calc(100% - env(safe-area-inset-right, 0px) - ${halfStickPad}px))`,
          top: `clamp(calc(env(safe-area-inset-top, 0px) + ${topStickClearance}px), ${controls.movePos.y}%, calc(100% - env(safe-area-inset-bottom, 0px) - ${halfStickPad}px))`,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
        className="pointer-events-auto absolute h-28 w-28 touch-none rounded-full border-2 border-[#7A664E]/65 bg-[#1B1611]/55 shadow-[0_6px_18px_rgba(0,0,0,0.45)] backdrop-blur-[2px]"
        aria-label="Movement Joystick"
      >
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 h-9 w-9 rounded-full border-2 shadow-md transition-colors ${
            moveDot.active
              ? 'border-[#F2DEC0] bg-[#C4924A]/90'
              : 'border-[#9E886B]/85 bg-[#3D3124]/90'
          }`}
          style={{
            transform: `translate(calc(-50% + ${moveDot.x}px), calc(-50% + ${moveDot.y}px))`,
          }}
        />
      </div>

      {/* AIM JOYSTICK (customizable position & scale, clamped inside safe-area viewport) */}
      <div
        ref={aimRef}
        onPointerDown={handleAimDown}
        onPointerMove={handleAimDrag}
        onPointerUp={handleAimUp}
        onPointerCancel={handleAimUp}
        style={{
          left: `clamp(calc(env(safe-area-inset-left, 0px) + ${halfStickPad}px), ${controls.aimPos.x}%, calc(100% - env(safe-area-inset-right, 0px) - ${halfStickPad}px))`,
          top: `clamp(calc(env(safe-area-inset-top, 0px) + ${topStickClearance}px), ${controls.aimPos.y}%, calc(100% - env(safe-area-inset-bottom, 0px) - ${halfStickPad}px))`,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
        className="pointer-events-auto absolute h-28 w-28 touch-none rounded-full border-2 border-[#7A664E]/65 bg-[#1B1611]/55 shadow-[0_6px_18px_rgba(0,0,0,0.45)] backdrop-blur-[2px]"
        aria-label="Aim Joystick"
      >
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 h-9 w-9 rounded-full border-2 shadow-md transition-colors ${
            aimDot.active
              ? 'border-[#F5D9A6] bg-[#B8562C]/90'
              : 'border-[#9E886B]/85 bg-[#3D3124]/90'
          }`}
          style={{
            transform: `translate(calc(-50% + ${restingAimX}px), calc(-50% + ${restingAimY}px))`,
          }}
        />
      </div>

      {/* SKILL TRIGGER BUTTON (customizable position & scale, clamped inside safe-area viewport) */}
      {skillId && (() => {
        const cfg = SKILLS[skillId];
        const ready = skillCooldownSec <= 0;
        const Icon =
          skillId === 'turret'
            ? Crosshair
            : skillId === 'heal_circle'
            ? Heart
            : skillId === 'speed_circle'
            ? Zap
            : Flame;
        return (
          <button
            type="button"
            disabled={!ready}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (ready) onActivateSkill();
            }}
            className={`pointer-events-auto absolute flex items-center gap-1.5 rounded-md border-2 px-2.5 py-1.5 shadow-lg backdrop-blur-[2px] transition-colors active:brightness-110 ${
              ready
                ? 'bg-[#211A13]/92 text-[#FAF0DD]'
                : 'border-[#45382B] bg-[#16120E]/75 text-[#8F7E68]'
            }`}
            style={{
              left: `clamp(calc(env(safe-area-inset-left, 0px) + ${halfSkillW}px), ${controls.skillPos.x}%, calc(100% - env(safe-area-inset-right, 0px) - ${halfSkillW}px))`,
              top: `clamp(calc(env(safe-area-inset-top, 0px) + ${halfSkillH + 38}px), ${controls.skillPos.y}%, calc(100% - env(safe-area-inset-bottom, 0px) - ${halfSkillH}px))`,
              transform: `translate(-50%, -50%) scale(${scale})`,
              ...(ready
                ? {
                    borderColor: cfg.color,
                    boxShadow: `0 0 14px ${cfg.color}33`,
                  }
                : {}),
            }}
            aria-label={`Activate ${cfg.name}`}
          >
            <Icon
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: ready ? cfg.color : '#6E5E4B' }}
            />
            <div className="flex flex-col items-start leading-tight">
              <span className="font-display text-[10px] font-bold tracking-wider uppercase">
                {cfg.shortName}
              </span>
              <span className="font-mono-tabular text-[9px] font-bold">
                {ready ? 'READY' : `${skillCooldownSec}s`}
              </span>
            </div>
          </button>
        );
      })()}

      {/* CENTER-BOTTOM: Adrenaline Revive Prompt & Ground Gun Swap Prompt */}
      <div
        className="pointer-events-none fixed inset-x-0 flex flex-col items-center gap-1.5"
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
      >
        {nearbyDownedTeammate && onReviveTeammate && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onReviveTeammate(nearbyDownedTeammate.id);
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border-2 border-[#63D7F0] bg-[#102730]/95 px-3.5 py-1.5 font-display text-sm font-bold tracking-wider text-[#E6FAFF] uppercase shadow-[0_0_16px_rgba(99,215,240,0.35)] transition-transform active:scale-95"
          >
            <Syringe className="h-3.5 w-3.5 text-[#63D7F0]" />
            Revive {nearbyDownedTeammate.name} (Needle)
          </button>
        )}
        {canSwapGroundWeapon && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onInteractTap();
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border-2 border-[#D4A154] bg-[#261D14]/95 px-3.5 py-1.5 font-display text-sm font-bold tracking-wider text-[#FAF0DD] uppercase shadow-xl transition-transform active:scale-95"
          >
            <Repeat className="h-3.5 w-3.5 text-[#D4A154]" />
            Pick Up {swapWeaponLabel ?? 'Weapon'}
          </button>
        )}
      </div>
    </div>
  );
};

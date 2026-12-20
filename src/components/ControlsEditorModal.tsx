import React, { useRef, useState } from 'react';
import { Check, Hand, Move, RotateCcw, X, Zap } from 'lucide-react';
import {
  ControlsConfig,
  DEFAULT_CONTROLS_LEFT,
  DEFAULT_CONTROLS_RIGHT,
} from '../shared/gameTypes';

interface ControlsEditorModalProps {
  controls: ControlsConfig;
  onChange: (next: ControlsConfig) => void;
  onClose: () => void;
}

type DragTarget = 'move' | 'aim' | 'skill';

function clampPct(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v * 10) / 10));
}

export const ControlsEditorModal: React.FC<ControlsEditorModalProps> = ({
  controls,
  onChange,
  onClose,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<DragTarget | null>(null);

  const updateTargetFromEvent = (target: DragTarget, clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const xPct = clampPct(((clientX - rect.left) / rect.width) * 100, 6, 94);
    const yPct = clampPct(((clientY - rect.top) / rect.height) * 100, 14, 90);
    if (target === 'move') {
      onChange({ ...controls, movePos: { x: xPct, y: yPct } });
    } else if (target === 'aim') {
      onChange({ ...controls, aimPos: { x: xPct, y: yPct } });
    } else {
      onChange({ ...controls, skillPos: { x: xPct, y: yPct } });
    }
  };

  const handlePointerDown = (target: DragTarget) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(target);
    updateTargetFromEvent(target, e.clientX, e.clientY);
  };

  const handlePointerMove = (target: DragTarget) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging !== target) return;
    e.stopPropagation();
    updateTargetFromEvent(target, e.clientX, e.clientY);
  };

  const handlePointerUp = (target: DragTarget) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging !== target) return;
    e.stopPropagation();
    setDragging(null);
  };

  const setHandedness = (hand: 'right' | 'left') => {
    if (hand === controls.handedness) return;
    const preset = hand === 'left' ? DEFAULT_CONTROLS_LEFT : DEFAULT_CONTROLS_RIGHT;
    onChange({
      ...preset,
      scale: controls.scale,
    });
  };

  const handleReset = () => {
    const base =
      controls.handedness === 'left' ? DEFAULT_CONTROLS_LEFT : DEFAULT_CONTROLS_RIGHT;
    onChange({ ...base });
  };

  return (
    <div className="safe-area-modal fixed inset-0 z-50 flex flex-col bg-[#100D0A]/96 backdrop-blur-md">
      {/* Compact top toolbar */}
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-[#6B5A45] bg-[#211B15] px-3 py-2 shadow-xl">
        <div className="flex items-center gap-2">
          <Move className="h-4 w-4 text-[#D4A154]" />
          <div>
            <h3 className="font-display text-sm font-bold tracking-wider text-[#F2E8D5] uppercase">
              Customize Controls Layout
            </h3>
            <p className="text-[10px] text-[#9E8F79]">
              Drag Move, Aim, or Skill anywhere on screen · Adjust size or hand side
            </p>
          </div>
        </div>

        {/* Handedness switcher */}
        <div className="flex items-center gap-1 rounded-md border border-[#4D3F30] bg-[#16120E] p-0.5">
          <button
            type="button"
            onClick={() => setHandedness('left')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
              controls.handedness === 'left'
                ? 'bg-[#B8562C] text-[#FAF0DD]'
                : 'text-[#A8977E] hover:text-[#F2E8D5]'
            }`}
          >
            <Hand className="h-3.5 w-3.5 -scale-x-100" />
            Left-Handed
          </button>
          <button
            type="button"
            onClick={() => setHandedness('right')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
              controls.handedness === 'right'
                ? 'bg-[#B8562C] text-[#FAF0DD]'
                : 'text-[#A8977E] hover:text-[#F2E8D5]'
            }`}
          >
            <Hand className="h-3.5 w-3.5" />
            Right-Handed
          </button>
        </div>

        {/* Scale slider */}
        <div className="flex items-center gap-2 rounded-md border border-[#4D3F30] bg-[#16120E] px-2.5 py-1">
          <span className="font-display text-[11px] font-bold tracking-wider text-[#B8A890] uppercase">
            Size
          </span>
          <input
            type="range"
            min={0.8}
            max={1.5}
            step={0.05}
            value={controls.scale}
            onChange={(e) =>
              onChange({ ...controls, scale: Number(e.target.value) })
            }
            className="w-24 accent-[#D4A154]"
          />
          <span className="w-10 text-right font-mono-tabular text-xs font-bold text-[#F5CE85]">
            {Math.round(controls.scale * 100)}%
          </span>
        </div>

        {/* Reset & Done */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded border border-[#544432] bg-[#17130E] px-2.5 py-1.5 font-display text-xs font-bold tracking-wider text-[#D6C8B2] uppercase hover:border-[#8C7458]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded border border-[#6E9E56] bg-[#2D4524] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2FCEB] uppercase hover:bg-[#37542C]"
          >
            <Check className="h-3.5 w-3.5" />
            Done
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#4D3F30] bg-[#17130E] p-1.5 text-[#A8977E] hover:text-[#F2E8D5]"
            aria-label="Close layout editor"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive drag stage representing full viewport */}
      <div
        ref={stageRef}
        className="relative mx-auto mt-3 w-full max-w-5xl flex-1 overflow-hidden rounded-lg border-2 border-[#5C4B38] bg-[#191510] shadow-inner"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, rgba(212,161,84,0.06), transparent 65%), linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 40px 40px, 40px 40px',
        }}
      >
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
          <div className="rounded border border-[#4A3D2E] bg-[#14100C]/85 px-3 py-1 font-display text-[11px] tracking-widest text-[#B8A890] uppercase">
            Live Screen Preview · Touch &amp; Drag Controls To Reposition
          </div>
        </div>

        {/* Center survivor reference marker */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center opacity-40">
          <div className="h-8 w-8 rounded-full border-2 border-[#9E886B] bg-[#3B2F24]" />
          <span className="mt-1 font-display text-[10px] tracking-widest text-[#9E886B] uppercase">
            Survivor
          </span>
        </div>

        {/* Draggable MOVE Joystick */}
        <div
          onPointerDown={handlePointerDown('move')}
          onPointerMove={handlePointerMove('move')}
          onPointerUp={handlePointerUp('move')}
          onPointerCancel={handlePointerUp('move')}
          style={{
            left: `${controls.movePos.x}%`,
            top: `${controls.movePos.y}%`,
            transform: `translate(-50%, -50%) scale(${controls.scale})`,
          }}
          className={`absolute flex h-28 w-28 cursor-grab touch-none flex-col items-center justify-center rounded-full border-2 shadow-xl active:cursor-grabbing ${
            dragging === 'move'
              ? 'border-[#F5CE85] bg-[#3D2E1E]/85 ring-4 ring-[#D4A154]/30'
              : 'border-[#D4A154]/85 bg-[#1B1611]/75'
          }`}
        >
          <div className="h-9 w-9 rounded-full border-2 border-[#F2DEC0] bg-[#C4924A]/85" />
          <span className="pointer-events-none absolute -top-5 rounded bg-[#14100C]/90 px-1.5 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#F5CE85] uppercase">
            MOVE
          </span>
        </div>

        {/* Draggable AIM Joystick */}
        <div
          onPointerDown={handlePointerDown('aim')}
          onPointerMove={handlePointerMove('aim')}
          onPointerUp={handlePointerUp('aim')}
          onPointerCancel={handlePointerUp('aim')}
          style={{
            left: `${controls.aimPos.x}%`,
            top: `${controls.aimPos.y}%`,
            transform: `translate(-50%, -50%) scale(${controls.scale})`,
          }}
          className={`absolute flex h-28 w-28 cursor-grab touch-none flex-col items-center justify-center rounded-full border-2 shadow-xl active:cursor-grabbing ${
            dragging === 'aim'
              ? 'border-[#FCA5A5] bg-[#3D201A]/85 ring-4 ring-[#B8562C]/35'
              : 'border-[#B8562C]/90 bg-[#1B1611]/75'
          }`}
        >
          <div className="h-9 w-9 rounded-full border-2 border-[#F5D9A6] bg-[#B8562C]/90" />
          <span className="pointer-events-none absolute -top-5 rounded bg-[#14100C]/90 px-1.5 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#FCA5A5] uppercase">
            AIM
          </span>
        </div>

        {/* Draggable SKILL Button */}
        <div
          onPointerDown={handlePointerDown('skill')}
          onPointerMove={handlePointerMove('skill')}
          onPointerUp={handlePointerUp('skill')}
          onPointerCancel={handlePointerUp('skill')}
          style={{
            left: `${controls.skillPos.x}%`,
            top: `${controls.skillPos.y}%`,
            transform: `translate(-50%, -50%) scale(${controls.scale})`,
          }}
          className={`absolute flex cursor-grab touch-none items-center gap-1.5 rounded-md border-2 px-3 py-2 shadow-xl active:cursor-grabbing ${
            dragging === 'skill'
              ? 'border-[#67C8E0] bg-[#16303B]/95 ring-4 ring-[#67C8E0]/30'
              : 'border-[#67C8E0]/85 bg-[#211A13]/92'
          }`}
        >
          <Zap className="h-3.5 w-3.5 text-[#67C8E0]" />
          <div className="flex flex-col leading-tight">
            <span className="font-display text-[10px] font-bold tracking-wider text-[#FAF0DD] uppercase">
              SKILL
            </span>
            <span className="font-mono-tabular text-[9px] font-bold text-[#67C8E0]">
              DRAG
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

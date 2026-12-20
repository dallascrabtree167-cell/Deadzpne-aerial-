import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Map as MapIcon,
  MousePointer2,
  RotateCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { renderMapEditorCanvas } from '../game/renderer';
import {
  CustomMapData,
  MapObstacle,
  MapProp,
  MapZone,
  ObstacleKind,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  decodeMapCode,
  encodeMapCode,
  getBlankMapData,
  getDefaultMapData,
  getFortressMapData,
} from '../shared/mapData';

type EditorTool =
  | { mode: 'select' }
  | { mode: 'obstacle'; kind: ObstacleKind }
  | { mode: 'zone'; kind: Exclude<MapZone['kind'], 'scrub'> }
  | { mode: 'prop'; kind: Exclude<MapProp['kind'], 'crack'> };

type SelectionRef = { layer: 'obstacle' | 'zone' | 'prop'; index: number } | null;

type CopiedItem =
  | { layer: 'obstacle'; data: MapObstacle }
  | { layer: 'zone'; data: MapZone }
  | { layer: 'prop'; data: MapProp }
  | null;

interface MapMakerModalProps {
  initialMap: CustomMapData;
  inMatch: boolean;
  onSaveAndApply: (map: CustomMapData) => void;
  onResetDefault: () => void;
  onClose: () => void;
}

const OBSTACLE_TEMPLATES: Record<
  ObstacleKind,
  { label: string; w: number; h: number; color: string; accent: string; blocksBullets: boolean }
> = {
  shack: { label: 'Tin Shack', w: 220, h: 160, color: '#5E4232', accent: '#7A4329', blocksBullets: true },
  barn: { label: 'Timber Barn', w: 235, h: 220, color: '#78362B', accent: '#52241C', blocksBullets: true },
  depot: { label: 'Rail Depot', w: 240, h: 150, color: '#534A41', accent: '#7A4A2E', blocksBullets: true },
  silo: { label: 'Grain Silo', w: 160, h: 160, color: '#6E5A49', accent: '#8A4B2A', blocksBullets: true },
  bunker: { label: 'Bunker', w: 215, h: 145, color: '#5A554C', accent: '#3D3933', blocksBullets: true },
  ruin: { label: 'Brick Ruin', w: 220, h: 140, color: '#694B3A', accent: '#4A382C', blocksBullets: true },
  truck: { label: 'Truck', w: 132, h: 56, color: '#534535', accent: '#734025', blocksBullets: true },
  car: { label: 'Car', w: 94, h: 48, color: '#6B3A24', accent: '#4A291A', blocksBullets: true },
  crate: { label: 'Crate', w: 58, h: 58, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  sandbag: { label: 'Sandbag', w: 110, h: 26, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
};

const ZONE_TEMPLATES: Record<
  Exclude<MapZone['kind'], 'scrub'>,
  { label: string; w: number; h: number }
> = {
  cracked_asphalt: { label: 'Asphalt', w: 680, h: 170 },
  dirt_road: { label: 'Dirt Road', w: 680, h: 170 },
  yard: { label: 'Yard', w: 460, h: 400 },
};

const PROP_TEMPLATES: Record<
  Exclude<MapProp['kind'], 'crack'>,
  { label: string; r: number }
> = {
  barrel_fire: { label: 'Burn Barrel', r: 13 },
  dead_tree: { label: 'Dead Tree', r: 34 },
  bush: { label: 'Bush', r: 26 },
  rubble: { label: 'Rubble', r: 24 },
  tire: { label: 'Tire', r: 10 },
};

export const MapMakerModal: React.FC<MapMakerModalProps> = ({
  initialMap,
  inMatch,
  onSaveAndApply,
  onResetDefault,
  onClose,
}) => {
  const [map, setMap] = useState<CustomMapData>(() => ({
    name: initialMap.name,
    zones: initialMap.zones.map((z) => ({ ...z })),
    obstacles: initialMap.obstacles.map((o) => ({ ...o })),
    props: initialMap.props.map((p) => ({ ...p })),
  }));
  const [tool, setTool] = useState<EditorTool>({ mode: 'select' });
  const [selected, setSelected] = useState<SelectionRef>(null);
  const [copiedObj, setCopiedObj] = useState<CopiedItem>(null);
  const [pasteText, setPasteText] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    layer: 'obstacle' | 'zone' | 'prop';
    index: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const flash = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setStatusMsg({ text, tone });
    setTimeout(() => setStatusMsg(null), 2200);
  }, []);

  // Render live rustic map preview
  useEffect(() => {
    let raf = 0;
    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.max(300, Math.floor(rect.width * dpr));
        const th = Math.max(220, Math.floor(rect.height * dpr));
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderMapEditorCanvas(ctx, rect.width, rect.height, map, selected, now);
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [map, selected]);

  const clientToWorld = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
    const offsetX = (rect.width - WORLD_WIDTH * scale) / 2;
    const offsetY = (rect.height - WORLD_HEIGHT * scale) / 2;
    const wx = (clientX - rect.left - offsetX) / scale;
    const wy = (clientY - rect.top - offsetY) / scale;
    return {
      x: Math.max(20, Math.min(WORLD_WIDTH - 20, Math.round(wx))),
      y: Math.max(20, Math.min(WORLD_HEIGHT - 20, Math.round(wy))),
    };
  }, []);

  const hitTest = useCallback(
    (wx: number, wy: number): SelectionRef => {
      // 1. Obstacles (topmost first)
      for (let i = map.obstacles.length - 1; i >= 0; i--) {
        const o = map.obstacles[i];
        if (wx >= o.x && wx <= o.x + o.w && wy >= o.y && wy <= o.y + o.h) {
          return { layer: 'obstacle', index: i };
        }
      }
      // 2. Props
      for (let i = map.props.length - 1; i >= 0; i--) {
        const p = map.props[i];
        if (Math.hypot(wx - p.x, wy - p.y) <= Math.max(26, p.r + 10)) {
          return { layer: 'prop', index: i };
        }
      }
      // 3. Non-base zones (roads / yards)
      for (let i = map.zones.length - 1; i >= 0; i--) {
        const z = map.zones[i];
        if (z.kind === 'scrub') continue;
        if (wx >= z.x && wx <= z.x + z.w && wy >= z.y && wy <= z.y + z.h) {
          return { layer: 'zone', index: i };
        }
      }
      return null;
    },
    [map]
  );

  const handleCanvasDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToWorld(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool.mode === 'select') {
      const hit = hitTest(pt.x, pt.y);
      setSelected(hit);
      if (hit) {
        let ox = 0;
        let oy = 0;
        if (hit.layer === 'obstacle') {
          ox = pt.x - map.obstacles[hit.index].x;
          oy = pt.y - map.obstacles[hit.index].y;
        } else if (hit.layer === 'zone') {
          ox = pt.x - map.zones[hit.index].x;
          oy = pt.y - map.zones[hit.index].y;
        } else {
          ox = pt.x - map.props[hit.index].x;
          oy = pt.y - map.props[hit.index].y;
        }
        dragRef.current = { active: true, layer: hit.layer, index: hit.index, offsetX: ox, offsetY: oy };
      }
      return;
    }

    if (tool.mode === 'obstacle') {
      if (map.obstacles.length >= 90) {
        flash('Max 90 obstacles reached', 'err');
        return;
      }
      const tpl = OBSTACLE_TEMPLATES[tool.kind];
      const nx = Math.max(20, Math.min(WORLD_WIDTH - tpl.w - 20, Math.round(pt.x - tpl.w / 2)));
      const ny = Math.max(20, Math.min(WORLD_HEIGHT - tpl.h - 20, Math.round(pt.y - tpl.h / 2)));
      const obs: MapObstacle = {
        id: `o_${Date.now().toString(36)}`,
        kind: tool.kind,
        x: nx,
        y: ny,
        w: tpl.w,
        h: tpl.h,
        color: tpl.color,
        accent: tpl.accent,
        blocksBullets: tpl.blocksBullets,
        roofRidge: tool.kind === 'shack' ? 'horizontal' : undefined,
      };
      setMap((prev) => {
        const nextObs = [...prev.obstacles, obs];
        setSelected({ layer: 'obstacle', index: nextObs.length - 1 });
        return { ...prev, obstacles: nextObs };
      });
    } else if (tool.mode === 'zone') {
      if (map.zones.length >= 40) {
        flash('Max 40 road/ground zones reached', 'err');
        return;
      }
      const tpl = ZONE_TEMPLATES[tool.kind];
      const nx = Math.max(0, Math.min(WORLD_WIDTH - tpl.w, Math.round(pt.x - tpl.w / 2)));
      const ny = Math.max(0, Math.min(WORLD_HEIGHT - tpl.h, Math.round(pt.y - tpl.h / 2)));
      const zone: MapZone = { x: nx, y: ny, w: tpl.w, h: tpl.h, kind: tool.kind };
      setMap((prev) => {
        const nextZones = [...prev.zones, zone];
        setSelected({ layer: 'zone', index: nextZones.length - 1 });
        return { ...prev, zones: nextZones };
      });
    } else if (tool.mode === 'prop') {
      if (map.props.length >= 120) {
        flash('Max 120 props reached', 'err');
        return;
      }
      const tpl = PROP_TEMPLATES[tool.kind];
      const prop: MapProp = {
        kind: tool.kind,
        x: pt.x,
        y: pt.y,
        r: tpl.r,
        rot: Number((Math.random() * Math.PI * 2).toFixed(2)),
      };
      setMap((prev) => {
        const nextProps = [...prev.props, prop];
        setSelected({ layer: 'prop', index: nextProps.length - 1 });
        return { ...prev, props: nextProps };
      });
    }
  };

  const handleCanvasMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || !drag.active) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    if (!pt) return;

    setMap((prev) => {
      if (drag.layer === 'obstacle') {
        const target = prev.obstacles[drag.index];
        if (!target) return prev;
        const nx = Math.max(20, Math.min(WORLD_WIDTH - target.w - 20, Math.round(pt.x - drag.offsetX)));
        const ny = Math.max(20, Math.min(WORLD_HEIGHT - target.h - 20, Math.round(pt.y - drag.offsetY)));
        const nextObs = [...prev.obstacles];
        nextObs[drag.index] = { ...target, x: nx, y: ny };
        return { ...prev, obstacles: nextObs };
      }
      if (drag.layer === 'zone') {
        const target = prev.zones[drag.index];
        if (!target) return prev;
        const nx = Math.max(0, Math.min(WORLD_WIDTH - target.w, Math.round(pt.x - drag.offsetX)));
        const ny = Math.max(0, Math.min(WORLD_HEIGHT - target.h, Math.round(pt.y - drag.offsetY)));
        const nextZones = [...prev.zones];
        nextZones[drag.index] = { ...target, x: nx, y: ny };
        return { ...prev, zones: nextZones };
      }
      const target = prev.props[drag.index];
      if (!target) return prev;
      const nextProps = [...prev.props];
      nextProps[drag.index] = {
        ...target,
        x: Math.max(20, Math.min(WORLD_WIDTH - 20, Math.round(pt.x - drag.offsetX))),
        y: Math.max(20, Math.min(WORLD_HEIGHT - 20, Math.round(pt.y - drag.offsetY))),
      };
      return { ...prev, props: nextProps };
    });
  };

  const handleCanvasUp = () => {
    if (dragRef.current) dragRef.current.active = false;
  };

  const deleteSelected = useCallback(() => {
    if (!selected) return;
    setMap((prev) => {
      if (selected.layer === 'obstacle') {
        return { ...prev, obstacles: prev.obstacles.filter((_, i) => i !== selected.index) };
      }
      if (selected.layer === 'zone') {
        return { ...prev, zones: prev.zones.filter((_, i) => i !== selected.index) };
      }
      return { ...prev, props: prev.props.filter((_, i) => i !== selected.index) };
    });
    setSelected(null);
  }, [selected]);

  const copySelectedObject = useCallback(() => {
    if (!selected) return;
    if (selected.layer === 'obstacle' && map.obstacles[selected.index]) {
      setCopiedObj({ layer: 'obstacle', data: { ...map.obstacles[selected.index] } });
      flash('Object copied — press Paste to stamp');
    } else if (selected.layer === 'zone' && map.zones[selected.index]) {
      setCopiedObj({ layer: 'zone', data: { ...map.zones[selected.index] } });
      flash('Zone copied — press Paste to stamp');
    } else if (selected.layer === 'prop' && map.props[selected.index]) {
      setCopiedObj({ layer: 'prop', data: { ...map.props[selected.index] } });
      flash('Prop copied — press Paste to stamp');
    }
  }, [selected, map, flash]);

  const pasteCopiedObject = useCallback(() => {
    const source =
      copiedObj ??
      (selected?.layer === 'obstacle' && map.obstacles[selected.index]
        ? ({ layer: 'obstacle', data: { ...map.obstacles[selected.index] } } as const)
        : selected?.layer === 'zone' && map.zones[selected.index]
        ? ({ layer: 'zone', data: { ...map.zones[selected.index] } } as const)
        : selected?.layer === 'prop' && map.props[selected.index]
        ? ({ layer: 'prop', data: { ...map.props[selected.index] } } as const)
        : null);
    if (!source) return;

    if (source.layer === 'obstacle') {
      const o = source.data;
      const clone: MapObstacle = {
        ...o,
        id: `o_${Date.now().toString(36)}`,
        x: Math.min(WORLD_WIDTH - o.w - 20, o.x + 55),
        y: Math.min(WORLD_HEIGHT - o.h - 20, o.y + 55),
      };
      setMap((prev) => {
        const next = [...prev.obstacles, clone];
        setSelected({ layer: 'obstacle', index: next.length - 1 });
        return { ...prev, obstacles: next };
      });
      setCopiedObj({ layer: 'obstacle', data: clone });
    } else if (source.layer === 'zone') {
      const z = source.data;
      const clone: MapZone = {
        ...z,
        x: Math.min(WORLD_WIDTH - z.w, z.x + 60),
        y: Math.min(WORLD_HEIGHT - z.h, z.y + 60),
      };
      setMap((prev) => {
        const next = [...prev.zones, clone];
        setSelected({ layer: 'zone', index: next.length - 1 });
        return { ...prev, zones: next };
      });
      setCopiedObj({ layer: 'zone', data: clone });
    } else {
      const p = source.data;
      const clone: MapProp = {
        ...p,
        x: Math.min(WORLD_WIDTH - 20, p.x + 48),
        y: Math.min(WORLD_HEIGHT - 20, p.y + 48),
      };
      setMap((prev) => {
        const next = [...prev.props, clone];
        setSelected({ layer: 'prop', index: next.length - 1 });
        return { ...prev, props: next };
      });
      setCopiedObj({ layer: 'prop', data: clone });
    }
  }, [copiedObj, selected, map]);

  const rotateSelected = () => {
    if (!selected) return;
    setMap((prev) => {
      if (selected.layer === 'obstacle') {
        const o = prev.obstacles[selected.index];
        if (!o) return prev;
        const nextObs = [...prev.obstacles];
        nextObs[selected.index] = {
          ...o,
          w: o.h,
          h: o.w,
          roofRidge: o.kind === 'shack' ? (o.roofRidge === 'vertical' ? 'horizontal' : 'vertical') : undefined,
        };
        return { ...prev, obstacles: nextObs };
      }
      if (selected.layer === 'zone') {
        const z = prev.zones[selected.index];
        if (!z) return prev;
        const nextZones = [...prev.zones];
        nextZones[selected.index] = { ...z, w: z.h, h: z.w };
        return { ...prev, zones: nextZones };
      }
      return prev;
    });
  };

  const resizeSelected = (dw: number, dh: number) => {
    if (!selected || selected.layer === 'prop') return;
    setMap((prev) => {
      if (selected.layer === 'obstacle') {
        const o = prev.obstacles[selected.index];
        if (!o) return prev;
        const nextObs = [...prev.obstacles];
        nextObs[selected.index] = {
          ...o,
          w: Math.max(24, Math.min(520, o.w + dw)),
          h: Math.max(20, Math.min(460, o.h + dh)),
        };
        return { ...prev, obstacles: nextObs };
      }
      const z = prev.zones[selected.index];
      if (!z) return prev;
      const nextZones = [...prev.zones];
      nextZones[selected.index] = {
        ...z,
        w: Math.max(60, Math.min(WORLD_WIDTH, z.w + dw)),
        h: Math.max(60, Math.min(WORLD_HEIGHT, z.h + dh)),
      };
      return { ...prev, zones: nextZones };
    });
  };

  // Keyboard shortcuts: Ctrl+C, Ctrl+V, Delete
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelectedObject();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteCopiedObject();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [copySelectedObject, pasteCopiedObject, deleteSelected]);

  const handleCopyMapCode = () => {
    const code = encodeMapCode(map);
    navigator.clipboard?.writeText(code).catch(() => {});
    setPasteText(code);
    setCopiedCode(true);
    flash('Map code copied to clipboard!');
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handlePasteLoadMap = () => {
    const parsed = decodeMapCode(pasteText);
    if (!parsed) {
      flash('Invalid map code or JSON. Paste a DZMAP:... code.', 'err');
      return;
    }
    setMap(parsed);
    setSelected(null);
    flash(`Loaded "${parsed.name}" (${parsed.obstacles.length} structures)`);
  };

  const selectedObstacle =
    selected?.layer === 'obstacle' ? map.obstacles[selected.index] ?? null : null;

  return (
    <div className="safe-area-modal fixed inset-0 z-50 flex items-center justify-center bg-[#0A0806]/92 backdrop-blur-sm">
      <div className="flex h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border-2 border-[#6B543A] bg-[#17120D] text-[#E6DCC8] shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3A2E22] bg-[#120E0A] px-3.5 py-2">
          <div className="flex items-center gap-2.5">
            <MapIcon className="h-4 w-4 text-[#D4A154]" />
            <h2 className="font-display text-base font-bold tracking-wider text-[#F5ECD9] uppercase sm:text-lg">
              Map Maker · Copy & Paste
            </h2>
            <input
              type="text"
              value={map.name}
              onChange={(e) => setMap((prev) => ({ ...prev, name: e.target.value.slice(0, 32) }))}
              placeholder="Map Name"
              className="w-40 rounded border border-[#4D3D2D] bg-[#1C1611] px-2.5 py-1 text-xs font-semibold text-[#F5ECD9] outline-none focus:border-[#D4A154]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMap(getDefaultMapData());
                setSelected(null);
                flash('Loaded Crossroads preset');
              }}
              className="rounded border border-[#4A3B2C] bg-[#1E1812] px-2.5 py-1 font-display text-[11px] font-bold tracking-wider text-[#C9B99F] uppercase hover:border-[#D4A154]"
            >
              Crossroads
            </button>
            <button
              type="button"
              onClick={() => {
                setMap(getFortressMapData());
                setSelected(null);
                flash('Loaded Fortress preset');
              }}
              className="rounded border border-[#4A3B2C] bg-[#1E1812] px-2.5 py-1 font-display text-[11px] font-bold tracking-wider text-[#C9B99F] uppercase hover:border-[#D4A154]"
            >
              Fortress
            </button>
            <button
              type="button"
              onClick={() => {
                setMap(getBlankMapData());
                setSelected(null);
                flash('Cleared to Blank Wasteland');
              }}
              className="rounded border border-[#4A3B2C] bg-[#1E1812] px-2.5 py-1 font-display text-[11px] font-bold tracking-wider text-[#C9B99F] uppercase hover:border-[#D4A154]"
            >
              Blank
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 rounded p-1 text-[#A8977E] hover:text-[#F5ECD9]"
              aria-label="Close Map Maker"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main 3-Column Editor Workspace */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* LEFT: Place & Select Palette */}
          <div className="flex w-40 shrink-0 flex-col gap-2 overflow-y-auto border-r border-[#362B20] bg-[#14100C] p-2.5 sm:w-44">
            <button
              type="button"
              onClick={() => setTool({ mode: 'select' })}
              className={`flex items-center gap-2 rounded border px-2.5 py-1.5 font-display text-xs font-bold tracking-wider uppercase ${
                tool.mode === 'select'
                  ? 'border-[#5EE881] bg-[#183020] text-[#C8FFD4]'
                  : 'border-[#45382B] bg-[#1E1812] text-[#C9B99F]'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              Select / Move
            </button>

            <div className="mt-1 text-[10px] font-bold tracking-widest text-[#9C8B74] uppercase">
              Structures
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(Object.keys(OBSTACLE_TEMPLATES) as ObstacleKind[]).map((k) => {
                const active = tool.mode === 'obstacle' && tool.kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTool({ mode: 'obstacle', kind: k })}
                    className={`rounded border px-1.5 py-1.5 text-center font-display text-[10px] font-bold uppercase ${
                      active
                        ? 'border-[#D4A154] bg-[#332517] text-[#FAF0DD]'
                        : 'border-[#3D3125] bg-[#1B1611] text-[#BFB098] hover:border-[#7A6349]'
                    }`}
                  >
                    {OBSTACLE_TEMPLATES[k].label}
                  </button>
                );
              })}
            </div>

            <div className="mt-1 text-[10px] font-bold tracking-widest text-[#9C8B74] uppercase">
              Roads & Yards
            </div>
            <div className="grid grid-cols-1 gap-1">
              {(Object.keys(ZONE_TEMPLATES) as Exclude<MapZone['kind'], 'scrub'>[]).map((k) => {
                const active = tool.mode === 'zone' && tool.kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTool({ mode: 'zone', kind: k })}
                    className={`rounded border px-2 py-1 text-left font-display text-[10px] font-bold uppercase ${
                      active
                        ? 'border-[#D4A154] bg-[#332517] text-[#FAF0DD]'
                        : 'border-[#3D3125] bg-[#1B1611] text-[#BFB098] hover:border-[#7A6349]'
                    }`}
                  >
                    {ZONE_TEMPLATES[k].label}
                  </button>
                );
              })}
            </div>

            <div className="mt-1 text-[10px] font-bold tracking-widest text-[#9C8B74] uppercase">
              Props
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(Object.keys(PROP_TEMPLATES) as Exclude<MapProp['kind'], 'crack'>[]).map((k) => {
                const active = tool.mode === 'prop' && tool.kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTool({ mode: 'prop', kind: k })}
                    className={`rounded border px-1.5 py-1 text-center font-display text-[10px] font-bold uppercase ${
                      active
                        ? 'border-[#D4A154] bg-[#332517] text-[#FAF0DD]'
                        : 'border-[#3D3125] bg-[#1B1611] text-[#BFB098] hover:border-[#7A6349]'
                    }`}
                  >
                    {PROP_TEMPLATES[k].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* CENTER: Interactive Aerial Map Canvas */}
          <div className="relative flex min-w-0 flex-1 flex-col bg-[#120E0A]">
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasDown}
              onPointerMove={handleCanvasMove}
              onPointerUp={handleCanvasUp}
              onPointerCancel={handleCanvasUp}
              className="h-full w-full flex-1 cursor-crosshair touch-none"
            />
            {statusMsg && (
              <div
                className={`pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 rounded border px-3 py-1 font-mono-tabular text-xs font-bold shadow-lg ${
                  statusMsg.tone === 'err'
                    ? 'border-[#8C3728] bg-[#2B1410]/95 text-[#F2B8AD]'
                    : 'border-[#477A52] bg-[#132617]/95 text-[#8FFFA8]'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            {/* Selected Object Action Strip */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[#362B20] bg-[#16110D] px-3 py-1.5 text-xs">
              <button
                type="button"
                disabled={!selected}
                onClick={copySelectedObject}
                className="inline-flex items-center gap-1 rounded border border-[#4D3E2E] bg-[#221B14] px-2.5 py-1 font-display text-[11px] font-bold uppercase text-[#E6DCC8] hover:border-[#D4A154] disabled:opacity-35"
              >
                <Copy className="h-3 w-3" />
                Copy Item
              </button>
              <button
                type="button"
                disabled={!copiedObj && !selected}
                onClick={pasteCopiedObject}
                className="inline-flex items-center gap-1 rounded border border-[#4D3E2E] bg-[#221B14] px-2.5 py-1 font-display text-[11px] font-bold uppercase text-[#E6DCC8] hover:border-[#5EE881] disabled:opacity-35"
              >
                <CopyPlus className="h-3 w-3 text-[#5EE881]" />
                Paste Item
              </button>
              <button
                type="button"
                disabled={!selected || selected.layer === 'prop'}
                onClick={rotateSelected}
                className="inline-flex items-center gap-1 rounded border border-[#4D3E2E] bg-[#221B14] px-2.5 py-1 font-display text-[11px] font-bold uppercase text-[#E6DCC8] hover:border-[#D4A154] disabled:opacity-35"
              >
                <RotateCw className="h-3 w-3" />
                Rotate
              </button>
              <button
                type="button"
                disabled={!selected || selected.layer === 'prop'}
                onClick={() => resizeSelected(30, 0)}
                className="rounded border border-[#4D3E2E] bg-[#221B14] px-2 py-1 font-mono-tabular text-[10px] font-bold text-[#D4C4AB] disabled:opacity-35"
              >
                W+
              </button>
              <button
                type="button"
                disabled={!selected || selected.layer === 'prop'}
                onClick={() => resizeSelected(-30, 0)}
                className="rounded border border-[#4D3E2E] bg-[#221B14] px-2 py-1 font-mono-tabular text-[10px] font-bold text-[#D4C4AB] disabled:opacity-35"
              >
                W-
              </button>
              <button
                type="button"
                disabled={!selected || selected.layer === 'prop'}
                onClick={() => resizeSelected(0, 30)}
                className="rounded border border-[#4D3E2E] bg-[#221B14] px-2 py-1 font-mono-tabular text-[10px] font-bold text-[#D4C4AB] disabled:opacity-35"
              >
                H+
              </button>
              <button
                type="button"
                disabled={!selected || selected.layer === 'prop'}
                onClick={() => resizeSelected(0, -30)}
                className="rounded border border-[#4D3E2E] bg-[#221B14] px-2 py-1 font-mono-tabular text-[10px] font-bold text-[#D4C4AB] disabled:opacity-35"
              >
                H-
              </button>

              {selectedObstacle && (selectedObstacle.kind === 'shack' || selectedObstacle.kind === 'ruin') && (
                <input
                  type="text"
                  value={selectedObstacle.label ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase().slice(0, 14);
                    setMap((prev) => {
                      if (!selected || selected.layer !== 'obstacle') return prev;
                      const next = [...prev.obstacles];
                      next[selected.index] = {
                        ...next[selected.index],
                        label: val || undefined,
                      };
                      return { ...prev, obstacles: next };
                    });
                  }}
                  placeholder="Roof Label"
                  className="w-24 rounded border border-[#524334] bg-[#120E0A] px-2 py-1 text-[11px] font-bold text-[#F5ECD9] uppercase outline-none focus:border-[#D4A154]"
                />
              )}

              <button
                type="button"
                disabled={!selected}
                onClick={deleteSelected}
                className="ml-auto inline-flex items-center gap-1 rounded border border-[#7A3226] bg-[#2B1410] px-2.5 py-1 font-display text-[11px] font-bold uppercase text-[#F2B8AD] hover:bg-[#3A1B16] disabled:opacity-35"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            </div>
          </div>

          {/* RIGHT: Copy & Paste Map Code Panel */}
          <div className="flex w-56 shrink-0 flex-col justify-between gap-2.5 overflow-y-auto border-l border-[#362B20] bg-[#14100C] p-3 sm:w-64">
            <div className="space-y-2.5">
              <div>
                <p className="font-display text-xs font-bold tracking-widest text-[#D4A154] uppercase">
                  Copy & Paste Map Code
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#9E8D75]">
                  Copy your map code to share or save it, or paste any map code below to load it instantly.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopyMapCode}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#D4A154] bg-[#2B2114] px-3 py-2 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase hover:bg-[#3A2C1B]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-[#7EC864]" /> : <Copy className="h-3.5 w-3.5 text-[#D4A154]" />}
                {copiedCode ? 'Map Code Copied!' : 'Copy Map Code'}
              </button>

              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={6}
                placeholder="Paste DZMAP:... code or JSON here..."
                className="w-full resize-none rounded border border-[#4D3D2D] bg-[#0F0C09] p-2 font-mono-tabular text-[10px] text-[#D8CBB4] outline-none focus:border-[#5EE881]"
              />

              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={handlePasteLoadMap}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#4B7D55] bg-[#16291A] px-3 py-2 font-display text-xs font-bold tracking-wider text-[#B8FFC8] uppercase hover:bg-[#1E3824] disabled:opacity-40"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste & Load Map
              </button>

              <div className="rounded border border-[#33291F] bg-[#100D0A] p-2 font-mono-tabular text-[10px] text-[#A8977E]">
                Structures: <span className="text-[#F5ECD9]">{map.obstacles.length}</span> · Roads:{' '}
                <span className="text-[#F5ECD9]">{Math.max(0, map.zones.length - 1)}</span> · Props:{' '}
                <span className="text-[#F5ECD9]">{map.props.length}</span>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[#362B20] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  onSaveAndApply(map);
                  flash(inMatch ? 'Map applied live to match!' : 'Custom map saved for Play!');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border-2 border-[#D4A154] bg-[#A84928] px-3 py-2.5 font-display text-sm font-bold tracking-wider text-[#FAF0DD] uppercase shadow-lg hover:bg-[#BC532E]"
              >
                <Save className="h-4 w-4" />
                {inMatch ? 'Apply Live Map' : 'Save & Use Map'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const def = getDefaultMapData();
                  setMap(def);
                  setSelected(null);
                  onResetDefault();
                  flash('Reset to Default Crossroads');
                }}
                className="w-full rounded border border-[#45382B] bg-[#1C1611] py-1.5 font-display text-[11px] font-semibold tracking-wider text-[#A8977E] uppercase hover:text-[#F5ECD9]"
              >
                Reset to Default Map
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

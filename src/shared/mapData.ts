export const WORLD_WIDTH = 5600;
export const WORLD_HEIGHT = 4400;

export const TRAIN_TRACK_Y = 1220;
export const TRAIN_TRACK_HEIGHT = 72;
export const TRAIN_CROSSING_XS = [940, 1880, 2800, 3720, 4660] as const;

export type ObstacleKind =
  | 'shack'
  | 'ruin'
  | 'barn'
  | 'depot'
  | 'silo'
  | 'bunker'
  | 'car'
  | 'truck'
  | 'crate'
  | 'sandbag';

export interface MapObstacle {
  id: string;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  accent?: string;
  blocksBullets: boolean;
  label?: string;
  roofRidge?: 'horizontal' | 'vertical';
}

export interface MapZone {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'dirt_road' | 'cracked_asphalt' | 'scrub' | 'yard';
}

export interface MapProp {
  kind: 'bush' | 'dead_tree' | 'tire' | 'barrel_fire' | 'crack' | 'rubble';
  x: number;
  y: number;
  r: number;
  rot: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
}

export const MAP_ZONES: MapZone[] = [
  // Base dry scrubland & parched earth across 2x wasteland
  { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT, kind: 'scrub' },
  // Horizontal cracked highways & dirt avenues
  { x: 0, y: 640, w: WORLD_WIDTH, h: 200, kind: 'cracked_asphalt' },
  { x: 0, y: 2100, w: WORLD_WIDTH, h: 200, kind: 'dirt_road' },
  { x: 0, y: 3560, w: WORLD_WIDTH, h: 200, kind: 'cracked_asphalt' },
  // Vertical weathered dirt & asphalt avenues (aligned with TRAIN_CROSSING_XS)
  { x: 840, y: 0, w: 200, h: WORLD_HEIGHT, kind: 'dirt_road' },
  { x: 1780, y: 0, w: 200, h: WORLD_HEIGHT, kind: 'cracked_asphalt' },
  { x: 2700, y: 0, w: 200, h: WORLD_HEIGHT, kind: 'cracked_asphalt' },
  { x: 3620, y: 0, w: 200, h: WORLD_HEIGHT, kind: 'cracked_asphalt' },
  { x: 4560, y: 0, w: 200, h: WORLD_HEIGHT, kind: 'dirt_road' },
  // Central dusty salvage crossroads yard
  { x: 2420, y: 1840, w: 760, h: 720, kind: 'yard' },
  // Secondary rail freight yard (south of tracks, east-mid)
  { x: 3860, y: 1380, w: 620, h: 620, kind: 'yard' },
  // Western farmstead yard
  { x: 1100, y: 2420, w: 620, h: 580, kind: 'yard' },
];

export const MAP_OBSTACLES: MapObstacle[] = [
  // === ROW 1: Far North Outskirts (y: 160..520) ===
  { id: 'b1', kind: 'shack', x: 220, y: 175, w: 280, h: 195, color: '#5E4232', accent: '#7A4329', blocksBullets: true, label: 'LUMBER MILL', roofRidge: 'horizontal' },
  { id: 'b2', kind: 'ruin', x: 1180, y: 170, w: 320, h: 185, color: '#694B3A', accent: '#4A382C', blocksBullets: true, label: 'MOTEL' },
  { id: 'b3', kind: 'bunker', x: 2140, y: 180, w: 280, h: 175, color: '#5A554C', accent: '#3D3933', blocksBullets: true, label: 'NORTH BUNKER' },
  { id: 'b4', kind: 'depot', x: 3100, y: 170, w: 320, h: 185, color: '#4F4942', accent: '#6B5A48', blocksBullets: true, label: 'GUNSMITH', roofRidge: 'horizontal' },
  { id: 'b5', kind: 'barn', x: 4000, y: 175, w: 310, h: 210, color: '#78362B', accent: '#52241C', blocksBullets: true, label: 'RED BARN', roofRidge: 'horizontal' },
  { id: 'b6', kind: 'silo', x: 5040, y: 185, w: 195, h: 195, color: '#6E5A49', accent: '#8A4B2A', blocksBullets: true, label: 'GRAIN SILO' },

  // === ROW 2: North Rail Strip (between y=840 highway and y=1220 tracks — strictly y: 900..1095) ===
  { id: 'b7', kind: 'depot', x: 220, y: 910, w: 310, h: 170, color: '#514A42', accent: '#7D452B', blocksBullets: true, label: 'SWITCHHOUSE', roofRidge: 'horizontal' },
  { id: 'b8', kind: 'shack', x: 1200, y: 915, w: 280, h: 165, color: '#5D4434', accent: '#76452B', blocksBullets: true, label: 'TICKET SHED', roofRidge: 'horizontal' },
  { id: 'b9', kind: 'bunker', x: 2160, y: 915, w: 260, h: 160, color: '#58534B', accent: '#3E3A34', blocksBullets: true, label: 'CHECKPOINT' },
  { id: 'b10', kind: 'depot', x: 3080, y: 910, w: 320, h: 170, color: '#534A41', accent: '#7A4A2E', blocksBullets: true, label: 'RAIL DEPOT', roofRidge: 'horizontal' },
  { id: 'b11', kind: 'ruin', x: 4020, y: 915, w: 280, h: 165, color: '#664B3B', accent: '#49372B', blocksBullets: true, label: 'SIGNAL TOWER' },
  { id: 'b12', kind: 'shack', x: 4960, y: 915, w: 290, h: 165, color: '#5A4335', accent: '#74442A', blocksBullets: true, label: 'FUEL SHED', roofRidge: 'horizontal' },

  // === ROW 3: Mid-North District (south of tracks y=1360..1980, clear of center yard) ===
  { id: 'b13', kind: 'barn', x: 210, y: 1440, w: 290, h: 270, color: '#75352A', accent: '#4F221B', blocksBullets: true, label: 'WEST BARN', roofRidge: 'vertical' },
  { id: 'b14', kind: 'depot', x: 1180, y: 1470, w: 300, h: 220, color: '#514A42', accent: '#7D452B', blocksBullets: true, label: 'GARAGE', roofRidge: 'horizontal' },
  { id: 'b15', kind: 'silo', x: 2160, y: 1450, w: 185, h: 185, color: '#695747', accent: '#83492A', blocksBullets: true, label: 'SILO' },
  { id: 'b16', kind: 'bunker', x: 3180, y: 1450, w: 270, h: 190, color: '#5A554C', accent: '#3D3933', blocksBullets: true, label: 'ARMORY' },
  { id: 'b17', kind: 'depot', x: 4040, y: 1510, w: 310, h: 210, color: '#4E473F', accent: '#6F4930', blocksBullets: true, label: 'FREIGHT YARD', roofRidge: 'horizontal' },
  { id: 'b18', kind: 'ruin', x: 4960, y: 1460, w: 290, h: 260, color: '#65493A', accent: '#4B362A', blocksBullets: true, label: 'WAREHOUSE' },

  // === ROW 4: Mid-South District (south of center avenue y=2500..3380) ===
  { id: 'b19', kind: 'ruin', x: 220, y: 2560, w: 290, h: 250, color: '#644839', accent: '#4A352A', blocksBullets: true, label: 'OLD CLINIC' },
  { id: 'b20', kind: 'barn', x: 1200, y: 2580, w: 300, h: 240, color: '#74362B', accent: '#4E231B', blocksBullets: true, label: 'FARMHOUSE', roofRidge: 'horizontal' },
  { id: 'b21', kind: 'silo', x: 2160, y: 2760, w: 185, h: 185, color: '#665445', accent: '#824628', blocksBullets: true },
  { id: 'b22', kind: 'bunker', x: 3140, y: 2760, w: 280, h: 190, color: '#58534B', accent: '#3E3A34', blocksBullets: true, label: 'COMMS BUNKER' },
  { id: 'b23', kind: 'shack', x: 4000, y: 2580, w: 300, h: 220, color: '#5B4333', accent: '#75462B', blocksBullets: true, label: 'SALVAGE SHOP', roofRidge: 'horizontal' },
  { id: 'b24', kind: 'barn', x: 4950, y: 2560, w: 290, h: 260, color: '#70352A', accent: '#4D231B', blocksBullets: true, label: 'STABLES', roofRidge: 'vertical' },

  // Lower-mid flanking structures (y: 3060..3360)
  { id: 'b25', kind: 'shack', x: 250, y: 3120, w: 260, h: 190, color: '#5A4435', accent: '#75452B', blocksBullets: true, roofRidge: 'horizontal' },
  { id: 'b26', kind: 'silo', x: 1260, y: 3110, w: 180, h: 180, color: '#6C5948', accent: '#864A29', blocksBullets: true },
  { id: 'b27', kind: 'depot', x: 4000, y: 3100, w: 300, h: 200, color: '#514941', accent: '#734A2E', blocksBullets: true, label: 'WORKSHOP', roofRidge: 'horizontal' },
  { id: 'b28', kind: 'bunker', x: 4960, y: 3110, w: 270, h: 190, color: '#565149', accent: '#3B3731', blocksBullets: true },

  // === ROW 5: Far South Outskirts (y: 3920..4220) ===
  { id: 'b29', kind: 'shack', x: 230, y: 3940, w: 280, h: 195, color: '#594334', accent: '#77472E', blocksBullets: true, label: 'OUTPOST', roofRidge: 'horizontal' },
  { id: 'b30', kind: 'depot', x: 1180, y: 3940, w: 320, h: 195, color: '#524B42', accent: '#6E5A46', blocksBullets: true, label: 'BUS STATION', roofRidge: 'horizontal' },
  { id: 'b31', kind: 'ruin', x: 2140, y: 3945, w: 290, h: 190, color: '#644939', accent: '#47362A', blocksBullets: true, label: 'RUINS' },
  { id: 'b32', kind: 'shack', x: 3100, y: 3945, w: 310, h: 190, color: '#54463A', accent: '#754328', blocksBullets: true, label: 'SCRAPYARD', roofRidge: 'horizontal' },
  { id: 'b33', kind: 'bunker', x: 4010, y: 3945, w: 290, h: 190, color: '#59544C', accent: '#3D3932', blocksBullets: true, label: 'SOUTH BUNKER' },
  { id: 'b34', kind: 'ruin', x: 4950, y: 3940, w: 280, h: 195, color: '#654A3A', accent: '#49372B', blocksBullets: true, label: 'FOUNDRY' },

  // === Central Courtyard Burlap Sandbags (around (2800, 2200)) ===
  { id: 's1', kind: 'sandbag', x: 2470, y: 1880, w: 120, h: 26, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
  { id: 's2', kind: 'sandbag', x: 3010, y: 1880, w: 120, h: 26, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
  { id: 's3', kind: 'sandbag', x: 2470, y: 2494, w: 120, h: 26, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
  { id: 's4', kind: 'sandbag', x: 3010, y: 2494, w: 120, h: 26, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
  { id: 's5', kind: 'sandbag', x: 2450, y: 2140, w: 26, h: 120, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
  { id: 's6', kind: 'sandbag', x: 3124, y: 2140, w: 26, h: 120, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },

  // === Burnt-out Rusted Pickup Wrecks & Freight Trucks ===
  { id: 'c1', kind: 'car', x: 910, y: 340, w: 52, h: 98, color: '#6B3A24', accent: '#4A291A', blocksBullets: true },
  { id: 'c2', kind: 'truck', x: 1460, y: 705, w: 138, h: 58, color: '#534535', accent: '#734025', blocksBullets: true },
  { id: 'c3', kind: 'car', x: 2440, y: 720, w: 98, h: 50, color: '#4E463B', accent: '#6E412A', blocksBullets: true },
  { id: 'c4', kind: 'truck', x: 3980, y: 705, w: 138, h: 58, color: '#5B3E2B', accent: '#442D1E', blocksBullets: true },
  { id: 'c5', kind: 'car', x: 4630, y: 350, w: 52, h: 98, color: '#6E512E', accent: '#4C361E', blocksBullets: true },
  { id: 'c6', kind: 'truck', x: 905, y: 1750, w: 58, h: 138, color: '#4F4236', accent: '#6D3E25', blocksBullets: true },
  { id: 'c7', kind: 'car', x: 1850, y: 1760, w: 52, h: 98, color: '#633B28', accent: '#452A1C', blocksBullets: true },
  { id: 'c8', kind: 'car', x: 3690, y: 1760, w: 52, h: 98, color: '#4B4A3A', accent: '#68412A', blocksBullets: true },
  { id: 'c9', kind: 'truck', x: 4630, y: 1750, w: 58, h: 138, color: '#544537', accent: '#724227', blocksBullets: true },
  { id: 'c10', kind: 'car', x: 1440, y: 2170, w: 98, h: 50, color: '#6B3D27', accent: '#48281A', blocksBullets: true },
  { id: 'c11', kind: 'truck', x: 4050, y: 2170, w: 138, h: 58, color: '#504438', accent: '#6F4026', blocksBullets: true },
  { id: 'c12', kind: 'car', x: 910, y: 3000, w: 52, h: 98, color: '#5D4832', accent: '#423222', blocksBullets: true },
  { id: 'c13', kind: 'truck', x: 1460, y: 3625, w: 138, h: 58, color: '#554638', accent: '#703F24', blocksBullets: true },
  { id: 'c14', kind: 'car', x: 2440, y: 3635, w: 98, h: 50, color: '#633B28', accent: '#452A1C', blocksBullets: true },
  { id: 'c15', kind: 'truck', x: 3980, y: 3625, w: 138, h: 58, color: '#5B3E2B', accent: '#442D1E', blocksBullets: true },
  { id: 'c16', kind: 'car', x: 4630, y: 3020, w: 52, h: 98, color: '#4B4A3A', accent: '#68412A', blocksBullets: true },

  // === Old Timber Salvage Crates ===
  { id: 'k1', kind: 'crate', x: 1640, y: 290, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k2', kind: 'crate', x: 3500, y: 290, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k3', kind: 'crate', x: 660, y: 1540, w: 62, h: 62, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k4', kind: 'crate', x: 2050, y: 1860, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k5', kind: 'crate', x: 3480, y: 1860, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k6', kind: 'crate', x: 4840, y: 1820, w: 62, h: 62, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k7', kind: 'crate', x: 1630, y: 2660, w: 62, h: 62, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k8', kind: 'crate', x: 3860, y: 2660, w: 62, h: 62, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k9', kind: 'crate', x: 2480, y: 3160, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k10', kind: 'crate', x: 3060, y: 3160, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k11', kind: 'crate', x: 1640, y: 4010, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
  { id: 'k12', kind: 'crate', x: 3500, y: 4010, w: 60, h: 60, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
];

// Decorative wasteland details (non-blocking foliage, rubble, tires, burn barrels)
export const MAP_PROPS: MapProp[] = [
  // Flickering burn barrels around yards & checkpoints
  { kind: 'barrel_fire', x: 2580, y: 1970, r: 14, rot: 0 },
  { kind: 'barrel_fire', x: 3020, y: 2430, r: 14, rot: 1.2 },
  { kind: 'barrel_fire', x: 1120, y: 1440, r: 13, rot: 0.4 },
  { kind: 'barrel_fire', x: 3920, y: 1440, r: 13, rot: 2.1 },
  { kind: 'barrel_fire', x: 1160, y: 2940, r: 13, rot: 0.8 },
  { kind: 'barrel_fire', x: 4420, y: 2940, r: 13, rot: 1.7 },
  { kind: 'barrel_fire', x: 2660, y: 3860, r: 13, rot: 2.5 },
  { kind: 'barrel_fire', x: 2940, y: 540, r: 13, rot: 1.1 },

  // Dry overgrown scrub bushes
  { kind: 'bush', x: 640, y: 480, r: 30, rot: 0.4 },
  { kind: 'bush', x: 1580, y: 490, r: 26, rot: 1.5 },
  { kind: 'bush', x: 2560, y: 480, r: 32, rot: 2.3 },
  { kind: 'bush', x: 3500, y: 495, r: 28, rot: 0.8 },
  { kind: 'bush', x: 4440, y: 480, r: 34, rot: 1.9 },
  { kind: 'bush', x: 5340, y: 490, r: 29, rot: 0.2 },
  { kind: 'bush', x: 660, y: 1940, r: 31, rot: 2.7 },
  { kind: 'bush', x: 1620, y: 1920, r: 28, rot: 1.1 },
  { kind: 'bush', x: 2320, y: 1740, r: 30, rot: 0.6 },
  { kind: 'bush', x: 3320, y: 1740, r: 28, rot: 1.8 },
  { kind: 'bush', x: 4440, y: 1920, r: 32, rot: 2.9 },
  { kind: 'bush', x: 5320, y: 1940, r: 30, rot: 0.5 },
  { kind: 'bush', x: 660, y: 2940, r: 31, rot: 1.3 },
  { kind: 'bush', x: 1680, y: 3320, r: 29, rot: 2.2 },
  { kind: 'bush', x: 2540, y: 2620, r: 27, rot: 0.9 },
  { kind: 'bush', x: 3060, y: 2620, r: 28, rot: 2.4 },
  { kind: 'bush', x: 4420, y: 3340, r: 33, rot: 1.6 },
  { kind: 'bush', x: 5320, y: 2960, r: 30, rot: 0.7 },
  { kind: 'bush', x: 660, y: 4220, r: 32, rot: 2.1 },
  { kind: 'bush', x: 2560, y: 4240, r: 28, rot: 1.0 },
  { kind: 'bush', x: 4460, y: 4220, r: 31, rot: 2.8 },

  // Dead gnarled trees
  { kind: 'dead_tree', x: 620, y: 1020, r: 38, rot: 0.3 },
  { kind: 'dead_tree', x: 1660, y: 1030, r: 36, rot: 1.4 },
  { kind: 'dead_tree', x: 3500, y: 1025, r: 39, rot: 2.1 },
  { kind: 'dead_tree', x: 4820, y: 1020, r: 37, rot: 0.9 },
  { kind: 'dead_tree', x: 640, y: 2420, r: 40, rot: 1.7 },
  { kind: 'dead_tree', x: 2040, y: 2440, r: 36, rot: 2.6 },
  { kind: 'dead_tree', x: 3520, y: 2440, r: 38, rot: 0.5 },
  { kind: 'dead_tree', x: 4840, y: 2420, r: 39, rot: 1.9 },
  { kind: 'dead_tree', x: 1640, y: 3860, r: 35, rot: 1.2 },
  { kind: 'dead_tree', x: 3920, y: 3860, r: 37, rot: 2.4 },
  { kind: 'dead_tree', x: 2040, y: 520, r: 36, rot: 0.7 },
  { kind: 'dead_tree', x: 3540, y: 520, r: 38, rot: 1.8 },

  // Scattered tires & rubble
  { kind: 'tire', x: 620, y: 1420, r: 11, rot: 0 },
  { kind: 'tire', x: 642, y: 1442, r: 11, rot: 0.5 },
  { kind: 'tire', x: 1560, y: 780, r: 11, rot: 0.2 },
  { kind: 'tire', x: 3560, y: 780, r: 11, rot: 1.1 },
  { kind: 'tire', x: 4480, y: 1480, r: 11, rot: 0.8 },
  { kind: 'tire', x: 1580, y: 3710, r: 11, rot: 0.3 },
  { kind: 'tire', x: 3960, y: 3710, r: 11, rot: 1.5 },
  { kind: 'rubble', x: 1540, y: 390, r: 26, rot: 0.6 },
  { kind: 'rubble', x: 2490, y: 1460, r: 28, rot: 1.4 },
  { kind: 'rubble', x: 3480, y: 2980, r: 29, rot: 2.2 },
  { kind: 'rubble', x: 600, y: 2840, r: 25, rot: 0.9 },
  { kind: 'rubble', x: 2490, y: 3980, r: 30, rot: 1.8 },
  { kind: 'rubble', x: 4860, y: 2860, r: 27, rot: 2.5 },
];

export const PLAYER_SPAWNS: SpawnPoint[] = [
  { x: 2730, y: 2140 },
  { x: 2870, y: 2140 },
  { x: 2730, y: 2260 },
  { x: 2870, y: 2260 },
  { x: 2800, y: 2040 },
  { x: 2800, y: 2360 },
];

export const LOOT_SPAWN_POINTS: SpawnPoint[] = [
  // Central Crossroads Yard
  { x: 2560, y: 2020 },
  { x: 3040, y: 2020 },
  { x: 2560, y: 2380 },
  { x: 3040, y: 2380 },
  // Highway intersections (North)
  { x: 940, y: 740 },
  { x: 1880, y: 740 },
  { x: 2800, y: 740 },
  { x: 3720, y: 740 },
  { x: 4660, y: 740 },
  // Central Avenue intersections
  { x: 940, y: 2200 },
  { x: 1880, y: 2200 },
  { x: 3720, y: 2200 },
  { x: 4660, y: 2200 },
  // Highway intersections (South)
  { x: 940, y: 3660 },
  { x: 1880, y: 3660 },
  { x: 2800, y: 3660 },
  { x: 3720, y: 3660 },
  { x: 4660, y: 3660 },
  // District pockets & yards
  { x: 580, y: 450 },
  { x: 1460, y: 450 },
  { x: 2480, y: 450 },
  { x: 3340, y: 450 },
  { x: 4320, y: 450 },
  { x: 5180, y: 450 },
  { x: 580, y: 1780 },
  { x: 1560, y: 1780 },
  { x: 2480, y: 1620 },
  { x: 3340, y: 1760 },
  { x: 4340, y: 1820 },
  { x: 5200, y: 1820 },
  { x: 580, y: 2940 },
  { x: 1580, y: 2920 },
  { x: 2460, y: 2940 },
  { x: 3340, y: 3040 },
  { x: 4320, y: 2940 },
  { x: 5200, y: 2940 },
  { x: 580, y: 3860 },
  { x: 1540, y: 3860 },
  { x: 2800, y: 4160 },
  { x: 4320, y: 3860 },
  { x: 5200, y: 3860 },
];

export const ZOMBIE_SPAWN_PERIMETER: SpawnPoint[] = [
  { x: 90, y: 740 },
  { x: 90, y: 2200 },
  { x: 90, y: 3660 },
  { x: WORLD_WIDTH - 90, y: 740 },
  { x: WORLD_WIDTH - 90, y: 2200 },
  { x: WORLD_WIDTH - 90, y: 3660 },
  { x: 940, y: 85 },
  { x: 1880, y: 85 },
  { x: 2800, y: 85 },
  { x: 3720, y: 85 },
  { x: 4660, y: 85 },
  { x: 940, y: WORLD_HEIGHT - 85 },
  { x: 1880, y: WORLD_HEIGHT - 85 },
  { x: 2800, y: WORLD_HEIGHT - 85 },
  { x: 3720, y: WORLD_HEIGHT - 85 },
  { x: 4660, y: WORLD_HEIGHT - 85 },
];

export interface CustomMapData {
  name: string;
  zones: MapZone[];
  obstacles: MapObstacle[];
  props: MapProp[];
}

export function getDefaultMapData(): CustomMapData {
  return {
    name: 'Rustic Crossroads XL',
    zones: MAP_ZONES.map((z) => ({ ...z })),
    obstacles: MAP_OBSTACLES.map((o) => ({ ...o })),
    props: MAP_PROPS.map((p) => ({ ...p })),
  };
}

export function getBlankMapData(): CustomMapData {
  return {
    name: 'Open Wasteland XL',
    zones: [
      { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT, kind: 'scrub' },
      { x: 2420, y: 1840, w: 760, h: 720, kind: 'yard' },
    ],
    obstacles: [],
    props: [
      { kind: 'barrel_fire', x: 2580, y: 1970, r: 14, rot: 0 },
      { kind: 'barrel_fire', x: 3020, y: 2430, r: 14, rot: 1.2 },
    ],
  };
}

export function getFortressMapData(): CustomMapData {
  return {
    name: 'Scrapyard Fortress XL',
    zones: [
      { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT, kind: 'scrub' },
      { x: 0, y: 2090, w: WORLD_WIDTH, h: 220, kind: 'dirt_road' },
      { x: 2690, y: 0, w: 220, h: WORLD_HEIGHT, kind: 'dirt_road' },
      { x: 2120, y: 1620, w: 1360, h: 1160, kind: 'yard' },
    ],
    obstacles: [
      { id: 'f1', kind: 'ruin', x: 2120, y: 1610, w: 460, h: 58, color: '#694B3A', accent: '#4A382C', blocksBullets: true },
      { id: 'f2', kind: 'ruin', x: 3020, y: 1610, w: 460, h: 58, color: '#694B3A', accent: '#4A382C', blocksBullets: true },
      { id: 'f3', kind: 'ruin', x: 2120, y: 2730, w: 460, h: 58, color: '#694B3A', accent: '#4A382C', blocksBullets: true },
      { id: 'f4', kind: 'ruin', x: 3020, y: 2730, w: 460, h: 58, color: '#694B3A', accent: '#4A382C', blocksBullets: true },
      { id: 'f5', kind: 'bunker', x: 640, y: 520, w: 320, h: 210, color: '#5A554C', accent: '#3D3933', blocksBullets: true, label: 'NW OUTPOST' },
      { id: 'f6', kind: 'depot', x: 4640, y: 520, w: 320, h: 210, color: '#524A41', accent: '#78462C', blocksBullets: true, label: 'NE ARMORY', roofRidge: 'horizontal' },
      { id: 'f7', kind: 'barn', x: 640, y: 3640, w: 320, h: 210, color: '#78362B', accent: '#52241C', blocksBullets: true, label: 'SW WORKSHOP', roofRidge: 'horizontal' },
      { id: 'f8', kind: 'bunker', x: 4640, y: 3640, w: 320, h: 210, color: '#5A554C', accent: '#3D3933', blocksBullets: true, label: 'SE BUNKER' },
      { id: 'f9', kind: 'sandbag', x: 2680, y: 1840, w: 240, h: 28, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
      { id: 'f10', kind: 'sandbag', x: 2680, y: 2530, w: 240, h: 28, color: '#8A7656', accent: '#6E5D42', blocksBullets: false },
      { id: 'f11', kind: 'truck', x: 1520, y: 2170, w: 142, h: 60, color: '#534535', accent: '#734025', blocksBullets: true },
      { id: 'f12', kind: 'truck', x: 3940, y: 2170, w: 142, h: 60, color: '#5B3E2B', accent: '#442D1E', blocksBullets: true },
      { id: 'f13', kind: 'crate', x: 2360, y: 1960, w: 64, h: 64, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
      { id: 'f14', kind: 'crate', x: 3180, y: 1960, w: 64, h: 64, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
      { id: 'f15', kind: 'crate', x: 2360, y: 2380, w: 64, h: 64, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
      { id: 'f16', kind: 'crate', x: 3180, y: 2380, w: 64, h: 64, color: '#6B4F32', accent: '#4C3722', blocksBullets: true },
    ],
    props: [
      { kind: 'barrel_fire', x: 2540, y: 1900, r: 14, rot: 0 },
      { kind: 'barrel_fire', x: 3060, y: 1900, r: 14, rot: 0.7 },
      { kind: 'barrel_fire', x: 2540, y: 2500, r: 14, rot: 1.5 },
      { kind: 'barrel_fire', x: 3060, y: 2500, r: 14, rot: 2.3 },
      { kind: 'dead_tree', x: 1540, y: 940, r: 38, rot: 0.4 },
      { kind: 'dead_tree', x: 4060, y: 940, r: 38, rot: 1.8 },
      { kind: 'dead_tree', x: 1540, y: 3440, r: 38, rot: 2.5 },
      { kind: 'dead_tree', x: 4060, y: 3440, r: 38, rot: 0.9 },
    ],
  };
}

const VALID_OBSTACLE_KINDS: ObstacleKind[] = [
  'shack',
  'ruin',
  'barn',
  'depot',
  'silo',
  'bunker',
  'car',
  'truck',
  'crate',
  'sandbag',
];
const VALID_ZONE_KINDS: MapZone['kind'][] = ['dirt_road', 'cracked_asphalt', 'scrub', 'yard'];
const VALID_PROP_KINDS: MapProp['kind'][] = ['bush', 'dead_tree', 'tire', 'barrel_fire', 'crack', 'rubble'];

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function sanitizeMapData(raw: unknown): CustomMapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 32)
      : 'Custom Map';

  const rawZones = Array.isArray(obj.zones) ? obj.zones.slice(0, 60) : [];
  const zones: MapZone[] = [];
  for (const z of rawZones) {
    if (!z || typeof z !== 'object') continue;
    const zo = z as Record<string, unknown>;
    const kind = VALID_ZONE_KINDS.includes(zo.kind as MapZone['kind'])
      ? (zo.kind as MapZone['kind'])
      : 'dirt_road';
    const x = Math.max(0, Math.min(WORLD_WIDTH - 40, Number(zo.x) || 0));
    const y = Math.max(0, Math.min(WORLD_HEIGHT - 40, Number(zo.y) || 0));
    const w = Math.max(40, Math.min(WORLD_WIDTH - x, Number(zo.w) || 180));
    const h = Math.max(40, Math.min(WORLD_HEIGHT - y, Number(zo.h) || 180));
    zones.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), kind });
  }
  if (!zones.some((z) => z.kind === 'scrub' && z.w >= WORLD_WIDTH * 0.9)) {
    zones.unshift({ x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT, kind: 'scrub' });
  }

  const rawObstacles = Array.isArray(obj.obstacles) ? obj.obstacles.slice(0, 160) : [];
  const obstacles: MapObstacle[] = [];
  for (let i = 0; i < rawObstacles.length; i++) {
    const o = rawObstacles[i];
    if (!o || typeof o !== 'object') continue;
    const oo = o as Record<string, unknown>;
    const kind = VALID_OBSTACLE_KINDS.includes(oo.kind as ObstacleKind)
      ? (oo.kind as ObstacleKind)
      : 'crate';
    const w = Math.max(24, Math.min(560, Math.round(Number(oo.w) || 120)));
    const h = Math.max(20, Math.min(480, Math.round(Number(oo.h) || 100)));
    const x = Math.max(20, Math.min(WORLD_WIDTH - w - 20, Math.round(Number(oo.x) || 200)));
    const y = Math.max(20, Math.min(WORLD_HEIGHT - h - 20, Math.round(Number(oo.y) || 200)));
    const color = typeof oo.color === 'string' && HEX_RE.test(oo.color) ? oo.color : '#5E4232';
    const accent = typeof oo.accent === 'string' && HEX_RE.test(oo.accent) ? oo.accent : '#4A382C';
    const blocksBullets =
      typeof oo.blocksBullets === 'boolean' ? oo.blocksBullets : kind !== 'sandbag';
    const label =
      typeof oo.label === 'string' && oo.label.trim().length > 0
        ? oo.label.trim().toUpperCase().slice(0, 14)
        : undefined;
    const roofRidge =
      oo.roofRidge === 'vertical' || oo.roofRidge === 'horizontal'
        ? oo.roofRidge
        : w >= h
        ? 'horizontal'
        : 'vertical';

    obstacles.push({
      id: typeof oo.id === 'string' && oo.id.trim() ? oo.id.slice(0, 20) : `obs_${i + 1}`,
      kind,
      x,
      y,
      w,
      h,
      color,
      accent,
      blocksBullets,
      label,
      roofRidge: kind === 'shack' || kind === 'barn' || kind === 'depot' ? roofRidge : undefined,
    });
  }

  const rawProps = Array.isArray(obj.props) ? obj.props.slice(0, 220) : [];
  const props: MapProp[] = [];
  for (const p of rawProps) {
    if (!p || typeof p !== 'object') continue;
    const po = p as Record<string, unknown>;
    const kind = VALID_PROP_KINDS.includes(po.kind as MapProp['kind'])
      ? (po.kind as MapProp['kind'])
      : 'bush';
    const x = Math.max(20, Math.min(WORLD_WIDTH - 20, Math.round(Number(po.x) || 400)));
    const y = Math.max(20, Math.min(WORLD_HEIGHT - 20, Math.round(Number(po.y) || 400)));
    const r = Math.max(8, Math.min(55, Math.round(Number(po.r) || 22)));
    const rot = Number.isFinite(Number(po.rot)) ? Number(po.rot) : 0;
    props.push({ kind, x, y, r, rot });
  }

  return { name, zones, obstacles, props };
}

export function encodeMapCode(map: CustomMapData): string {
  const clean = sanitizeMapData(map) ?? getDefaultMapData();
  const json = JSON.stringify(clean);
  try {
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return `DZMAP:${btoa(bin)}`;
  } catch {
    return json;
  }
}

export function decodeMapCode(input: string): CustomMapData | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('DZMAP:')) {
      const b64 = trimmed.slice(6).replace(/\s+/g, '');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      return sanitizeMapData(JSON.parse(json));
    }
    return sanitizeMapData(JSON.parse(trimmed));
  } catch {
    return null;
  }
}

export function resolveCircleRectCollision(
  cx: number,
  cy: number,
  radius: number,
  rect: { x: number; y: number; w: number; h: number }
): { x: number; y: number; collided: boolean } {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x: cx, y: cy, collided: false };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    const overlap = radius - dist;
    return {
      x: cx + (dx / dist) * overlap,
      y: cy + (dy / dist) * overlap,
      collided: true,
    };
  }

  const leftDist = cx - rect.x;
  const rightDist = rect.x + rect.w - cx;
  const topDist = cy - rect.y;
  const bottomDist = rect.y + rect.h - cy;
  const minDist = Math.min(leftDist, rightDist, topDist, bottomDist);
  if (minDist === leftDist) return { x: rect.x - radius, y: cy, collided: true };
  if (minDist === rightDist) return { x: rect.x + rect.w + radius, y: cy, collided: true };
  if (minDist === topDist) return { x: cx, y: rect.y - radius, collided: true };
  return { x: cx, y: rect.y + rect.h + radius, collided: true };
}

export function resolveWorldCollisions(
  x: number,
  y: number,
  radius: number,
  obstacles: MapObstacle[] = MAP_OBSTACLES
): { x: number; y: number } {
  let nx = Math.max(radius + 16, Math.min(WORLD_WIDTH - radius - 16, x));
  let ny = Math.max(radius + 16, Math.min(WORLD_HEIGHT - radius - 16, y));

  for (const obs of obstacles) {
    const res = resolveCircleRectCollision(nx, ny, radius, obs);
    nx = res.x;
    ny = res.y;
  }

  return { x: nx, y: ny };
}

export function pointHitsBulletObstacle(
  x: number,
  y: number,
  obstacles: MapObstacle[] = MAP_OBSTACLES
): boolean {
  if (x < 0 || x > WORLD_WIDTH || y < 0 || y > WORLD_HEIGHT) return true;
  for (const obs of obstacles) {
    if (!obs.blocksBullets) continue;
    if (x >= obs.x && x <= obs.x + obs.w && y >= obs.y && y <= obs.y + obs.h) {
      return true;
    }
  }
  return false;
}

function rayIntersectAABB(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  rect: { x: number; y: number; w: number; h: number }
): number {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < rect.x || ox > rect.x + rect.w) return maxDist;
  } else {
    const invD = 1 / dx;
    let t1 = (rect.x - ox) * invD;
    let t2 = (rect.x + rect.w - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return maxDist;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < rect.y || oy > rect.y + rect.h) return maxDist;
  } else {
    const invD = 1 / dy;
    let t1 = (rect.y - oy) * invD;
    let t2 = (rect.y + rect.h - oy) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return maxDist;
  }

  return tmin >= 0 ? tmin : maxDist;
}

export function raycastObstacleDistance(
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
  obstacles: MapObstacle[] = MAP_OBSTACLES
): number {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = maxDist;

  // World borders
  if (dx < -1e-6) best = Math.min(best, (0 - ox) / dx);
  else if (dx > 1e-6) best = Math.min(best, (WORLD_WIDTH - ox) / dx);
  if (dy < -1e-6) best = Math.min(best, (0 - oy) / dy);
  else if (dy > 1e-6) best = Math.min(best, (WORLD_HEIGHT - oy) / dy);

  for (const obs of obstacles) {
    if (!obs.blocksBullets) continue;
    const hit = rayIntersectAABB(ox, oy, dx, dy, best, obs);
    if (hit < best) best = hit;
  }
  return Math.max(0, best);
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: MapObstacle[] = MAP_OBSTACLES
): boolean {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 1) return true;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  return raycastObstacleDistance(x1, y1, angle, dist, obstacles) >= dist - 4;
}

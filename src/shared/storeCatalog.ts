export type CustomizeCategory = 'skin' | 'weapon' | 'bullet' | 'flashlight';
export type StoreCategory = CustomizeCategory | 'packs' | 'revive' | 'skips';

export const RGB_SENTINEL = 'rainbow';

export function isRgbColor(val?: string | null): boolean {
  return val === RGB_SENTINEL;
}

/**
 * Smooth, vibrant, non-aggressive prism color cycling (~11.5s per full rotation).
 * Flashy and show-off worthy without strobing or overstimulating.
 */
export function getSmoothRgbTuple(
  nowMs: number,
  phaseDeg = 0,
  saturation = 0.84,
  lightness = 0.62
): { r: number; g: number; b: number } {
  const hue = (((nowMs * 0.031) + phaseDeg) % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lightness - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) {
    rp = c;
    gp = x;
  } else if (hue < 120) {
    rp = x;
    gp = c;
  } else if (hue < 180) {
    gp = c;
    bp = x;
  } else if (hue < 240) {
    gp = x;
    bp = c;
  } else if (hue < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function getSmoothRgbHex(
  nowMs: number,
  phaseDeg = 0,
  saturation = 0.84,
  lightness = 0.62
): string {
  const { r, g, b } = getSmoothRgbTuple(nowMs, phaseDeg, saturation, lightness);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export interface StoreColorItem {
  id: string;
  category: CustomizeCategory;
  name: string;
  hex: string;
  price: number; // Scrap cost (0 when real-money USD item or free default)
  usdPrice?: string; // Real-money USD price for premium RGB cosmetics
  isRgb?: boolean;
}

export interface RevivePackItem {
  id: string;
  name: string;
  quantity: number;
  usdPrice: string;
  badge?: string;
  description: string;
}

export interface SkipPackItem {
  id: string;
  name: string;
  quantity: number;
  usdPrice: string;
  badge?: string;
  description: string;
}

export interface StoreBundlePack {
  id: string;
  name: string;
  usdPrice: string;
  badge?: string;
  description: string;
  highlights: string[];
  grants: {
    scrap?: number;
    revives?: number;
    skips?: number;
    unlockItemIds?: string[];
    equipRgbAll?: boolean;
  };
}

export interface PlayerCosmetics {
  coatColor: string;
  weaponColor: string;
  bulletColor: string;
  flashlightColor: string;
}

export interface StoreProfile {
  scrap: number;
  revives: number;
  skips: number;
  ownedIds: string[];
  equipped: PlayerCosmetics;
}

export const RGB_ITEM_IDS = ['skin_rgb', 'wpn_rgb', 'bul_rgb', 'fl_rgb'] as const;

export const WEAPON_COLOR_ITEMS: StoreColorItem[] = [
  { id: 'wpn_steel', category: 'weapon', name: 'Gunmetal Steel', hex: '#9E9484', price: 0 },
  { id: 'wpn_brass', category: 'weapon', name: 'Burnished Brass', hex: '#D4A154', price: 80 },
  { id: 'wpn_crimson', category: 'weapon', name: 'Crimson Rust', hex: '#C94838', price: 100 },
  { id: 'wpn_olive', category: 'weapon', name: 'Olive Parkerized', hex: '#7D9652', price: 100 },
  { id: 'wpn_ivory', category: 'weapon', name: 'Bone Ivory', hex: '#EAE0CC', price: 120 },
  { id: 'wpn_cobalt', category: 'weapon', name: 'Cobalt Blueing', hex: '#5E95B8', price: 140 },
  { id: 'wpn_gold', category: 'weapon', name: 'Salvaged Gold', hex: '#F0C44D', price: 200 },
  {
    id: 'wpn_rgb',
    category: 'weapon',
    name: 'RGB Prismatic Gun',
    hex: RGB_SENTINEL,
    price: 0,
    usdPrice: '$4.49',
    isRgb: true,
  },
];

export const BULLET_COLOR_ITEMS: StoreColorItem[] = [
  { id: 'bul_brass', category: 'bullet', name: 'Standard Brass', hex: '#E6B86A', price: 0 },
  { id: 'bul_amber', category: 'bullet', name: 'Incendiary Orange', hex: '#F27D35', price: 75 },
  { id: 'bul_crimson', category: 'bullet', name: 'Crimson Tracer', hex: '#E64545', price: 90 },
  { id: 'bul_green', category: 'bullet', name: 'Phosphor Green', hex: '#8AD957', price: 90 },
  { id: 'bul_cyan', category: 'bullet', name: 'Frost Cyan', hex: '#67D5E8', price: 110 },
  { id: 'bul_violet', category: 'bullet', name: 'Signal Violet', hex: '#C07BF2', price: 125 },
  { id: 'bul_white', category: 'bullet', name: 'Pure White Flash', hex: '#FFF7E6', price: 140 },
  {
    id: 'bul_rgb',
    category: 'bullet',
    name: 'RGB Prism Tracer',
    hex: RGB_SENTINEL,
    price: 0,
    usdPrice: '$4.49',
    isRgb: true,
  },
];

export const FLASHLIGHT_COLOR_ITEMS: StoreColorItem[] = [
  { id: 'fl_halogen', category: 'flashlight', name: 'Warm Halogen', hex: '#FAE8B9', price: 0 },
  { id: 'fl_daylight', category: 'flashlight', name: 'Cool Daylight', hex: '#E8F4FF', price: 70 },
  { id: 'fl_red', category: 'flashlight', name: 'Tactical Red', hex: '#E85D4A', price: 90 },
  { id: 'fl_amber', category: 'flashlight', name: 'Amber Fog', hex: '#F2A83B', price: 90 },
  { id: 'fl_nvg', category: 'flashlight', name: 'Night-Vision Green', hex: '#7AE06E', price: 110 },
  { id: 'fl_ice', category: 'flashlight', name: 'Ice Blue', hex: '#6BC4F2', price: 110 },
  { id: 'fl_uv', category: 'flashlight', name: 'Ultraviolet', hex: '#B578F5', price: 130 },
  {
    id: 'fl_rgb',
    category: 'flashlight',
    name: 'RGB Prism Beam',
    hex: RGB_SENTINEL,
    price: 0,
    usdPrice: '$4.49',
    isRgb: true,
  },
];

export const SKIN_COLOR_ITEMS: StoreColorItem[] = [
  { id: 'skin_rust', category: 'skin', name: 'Rust Duster', hex: '#A85532', price: 0 },
  { id: 'skin_olive', category: 'skin', name: 'Field Olive', hex: '#637349', price: 0 },
  { id: 'skin_rawhide', category: 'skin', name: 'Rawhide Tan', hex: '#B58A4A', price: 75 },
  { id: 'skin_oxblood', category: 'skin', name: 'Oxblood Trench', hex: '#8F3434', price: 90 },
  { id: 'skin_slate', category: 'skin', name: 'Worn Slate', hex: '#58707D', price: 90 },
  { id: 'skin_charcoal', category: 'skin', name: 'Charcoal Nomad', hex: '#383430', price: 120 },
  { id: 'skin_bone', category: 'skin', name: 'Bone Warden', hex: '#C7BCA8', price: 140 },
  { id: 'skin_gold', category: 'skin', name: 'Gilded Outlaw', hex: '#C99636', price: 180 },
  {
    id: 'skin_rgb',
    category: 'skin',
    name: 'RGB Iridescent Coat',
    hex: RGB_SENTINEL,
    price: 0,
    usdPrice: '$4.49',
    isRgb: true,
  },
];

export const BUNDLE_PACK_ITEMS: StoreBundlePack[] = [
  {
    id: 'pack_rgb_all',
    name: 'Complete RGB Pack',
    usdPrice: '$15.00',
    badge: 'SAVE $2.96 · ALL 4 RGB',
    description:
      'Unlock every smooth, vibrant prism cosmetic together — body coat, weapon finish, bullet tracers, and flashlight beam.',
    highlights: [
      'RGB Iridescent Coat',
      'RGB Prismatic Gun',
      'RGB Prism Tracers',
      'RGB Prism Flashlight',
    ],
    grants: {
      unlockItemIds: [...RGB_ITEM_IDS],
      equipRgbAll: true,
    },
  },
  {
    id: 'pack_mega_survivor',
    name: 'Wasteland Warchest Pack',
    usdPrice: '$19.99',
    badge: 'BEST VALUE',
    description:
      'Massive survival drop loaded with Scrap for every store color, 30 emergency Field Revives, and 10 Wave Skips.',
    highlights: ['10,000 Scrap', '30 Field Revives', '10 Wave Skips'],
    grants: {
      scrap: 10000,
      revives: 30,
      skips: 10,
    },
  },
  {
    id: 'pack_scrap_10k',
    name: '10,000 Scrap Vault',
    usdPrice: '$6.99',
    description:
      'Instantly stockpile 10,000 Scrap to unlock every standard weapon, bullet, flashlight, and body finish.',
    highlights: ['10,000 Scrap'],
    grants: {
      scrap: 10000,
    },
  },
];

export const REVIVE_PACK_ITEMS: RevivePackItem[] = [
  {
    id: 'revive_1',
    name: 'Field Revive',
    quantity: 1,
    usdPrice: '$0.99',
    description:
      'Get back up immediately when downed with full health and a shockwave that clears nearby zombies.',
  },
  {
    id: 'revive_3',
    name: '3× Revive Bundle',
    quantity: 3,
    usdPrice: '$2.49',
    badge: 'POPULAR',
    description:
      'Stock up on three Field Revives for deep wave runs without returning to the lobby.',
  },
  {
    id: 'revive_7',
    name: '7× Survival Pack',
    quantity: 7,
    usdPrice: '$4.99',
    description:
      'Seven emergency Field Revives for hardcore late-round pushes and boss gauntlets.',
  },
  {
    id: 'revive_30',
    name: '30× Revive Crate',
    quantity: 30,
    usdPrice: '$14.99',
    badge: 'BULK VALUE',
    description:
      'Thirty Field Revives so your squad never loses momentum on endless wave climbs.',
  },
];

export const SKIP_PACK_ITEMS: SkipPackItem[] = [
  {
    id: 'skip_3',
    name: '3× Wave Skips',
    quantity: 3,
    usdPrice: '$1.99',
    description:
      'Instantly clear the active wave and advance to the next round while banking full wave Scrap.',
  },
  {
    id: 'skip_10',
    name: '10× Wave Skip Bundle',
    quantity: 10,
    usdPrice: '$4.99',
    badge: 'POPULAR',
    description:
      'Jump straight past early waves or bail out of overwhelming late-round hordes.',
  },
  {
    id: 'skip_25',
    name: '25× Wave Skip Crate',
    quantity: 25,
    usdPrice: '$9.99',
    badge: 'BEST VALUE',
    description:
      'Twenty-five Wave Skip tokens for high-round boss hunting and fast legendary loot farming.',
  },
];

export const DEFAULT_STORE_PROFILE: StoreProfile = {
  scrap: 350,
  revives: 0,
  skips: 0,
  ownedIds: ['wpn_steel', 'bul_brass', 'fl_halogen', 'skin_rust', 'skin_olive'],
  equipped: {
    coatColor: '#A85532',
    weaponColor: '#9E9484',
    bulletColor: '#E6B86A',
    flashlightColor: '#FAE8B9',
  },
};

export function loadStoreProfile(): StoreProfile {
  try {
    const raw = localStorage.getItem('dz_store_profile');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoreProfile>;
      const owned = new Set<string>([
        ...DEFAULT_STORE_PROFILE.ownedIds,
        ...(Array.isArray(parsed.ownedIds) ? parsed.ownedIds : []),
      ]);
      return {
        scrap:
          typeof parsed.scrap === 'number' && Number.isFinite(parsed.scrap)
            ? Math.max(0, Math.floor(parsed.scrap))
            : DEFAULT_STORE_PROFILE.scrap,
        revives:
          typeof parsed.revives === 'number' && Number.isFinite(parsed.revives)
            ? Math.max(0, Math.floor(parsed.revives))
            : DEFAULT_STORE_PROFILE.revives,
        skips:
          typeof parsed.skips === 'number' && Number.isFinite(parsed.skips)
            ? Math.max(0, Math.floor(parsed.skips))
            : DEFAULT_STORE_PROFILE.skips,
        ownedIds: Array.from(owned),
        equipped: {
          coatColor: parsed.equipped?.coatColor ?? DEFAULT_STORE_PROFILE.equipped.coatColor,
          weaponColor: parsed.equipped?.weaponColor ?? DEFAULT_STORE_PROFILE.equipped.weaponColor,
          bulletColor: parsed.equipped?.bulletColor ?? DEFAULT_STORE_PROFILE.equipped.bulletColor,
          flashlightColor:
            parsed.equipped?.flashlightColor ?? DEFAULT_STORE_PROFILE.equipped.flashlightColor,
        },
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_STORE_PROFILE;
}

export function saveStoreProfile(profile: StoreProfile): void {
  try {
    localStorage.setItem('dz_store_profile', JSON.stringify(profile));
  } catch {
    // ignore
  }
}

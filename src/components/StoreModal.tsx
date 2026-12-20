import React, { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  Crosshair,
  FastForward,
  Flashlight,
  HeartPulse,
  Lock,
  Package,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BULLET_COLOR_ITEMS,
  BUNDLE_PACK_ITEMS,
  CustomizeCategory,
  FLASHLIGHT_COLOR_ITEMS,
  REVIVE_PACK_ITEMS,
  RGB_ITEM_IDS,
  RevivePackItem,
  SKIN_COLOR_ITEMS,
  SKIP_PACK_ITEMS,
  SkipPackItem,
  StoreBundlePack,
  StoreCategory,
  StoreColorItem,
  StoreProfile,
  WEAPON_COLOR_ITEMS,
  getSmoothRgbHex,
  isRgbColor,
} from '../shared/storeCatalog';

interface StoreModalProps {
  profile: StoreProfile;
  onBuyColorItem: (item: StoreColorItem) => void;
  onEquipColorItem: (item: StoreColorItem) => void;
  onBuyBundlePack: (pack: StoreBundlePack) => void;
  onBuyRevivePack: (quantity: number) => void;
  onBuySkipPack: (quantity: number) => void;
  onClose: () => void;
}

type PendingUsdPurchase =
  | { kind: 'rgb_item'; item: StoreColorItem }
  | { kind: 'bundle'; pack: StoreBundlePack }
  | { kind: 'revive'; pack: RevivePackItem }
  | { kind: 'skip'; pack: SkipPackItem };

const CUSTOMIZE_NAV: Array<{
  id: CustomizeCategory;
  label: string;
  title: string;
  icon: React.ReactNode;
}> = [
  { id: 'skin', label: 'Body', title: 'Customize Body', icon: <Shirt className="h-3.5 w-3.5" /> },
  { id: 'weapon', label: 'Gun', title: 'Customize Gun', icon: <Crosshair className="h-3.5 w-3.5" /> },
  { id: 'bullet', label: 'Bullets', title: 'Customize Bullets', icon: <Sparkles className="h-3.5 w-3.5" /> },
  {
    id: 'flashlight',
    label: 'Flashlight',
    title: 'Customize Flashlight',
    icon: <Flashlight className="h-3.5 w-3.5" />,
  },
];

const SHOP_NAV: Array<{
  id: 'packs' | 'revive' | 'skips';
  label: string;
  title: string;
  icon: React.ReactNode;
}> = [
  { id: 'packs', label: 'Packs & Bundles', title: 'Packs & Bundles', icon: <Package className="h-3.5 w-3.5" /> },
  { id: 'revive', label: 'Field Revives', title: 'Field Revives', icon: <HeartPulse className="h-3.5 w-3.5" /> },
  { id: 'skips', label: 'Wave Skips', title: 'Wave Skips', icon: <FastForward className="h-3.5 w-3.5" /> },
];

export const StoreModal: React.FC<StoreModalProps> = ({
  profile,
  onBuyColorItem,
  onEquipColorItem,
  onBuyBundlePack,
  onBuyRevivePack,
  onBuySkipPack,
  onClose,
}) => {
  const [tab, setTab] = useState<StoreCategory>('skin');
  const [pendingPurchase, setPendingPurchase] = useState<PendingUsdPurchase | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);
  const [animNow, setAnimNow] = useState<number>(() => performance.now());

  // Gentle animation tick (~20fps) for smooth, non-strobing RGB prism previews inside the Store
  useEffect(() => {
    let rafId = 0;
    let lastUpdate = 0;
    const step = (now: number) => {
      if (now - lastUpdate >= 48) {
        lastUpdate = now;
        setAnimNow(now);
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const isCustomizeTab =
    tab === 'skin' || tab === 'weapon' || tab === 'bullet' || tab === 'flashlight';

  const allCategoryColors: StoreColorItem[] =
    tab === 'skin'
      ? SKIN_COLOR_ITEMS
      : tab === 'weapon'
      ? WEAPON_COLOR_ITEMS
      : tab === 'bullet'
      ? BULLET_COLOR_ITEMS
      : tab === 'flashlight'
      ? FLASHLIGHT_COLOR_ITEMS
      : [];

  const standardColors = allCategoryColors.filter((i) => !i.isRgb);
  const rgbItem = allCategoryColors.find((i) => i.isRgb) ?? null;

  const isOwned = (item: StoreColorItem): boolean => {
    if (item.usdPrice) return profile.ownedIds.includes(item.id);
    return item.price === 0 || profile.ownedIds.includes(item.id);
  };

  const isEquipped = (item: StoreColorItem): boolean => {
    if (item.category === 'weapon') return profile.equipped.weaponColor === item.hex;
    if (item.category === 'bullet') return profile.equipped.bulletColor === item.hex;
    if (item.category === 'flashlight') return profile.equipped.flashlightColor === item.hex;
    return profile.equipped.coatColor === item.hex;
  };

  const allRgbOwned = RGB_ITEM_IDS.every((id) => profile.ownedIds.includes(id));

  // Smooth prism gradient CSS for live RGB swatches
  const rgbA = getSmoothRgbHex(animNow, 0);
  const rgbB = getSmoothRgbHex(animNow, 68);
  const rgbC = getSmoothRgbHex(animNow, 136);
  const rgbGradient = `linear-gradient(125deg, ${rgbA} 0%, ${rgbB} 52%, ${rgbC} 100%)`;

  const previewCoat = isRgbColor(profile.equipped.coatColor)
    ? getSmoothRgbHex(animNow, 0)
    : profile.equipped.coatColor;
  const previewWeapon = isRgbColor(profile.equipped.weaponColor)
    ? getSmoothRgbHex(animNow, 55)
    : profile.equipped.weaponColor;
  const previewBullet = isRgbColor(profile.equipped.bulletColor)
    ? getSmoothRgbHex(animNow, 115)
    : profile.equipped.bulletColor;
  const previewFlashlight = isRgbColor(profile.equipped.flashlightColor)
    ? getSmoothRgbHex(animNow, 180)
    : profile.equipped.flashlightColor;

  const activeNavTitle =
    CUSTOMIZE_NAV.find((n) => n.id === tab)?.title ??
    SHOP_NAV.find((n) => n.id === tab)?.title ??
    'Store';

  const confirmPendingPurchase = () => {
    if (!pendingPurchase) return;
    if (pendingPurchase.kind === 'rgb_item') {
      onBuyColorItem(pendingPurchase.item);
      setPurchaseNotice(
        `Unlocked & equipped ${pendingPurchase.item.name} (${pendingPurchase.item.usdPrice} USD).`
      );
    } else if (pendingPurchase.kind === 'bundle') {
      onBuyBundlePack(pendingPurchase.pack);
      setPurchaseNotice(
        `Purchased ${pendingPurchase.pack.name} (${pendingPurchase.pack.usdPrice} USD) — rewards added to your account.`
      );
    } else if (pendingPurchase.kind === 'revive') {
      onBuyRevivePack(pendingPurchase.pack.quantity);
      setPurchaseNotice(
        `Purchased ${pendingPurchase.pack.name} (${pendingPurchase.pack.usdPrice} USD) — +${pendingPurchase.pack.quantity} Field Revive${
          pendingPurchase.pack.quantity > 1 ? 's' : ''
        } added.`
      );
    } else if (pendingPurchase.kind === 'skip') {
      onBuySkipPack(pendingPurchase.pack.quantity);
      setPurchaseNotice(
        `Purchased ${pendingPurchase.pack.name} (${pendingPurchase.pack.usdPrice} USD) — +${pendingPurchase.pack.quantity} Wave Skips added.`
      );
    }
    setPendingPurchase(null);
  };

  const pendingMeta = pendingPurchase
    ? pendingPurchase.kind === 'rgb_item'
      ? {
          title: pendingPurchase.item.name,
          price: pendingPurchase.item.usdPrice ?? '$4.49',
          detail: 'Unlocks and equips this smooth prismatic RGB cosmetic permanently (does not spend Scrap).',
        }
      : pendingPurchase.kind === 'bundle'
      ? {
          title: pendingPurchase.pack.name,
          price: pendingPurchase.pack.usdPrice,
          detail: `Grants: ${pendingPurchase.pack.highlights.join(' · ')} (does not spend Scrap).`,
        }
      : pendingPurchase.kind === 'revive'
      ? {
          title: pendingPurchase.pack.name,
          price: pendingPurchase.pack.usdPrice,
          detail: `Adds +${pendingPurchase.pack.quantity} Field Revive${
            pendingPurchase.pack.quantity > 1 ? 's' : ''
          } to your account (does not spend Scrap).`,
        }
      : {
          title: pendingPurchase.pack.name,
          price: pendingPurchase.pack.usdPrice,
          detail: `Adds +${pendingPurchase.pack.quantity} Wave Skips to your account (does not spend Scrap).`,
        }
    : null;

  return (
    <div className="safe-area-modal fixed inset-0 z-30 flex items-center justify-center bg-[#0D0A07]/85 backdrop-blur-sm">
      <div className="flex h-[92dvh] max-h-[680px] w-full max-w-4xl flex-col overflow-hidden rounded-lg border-2 border-[#594836] bg-[#1B1611] shadow-2xl">
        {/* Top Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[#3D3125] bg-[#18130E] px-5 py-3">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="font-display text-2xl font-bold tracking-wider text-[#F2E8D5] uppercase">
              Store
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#B5A48B]">
              <span className="font-mono-tabular font-bold text-[#E6BA6E]">
                {profile.scrap.toLocaleString()} Scrap
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular font-semibold text-[#A9C77A]">
                {profile.revives} {profile.revives === 1 ? 'Revive' : 'Revives'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular font-semibold text-[#78C6E8]">
                {profile.skips} {profile.skips === 1 ? 'Skip' : 'Skips'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#A8977E] hover:text-[#F2E8D5]"
            aria-label="Close Store"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main Split Body: Vertical Left Sidebar -> Right Content Panel */}
        <div className="flex min-h-0 flex-1">
          {/* Left Vertical Category Sidebar */}
          <aside className="flex w-40 sm:w-52 shrink-0 flex-col justify-between overflow-y-auto border-r border-[#3D3125] bg-[#14100C] p-3">
            <div className="space-y-4">
              {/* CUSTOMIZE Group */}
              <div>
                <div className="mb-1.5 px-2 font-display text-[10px] font-bold tracking-[0.18em] text-[#8F7E66] uppercase">
                  Customize
                </div>
                <div className="space-y-1">
                  {CUSTOMIZE_NAV.map((item) => {
                    const active = tab === item.id;
                    const slotVal =
                      item.id === 'skin'
                        ? profile.equipped.coatColor
                        : item.id === 'weapon'
                        ? profile.equipped.weaponColor
                        : item.id === 'bullet'
                        ? profile.equipped.bulletColor
                        : profile.equipped.flashlightColor;
                    const slotIsRgb = isRgbColor(slotVal);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setPendingPurchase(null);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-2 text-left font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                          active
                            ? 'border-[#D4A154] bg-[#2D2218] text-[#FAF0DD]'
                            : 'border-transparent bg-transparent text-[#A8977E] hover:border-[#3A2E23] hover:bg-[#1C1610] hover:text-[#E6DCC8]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm border border-[#F2E8D5]/35"
                          style={
                            slotIsRgb ? { background: rgbGradient } : { backgroundColor: slotVal }
                          }
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SHOP & PACKS Group */}
              <div className="border-t border-[#2E251C] pt-3">
                <div className="mb-1.5 px-2 font-display text-[10px] font-bold tracking-[0.18em] text-[#8F7E66] uppercase">
                  Shop &amp; Packs
                </div>
                <div className="space-y-1">
                  {SHOP_NAV.map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setPendingPurchase(null);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-2 text-left font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                          active
                            ? 'border-[#D4A154] bg-[#2D2218] text-[#FAF0DD]'
                            : 'border-transparent bg-transparent text-[#A8977E] hover:border-[#3A2E23] hover:bg-[#1C1610] hover:text-[#E6DCC8]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'packs' && !allRgbOwned && (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: rgbGradient }}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-4 border-t border-[#2B2219] pt-2.5 px-1 text-[10px] leading-relaxed text-[#7E6E58]">
              +5 Scrap / kill · +40 / wave · +100 / boss. Floor Sprays coming soon.
            </div>
          </aside>

          {/* Right Expanded Content Panel */}
          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4 sm:p-5">
            {/* Section Title + Compact Live Preview (shown on Customize categories) */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#33291F] pb-3.5">
              <div>
                <h3 className="font-display text-lg font-bold tracking-wider text-[#F2E8D5] uppercase">
                  {activeNavTitle}
                </h3>
                <p className="text-xs text-[#9E8D74]">
                  {isCustomizeTab
                    ? 'Unlock standard colors with Scrap, or upgrade to smooth RGB Prism (USD).'
                    : 'Premium survival bundles, Field Revives, and Wave Skips (USD — never spends Scrap).'}
                </p>
              </div>

              {isCustomizeTab && (
                <svg
                  viewBox="0 0 220 74"
                  className="h-14 w-44 shrink-0 rounded border border-[#3B3025] bg-[#241E17]"
                  aria-label="Equipped survivor loadout preview"
                >
                  <defs>
                    <linearGradient id="storeFlashlightGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                      <stop offset="0%" stopColor={previewFlashlight} stopOpacity="0.52" />
                      <stop offset="65%" stopColor={previewFlashlight} stopOpacity="0.18" />
                      <stop offset="100%" stopColor={previewFlashlight} stopOpacity="0.02" />
                    </linearGradient>
                    <linearGradient id="storeBulletGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                      <stop offset="0%" stopColor={previewBullet} stopOpacity="0" />
                      <stop offset="100%" stopColor={previewBullet} stopOpacity="1" />
                    </linearGradient>
                  </defs>
                  <polygon points="74,41 214,12 214,68" fill="url(#storeFlashlightGrad)" />
                  <line
                    x1="108"
                    y1="41"
                    x2="178"
                    y2="41"
                    stroke="url(#storeBulletGrad)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <circle cx="179" cy="41" r="2.4" fill="#FFF9EA" />
                  <rect
                    x="27"
                    y="27"
                    width="10"
                    height="20"
                    rx="3"
                    fill="#524231"
                    stroke="#1C150F"
                    strokeWidth="1.5"
                  />
                  <rect
                    x="34"
                    y="22"
                    width="20"
                    height="30"
                    rx="7"
                    fill={previewCoat}
                    stroke="#1C150F"
                    strokeWidth="2"
                  />
                  <line
                    x1="47"
                    y1="47"
                    x2="60"
                    y2="42"
                    stroke="#C99B74"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  <line
                    x1="47"
                    y1="27"
                    x2="61"
                    y2="39"
                    stroke="#C99B74"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  <rect x="49" y="38" width="11" height="5.5" fill="#6E4121" />
                  <rect x="58" y="38" width="24" height="5.5" fill="#24201C" />
                  <rect x="59" y="38.9" width="22" height="3.6" fill={previewWeapon} />
                  <circle cx="44" cy="37" r="9.5" fill="#3B2B20" stroke="#1B130D" strokeWidth="2" />
                  <circle cx="43" cy="36" r="5.5" fill="#574231" />
                </svg>
              )}
            </div>

            {/* Purchase Confirmation Notice */}
            {purchaseNotice && (
              <div className="mb-3.5 rounded border border-[#5D7A3C] bg-[#1A2612] px-3.5 py-2 text-xs font-semibold text-[#C9EB9D]">
                {purchaseNotice}
              </div>
            )}

            {/* Inline Real-Money USD Checkout Confirmation Bar */}
            {pendingMeta && (
              <div className="mb-4 rounded border-2 border-[#D4A154] bg-[#241C13] p-3.5 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-display text-sm font-bold tracking-wider text-[#FAF0DD] uppercase">
                      Confirm Purchase · {pendingMeta.title}
                    </div>
                    <p className="mt-0.5 text-xs text-[#C2B39B]">
                      {pendingMeta.detail}{' '}
                      <span className="font-mono-tabular font-bold text-[#A9C77A]">
                        {pendingMeta.price} USD
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingPurchase(null)}
                      className="rounded border border-[#524334] bg-[#18130E] px-3 py-1.5 font-display text-xs font-semibold tracking-wider text-[#B5A48B] uppercase hover:text-[#F2E8D5]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={confirmPendingPurchase}
                      className="inline-flex items-center gap-1.5 rounded border border-[#A9C77A] bg-[#3B5424] px-4 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2F7E6] uppercase transition-colors hover:bg-[#49692C]"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Pay {pendingMeta.price}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* CUSTOMIZE TAB VIEW: Featured RGB Card + Standard Scrap Colors Grid */}
            {isCustomizeTab && (
              <div className="space-y-4">
                {rgbItem && (
                  <div
                    className={`rounded-md border p-3.5 transition-colors ${
                      isEquipped(rgbItem)
                        ? 'border-[#D4A154] bg-[#261D15]'
                        : 'border-[#544332] bg-[#16120D]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className="relative flex h-12 w-20 shrink-0 items-center justify-center rounded border border-white/25 shadow-md"
                          style={{ background: rgbGradient }}
                        >
                          {isEquipped(rgbItem) && (
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#14100C]/85 text-[#F2E8D5]">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base font-bold tracking-wide text-[#FAF0DD]">
                              {rgbItem.name}
                            </span>
                            <span className="font-display text-[10px] font-bold tracking-widest text-[#E6BA6E] uppercase">
                              RGB PRISM · USD
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#B5A48B]">
                            Smooth, vibrant color-shifting glow built to stand out in the dark without strobing.
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {isOwned(rgbItem) ? (
                          <button
                            type="button"
                            disabled={isEquipped(rgbItem)}
                            onClick={() => onEquipColorItem(rgbItem)}
                            className={`rounded border px-4 py-1.5 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                              isEquipped(rgbItem)
                                ? 'border-[#594836] bg-[#1F1811] text-[#D4A154]'
                                : 'border-[#D4A154] bg-[#36291D] text-[#FAF0DD] hover:bg-[#473625]'
                            }`}
                          >
                            {isEquipped(rgbItem) ? 'Equipped' : 'Equip RGB'}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPurchaseNotice(null);
                                setPendingPurchase({ kind: 'rgb_item', item: rgbItem });
                              }}
                              className="inline-flex items-center gap-1.5 rounded border border-[#A9C77A] bg-[#364D21] px-4 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2F7E6] uppercase transition-colors hover:bg-[#446129]"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              Buy {rgbItem.usdPrice}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTab('packs');
                                setPendingPurchase(null);
                              }}
                              className="text-[11px] font-semibold text-[#D4A154] underline-offset-2 hover:underline"
                            >
                              Get all 4 RGB for $15.00 →
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Standard Scrap-Unlockable Colors */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {standardColors.map((item) => {
                    const owned = isOwned(item);
                    const equipped = isEquipped(item);
                    const canAfford = profile.scrap >= item.price;

                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col justify-between rounded border p-2.5 transition-colors ${
                          equipped
                            ? 'border-[#D4A154] bg-[#281F16]'
                            : 'border-[#3D3125] bg-[#14100C]'
                        }`}
                      >
                        <div>
                          <div
                            className="relative mb-2 flex h-11 w-full items-center justify-center rounded border border-black/40"
                            style={{ backgroundColor: item.hex }}
                          >
                            {equipped && (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#14100C]/85 text-[#F2E8D5]">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <div className="truncate font-display text-sm font-bold text-[#F2E8D5]">
                            {item.name}
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-[11px] text-[#A8977E]">
                            {equipped ? 'Equipped' : owned ? 'Owned' : `${item.price} Scrap`}
                          </div>
                        </div>

                        {owned ? (
                          <button
                            type="button"
                            disabled={equipped}
                            onClick={() => onEquipColorItem(item)}
                            className={`mt-2.5 w-full rounded border py-1.5 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                              equipped
                                ? 'border-[#594836] bg-[#1F1811] text-[#D4A154]'
                                : 'border-[#6E5A44] bg-[#261E16] text-[#F2E8D5] hover:border-[#D4A154] hover:bg-[#33271C]'
                            }`}
                          >
                            {equipped ? 'Equipped' : 'Equip'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyColorItem(item)}
                            className="mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded border border-[#D4A154] bg-[#A84928] py-1.5 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase transition-colors hover:bg-[#BC532E] disabled:border-[#3D3125] disabled:bg-[#1C1712] disabled:text-[#786A59]"
                          >
                            {!canAfford && <Lock className="h-3 w-3" />}
                            {canAfford ? `Buy · ${item.price}` : `${item.price} Scrap`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PACKS & BUNDLES VIEW */}
            {tab === 'packs' && (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {BUNDLE_PACK_ITEMS.map((pack) => {
                  const isRgbBundle = pack.id === 'pack_rgb_all';
                  const bundleAlreadyOwned = isRgbBundle && allRgbOwned;
                  return (
                    <div
                      key={pack.id}
                      className={`flex flex-col justify-between rounded border p-4 ${
                        isRgbBundle
                          ? 'border-[#7A6143] bg-[#19140F] md:col-span-2'
                          : 'border-[#45382B] bg-[#14100C]'
                      }`}
                    >
                      <div>
                        {isRgbBundle && (
                          <div
                            className="mb-3 h-2 w-full rounded-sm opacity-95"
                            style={{ background: rgbGradient }}
                          />
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-display text-lg font-bold tracking-wide text-[#FAF0DD]">
                              {pack.name}
                            </div>
                            {pack.badge && (
                              <div className="font-display text-[10px] font-bold tracking-widest text-[#D4A154] uppercase">
                                {pack.badge}
                              </div>
                            )}
                          </div>
                          <span className="font-mono-tabular shrink-0 text-base font-bold text-[#A9C77A]">
                            {pack.usdPrice}
                          </span>
                        </div>

                        <p className="mt-2 text-xs leading-relaxed text-[#B5A48B]">
                          {pack.description}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">
                          {pack.highlights.map((h) => (
                            <span
                              key={h}
                              className="rounded border border-[#3E3226] bg-[#1E1812] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#E6DCC8]"
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-4">
                        {bundleAlreadyOwned ? (
                          <div className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#594836] bg-[#1F1811] py-2 font-display text-xs font-bold tracking-wider text-[#D4A154] uppercase">
                            <Check className="h-3.5 w-3.5" />
                            All 4 RGB Owned
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPurchaseNotice(null);
                              setPendingPurchase({ kind: 'bundle', pack });
                            }}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#A9C77A] bg-[#364D21] py-2 font-display text-xs font-bold tracking-wider text-[#F2F7E6] uppercase transition-colors hover:bg-[#446129]"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Buy Pack · {pack.usdPrice}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* FIELD REVIVES VIEW */}
            {tab === 'revive' && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {REVIVE_PACK_ITEMS.map((pack) => (
                  <div
                    key={pack.id}
                    className="flex flex-col justify-between rounded border border-[#45382B] bg-[#14100C] p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 font-display text-base font-bold text-[#F2E8D5]">
                          <HeartPulse className="h-4 w-4 shrink-0 text-[#A9C77A]" />
                          {pack.name}
                        </div>
                        <span className="font-mono-tabular shrink-0 text-sm font-bold text-[#A9C77A]">
                          {pack.usdPrice}
                        </span>
                      </div>
                      {pack.badge && (
                        <div className="mt-1 font-display text-[10px] font-bold tracking-widest text-[#D4A154] uppercase">
                          {pack.badge}
                        </div>
                      )}
                      <p className="mt-2 text-xs leading-relaxed text-[#B5A48B]">
                        {pack.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPurchaseNotice(null);
                        setPendingPurchase({ kind: 'revive', pack });
                      }}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#A9C77A] bg-[#364D21] py-2 font-display text-xs font-bold tracking-wider text-[#F2F7E6] uppercase transition-colors hover:bg-[#446129]"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Buy {pack.usdPrice}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* WAVE SKIPS VIEW */}
            {tab === 'skips' && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                {SKIP_PACK_ITEMS.map((pack) => (
                  <div
                    key={pack.id}
                    className="flex flex-col justify-between rounded border border-[#45382B] bg-[#14100C] p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 font-display text-base font-bold text-[#F2E8D5]">
                          <FastForward className="h-4 w-4 shrink-0 text-[#78C6E8]" />
                          {pack.name}
                        </div>
                        <span className="font-mono-tabular shrink-0 text-sm font-bold text-[#A9C77A]">
                          {pack.usdPrice}
                        </span>
                      </div>
                      {pack.badge && (
                        <div className="mt-1 font-display text-[10px] font-bold tracking-widest text-[#D4A154] uppercase">
                          {pack.badge}
                        </div>
                      )}
                      <p className="mt-2 text-xs leading-relaxed text-[#B5A48B]">
                        {pack.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPurchaseNotice(null);
                        setPendingPurchase({ kind: 'skip', pack });
                      }}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#78C6E8] bg-[#1E3B4A] py-2 font-display text-xs font-bold tracking-wider text-[#E6F6FC] uppercase transition-colors hover:bg-[#274C5F]"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Buy {pack.usdPrice}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

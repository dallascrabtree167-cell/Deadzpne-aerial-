import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  HeartPulse,
  Lock,
  Map as MapIcon,
  Package,
  RefreshCw,
  Shield,
  Skull,
  Sparkles,
  Syringe,
  Terminal,
  TrainFront,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_DROP_RATES,
  DevActionPayload,
  DropRatesConfig,
  GameSnapshot,
  ItemRarity,
  RARITY_META,
  WEAPONS,
  WeaponId,
} from '../shared/gameTypes';

interface DevPanelModalProps {
  devToken: string | null;
  snapshot: GameSnapshot | null;
  localPlayerId: string | null;
  onUnlock: (token: string) => void;
  onLock: () => void;
  onDevAction: (action: DevActionPayload) => void;
  onGrantScrap: (amount: number) => void;
  onGrantRevives: (amount: number) => void;
  onOpenMapMaker: () => void;
  onClose: () => void;
}

const WEAPON_ORDER: WeaponId[] = ['raygun', 'rifle', 'smg', 'shotgun', 'lmg', 'sniper', 'pistol'];
const RARITY_ORDER: ItemRarity[] = ['common', 'rare', 'mythic', 'wonder'];

export const DevPanelModal: React.FC<DevPanelModalProps> = ({
  devToken,
  snapshot,
  localPlayerId,
  onUnlock,
  onLock,
  onDevAction,
  onGrantScrap,
  onGrantRevives,
  onOpenMapMaker,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [authConfigured, setAuthConfigured] = useState<boolean | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [waveInput, setWaveInput] = useState('10');
  const [selectedRarity, setSelectedRarity] = useState<ItemRarity>('mythic');
  const [rates, setRates] = useState<DropRatesConfig>(
    snapshot?.dropRates ?? DEFAULT_DROP_RATES
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (devToken) return;
    let active = true;
    fetch('/api/dev/status')
      .then((res) => res.json())
      .then((data: { configured?: boolean }) => {
        if (active) setAuthConfigured(Boolean(data.configured));
      })
      .catch(() => {
        if (active) setAuthConfigured(true);
      });
    return () => {
      active = false;
    };
  }, [devToken]);

  useEffect(() => {
    if (snapshot?.dropRates) {
      setRates(snapshot.dropRates);
    }
  }, [snapshot?.dropRates]);

  const localPlayer =
    snapshot && localPlayerId
      ? snapshot.players.find((p) => p.id === localPlayerId) ?? null
      : null;

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 1800);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pinInput.trim();
    if (!cleanPin) return;
    const isSetup = authConfigured === false;
    if (isSetup) {
      if (cleanPin.length < 6) {
        setPinError('Choose a passcode with at least 6 characters.');
        return;
      }
      if (cleanPin !== confirmPinInput.trim()) {
        setPinError('Passcodes do not match.');
        return;
      }
    }
    setVerifying(true);
    setPinError(null);
    try {
      const endpoint = isSetup ? '/api/dev/claim' : '/api/dev/verify';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleanPin }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (res.ok && data.ok && data.token) {
        setAuthConfigured(true);
        onUnlock(data.token);
        setPinInput('');
        setConfirmPinInput('');
      } else {
        setPinError(data.error || 'Invalid developer passcode.');
      }
    } catch {
      setPinError('Could not reach server to verify passcode.');
    } finally {
      setVerifying(false);
    }
  };

  const runAction = (action: DevActionPayload, notice: string) => {
    onDevAction(action);
    flashNotice(notice);
  };

  const inMatch = Boolean(snapshot && localPlayerId);

  return (
    <div className="safe-area-modal fixed inset-0 z-50 flex items-center justify-center bg-[#0B0806]/86 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border-2 border-[#7A5B36] bg-[#18130E] text-[#E6DCC8] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3D3125] bg-[#120E0A] px-4 py-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#5EE881]" />
            <h2 className="font-display text-lg font-bold tracking-wider text-[#F5ECD9] uppercase">
              Developer Control Panel
            </h2>
            {devToken && (
              <span className="rounded border border-[#3B6B44] bg-[#132617] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#7EF09A] uppercase">
                Verified
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {devToken && (
              <button
                type="button"
                onClick={() => {
                  onLock();
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded border border-[#524334] bg-[#241D16] px-2.5 py-1 font-display text-[11px] font-semibold tracking-wider text-[#B8A78E] uppercase hover:border-[#A84928] hover:text-[#F2C3B8]"
              >
                <Lock className="h-3 w-3" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-[#A8977E] hover:text-[#F5ECD9]"
              aria-label="Close Developer Panel"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {!devToken ? (
          <form onSubmit={handleAuthSubmit} className="space-y-4 p-6">
            {authConfigured === false ? (
              <>
                <p className="text-xs leading-relaxed text-[#B8A78E]">
                  First-time setup: create a private developer passcode (min 6 characters). It is hashed on the server and locked after claiming. For production deploys, you can also set <span className="font-mono-tabular text-[#F2E8D5]">DEV_PIN</span> in Settings → Secrets.
                </p>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Create Developer Passcode (6+ chars)"
                  autoFocus
                  className="w-full rounded border border-[#5C4B38] bg-[#100C09] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5ECD9] outline-none focus:border-[#5EE881]"
                />
                <input
                  type="password"
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value)}
                  placeholder="Confirm Developer Passcode"
                  className="w-full rounded border border-[#5C4B38] bg-[#100C09] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5ECD9] outline-none focus:border-[#5EE881]"
                />
              </>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-[#B8A78E]">
                  Restricted to game developers. Enter your developer passcode to unlock weapon spawning, wave controls, god mode, and live drop-rate tuning.
                </p>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter Developer Passcode"
                  autoFocus
                  className="w-full rounded border border-[#5C4B38] bg-[#100C09] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F5ECD9] outline-none focus:border-[#5EE881]"
                />
              </>
            )}
            {pinError && (
              <p className="text-xs font-semibold text-[#E06854]">{pinError}</p>
            )}
            <button
              type="submit"
              disabled={verifying || authConfigured === null || !pinInput.trim()}
              className="w-full rounded border border-[#5EE881] bg-[#1B4225] py-2.5 font-display text-sm font-bold tracking-wider text-[#E6FFE9] uppercase transition-colors hover:bg-[#245932] disabled:opacity-50"
            >
              {verifying
                ? 'Verifying...'
                : authConfigured === false
                ? 'Set Passcode & Unlock'
                : 'Unlock Developer Panel'}
            </button>
          </form>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
            {statusNotice && (
              <div className="rounded border border-[#477A52] bg-[#16291B] px-3 py-1.5 font-mono-tabular text-xs font-bold text-[#8FFFA8]">
                {statusNotice}
              </div>
            )}

            {/* SECTION 1: Live Match Overrides */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xs font-bold tracking-[0.18em] text-[#D4A154] uppercase">
                  Live Match Controls
                </h3>
                {!inMatch && (
                  <span className="text-[11px] text-[#9E8B73]">
                    Enter a match to use live match commands
                  </span>
                )}
              </div>

              {/* Quick Cheats Row */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction(
                      { kind: 'toggle_god_mode' },
                      localPlayer?.godMode ? 'God Mode Disabled' : 'God Mode Enabled'
                    )
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded border px-2.5 py-2 font-display text-xs font-bold tracking-wider uppercase disabled:opacity-40 ${
                    localPlayer?.godMode
                      ? 'border-[#5EE881] bg-[#1B3D24] text-[#9EFFB5]'
                      : 'border-[#524334] bg-[#221B14] text-[#E6DCC8] hover:border-[#D4A154]'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  God: {localPlayer?.godMode ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'max_vitals' }, 'HP & Mythic Armor Maxed (150)')
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-[#524334] bg-[#221B14] px-2.5 py-2 font-display text-xs font-bold tracking-wider text-[#E6DCC8] uppercase hover:border-[#D4A154] disabled:opacity-40"
                >
                  <HeartPulse className="h-3.5 w-3.5 text-[#C95443]" />
                  Max HP + Armor
                </button>

                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'refill_weapons' }, 'Ammo Refilled & Guns Repaired')
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-[#524334] bg-[#221B14] px-2.5 py-2 font-display text-xs font-bold tracking-wider text-[#E6DCC8] uppercase hover:border-[#D4A154] disabled:opacity-40"
                >
                  <Wrench className="h-3.5 w-3.5 text-[#A3B167]" />
                  Refill & Repair
                </button>

                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'reset_skill_cd' }, 'Skill Cooldown Reset')
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-[#524334] bg-[#221B14] px-2.5 py-2 font-display text-xs font-bold tracking-wider text-[#E6DCC8] uppercase hover:border-[#D4A154] disabled:opacity-40"
                >
                  <Zap className="h-3.5 w-3.5 text-[#67C8E0]" />
                  Reset Skill CD
                </button>
              </div>

              {/* Equip Any Weapon at Any Rarity */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-[#A8977E] uppercase">
                    Give Weapon Instantly
                  </p>
                  <div className="flex items-center gap-1">
                    {RARITY_ORDER.map((r) => {
                      const rm = RARITY_META[r];
                      const active = selectedRarity === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setSelectedRarity(r)}
                          className={`rounded border px-2 py-0.5 font-display text-[10px] font-bold tracking-wider uppercase transition-all ${
                            active ? 'brightness-125' : 'opacity-60 hover:opacity-100'
                          }`}
                          style={{
                            borderColor: active ? rm.color : '#42362B',
                            backgroundColor: rm.bg,
                            color: rm.color,
                          }}
                        >
                          {rm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {WEAPON_ORDER.map((wid) => {
                    const cfg = WEAPONS[wid];
                    const effRarity: ItemRarity = wid === 'raygun' ? 'wonder' : selectedRarity;
                    const rMeta = RARITY_META[effRarity];
                    return (
                      <button
                        key={wid}
                        type="button"
                        disabled={!inMatch}
                        onClick={() =>
                          runAction(
                            { kind: 'give_weapon', weaponId: wid, rarity: effRarity },
                            `Equipped ${rMeta.label} ${cfg.shortName}`
                          )
                        }
                        className="flex flex-col items-start rounded border px-2.5 py-1.5 text-left transition-colors hover:brightness-110 disabled:opacity-40"
                        style={{
                          borderColor: `${rMeta.color}88`,
                          backgroundColor: rMeta.bg,
                        }}
                      >
                        <span
                          className="font-display text-[9px] font-bold tracking-wider uppercase"
                          style={{ color: rMeta.color }}
                        >
                          {rMeta.label}
                        </span>
                        <span className="font-display text-xs font-bold text-[#F5ECD9] uppercase">
                          {cfg.shortName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wave & Horde Control */}
              <div className="flex flex-wrap items-center gap-2 rounded border border-[#3D3125] bg-[#130F0B] p-2.5">
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction(
                      { kind: 'set_wave', round: (snapshot?.round ?? 1) + 1 },
                      `Skipped to Wave ${(snapshot?.round ?? 1) + 1}`
                    )
                  }
                  className="rounded border border-[#524334] bg-[#221B14] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#E6DCC8] uppercase hover:border-[#D4A154] disabled:opacity-40"
                >
                  +1 Wave
                </button>
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'set_wave', round: 10 }, 'Jumped to Wave 10 Boss')
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#8A3528] bg-[#2B1410] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2B8AD] uppercase hover:bg-[#3A1A15] disabled:opacity-40"
                >
                  <Skull className="h-3.5 w-3.5" />
                  Wave 10 Boss
                </button>
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'kill_all_zombies' }, 'Cleared Active Horde')
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#6E492B] bg-[#261A10] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#F2C97D] uppercase hover:border-[#D4A154] disabled:opacity-40"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Kill All Zombies
                </button>
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'spawn_supply_drop' }, 'Boss Supply Drop Inbound')
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#9E7A38] bg-[#2B2212] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#F7DC9E] uppercase hover:border-[#E5B85C] disabled:opacity-40"
                >
                  <Package className="h-3.5 w-3.5" />
                  Supply Drop
                </button>
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'give_adrenaline' }, '+2 Adrenaline Needles Granted')
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#3C8396] bg-[#11242B] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#9EEAFF] uppercase hover:border-[#63D7F0] disabled:opacity-40"
                >
                  <Syringe className="h-3.5 w-3.5" />
                  +2 Adrenaline
                </button>
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() =>
                    runAction({ kind: 'trigger_train' }, 'Freight Train Incoming on Tracks!')
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#B85A2B] bg-[#2B170E] px-3 py-1.5 font-display text-xs font-bold tracking-wider text-[#F7C29E] uppercase hover:border-[#F59E0B] disabled:opacity-40"
                >
                  <TrainFront className="h-3.5 w-3.5" />
                  Trigger Train
                </button>

                <div className="ml-auto flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={waveInput}
                    onChange={(e) => setWaveInput(e.target.value)}
                    className="w-16 rounded border border-[#524334] bg-[#1C1611] px-2 py-1 font-mono-tabular text-xs text-[#F5ECD9]"
                  />
                  <button
                    type="button"
                    disabled={!inMatch}
                    onClick={() => {
                      const r = Math.max(1, Math.min(999, parseInt(waveInput, 10) || 1));
                      runAction({ kind: 'set_wave', round: r }, `Jumped to Wave ${r}`);
                    }}
                    className="rounded border border-[#D4A154] bg-[#3B2A1A] px-2.5 py-1 font-display text-xs font-bold text-[#FAF0DD] uppercase disabled:opacity-40"
                  >
                    Go Wave
                  </button>
                </div>
              </div>
            </div>

            {/* SECTION 2: Drop Percentages & Scarcity Tuning */}
            <div className="space-y-2.5 border-t border-[#362C22] pt-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xs font-bold tracking-[0.18em] text-[#D4A154] uppercase">
                  Drop Chances & Map Loot Caps
                </h3>
                <button
                  type="button"
                  disabled={!inMatch}
                  onClick={() => {
                    setRates(DEFAULT_DROP_RATES);
                    runAction(
                      { kind: 'update_drop_rates', rates: DEFAULT_DROP_RATES },
                      'Drop Rates Reset to Default'
                    );
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A8977E] hover:text-[#F5ECD9] disabled:opacity-40"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reset Defaults
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    { key: 'raygunPct', label: 'Legendary % (1-2%)', max: 100 },
                    { key: 'mythicPct', label: 'Mythic Variant %', max: 100 },
                    { key: 'rarePct', label: 'Rare Variant %', max: 100 },
                    { key: 'commonPct', label: 'Common Variant %', max: 100 },
                    { key: 'zombieDropChancePct', label: 'Zombie Drop %', max: 100 },
                    { key: 'maxMapPickups', label: 'Max Total Drops', max: 30 },
                    { key: 'maxMapArmorPickups', label: 'Max Armor Drops', max: 12 },
                  ] as const
                ).map((field) => (
                  <label
                    key={field.key}
                    className="flex flex-col gap-1 rounded border border-[#3B3025] bg-[#130F0B] p-2"
                  >
                    <span className="text-[10px] font-semibold text-[#A8977E] uppercase">
                      {field.label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={field.max}
                      value={rates[field.key]}
                      onChange={(e) =>
                        setRates((prev) => ({
                          ...prev,
                          [field.key]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full rounded border border-[#524334] bg-[#1D1711] px-2 py-1 font-mono-tabular text-xs font-bold text-[#F5ECD9]"
                    />
                  </label>
                ))}
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={!inMatch}
                    onClick={() =>
                      runAction(
                        { kind: 'update_drop_rates', rates },
                        'Live Drop Rates Updated'
                      )
                    }
                    className="w-full rounded border border-[#D4A154] bg-[#465E2B] py-2 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase hover:bg-[#557334] disabled:opacity-40"
                  >
                    Apply Rates
                  </button>
                </div>
              </div>
            </div>

            {/* SECTION 3: Local Profile / Store Grants */}
            <div className="space-y-2 border-t border-[#362C22] pt-4">
              <h3 className="font-display text-xs font-bold tracking-[0.18em] text-[#D4A154] uppercase">
                Store & Profile Testing
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onGrantScrap(1000);
                    flashNotice('+1,000 Scrap Added');
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-[#6E5634] bg-[#261E14] px-3.5 py-2 font-display text-xs font-bold tracking-wider text-[#F2C97D] uppercase hover:border-[#D4A154]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  +1,000 Scrap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGrantRevives(5);
                    flashNotice('+5 Field Revives Added');
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-[#4E6939] bg-[#1D2917] px-3.5 py-2 font-display text-xs font-bold tracking-wider text-[#C6E8A9] uppercase hover:border-[#7EC864]"
                >
                  <HeartPulse className="h-3.5 w-3.5" />
                  +5 Field Revives
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMapMaker();
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D4A154] bg-[#2B2114] px-3.5 py-2 font-display text-xs font-bold tracking-wider text-[#FAF0DD] uppercase hover:bg-[#3A2C1B]"
                >
                  <MapIcon className="h-3.5 w-3.5 text-[#D4A154]" />
                  Open Map Maker (Copy & Paste)
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

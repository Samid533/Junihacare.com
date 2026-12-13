import { ArrowDown, ArrowUp, Plus, RotateCcw, Save, Trash2, Truck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import type { DeliveryZoneConfig } from '../types/store';
import {
  DEFAULT_DELIVERY_ZONES,
  getNormalizedDeliveryZones,
  syncLegacyDeliveryFields,
} from '../utils/deliveryHelpers';
import { formatBdt, slugify } from '../utils/format';

export function AdminDeliveryManager() {
  const { settings, updateSettings, showToast } = useStore();
  const [zones, setZones] = useState<DeliveryZoneConfig[]>(() =>
    getNormalizedDeliveryZones(settings)
  );
  const [globalFreeThreshold, setGlobalFreeThreshold] = useState<number>(
    settings.freeDeliveryThresholdBdt
  );
  const [isSaving, setIsSaving] = useState(false);

  // Add new zone form
  const [newName, setNewName] = useState('');
  const [newNameBn, setNewNameBn] = useState('');
  const [newFee, setNewFee] = useState<number>(95);
  const [newThreshold, setNewThreshold] = useState<string>('');
  const [newEstimate, setNewEstimate] = useState('24–72 hours');
  const [newInstructions, setNewInstructions] = useState('');

  useEffect(() => {
    setZones(getNormalizedDeliveryZones(settings));
    setGlobalFreeThreshold(settings.freeDeliveryThresholdBdt);
  }, [settings]);

  const handleSaveAll = async (nextZones = zones, nextThreshold = globalFreeThreshold) => {
    if (!nextZones.some((z) => z.active)) {
      showToast('At least one delivery zone must remain active.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const reindexed = nextZones.map((z, idx) => ({ ...z, sortOrder: idx + 1 }));
      const synced = syncLegacyDeliveryFields(
        reindexed,
        settings.insideDhakaFeeBdt,
        settings.outsideDhakaFeeBdt
      );
      await updateSettings({
        ...settings,
        deliveryZones: reindexed,
        insideDhakaFeeBdt: synced.insideDhakaFeeBdt,
        outsideDhakaFeeBdt: synced.outsideDhakaFeeBdt,
        freeDeliveryThresholdBdt: Math.max(0, Math.round(nextThreshold)),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveZone = (id: string, dir: -1 | 1) => {
    const idx = zones.findIndex((z) => z.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= zones.length) return;
    const copy = [...zones];
    const [item] = copy.splice(idx, 1);
    copy.splice(swapIdx, 0, item);
    setZones(copy.map((z, i) => ({ ...z, sortOrder: i + 1 })));
  };

  const handleToggleActive = (id: string) => {
    const target = zones.find((z) => z.id === id);
    if (!target) return;
    const activeCount = zones.filter((z) => z.active).length;
    if (target.active && activeCount <= 1) {
      showToast('At least one delivery zone must remain active for checkout.', 'error');
      return;
    }
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, active: !z.active } : z)));
  };

  const handleDeleteZone = (id: string) => {
    const target = zones.find((z) => z.id === id);
    if (!target) return;
    const activeRemaining = zones.filter((z) => z.id !== id && z.active).length;
    if (activeRemaining === 0) {
      showToast('Keep at least one active delivery zone available.', 'error');
      return;
    }
    setZones((prev) => prev.filter((z) => z.id !== id));
  };

  const handleAddZone = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (cleanName.length < 2) {
      showToast('Enter a delivery zone name (at least 2 characters).', 'error');
      return;
    }
    if (zones.some((z) => z.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      showToast(`A delivery zone named "${cleanName}" already exists.`, 'error');
      return;
    }

    const baseId = slugify(cleanName) || `zone-${Date.now()}`;
    const uniqueId = zones.some((z) => z.id === baseId)
      ? `${baseId}-${String(Date.now()).slice(-4)}`
      : baseId;

    const parsedThreshold =
      newThreshold.trim() !== '' && !Number.isNaN(Number(newThreshold))
        ? Math.max(0, Math.round(Number(newThreshold)))
        : undefined;

    const added: DeliveryZoneConfig = {
      id: uniqueId,
      name: cleanName,
      nameBn: newNameBn.trim() || undefined,
      feeBdt: Math.max(0, Math.round(newFee)),
      freeDeliveryThresholdBdt: parsedThreshold,
      estimatedDelivery: newEstimate.trim() || undefined,
      instructions: newInstructions.trim() || undefined,
      active: true,
      sortOrder: zones.length + 1,
    };

    const next = [...zones, added];
    setZones(next);
    setNewName('');
    setNewNameBn('');
    setNewFee(95);
    setNewThreshold('');
    setNewEstimate('24–72 hours');
    setNewInstructions('');
    void handleSaveAll(next, globalFreeThreshold);
  };

  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-8">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#57243F]">
                <Truck className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>Bangladesh Delivery Zones &amp; Charges</span>
              </h2>
              <p className="mt-1 text-xs text-[#754C62]">
                Configure active delivery zones, courier fees, free-delivery thresholds, and
                delivery instructions. Checkout and cart estimates compute directly from these server
                rules.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setZones(DEFAULT_DELIVERY_ZONES);
                  setGlobalFreeThreshold(3000);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSaveAll()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Delivery Rules'}</span>
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <label className="block text-xs font-semibold text-[#57243F]">
                  Default Free-Delivery Order Minimum (BDT ৳)
                </label>
                <p className="mt-0.5 text-[11px] text-[#754C62]">
                  Applies to all zones unless a zone specifies its own free-delivery threshold.
                </p>
              </div>
              <input
                type="number"
                min={0}
                value={globalFreeThreshold}
                onChange={(e) => setGlobalFreeThreshold(Math.max(0, Number(e.target.value) || 0))}
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] tabular-nums sm:w-44"
              />
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {zones.map((zone, idx) => (
              <div
                key={zone.id}
                className={`rounded-xl border p-4 transition-colors ${
                  zone.active
                    ? 'border-[#E9DCE2] bg-white'
                    : 'border-[#E9DCE2] bg-[#F2F0F1]/70 opacity-80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2F0F1] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[#8A6779]">#{idx + 1}</span>
                    <span className="text-sm font-semibold text-[#57243F]">{zone.name}</span>
                    {zone.nameBn && (
                      <span className="text-xs text-[#754C62]">({zone.nameBn})</span>
                    )}
                    <span className="text-xs font-bold text-[var(--jc-accent)] tabular-nums">
                      {formatBdt(zone.feeBdt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveZone(zone.id, -1)}
                      aria-label={`Move ${zone.name} up`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === zones.length - 1}
                      onClick={() => handleMoveZone(zone.id, 1)}
                      aria-label={`Move ${zone.name} down`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(zone.id)}
                      className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold ${
                        zone.active
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E9DCE2] bg-white text-[#754C62]'
                      }`}
                    >
                      {zone.active ? 'Active' : 'Inactive'}
                    </button>
                    {zones.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteZone(zone.id)}
                        aria-label={`Delete ${zone.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#8A6779] hover:border-[#E9A3BD] hover:text-[var(--jc-accent)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Zone Name (EN)
                    </label>
                    <input
                      type="text"
                      value={zone.name}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((z) => (z.id === zone.id ? { ...z, name: e.target.value } : z))
                        )
                      }
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Zone Name (বাংলা)
                    </label>
                    <input
                      type="text"
                      value={zone.nameBn ?? ''}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((z) => (z.id === zone.id ? { ...z, nameBn: e.target.value } : z))
                        )
                      }
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Delivery Charge (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={zone.feeBdt}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((z) =>
                            z.id === zone.id
                              ? { ...z, feeBdt: Math.max(0, Number(e.target.value) || 0) }
                              : z
                          )
                        )
                      }
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs font-semibold text-[#57243F] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Free Delivery Override (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={`Global (${globalFreeThreshold})`}
                      value={
                        typeof zone.freeDeliveryThresholdBdt === 'number'
                          ? zone.freeDeliveryThresholdBdt
                          : ''
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        setZones((prev) =>
                          prev.map((z) =>
                            z.id === zone.id
                              ? {
                                  ...z,
                                  freeDeliveryThresholdBdt:
                                    raw.trim() === ''
                                      ? undefined
                                      : Math.max(0, Math.round(Number(raw) || 0)),
                                }
                              : z
                          )
                        );
                      }}
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Estimated Delivery Window
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 24–48 hours"
                      value={zone.estimatedDelivery ?? ''}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((z) =>
                            z.id === zone.id ? { ...z, estimatedDelivery: e.target.value } : z
                          )
                        )
                      }
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Zone Delivery Instructions
                    </label>
                    <input
                      type="text"
                      placeholder="Courier handling & cutoff note shown at checkout..."
                      value={zone.instructions ?? ''}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((z) =>
                            z.id === zone.id ? { ...z, instructions: e.target.value } : z
                          )
                        )
                      }
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add New Zone Card */}
      <form
        onSubmit={handleAddZone}
        className="h-fit rounded-2xl border border-[#E9DCE2] bg-white p-5 sm:p-6 lg:col-span-4"
      >
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
          <Plus className="h-4 w-4 text-[var(--jc-accent)]" />
          <span>Add Delivery Zone</span>
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[#754C62]">
          Create specialized tiers such as Dhaka Suburbs (Savar / Gazipur / Narayanganj) or Same-Day
          Express without changing code.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Zone Name (English) *
            </label>
            <input
              type="text"
              required
              minLength={2}
              placeholder="e.g. Dhaka Suburbs (Savar / Gazipur)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Zone Name (বাংলা)
            </label>
            <input
              type="text"
              placeholder="যেমন: ঢাকার পার্শ্ববর্তী এলাকা"
              value={newNameBn}
              onChange={(e) => setNewNameBn(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Delivery Fee (৳) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={newFee}
                onChange={(e) => setNewFee(Math.max(0, Number(e.target.value) || 0))}
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Free Min Override (৳)
              </label>
              <input
                type="number"
                min={0}
                placeholder="Optional"
                value={newThreshold}
                onChange={(e) => setNewThreshold(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Estimated Delivery Window
            </label>
            <input
              type="text"
              placeholder="e.g. 24–48 hours"
              value={newEstimate}
              onChange={(e) => setNewEstimate(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Zone Instructions (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Shown to customers when selecting this zone at checkout..."
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 text-xs text-[#57243F]"
            />
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[42px] w-full rounded-lg bg-[#57243F] text-xs font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-60"
          >
            Add &amp; Save Zone
          </button>
        </div>
      </form>
    </div>
  );
}

import {
  ArrowDown,
  ArrowUp,
  CornerDownRight,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { DEFAULT_NAVIGATION_ITEMS } from '../data/seedCatalog';
import { NavigationItemConfig, StoreSettings, StoreView } from '../types/store';
import {
  flattenMenuTree,
  isSafeNavigationHref,
  wouldCreateMenuCycle,
} from '../utils/websiteHelpers';

const NAV_TARGET_OPTIONS: { target: StoreView; defaultLabel: string }[] = [
  { target: 'home', defaultLabel: 'Home' },
  { target: 'shop', defaultLabel: 'Shop All' },
  { target: 'categories', defaultLabel: 'Categories' },
  { target: 'skin-types', defaultLabel: 'Shop by Skin Type' },
  { target: 'skin-concerns', defaultLabel: 'Shop by Skin Concern' },
  { target: 'brands', defaultLabel: 'Brands' },
  { target: 'combos', defaultLabel: 'Combo Offers' },
  { target: 'new-arrivals', defaultLabel: 'New Arrivals' },
  { target: 'best-sellers', defaultLabel: 'Best Sellers' },
  { target: 'skin-guide', defaultLabel: 'Beauty Tips' },
  { target: 'track-order', defaultLabel: 'Track Order' },
  { target: 'wishlist', defaultLabel: 'Wishlist' },
  { target: 'about', defaultLabel: 'About Us' },
  { target: 'contact', defaultLabel: 'Contact Us' },
  { target: 'faq', defaultLabel: 'FAQ' },
  { target: 'privacy', defaultLabel: 'Privacy Policy' },
  { target: 'terms', defaultLabel: 'Terms & Conditions' },
  { target: 'shipping', defaultLabel: 'Shipping Policy' },
  { target: 'returns', defaultLabel: 'Return & Refund Policy' },
];

interface AdminNavigationManagerProps {
  settingsDraft: StoreSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<StoreSettings>>;
  onSaveSettings: (override?: StoreSettings) => Promise<void>;
}

export function AdminNavigationManager({
  settingsDraft,
  setSettingsDraft,
  onSaveSettings,
}: AdminNavigationManagerProps) {
  const [newNavTarget, setNewNavTarget] = useState<StoreView>('skin-guide');
  const [newNavParentId, setNewNavParentId] = useState<string>('');
  const [newNavLabel, setNewNavLabel] = useState('');
  const [newNavLabelBn, setNewNavLabelBn] = useState('');
  const [newNavCustomUrl, setNewNavCustomUrl] = useState('');
  const [navError, setNavError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const items = settingsDraft.navigationItems;
  const flattened = useMemo(() => flattenMenuTree(items), [items]);
  const topLevelCandidates = useMemo(
    () =>
      items
        .filter((item) => !item.parentId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [items]
  );

  const updateNavItem = (id: string, patch: Partial<NavigationItemConfig>) => {
    setNavError('');
    if (patch.parentId !== undefined) {
      if (wouldCreateMenuCycle(items, id, patch.parentId)) {
        setNavError('Circular parent-child menu relationships are not allowed.');
        return;
      }
    }
    if (patch.customUrl !== undefined && patch.customUrl.trim() && !isSafeNavigationHref(patch.customUrl)) {
      setNavError('Custom URL must start with / (relative path) or https://.');
    }

    setSettingsDraft((s) => ({
      ...s,
      navigationItems: s.navigationItems.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleMove = (id: string, delta: -1 | 1) => {
    const idx = flattened.findIndex((entry) => entry.item.id === id);
    const swapIdx = idx + delta;
    if (idx < 0 || swapIdx < 0 || swapIdx >= flattened.length) return;
    const copy = flattened.map((e) => ({ ...e.item }));
    const [moved] = copy.splice(idx, 1);
    copy.splice(swapIdx, 0, moved);
    const reindexed = copy.map((item, i) => ({ ...item, sortOrder: i + 1 }));
    setSettingsDraft((s) => ({ ...s, navigationItems: reindexed }));
  };

  const handleDelete = (id: string) => {
    setSettingsDraft((s) => ({
      ...s,
      navigationItems: s.navigationItems
        .filter((item) => item.id !== id)
        .map((item) => (item.parentId === id ? { ...item, parentId: null } : item)),
    }));
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    const label =
      newNavLabel.trim() ||
      NAV_TARGET_OPTIONS.find((opt) => opt.target === newNavTarget)?.defaultLabel ||
      'Link';
    const customUrl = newNavCustomUrl.trim();
    if (customUrl && !isSafeNavigationHref(customUrl)) {
      setNavError('Custom link must be a valid /relative path or https:// URL.');
      return;
    }
    const parentId = newNavParentId.trim() || null;
    const newId = `nav-custom-${Date.now()}`;
    if (parentId && wouldCreateMenuCycle(items, newId, parentId)) {
      setNavError('Cannot create a circular parent-child menu link.');
      return;
    }
    setNavError('');
    setSettingsDraft((s) => ({
      ...s,
      navigationItems: [
        ...s.navigationItems,
        {
          id: newId,
          parentId,
          target: newNavTarget,
          customUrl: customUrl || undefined,
          label,
          labelBn: newNavLabelBn.trim() || label,
          enabled: true,
          pinnedInTopBar: !parentId,
          sortOrder: s.navigationItems.length + 1,
        },
      ],
    }));
    setNewNavLabel('');
    setNewNavLabelBn('');
    setNewNavCustomUrl('');
    setNewNavParentId('');
  };

  const handleSave = async () => {
    for (const item of settingsDraft.navigationItems) {
      if (item.customUrl?.trim() && !isSafeNavigationHref(item.customUrl)) {
        setNavError(`Invalid or unsafe link URL on "${item.label}".`);
        return;
      }
      if (wouldCreateMenuCycle(settingsDraft.navigationItems, item.id, item.parentId ?? null)) {
        setNavError(`Circular parent link detected on "${item.label}".`);
        return;
      }
    }
    setNavError('');
    setIsSaving(true);
    try {
      await onSaveSettings(settingsDraft);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
          <div>
            <h2 className="text-sm font-semibold text-[#57243F]">
              Header &amp; Nested Parent-Child Navigation Menu
            </h2>
            <p className="mt-1 text-xs text-[#754C62]">
              Organize parent links and nested dropdown items in English &amp; বাংলা, reorder priority, or link custom storefront URLs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNavError('');
                setSettingsDraft((s) => ({
                  ...s,
                  navigationItems: DEFAULT_NAVIGATION_ITEMS,
                }));
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Restore Defaults</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save Navigation</span>
            </button>
          </div>
        </div>

        {navError && (
          <div className="mt-3 rounded-lg border border-[#DC2626] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#B91C1C]">
            {navError}
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {flattened.map(({ item, depth }, idx) => {
            const availableParents = items.filter(
              (cand) =>
                cand.id !== item.id &&
                !wouldCreateMenuCycle(items, item.id, cand.id)
            );
            return (
              <div
                key={item.id}
                style={{ marginLeft: `${Math.min(depth, 2) * 20}px` }}
                className={`space-y-2 rounded-xl border p-3 ${
                  depth > 0
                    ? 'border-[#E9DCE2] bg-white'
                    : 'border-[#E9DCE2] bg-[#FFF9F5]/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {depth > 0 && (
                      <CornerDownRight className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                    )}
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => updateNavItem(item.id, { label: e.target.value })}
                      aria-label={`English label for ${item.target}`}
                      className="min-h-[34px] w-36 rounded-md border border-[#E9DCE2] bg-white px-2.5 text-xs font-semibold text-[#57243F]"
                    />
                    <input
                      type="text"
                      value={item.labelBn}
                      onChange={(e) => updateNavItem(item.id, { labelBn: e.target.value })}
                      aria-label={`Bangla label for ${item.target}`}
                      placeholder="বাংলা নাম"
                      className="min-h-[34px] w-32 rounded-md border border-[#E9DCE2] bg-white px-2.5 text-xs text-[#57243F]"
                    />
                    <select
                      value={item.parentId ?? ''}
                      onChange={(e) =>
                        updateNavItem(item.id, {
                          parentId: e.target.value ? e.target.value : null,
                        })
                      }
                      aria-label={`Parent menu for ${item.label}`}
                      className="min-h-[34px] rounded-md border border-[#E9DCE2] bg-white px-2 text-[11px] text-[#754C62]"
                    >
                      <option value="">Top-Level Menu</option>
                      {availableParents.map((p) => (
                        <option key={p.id} value={p.id}>
                          Child of: {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(item.id, -1)}
                      aria-label={`Move ${item.label} up`}
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === flattened.length - 1}
                      onClick={() => handleMove(item.id, 1)}
                      aria-label={`Move ${item.label} down`}
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>

                    {!item.parentId && (
                      <button
                        type="button"
                        onClick={() =>
                          updateNavItem(item.id, { pinnedInTopBar: !item.pinnedInTopBar })
                        }
                        className={`min-h-[32px] rounded-md border px-2.5 text-[11px] font-medium ${
                          item.pinnedInTopBar
                            ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
                            : 'border-[#E9DCE2] bg-white text-[#754C62]'
                        }`}
                      >
                        {item.pinnedInTopBar ? 'Top Bar' : 'Explore'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => updateNavItem(item.id, { enabled: !item.enabled })}
                      className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-semibold ${
                        item.enabled
                          ? 'bg-[#EAF5EE] text-[#24633A]'
                          : 'bg-[#F2F0F1] text-[#754C62]'
                      }`}
                    >
                      {item.enabled ? 'Shown' : 'Hidden'}
                    </button>

                    {item.id.startsWith('nav-custom-') && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Remove ${item.label}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#9E3548] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Target + Optional Custom URL row */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#754C62]">
                  <span className="font-medium">Destination:</span>
                  <select
                    value={item.target}
                    onChange={(e) =>
                      updateNavItem(item.id, { target: e.target.value as StoreView })
                    }
                    className="min-h-[30px] rounded-md border border-[#E9DCE2] bg-white px-2 text-[11px] text-[#57243F]"
                  >
                    {NAV_TARGET_OPTIONS.map((opt) => (
                      <option key={opt.target} value={opt.target}>
                        {opt.defaultLabel} ({opt.target})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={item.customUrl ?? ''}
                    onChange={(e) => updateNavItem(item.id, { customUrl: e.target.value })}
                    placeholder="Optional override URL (/brands/cosrx or https://...)"
                    className="min-h-[30px] min-w-[200px] flex-1 rounded-md border border-[#E9DCE2] bg-white px-2.5 text-[11px] text-[#57243F]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Menu Item Form */}
      <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-4">
        <form onSubmit={handleAddLink} className="space-y-3.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
            <Link2 className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>Add Navigation Menu Link</span>
          </h3>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Parent Menu (Optional for Dropdown)
            </label>
            <select
              value={newNavParentId}
              onChange={(e) => setNewNavParentId(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
            >
              <option value="">Top-Level Menu Item</option>
              {topLevelCandidates.map((item) => (
                <option key={item.id} value={item.id}>
                  Inside: {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Target Storefront Page
            </label>
            <select
              value={newNavTarget}
              onChange={(e) => setNewNavTarget(e.target.value as StoreView)}
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
            >
              {NAV_TARGET_OPTIONS.map((opt) => (
                <option key={opt.target} value={opt.target}>
                  {opt.defaultLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Custom URL Override (Optional)
            </label>
            <input
              type="text"
              value={newNavCustomUrl}
              onChange={(e) => setNewNavCustomUrl(e.target.value)}
              placeholder="/brands/cosrx or https://..."
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Display Label (English)
            </label>
            <input
              type="text"
              value={newNavLabel}
              onChange={(e) => setNewNavLabel(e.target.value)}
              placeholder="e.g. Korean Serums"
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Display Label (বাংলা Optional)
            </label>
            <input
              type="text"
              value={newNavLabelBn}
              onChange={(e) => setNewNavLabelBn(e.target.value)}
              placeholder="e.g. কোরিয়ান সিরাম"
              className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#57243F] text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Link to List</span>
          </button>
        </form>
      </div>
    </div>
  );
}

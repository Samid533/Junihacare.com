import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Layers,
  MessageSquareHeart,
  RotateCcw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { DEFAULT_HOMEPAGE_SECTIONS } from '../data/seedCatalog';
import { HomepageSectionConfig, HomepageSectionId, StoreSettings } from '../types/store';
import { formatShortDate } from '../utils/format';

interface AdminHomepageManagerProps {
  settingsDraft: StoreSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<StoreSettings>>;
  onSaveSettings: () => Promise<void> | void;
  onGoToNavigation: () => void;
}

const CTA_TARGET_PRESETS: { value: string; label: string }[] = [
  { value: 'shop', label: 'Shop All (/shop)' },
  { value: 'categories', label: 'Categories Directory (/categories)' },
  { value: 'brands', label: 'Brands Directory (/brands)' },
  { value: 'combos', label: 'Combo Offers (/combos)' },
  { value: 'new-arrivals', label: 'New Arrivals (/new-arrivals)' },
  { value: 'best-sellers', label: 'Best Sellers (/best-sellers)' },
  { value: 'skin-types', label: 'Shop by Skin Type (/skin-types)' },
  { value: 'skin-concerns', label: 'Shop by Skin Concern (/skin-concerns)' },
  { value: 'skin-guide', label: 'Beauty Tips & Guide (/skin-guide)' },
  { value: 'about', label: 'About Us (/about)' },
  { value: 'contact', label: 'Contact Us (/contact)' },
  { value: 'search', label: 'Search Results (/search)' },
];

const LOCAL_BANNER_PRESETS: { label: string; url: string }[] = [
  {
    label: 'Juniha Hero Editorial Peonies',
    url: '/src/assets/images/hero_juniha_editorial_1796322592484.jpg',
  },
  {
    label: 'Rose Niacinamide Glow Serum',
    url: '/src/assets/images/product_rose_serum_1796322591617.jpg',
  },
  {
    label: 'Ceramide Barrier Cream',
    url: '/src/assets/images/product_barrier_cream_1796322592842.jpg',
  },
  {
    label: 'Dewy Glow UV Sunscreen',
    url: '/src/assets/images/product_glow_sunscreen_1796322592919.jpg',
  },
  {
    label: 'Petal Soft Blush Compact',
    url: '/src/assets/images/product_petal_blush_1796322593397.jpg',
  },
  {
    label: 'Velvet Rose Lip Tint',
    url: '/src/assets/images/product_velvet_liptint_1796322591859.jpg',
  },
];

export function AdminHomepageManager({
  settingsDraft,
  setSettingsDraft,
  onSaveSettings,
  onGoToNavigation,
}: AdminHomepageManagerProps) {
  const {
    products,
    categories,
    brands,
    combos,
    reviews,
    moderateReview,
    deleteReview,
    presignMediaUpload,
    showToast,
  } = useStore();

  const [expandedSectionId, setExpandedSectionId] = useState<HomepageSectionId | null>('hero');
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingSectionId, setUploadingSectionId] = useState<HomepageSectionId | null>(null);

  const orderedSections = useMemo(
    () => [...settingsDraft.homepageSections].sort((a, b) => a.sortOrder - b.sortOrder),
    [settingsDraft.homepageSections]
  );

  const activeCategoryChoices = useMemo(
    () =>
      [...categories]
        .filter((c) => c.active)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [categories]
  );

  const activeBrandChoices = useMemo(
    () =>
      [...brands]
        .filter((b) => b.active && !b.archived)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [brands]
  );

  const activeProductChoices = useMemo(
    () => products.filter((p) => (p.status ?? (p.active ? 'active' : 'inactive')) === 'active'),
    [products]
  );

  const activeComboChoices = useMemo(() => combos.filter((c) => c.active), [combos]);

  const updateSection = (
    sectionId: HomepageSectionId,
    updater: (prev: HomepageSectionConfig) => HomepageSectionConfig
  ) => {
    setSettingsDraft((prev) => {
      const nextSections = prev.homepageSections.map((sec) =>
        sec.id === sectionId ? updater(sec) : sec
      );
      const updatedHero = nextSections.find((s) => s.id === 'hero');
      return {
        ...prev,
        homepageSections: nextSections,
        heroHeadline:
          sectionId === 'hero' && updatedHero?.title ? updatedHero.title : prev.heroHeadline,
        heroSubtitle:
          sectionId === 'hero' && updatedHero?.subtitle
            ? updatedHero.subtitle
            : prev.heroSubtitle,
      };
    });
  };

  const handleMoveSection = (sectionId: HomepageSectionId, dir: -1 | 1) => {
    const ordered = [...settingsDraft.homepageSections].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = ordered.findIndex((s) => s.id === sectionId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
    const swapped = [...ordered];
    const [moved] = swapped.splice(idx, 1);
    swapped.splice(swapIdx, 0, moved);
    const reindexed = swapped.map((item, i) => ({
      ...item,
      sortOrder: i + 1,
    }));
    setSettingsDraft((prev) => ({ ...prev, homepageSections: reindexed }));
  };

  const handleToggleFeaturedId = (sectionId: HomepageSectionId, entityId: string) => {
    updateSection(sectionId, (sec) => {
      const current = sec.featuredIds ?? [];
      const exists = current.includes(entityId);
      const nextIds = exists
        ? current.filter((id) => id !== entityId)
        : [...current, entityId];
      return { ...sec, featuredIds: nextIds };
    });
  };

  const handleBannerUpload = async (
    sectionId: HomepageSectionId,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mime = typeof file.type === 'string' ? file.type.toLowerCase() : '';
    const allowed: ('image/jpeg' | 'image/png' | 'image/webp')[] = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];
    const contentType = allowed.includes(mime as (typeof allowed)[number])
      ? (mime as 'image/jpeg' | 'image/png' | 'image/webp')
      : 'image/jpeg';

    if (file.size > 4 * 1024 * 1024) {
      showToast('Banner image must be 4MB or smaller.', 'error');
      return;
    }

    setUploadingSectionId(sectionId);
    try {
      await presignMediaUpload({
        fileName: file.name || 'banner.jpg',
        contentType,
        sizeBytes: Math.max(1, file.size || 1024),
        folder: 'banners',
      });

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });

      if (dataUrl) {
        updateSection(sectionId, (sec) => ({ ...sec, bannerImageUrl: dataUrl }));
        showToast('Banner image attached. Click Save Homepage Layout to publish.', 'success');
      }
    } catch {
      showToast('Could not load selected banner image.', 'error');
    } finally {
      setUploadingSectionId(null);
    }
  };

  const handleResetDefaultSections = () => {
    setSettingsDraft((prev) => ({
      ...prev,
      homepageSections: DEFAULT_HOMEPAGE_SECTIONS.map((sec) => ({
        ...sec,
        featuredIds: sec.featuredIds ? [...sec.featuredIds] : undefined,
      })),
      footerEnabled: true,
      showAnnouncement: true,
    }));
    showToast('Default 14-section homepage layout loaded. Save to publish.');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveSettings();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mt-6 space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        {/* Global Storefront Chrome Controls */}
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-3 border-b border-[#F2F0F1] pb-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#57243F]">
                Storefront Chrome &amp; Layout Controls
              </h2>
              <p className="mt-0.5 text-xs text-[#754C62]">
                Control your announcement bar, header navigation shortcut, footer visibility, and
                homepage section order.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onGoToNavigation}
                className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                Edit Main Navigation
              </button>
              <button
                type="button"
                onClick={handleResetDefaultSections}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#754C62] hover:text-[#57243F]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restore Defaults</span>
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[38px] rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-60"
              >
                {isSaving ? 'Saving...' : 'Save Homepage Layout'}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                1. Announcement Bar Message
              </label>
              <input
                type="text"
                value={settingsDraft.announcementText}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({ ...prev, announcementText: e.target.value }))
                }
                className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
              />
            </div>

            <div className="flex flex-wrap items-end gap-5 lg:col-span-5">
              <label className="inline-flex min-h-[42px] items-center gap-2 text-xs font-medium text-[#57243F]">
                <input
                  type="checkbox"
                  checked={settingsDraft.showAnnouncement}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, showAnnouncement: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Show Announcement Bar</span>
              </label>

              <label className="inline-flex min-h-[42px] items-center gap-2 text-xs font-medium text-[#57243F]">
                <input
                  type="checkbox"
                  checked={settingsDraft.footerEnabled !== false}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, footerEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Show Storefront Footer</span>
              </label>
            </div>
          </div>
        </div>

        {/* Reorderable Homepage Sections List */}
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--jc-accent)]" />
              <h3 className="text-sm font-semibold text-[#57243F]">
                Homepage Sections ({orderedSections.filter((s) => s.enabled).length} active of{' '}
                {orderedSections.length})
              </h3>
            </div>
            <p className="text-[11px] text-[#754C62]">
              Expand any section to customize EN/BN copy, CTAs, banners, or featured picks.
            </p>
          </div>

          <div className="mt-4 space-y-3">
            {orderedSections.map((sec, idx) => {
              const isExpanded = expandedSectionId === sec.id;
              const supportsBanner = sec.id === 'hero' || sec.id === 'promo-banner';
              const supportsFeaturedCategories = sec.id === 'categories';
              const supportsFeaturedBrands = sec.id === 'brands';
              const supportsFeaturedProducts =
                sec.id === 'best-sellers' || sec.id === 'new-arrivals' || sec.id === 'catalog';
              const supportsFeaturedCombos = sec.id === 'combos';
              const supportsMaxItems =
                sec.id !== 'search' &&
                sec.id !== 'hero' &&
                sec.id !== 'promo-banner' &&
                sec.id !== 'why-choose' &&
                sec.id !== 'story';

              return (
                <div
                  key={sec.id}
                  className={`rounded-xl border transition-colors ${
                    sec.enabled
                      ? 'border-[#E9DCE2] bg-[#FFF9F5]/65'
                      : 'border-[#F2F0F1] bg-[#F2F0F1]/45 opacity-80'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-xs font-semibold text-[#754C62] tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#57243F]">{sec.label}</p>
                        {sec.title && (
                          <p className="truncate text-[11px] text-[#754C62]">
                            Heading: {sec.title}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSection(sec.id, -1)}
                        aria-label={`Move ${sec.label} up`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedSections.length - 1}
                        onClick={() => handleMoveSection(sec.id, 1)}
                        aria-label={`Move ${sec.label} down`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateSection(sec.id, (prev) => ({ ...prev, enabled: !prev.enabled }))
                        }
                        className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold ${
                          sec.enabled
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E9DCE2] bg-white text-[#754C62]'
                        }`}
                      >
                        {sec.enabled ? 'Shown' : 'Hidden'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedSectionId(isExpanded ? null : sec.id)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                      >
                        <span>{isExpanded ? 'Close' : 'Edit'}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-[#E9DCE2] bg-white p-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            Section Title (English)
                          </label>
                          <input
                            type="text"
                            value={sec.title ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                title: e.target.value,
                              }))
                            }
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            Section Title (Bangla)
                          </label>
                          <input
                            type="text"
                            value={sec.titleBn ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                titleBn: e.target.value,
                              }))
                            }
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            Subtitle / Description (English)
                          </label>
                          <textarea
                            rows={2}
                            value={sec.subtitle ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                subtitle: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-2 text-xs text-[#57243F]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            Subtitle / Description (Bangla)
                          </label>
                          <textarea
                            rows={2}
                            value={sec.subtitleBn ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                subtitleBn: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-2 text-xs text-[#57243F]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            CTA Button Label (English)
                          </label>
                          <input
                            type="text"
                            value={sec.ctaLabel ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                ctaLabel: e.target.value,
                              }))
                            }
                            placeholder="e.g. Shop Now"
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            CTA Button Label (বাংলা)
                          </label>
                          <input
                            type="text"
                            value={sec.ctaLabelBn ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                ctaLabelBn: e.target.value,
                              }))
                            }
                            placeholder="যেমন: এখনই কিনুন"
                            className="font-bangla min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            CTA Destination Preset
                          </label>
                          <select
                            value={
                              CTA_TARGET_PRESETS.some((p) => p.value === sec.ctaTarget)
                                ? sec.ctaTarget
                                : '__custom__'
                            }
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                updateSection(sec.id, (prev) => ({
                                  ...prev,
                                  ctaTarget: e.target.value,
                                }));
                              }
                            }}
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
                          >
                            {CTA_TARGET_PRESETS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                            <option value="__custom__">Custom Path (/categories/...)</option>
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            CTA Link / Route Path
                          </label>
                          <input
                            type="text"
                            value={sec.ctaTarget ?? ''}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                ctaTarget: e.target.value,
                              }))
                            }
                            placeholder="shop or /categories/serum"
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs text-[#57243F]"
                          />
                        </div>
                      </div>

                      {supportsMaxItems && (
                        <div className="max-w-xs">
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            Maximum Items to Show
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={24}
                            value={sec.maxItems ?? 4}
                            onChange={(e) =>
                              updateSection(sec.id, (prev) => ({
                                ...prev,
                                maxItems: Math.max(
                                  1,
                                  Math.min(24, Math.round(Number(e.target.value) || 4))
                                ),
                              }))
                            }
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F] tabular-nums"
                          />
                        </div>
                      )}

                      {supportsBanner && (
                        <div className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                              <ImageIcon className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                              <span>Banner Artwork</span>
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                              <Upload className="h-3.5 w-3.5" />
                              <span>
                                {uploadingSectionId === sec.id ? 'Uploading...' : 'Upload Image'}
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => void handleBannerUpload(sec.id, e)}
                              />
                            </label>
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] text-[#754C62]">
                                Studio Preset Image
                              </label>
                              <select
                                value={
                                  LOCAL_BANNER_PRESETS.some((p) => p.url === sec.bannerImageUrl)
                                    ? sec.bannerImageUrl
                                    : ''
                                }
                                onChange={(e) => {
                                  if (e.target.value) {
                                    updateSection(sec.id, (prev) => ({
                                      ...prev,
                                      bannerImageUrl: e.target.value,
                                    }));
                                  }
                                }}
                                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                              >
                                <option value="">Choose a verified studio image...</option>
                                {LOCAL_BANNER_PRESETS.map((preset) => (
                                  <option key={preset.url} value={preset.url}>
                                    {preset.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] text-[#754C62]">
                                Image URL or Uploaded Asset
                              </label>
                              <input
                                type="text"
                                value={sec.bannerImageUrl ?? ''}
                                onChange={(e) =>
                                  updateSection(sec.id, (prev) => ({
                                    ...prev,
                                    bannerImageUrl: e.target.value,
                                  }))
                                }
                                placeholder="/src/assets/images/..."
                                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs text-[#57243F]"
                              />
                            </div>
                          </div>

                          {sec.bannerImageUrl && (
                            <div className="mt-3 flex items-center gap-3">
                              <img
                                src={sec.bannerImageUrl}
                                alt={`${sec.label} preview`}
                                referrerPolicy="no-referrer"
                                className="h-14 w-24 rounded-lg border border-[#E9DCE2] object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.id, (prev) => ({
                                    ...prev,
                                    bannerImageUrl: '',
                                  }))
                                }
                                className="text-[11px] font-medium text-[#9E3548] hover:underline"
                              >
                                Clear Banner Image
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {supportsFeaturedCategories && (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#57243F]">
                              Select Featured Categories ({(sec.featuredIds ?? []).length} selected)
                            </span>
                            {(sec.featuredIds?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.id, (prev) => ({ ...prev, featuredIds: [] }))
                                }
                                className="text-[var(--jc-accent)] hover:underline"
                              >
                                Clear Selection (Auto-pick top)
                              </button>
                            )}
                          </div>
                          <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 sm:grid-cols-3">
                            {activeCategoryChoices.map((cat) => {
                              const checked = (sec.featuredIds ?? []).includes(cat.id);
                              return (
                                <label
                                  key={cat.id}
                                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[#57243F] hover:bg-white"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleFeaturedId(sec.id, cat.id)}
                                    className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                                  />
                                  <span className="truncate">{cat.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {supportsFeaturedBrands && (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#57243F]">
                              Select Featured Brands ({(sec.featuredIds ?? []).length} selected)
                            </span>
                            {(sec.featuredIds?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.id, (prev) => ({ ...prev, featuredIds: [] }))
                                }
                                className="text-[var(--jc-accent)] hover:underline"
                              >
                                Clear Selection (Auto-pick top)
                              </button>
                            )}
                          </div>
                          <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 sm:grid-cols-4">
                            {activeBrandChoices.map((br) => {
                              const checked = (sec.featuredIds ?? []).includes(br.id);
                              return (
                                <label
                                  key={br.id}
                                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[#57243F] hover:bg-white"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleFeaturedId(sec.id, br.id)}
                                    className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                                  />
                                  <span className="truncate">{br.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {supportsFeaturedProducts && (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#57243F]">
                              Select Featured Products ({(sec.featuredIds ?? []).length} selected)
                            </span>
                            {(sec.featuredIds?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.id, (prev) => ({ ...prev, featuredIds: [] }))
                                }
                                className="text-[var(--jc-accent)] hover:underline"
                              >
                                Clear Selection (Use default filter)
                              </button>
                            )}
                          </div>
                          <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 sm:grid-cols-2">
                            {activeProductChoices.map((prod) => {
                              const checked = (sec.featuredIds ?? []).includes(prod.id);
                              return (
                                <label
                                  key={prod.id}
                                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[#57243F] hover:bg-white"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleFeaturedId(sec.id, prod.id)}
                                    className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                                  />
                                  <span className="truncate">
                                    {prod.brand} — {prod.name}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {supportsFeaturedCombos && (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#57243F]">
                              Select Featured Combo Sets ({(sec.featuredIds ?? []).length} selected)
                            </span>
                            {(sec.featuredIds?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.id, (prev) => ({ ...prev, featuredIds: [] }))
                                }
                                className="text-[var(--jc-accent)] hover:underline"
                              >
                                Clear Selection (Show all active combos)
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 sm:grid-cols-2">
                            {activeComboChoices.map((cb) => {
                              const checked = (sec.featuredIds ?? []).includes(cb.id);
                              return (
                                <label
                                  key={cb.id}
                                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[#57243F] hover:bg-white"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleFeaturedId(sec.id, cb.id)}
                                    className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                                  />
                                  <span className="truncate">{cb.title}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : 'Save Homepage Layout'}
            </button>
          </div>
        </div>
      </form>

      {/* Customer Reviews Moderation */}
      <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
          <div className="flex items-center gap-2">
            <MessageSquareHeart className="h-4 w-4 text-[var(--jc-accent)]" />
            <div>
              <h3 className="text-sm font-semibold text-[#57243F]">
                Customer Reviews Moderation ({reviews.length})
              </h3>
              <p className="text-[11px] text-[#754C62]">
                Feature verified shopper reviews in the Homepage Customer Reviews section or hide
                entries.
              </p>
            </div>
          </div>
        </div>

        {reviews.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#754C62]">
            No customer reviews submitted yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#F2F0F1]">
            {reviews.map((rev) => {
              const prod = products.find((p) => p.id === rev.productId);
              return (
                <div
                  key={rev.id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-0.5 text-[var(--jc-accent)]">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${
                              i < rev.rating ? 'fill-current' : 'text-[#E9DCE2]'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-semibold text-[#57243F]">{rev.authorName}</span>
                      {rev.location && <span className="text-[#754C62]">· {rev.location}</span>}
                      {rev.verifiedPurchase && (
                        <span className="font-medium text-[#2F633B]">· Verified Buyer</span>
                      )}
                      <span className="text-[11px] text-[#8A6779]">
                        · {formatShortDate(rev.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#754C62]">
                      Product: {prod ? `${prod.brand} — ${prod.name}` : rev.productId}
                    </p>
                    {rev.title && (
                      <p className="mt-1 text-xs font-semibold text-[#57243F]">{rev.title}</p>
                    )}
                    <p className="mt-1 text-xs leading-relaxed text-[#57243F]">{rev.comment}</p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void moderateReview(rev.id, { featuredOnHome: !rev.featuredOnHome })
                      }
                      className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold ${
                        rev.featuredOnHome
                          ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[var(--jc-accent)]'
                          : 'border-[#E9DCE2] bg-white text-[#754C62]'
                      }`}
                    >
                      {rev.featuredOnHome ? 'Featured on Home' : 'Feature on Home'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateReview(rev.id, { active: !rev.active })}
                      className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold ${
                        rev.active
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                      }`}
                    >
                      {rev.active ? 'Visible' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteReview(rev.id)}
                      aria-label={`Delete review by ${rev.authorName}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#9E3548] hover:bg-[#FBECEF]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

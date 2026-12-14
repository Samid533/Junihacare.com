import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Edit3,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { HERO_IMAGE_PATH } from '../data/seedCatalog';
import { BannerItem, BannerPosition, StoreSettings } from '../types/store';
import { isBannerActiveAt, isSafeNavigationHref } from '../utils/websiteHelpers';

const POSITION_OPTIONS: { value: BannerPosition; label: string; hint: string }[] = [
  { value: 'hero', label: 'Hero Banner Slot', hint: 'Top homepage editorial highlight' },
  { value: 'homepage-mid', label: 'Homepage Mid-Banner', hint: 'Mid-page promotional callout' },
  { value: 'shop-top', label: 'Shop Top Banner', hint: 'Displayed at the top of /shop' },
  { value: 'promo-strip', label: 'Top Promo Strip', hint: 'Slim announcement banner above header' },
];

const CTA_PRESETS: { label: string; value: string }[] = [
  { label: 'Shop All', value: 'shop' },
  { label: 'New Arrivals', value: 'new-arrivals' },
  { label: 'Best Sellers', value: 'best-sellers' },
  { label: 'Combo Offers', value: 'combos' },
  { label: 'Brands Directory', value: 'brands' },
  { label: 'Skin Guide', value: 'skin-guide' },
  { label: 'Contact Us', value: 'contact' },
];

const EMPTY_BANNER: Omit<BannerItem, 'id' | 'sortOrder'> = {
  title: '',
  titleBn: '',
  subtitle: '',
  subtitleBn: '',
  desktopImageUrl: HERO_IMAGE_PATH,
  mobileImageUrl: '',
  ctaText: 'Shop Now',
  ctaTextBn: 'এখনই কিনুন',
  ctaUrl: 'shop',
  position: 'homepage-mid',
  startsAt: '',
  expiresAt: '',
  active: true,
};

interface AdminBannerManagerProps {
  settingsDraft: StoreSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<StoreSettings>>;
  onSaveSettings: (override?: StoreSettings) => Promise<void>;
}

export function AdminBannerManager({
  settingsDraft,
  setSettingsDraft,
  onSaveSettings,
}: AdminBannerManagerProps) {
  const { presignMediaUpload, showToast } = useStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<Omit<BannerItem, 'id' | 'sortOrder'>>(EMPTY_BANNER);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const banners = useMemo(
    () => [...(settingsDraft.banners ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [settingsDraft.banners]
  );

  const handleImageUpload = async (
    field: 'desktopImageUrl' | 'mobileImageUrl',
    file: File | undefined
  ) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Please select a JPG, PNG, or WebP banner image.');
      return;
    }
    if (file.size > 1_800_000) {
      setFormError('Banner image must be under 1.8 MB.');
      return;
    }
    setFormError('');
    await presignMediaUpload({
      fileName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_'),
      contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      sizeBytes: file.size,
      folder: 'banners',
    });
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormState((prev) => ({ ...prev, [field]: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const resetForm = () => {
    setEditingId(null);
    setFormState(EMPTY_BANNER);
    setFormError('');
  };

  const startEdit = (banner: BannerItem) => {
    setEditingId(banner.id);
    setFormState({
      title: banner.title,
      titleBn: banner.titleBn ?? '',
      subtitle: banner.subtitle ?? '',
      subtitleBn: banner.subtitleBn ?? '',
      desktopImageUrl: banner.desktopImageUrl,
      mobileImageUrl: banner.mobileImageUrl ?? '',
      ctaText: banner.ctaText ?? '',
      ctaTextBn: banner.ctaTextBn ?? '',
      ctaUrl: banner.ctaUrl ?? 'shop',
      position: banner.position,
      startsAt: banner.startsAt ?? '',
      expiresAt: banner.expiresAt ?? '',
      active: banner.active,
    });
    setFormError('');
  };

  const commitBanners = async (nextBanners: BannerItem[]) => {
    const normalized = nextBanners.map((b, idx) => ({ ...b, sortOrder: idx + 1 }));
    const nextSettings = { ...settingsDraft, banners: normalized };
    setSettingsDraft(nextSettings);
    setIsSaving(true);
    try {
      await onSaveSettings(nextSettings);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.title.trim()) {
      setFormError('Banner title is required.');
      return;
    }
    if (!formState.desktopImageUrl.trim()) {
      setFormError('Desktop banner image URL or upload is required.');
      return;
    }
    if (formState.ctaUrl?.trim() && !isSafeNavigationHref(formState.ctaUrl)) {
      setFormError('CTA destination must be a valid store view, /path, or https:// URL.');
      return;
    }
    if (formState.startsAt && formState.expiresAt) {
      if (Date.parse(formState.startsAt) > Date.parse(formState.expiresAt)) {
        setFormError('Expiry date/time must be after start date/time.');
        return;
      }
    }
    setFormError('');

    const item: BannerItem = {
      id: editingId ?? `banner-${Date.now()}`,
      title: formState.title.trim(),
      titleBn: formState.titleBn?.trim() || undefined,
      subtitle: formState.subtitle?.trim() || undefined,
      subtitleBn: formState.subtitleBn?.trim() || undefined,
      desktopImageUrl: formState.desktopImageUrl.trim(),
      mobileImageUrl: formState.mobileImageUrl?.trim() || undefined,
      ctaText: formState.ctaText?.trim() || undefined,
      ctaTextBn: formState.ctaTextBn?.trim() || undefined,
      ctaUrl: formState.ctaUrl?.trim() || undefined,
      position: formState.position,
      startsAt: formState.startsAt?.trim() || undefined,
      expiresAt: formState.expiresAt?.trim() || undefined,
      active: formState.active,
      sortOrder: editingId
        ? banners.find((b) => b.id === editingId)?.sortOrder ?? banners.length + 1
        : banners.length + 1,
    };

    const next = editingId
      ? banners.map((b) => (b.id === editingId ? item : b))
      : [...banners, item];

    await commitBanners(next);
    showToast(editingId ? 'Banner updated & saved' : 'New banner created', 'success');
    resetForm();
  };

  const moveBanner = async (index: number, delta: -1 | 1) => {
    const swapIdx = index + delta;
    if (swapIdx < 0 || swapIdx >= banners.length) return;
    const copy = [...banners];
    const [moved] = copy.splice(index, 1);
    copy.splice(swapIdx, 0, moved);
    await commitBanners(copy);
  };

  const toggleBannerActive = async (bannerId: string) => {
    const next = banners.map((b) => (b.id === bannerId ? { ...b, active: !b.active } : b));
    await commitBanners(next);
  };

  const removeBanner = async (bannerId: string) => {
    const next = banners.filter((b) => b.id !== bannerId);
    if (editingId === bannerId) resetForm();
    await commitBanners(next);
    showToast('Banner deleted');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Banner List */}
      <div className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2F0F1] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#57243F]">
              Storefront Banners &amp; Schedules ({banners.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#754C62]">
              Manage desktop/mobile images, bilingual copy, CTA destinations, display positions, and active windows.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E9DCE2] px-3 text-xs font-semibold text-[#57243F]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create New</span>
            </button>
          )}
        </div>

        {banners.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E9DCE2] bg-[#FFF9F5] p-6 text-center text-xs text-[#754C62]">
            No custom banners configured yet. Use the form on the right to add your first promotional banner.
          </div>
        ) : (
          <div className="space-y-3">
            {banners.map((banner, idx) => {
              const liveNow = isBannerActiveAt(banner);
              return (
                <div
                  key={banner.id}
                  className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                    editingId === banner.id
                      ? 'border-[var(--jc-accent)] bg-[#F8DDE9]/25'
                      : 'border-[#E9DCE2] bg-[#FFF9F5]/60'
                  }`}
                >
                  <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-[#E9DCE2] bg-white">
                    <img
                      src={banner.desktopImageUrl}
                      alt={banner.title}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-[#EDE9D0] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#57243F]">
                        {POSITION_OPTIONS.find((p) => p.value === banner.position)?.label ??
                          banner.position}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          liveNow
                            ? 'bg-[#EAF5EE] text-[#24633A]'
                            : 'bg-[#F2F0F1] text-[#754C62]'
                        }`}
                      >
                        {liveNow ? 'Active Live' : banner.active ? 'Scheduled / Expired' : 'Paused'}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs font-semibold text-[#57243F]">
                      {banner.title}
                    </p>
                    {banner.titleBn && (
                      <p className="truncate text-[11px] text-[#754C62]">{banner.titleBn}</p>
                    )}
                    {(banner.startsAt || banner.expiresAt) && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-[#8E6F80]">
                        <Calendar className="h-3 w-3" />
                        <span>
                          {banner.startsAt ? banner.startsAt.slice(0, 16).replace('T', ' ') : 'Now'} →{' '}
                          {banner.expiresAt ? banner.expiresAt.slice(0, 16).replace('T', ' ') : 'No end'}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0 || isSaving}
                      onClick={() => void moveBanner(idx, -1)}
                      aria-label="Move banner up"
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === banners.length - 1 || isSaving}
                      onClick={() => void moveBanner(idx, 1)}
                      aria-label="Move banner down"
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void toggleBannerActive(banner.id)}
                      className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-semibold ${
                        banner.active
                          ? 'bg-[#EAF5EE] text-[#24633A]'
                          : 'bg-[#F2F0F1] text-[#754C62]'
                      }`}
                    >
                      {banner.active ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(banner)}
                      aria-label="Edit banner"
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void removeBanner(banner.id)}
                      aria-label="Delete banner"
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] bg-white text-[#9E3548] hover:bg-[#FEF2F2]"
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

      {/* Create / Edit Banner Form */}
      <form
        onSubmit={(e) => void handleSubmitForm(e)}
        className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-5"
      >
        <div className="flex items-center justify-between border-b border-[#F2F0F1] pb-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
            <ImagePlus className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>{editingId ? 'Edit Banner' : 'Add New Banner'}</span>
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-[#754C62] hover:underline"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {formError && (
          <div className="rounded-lg border border-[#DC2626] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
            {formError}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-[#754C62]">
            Display Position
          </label>
          <select
            value={formState.position}
            onChange={(e) =>
              setFormState((f) => ({ ...f, position: e.target.value as BannerPosition }))
            }
            className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
          >
            {POSITION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.hint}
              </option>
            ))}
          </select>
        </div>

        {/* Desktop & Mobile Image Uploads */}
        <div className="space-y-2 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5]/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#57243F]">Desktop Image *</label>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
              <Upload className="h-3 w-3" />
              <span>Upload</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleImageUpload('desktopImageUrl', e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          </div>
          <input
            type="text"
            required
            value={formState.desktopImageUrl}
            onChange={(e) => setFormState((f) => ({ ...f, desktopImageUrl: e.target.value }))}
            placeholder="/src/assets/... or https://..."
            className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs"
          />

          <div className="flex items-center justify-between gap-2 pt-1">
            <label className="text-xs font-semibold text-[#57243F]">Mobile Image (Optional)</label>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
              <Upload className="h-3 w-3" />
              <span>Upload</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleImageUpload('mobileImageUrl', e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          </div>
          <input
            type="text"
            value={formState.mobileImageUrl ?? ''}
            onChange={(e) => setFormState((f) => ({ ...f, mobileImageUrl: e.target.value }))}
            placeholder="Optional mobile crop URL"
            className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">Title (English) *</label>
            <input
              type="text"
              required
              value={formState.title}
              onChange={(e) => setFormState((f) => ({ ...f, title: e.target.value }))}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">Title (বাংলা)</label>
            <input
              type="text"
              value={formState.titleBn ?? ''}
              onChange={(e) => setFormState((f) => ({ ...f, titleBn: e.target.value }))}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Subtitle (English)
            </label>
            <input
              type="text"
              value={formState.subtitle ?? ''}
              onChange={(e) => setFormState((f) => ({ ...f, subtitle: e.target.value }))}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Subtitle (বাংলা)
            </label>
            <input
              type="text"
              value={formState.subtitleBn ?? ''}
              onChange={(e) => setFormState((f) => ({ ...f, subtitleBn: e.target.value }))}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              CTA Text (English)
            </label>
            <input
              type="text"
              value={formState.ctaText ?? ''}
              onChange={(e) => setFormState((f) => ({ ...f, ctaText: e.target.value }))}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              CTA Text (বাংলা)
            </label>
            <input
              type="text"
              value={formState.ctaTextBn ?? ''}
              onChange={(e) => setFormState((f) => ({ ...f, ctaTextBn: e.target.value }))}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#754C62]">CTA Link / Destination</label>
          <div className="flex flex-wrap gap-1.5">
            {CTA_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setFormState((f) => ({ ...f, ctaUrl: preset.value }))}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  formState.ctaUrl === preset.value
                    ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
                    : 'border-[#E9DCE2] bg-white text-[#754C62]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={formState.ctaUrl ?? ''}
            onChange={(e) => setFormState((f) => ({ ...f, ctaUrl: e.target.value }))}
            placeholder="shop, /brands/cosrx, or https://..."
            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Starts At (Optional)
            </label>
            <input
              type="datetime-local"
              value={formState.startsAt ? formState.startsAt.slice(0, 16) : ''}
              onChange={(e) =>
                setFormState((f) => ({
                  ...f,
                  startsAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                }))
              }
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#754C62]">
              Expires At (Optional)
            </label>
            <input
              type="datetime-local"
              value={formState.expiresAt ? formState.expiresAt.slice(0, 16) : ''}
              onChange={(e) =>
                setFormState((f) => ({
                  ...f,
                  expiresAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                }))
              }
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#57243F]">
          <input
            type="checkbox"
            checked={formState.active}
            onChange={(e) => setFormState((f) => ({ ...f, active: e.target.checked }))}
            className="h-4 w-4 accent-[var(--jc-accent)]"
          />
          <span>Banner Active</span>
        </label>

        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{editingId ? 'Save Banner Changes' : 'Add Banner'}</span>
        </button>
      </form>
    </div>
  );
}

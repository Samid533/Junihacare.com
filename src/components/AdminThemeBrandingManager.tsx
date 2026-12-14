import {
  Check,
  Eye,
  EyeOff,
  ImagePlus,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { StoreSettings, ThemeColorsConfig, TypographyPreset } from '../types/store';
import {
  DEFAULT_THEME_COLORS,
  isSafeNavigationHref,
  isValidHexColor,
  normalizeThemeSettings,
} from '../utils/websiteHelpers';

const COLOR_FIELDS: {
  key: keyof ThemeColorsConfig;
  label: string;
  hint: string;
}[] = [
  { key: 'primaryColor', label: 'Primary Colour', hint: 'Main brand ink & primary dark badges' },
  { key: 'secondaryColor', label: 'Secondary Colour', hint: 'Soft editorial bands & subtle surface tint' },
  { key: 'backgroundColor', label: 'Background Colour', hint: 'Main storefront page canvas' },
  { key: 'headerColor', label: 'Header Colour', hint: 'Sticky navigation header surface' },
  { key: 'footerColor', label: 'Footer Colour', hint: 'Storefront footer background' },
  { key: 'buttonColor', label: 'Button Colour', hint: 'Primary action & Add to Bag buttons' },
  { key: 'buttonTextColor', label: 'Button Text Colour', hint: 'Text inside primary action buttons' },
  { key: 'headingColor', label: 'Heading Colour', hint: 'Display & section titles' },
  { key: 'paragraphColor', label: 'Paragraph Colour', hint: 'Body copy & descriptive captions' },
  { key: 'cardColor', label: 'Product Card Colour', hint: 'Surface behind product cards & panels' },
  { key: 'priceColor', label: 'Price Colour', hint: 'Regular & selling price figures' },
  { key: 'discountColor', label: 'Discount Colour', hint: 'Sale savings badges & highlight accents' },
  { key: 'linkColor', label: 'Link Colour', hint: 'Inline links & text navigation cues' },
  { key: 'linkHoverColor', label: 'Link Hover Colour', hint: 'Hover state for links & CTAs' },
  { key: 'accentColor', label: 'Accent Colour', hint: 'Focus rings, kickers & active tabs' },
];

function getRelativeLuminance(hex: string): number {
  if (!isValidHexColor(hex)) return 0.5;
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLin(parseInt(hex.slice(1, 3), 16));
  const g = toLin(parseInt(hex.slice(3, 5), 16));
  const b = toLin(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

interface AdminThemeBrandingManagerProps {
  settingsDraft: StoreSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<StoreSettings>>;
  onSaveSettings: (override?: StoreSettings) => Promise<void>;
}

export function AdminThemeBrandingManager({
  settingsDraft,
  setSettingsDraft,
  onSaveSettings,
}: AdminThemeBrandingManagerProps) {
  const {
    themePreviewColors,
    setThemePreviewColors,
    presignMediaUpload,
    showToast,
  } = useStore();

  const [activeTab, setActiveTab] = useState<'theme' | 'branding'>('theme');
  const normalizedTheme = useMemo(() => normalizeThemeSettings(settingsDraft), [settingsDraft]);
  const [draftColors, setDraftColors] = useState<ThemeColorsConfig>(normalizedTheme.draft);
  const [hexInputs, setHexInputs] = useState<Record<keyof ThemeColorsConfig, string>>(
    normalizedTheme.draft
  );
  const [hexErrors, setHexErrors] = useState<Record<string, string>>({});
  const [brandingError, setBrandingError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const norm = normalizeThemeSettings(settingsDraft);
    setDraftColors(norm.draft);
    setHexInputs(norm.draft);
  }, [settingsDraft]);

  useEffect(() => {
    return () => {
      setThemePreviewColors(null);
    };
  }, [setThemePreviewColors]);

  const isLivePreviewOn = Boolean(themePreviewColors);

  const updateColorToken = (key: keyof ThemeColorsConfig, rawVal: string, fromPicker = false) => {
    setHexInputs((prev) => ({ ...prev, [key]: rawVal }));
    const cleaned = rawVal.trim().toUpperCase();
    if (isValidHexColor(cleaned)) {
      setHexErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      const nextColors = { ...draftColors, [key]: cleaned };
      setDraftColors(nextColors);
      setSettingsDraft((s) => ({
        ...s,
        themeSettings: {
          ...normalizeThemeSettings(s),
          draft: nextColors,
        },
      }));
      if (isLivePreviewOn || fromPicker) {
        if (isLivePreviewOn) setThemePreviewColors(nextColors);
      }
    } else {
      setHexErrors((prev) => ({
        ...prev,
        [key]: 'Enter valid #RRGGBB HEX',
      }));
    }
  };

  const hasInvalidHex = Object.keys(hexErrors).length > 0;
  const btnContrast = getContrastRatio(draftColors.buttonColor, draftColors.buttonTextColor);
  const bodyContrast = getContrastRatio(draftColors.backgroundColor, draftColors.headingColor);

  const handleToggleLivePreview = () => {
    if (isLivePreviewOn) {
      setThemePreviewColors(null);
    } else {
      setThemePreviewColors(draftColors);
      showToast('Live draft preview enabled across storefront & header.', 'neutral');
    }
  };

  const handleSaveDraft = async () => {
    if (hasInvalidHex) {
      showToast('Fix invalid HEX colour values before saving.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const currentTheme = normalizeThemeSettings(settingsDraft);
      const nextSettings: StoreSettings = {
        ...settingsDraft,
        themeSettings: {
          draft: draftColors,
          published: currentTheme.published,
          updatedAt: new Date().toISOString(),
        },
      };
      setSettingsDraft(nextSettings);
      await onSaveSettings(nextSettings);
      showToast('Theme draft saved (storefront visitors still see published theme).', 'success');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublishTheme = async () => {
    if (hasInvalidHex) {
      showToast('Fix invalid HEX colour values before publishing.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const nextSettings: StoreSettings = {
        ...settingsDraft,
        themeSettings: {
          draft: draftColors,
          published: draftColors,
          updatedAt: new Date().toISOString(),
        },
      };
      setSettingsDraft(nextSettings);
      setThemePreviewColors(null);
      await onSaveSettings(nextSettings);
      showToast('Custom theme published to live storefront!', 'success');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreDefault = () => {
    const defaults = { ...DEFAULT_THEME_COLORS };
    setDraftColors(defaults);
    setHexInputs(defaults);
    setHexErrors({});
    setSettingsDraft((s) => ({
      ...s,
      accentPreset: 'rosewood',
      typographyPreset: 'editorial',
      themeSettings: {
        ...normalizeThemeSettings(s),
        draft: defaults,
      },
    }));
    if (isLivePreviewOn) {
      setThemePreviewColors(defaults);
    }
    showToast('Default theme loaded into draft. Click Publish Theme to apply live.', 'neutral');
  };

  const handleBrandImageUpload = async (
    field: 'logoUrl' | 'footerLogoUrl' | 'faviconUrl',
    file: File | undefined
  ) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setBrandingError('Please upload a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > 1_800_000) {
      setBrandingError('Branding asset must be under 1.8 MB.');
      return;
    }
    setBrandingError('');
    await presignMediaUpload({
      fileName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_'),
      contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      sizeBytes: file.size,
      folder: 'branding',
    });
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const resultUrl = reader.result;
        setSettingsDraft((s) => ({ ...s, [field]: resultUrl }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    const socialUrls = [
      { name: 'Instagram', url: settingsDraft.socialLinks.instagram },
      { name: 'Facebook', url: settingsDraft.socialLinks.facebook },
      { name: 'TikTok', url: settingsDraft.socialLinks.tiktok },
      { name: 'WhatsApp', url: settingsDraft.socialLinks.whatsapp },
      { name: 'YouTube', url: settingsDraft.socialLinks.youtube },
    ];
    for (const s of socialUrls) {
      if (s.url?.trim() && !isSafeNavigationHref(s.url)) {
        setBrandingError(`${s.name} link must be a valid https:// URL.`);
        return;
      }
    }
    setBrandingError('');
    setIsSaving(true);
    try {
      await onSaveSettings(settingsDraft);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DCE2] bg-white p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('theme')}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
              activeTab === 'theme'
                ? 'bg-[#57243F] text-white'
                : 'bg-[#FFF9F5] text-[#57243F] hover:bg-[#F8DDE9]'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Theme Colours &amp; Typography</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('branding')}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
              activeTab === 'branding'
                ? 'bg-[#57243F] text-white'
                : 'bg-[#FFF9F5] text-[#57243F] hover:bg-[#F8DDE9]'
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Logos, Favicon, Tagline &amp; Social</span>
          </button>
        </div>

        {activeTab === 'theme' && (
          <button
            type="button"
            onClick={handleToggleLivePreview}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              isLivePreviewOn
                ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
                : 'border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
            }`}
          >
            {isLivePreviewOn ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Stop Site-Wide Preview</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>Live Preview on App</span>
              </>
            )}
          </button>
        )}
      </div>

      {activeTab === 'theme' ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: 15 Colour Pickers + HEX Inputs */}
          <div className="space-y-5 rounded-2xl border border-[#E9DCE2] bg-white p-5 xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2F0F1] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#57243F]">
                  Controlled Theme Customizer (CSS Variables)
                </h2>
                <p className="mt-0.5 text-xs text-[#754C62]">
                  Pick colours or enter 6-digit HEX codes. Save Draft to test, or Publish to push live.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRestoreDefault}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restore Default</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {COLOR_FIELDS.map(({ key, label, hint }) => {
                const hexVal = hexInputs[key] ?? draftColors[key];
                const err = hexErrors[key];
                return (
                  <div
                    key={key}
                    className={`rounded-xl border p-3 ${
                      err ? 'border-[#DC2626] bg-[#FEF2F2]' : 'border-[#E9DCE2] bg-[#FFF9F5]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#57243F]">{label}</label>
                      <span className="font-mono text-[10px] text-[#8E6F80]">
                        {draftColors[key]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#754C62]">{hint}</p>

                    <div className="mt-2.5 flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={`${label} colour picker`}
                        value={draftColors[key]}
                        onChange={(e) => updateColorToken(key, e.target.value, true)}
                        className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-[#E9DCE2] bg-white p-0.5"
                      />
                      <input
                        type="text"
                        aria-label={`${label} HEX code`}
                        maxLength={7}
                        value={hexVal}
                        onChange={(e) => updateColorToken(key, e.target.value)}
                        placeholder="#CC0079"
                        className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 font-mono text-xs uppercase text-[#57243F]"
                      />
                    </div>
                    {err && <p className="mt-1 text-[11px] font-medium text-[#B91C1C]">{err}</p>}
                  </div>
                );
              })}
            </div>

            {/* Typography Selector */}
            <div className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5]/60 p-3.5">
              <label className="mb-1.5 block text-xs font-semibold text-[#57243F]">
                Typography Pairing
              </label>
              <select
                value={settingsDraft.typographyPreset}
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    typographyPreset: e.target.value as TypographyPreset,
                  }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
              >
                <option value="editorial">Playfair Display + Poppins (Editorial Default)</option>
                <option value="modern">Poppins Sans (Modern Clean)</option>
              </select>
            </div>

            {(btnContrast < 3.5 || bodyContrast < 4.5) && (
              <div className="rounded-xl border border-[#F59E0B] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                Accessibility Tip: Ensure strong contrast between{' '}
                {btnContrast < 3.5 ? 'Button & Button Text colours' : 'Background & Heading colours'}{' '}
                for crisp readability.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-[#F2F0F1] pt-4">
              <button
                type="button"
                disabled={isSaving || hasInvalidHex}
                onClick={() => void handleSaveDraft()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#57243F] bg-white px-4 text-xs font-semibold text-[#57243F] hover:bg-[#F8DDE9]/50 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Draft</span>
              </button>

              <button
                type="button"
                disabled={isSaving || hasInvalidHex}
                onClick={() => void handlePublishTheme()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Publish Theme</span>
              </button>
            </div>
          </div>

          {/* Right: Live Mini-Storefront Preview */}
          <div className="space-y-4 xl:col-span-5">
            <div className="sticky top-24 rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <div className="flex items-center justify-between gap-2 pb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                  <span>Live Theme Preview</span>
                </span>
                <span className="text-[11px] text-[#754C62]">
                  {isLivePreviewOn ? 'Active across page' : 'Preview card'}
                </span>
              </div>

              <div
                className="overflow-hidden rounded-xl border border-[#E9DCE2] shadow-xs"
                style={{ backgroundColor: draftColors.backgroundColor }}
              >
                {/* Simulated Header */}
                <div
                  className="flex items-center justify-between border-b border-black/10 px-4 py-3"
                  style={{ backgroundColor: draftColors.headerColor }}
                >
                  <span
                    className="text-sm font-bold"
                    style={{ color: draftColors.headingColor }}
                  >
                    {settingsDraft.storeName || 'Juniha Care'}
                  </span>
                  <div className="flex items-center gap-3 text-[11px] font-medium">
                    <span style={{ color: draftColors.linkColor }}>Shop All</span>
                    <span style={{ color: draftColors.linkHoverColor }}>Brands</span>
                  </div>
                </div>

                {/* Simulated Hero + Product Card */}
                <div className="space-y-4 p-4">
                  <div
                    className="rounded-xl p-3.5"
                    style={{ backgroundColor: draftColors.secondaryColor }}
                  >
                    <p
                      className="text-[10px] font-semibold uppercase tracking-wide"
                      style={{ color: draftColors.accentColor }}
                    >
                      Curated K-Beauty
                    </p>
                    <h3
                      className="font-editorial mt-1 text-lg font-semibold leading-snug"
                      style={{ color: draftColors.headingColor }}
                    >
                      {settingsDraft.heroHeadline}
                    </h3>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: draftColors.paragraphColor }}
                    >
                      {settingsDraft.tagline || 'Authentic Global Beauty, Trusted Every Day'}
                    </p>
                  </div>

                  {/* Simulated Product Card */}
                  <div
                    className="rounded-xl border border-black/10 p-3.5"
                    style={{ backgroundColor: draftColors.cardColor }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p
                          className="text-[10px] font-semibold uppercase"
                          style={{ color: draftColors.primaryColor }}
                        >
                          COSRX
                        </p>
                        <p
                          className="text-xs font-semibold"
                          style={{ color: draftColors.headingColor }}
                        >
                          Advanced Snail 96 Mucin Essence
                        </p>
                      </div>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: draftColors.discountColor }}
                      >
                        -14%
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5 tabular-nums">
                        <span
                          className="text-sm font-bold"
                          style={{ color: draftColors.priceColor }}
                        >
                          ৳1,850
                        </span>
                        <span
                          className="text-[11px] line-through opacity-60"
                          style={{ color: draftColors.paragraphColor }}
                        >
                          ৳2,150
                        </span>
                      </div>
                      <span
                        className="rounded-lg px-3 py-1.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: draftColors.buttonColor,
                          color: draftColors.buttonTextColor,
                        }}
                      >
                        Add to Bag
                      </span>
                    </div>
                  </div>
                </div>

                {/* Simulated Footer */}
                <div
                  className="border-t border-black/10 px-4 py-2.5 text-[11px]"
                  style={{
                    backgroundColor: draftColors.footerColor,
                    color: draftColors.paragraphColor,
                  }}
                >
                  <span>© {settingsDraft.storeName} · </span>
                  <span style={{ color: draftColors.linkColor }}>Customer Care</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* BRANDING TAB */
        <form
          onSubmit={(e) => void handleSaveBranding(e)}
          className="space-y-6 rounded-2xl border border-[#E9DCE2] bg-white p-6"
        >
          <div>
            <h2 className="text-sm font-semibold text-[#57243F]">
              Store Branding, Logos, Favicon &amp; Contact Presence
            </h2>
            <p className="mt-1 text-xs text-[#754C62]">
              Upload your main header logo, footer logo, and browser favicon alongside bilingual
              taglines, announcement bar, and social links.
            </p>
          </div>

          {brandingError && (
            <div className="rounded-xl border border-[#DC2626] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#B91C1C]">
              {brandingError}
            </div>
          )}

          {/* Logos & Favicon Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(
              [
                {
                  field: 'logoUrl',
                  title: 'Main Header Logo',
                  hint: 'PNG/WebP with transparent background recommended',
                },
                {
                  field: 'footerLogoUrl',
                  title: 'Footer Logo',
                  hint: 'Optional footer mark (falls back to main logo)',
                },
                {
                  field: 'faviconUrl',
                  title: 'Browser Favicon',
                  hint: 'Square PNG/WebP icon shown in browser tabs',
                },
              ] as const
            ).map(({ field, title, hint }) => {
              const currentUrl = settingsDraft[field] ?? '';
              return (
                <div
                  key={field}
                  className="flex flex-col justify-between space-y-3 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5]/60 p-4"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#57243F]">{title}</p>
                    <p className="mt-0.5 text-[11px] text-[#754C62]">{hint}</p>
                  </div>

                  <div className="flex h-20 items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#E9A3BD] bg-white p-2">
                    {currentUrl ? (
                      <img
                        src={currentUrl}
                        alt={title}
                        className="max-h-16 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-[#8E6F80]">No image uploaded</span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <label className="inline-flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleBrandImageUpload(field, e.target.files?.[0])}
                          className="sr-only"
                        />
                      </label>
                      {currentUrl && (
                        <button
                          type="button"
                          onClick={() => setSettingsDraft((s) => ({ ...s, [field]: '' }))}
                          aria-label={`Remove ${title}`}
                          className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#9E3548] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={currentUrl}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, [field]: e.target.value }))
                      }
                      placeholder="Or paste https:// image URL"
                      className="min-h-[34px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-[11px] text-[#57243F]"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Identity, Tagline & Announcement */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">Store Name</label>
              <input
                type="text"
                required
                value={settingsDraft.storeName}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, storeName: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Logo Monogram (Fallback)
              </label>
              <input
                type="text"
                maxLength={4}
                required
                value={settingsDraft.logoMark}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, logoMark: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs uppercase"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Tagline (English)
              </label>
              <input
                type="text"
                value={settingsDraft.tagline ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, tagline: e.target.value }))
                }
                placeholder="Authentic Global Beauty, Trusted Every Day"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Tagline (বাংলা Optional)
              </label>
              <input
                type="text"
                value={settingsDraft.taglineBn ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, taglineBn: e.target.value }))
                }
                placeholder="খাঁটি গ্লোবাল স্কিনকেয়ার ও কসমেটিকস"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Announcement Bar (English)
              </label>
              <input
                type="text"
                value={settingsDraft.announcementText}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, announcementText: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                Announcement Bar (বাংলা Optional)
              </label>
              <input
                type="text"
                value={settingsDraft.announcementTextBn ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, announcementTextBn: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>
          </div>

          {/* Contact & Social Media Links */}
          <div className="space-y-3 border-t border-[#F2F0F1] pt-4">
            <h3 className="text-xs font-semibold text-[#57243F]">
              Contact Details &amp; Social Channels
            </h3>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Support Phone"
                value={settingsDraft.supportPhone}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, supportPhone: e.target.value }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
              <input
                type="email"
                placeholder="Support Email"
                value={settingsDraft.supportEmail}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, supportEmail: e.target.value }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
              <input
                type="text"
                placeholder="Showroom / Studio Address"
                value={settingsDraft.showroomAddress}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, showroomAddress: e.target.value }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <input
                type="url"
                placeholder="Instagram URL (https://...)"
                value={settingsDraft.socialLinks.instagram ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    socialLinks: { ...s.socialLinks, instagram: e.target.value },
                  }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
              <input
                type="url"
                placeholder="Facebook URL (https://...)"
                value={settingsDraft.socialLinks.facebook ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    socialLinks: { ...s.socialLinks, facebook: e.target.value },
                  }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
              <input
                type="url"
                placeholder="TikTok URL (https://...)"
                value={settingsDraft.socialLinks.tiktok ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    socialLinks: { ...s.socialLinks, tiktok: e.target.value },
                  }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
              <input
                type="url"
                placeholder="WhatsApp URL (https://wa.me/...)"
                value={settingsDraft.socialLinks.whatsapp ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    socialLinks: { ...s.socialLinks, whatsapp: e.target.value },
                  }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
              <input
                type="url"
                placeholder="YouTube URL (https://youtube.com/...)"
                value={settingsDraft.socialLinks.youtube ?? ''}
                onChange={(e) =>
                  setSettingsDraft((s) => ({
                    ...s,
                    socialLinks: { ...s.socialLinks, youtube: e.target.value },
                  }))
                }
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 border-t border-[#F2F0F1] pt-4 text-xs font-medium text-[#57243F]">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={settingsDraft.showAnnouncement}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, showAnnouncement: e.target.checked }))
                }
                className="h-4 w-4 accent-[var(--jc-accent)]"
              />
              <span>Show Top Announcement Strip</span>
            </label>

            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={settingsDraft.wishlistEnabled}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, wishlistEnabled: e.target.checked }))
                }
                className="h-4 w-4 accent-[var(--jc-accent)]"
              />
              <span>Enable Customer Wishlist</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
          >
            Save Branding &amp; Contact Settings
          </button>
        </form>
      )}
    </div>
  );
}

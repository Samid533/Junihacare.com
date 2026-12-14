import { Bell, FileText, Globe } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import {
  LanguageSettings,
  NotificationSettings,
  StaticPageContent,
  StaticPageKey,
  StoreSettings,
} from '../types/store';
import { RichTextToolbarEditor } from './RichTextToolbarEditor';

const STATIC_PAGE_META: { key: StaticPageKey; label: string; route: string }[] = [
  { key: 'about', label: 'About Us', route: '/about' },
  { key: 'contact', label: 'Contact Us', route: '/contact' },
  { key: 'faq', label: 'Frequently Asked Questions', route: '/faq' },
  { key: 'shipping', label: 'Shipping Policy', route: '/shipping' },
  { key: 'returns', label: 'Return & Refund Policy', route: '/returns' },
  { key: 'privacy', label: 'Privacy Policy', route: '/privacy' },
  { key: 'terms', label: 'Terms & Conditions', route: '/terms' },
];

const CUSTOM_TRANSLATION_KEYS: { key: string; label: string; defaultEn: string }[] = [
  { key: 'announcement', label: 'Top Announcement Fallback', defaultEn: '100% Authentic Beauty' },
  { key: 'tagline', label: 'Storefront Tagline', defaultEn: 'Authentic Global Beauty, Trusted Every Day' },
  { key: 'shopAll', label: 'Primary CTA Label', defaultEn: 'Shop All' },
  { key: 'trackOrder', label: 'Track Order Label', defaultEn: 'Track Order' },
  { key: 'customerCare', label: 'Customer Care Heading', defaultEn: 'Customer Care' },
];

interface AdminWebsiteCmsManagerProps {
  mode: 'pages' | 'language' | 'notifications';
}

function createEmptyPageDraft(): StaticPageContent {
  return {
    title: '',
    titleBn: '',
    subtitle: '',
    subtitleBn: '',
    body: '',
    bodyBn: '',
    seoTitle: '',
    seoTitleBn: '',
    seoDescription: '',
    seoDescriptionBn: '',
  };
}

export function AdminWebsiteCmsManager({ mode }: AdminWebsiteCmsManagerProps) {
  const { settings, updateSettings } = useStore();
  const [selectedPageKey, setSelectedPageKey] = useState<StaticPageKey>('about');
  const [pageDraft, setPageDraft] = useState<StaticPageContent>(createEmptyPageDraft);
  const [langDraft, setLangDraft] = useState<LanguageSettings>(() => ({
    defaultLocale: settings.languageSettings?.defaultLocale ?? 'en',
    banglaEnabled: settings.languageSettings?.banglaEnabled !== false,
    customTranslations: {
      en: { ...(settings.languageSettings?.customTranslations?.en ?? {}) },
      bn: { ...(settings.languageSettings?.customTranslations?.bn ?? {}) },
    },
  }));
  const [notifDraft, setNotifDraft] = useState<NotificationSettings>(() => ({
    orderConfirmationEmail: settings.notificationSettings?.orderConfirmationEmail ?? true,
    lowStockAlerts: settings.notificationSettings?.lowStockAlerts ?? true,
    reviewModerationAlerts: settings.notificationSettings?.reviewModerationAlerts ?? false,
    alertEmail: settings.notificationSettings?.alertEmail ?? settings.supportEmail,
    alertPhone: settings.notificationSettings?.alertPhone ?? settings.supportPhone,
  }));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const existing = settings.staticPages?.[selectedPageKey];
    setPageDraft({
      title: existing?.title ?? '',
      titleBn: existing?.titleBn ?? '',
      subtitle: existing?.subtitle ?? '',
      subtitleBn: existing?.subtitleBn ?? '',
      body: existing?.body ?? '',
      bodyBn: existing?.bodyBn ?? '',
      seoTitle: existing?.seoTitle ?? '',
      seoTitleBn: existing?.seoTitleBn ?? '',
      seoDescription: existing?.seoDescription ?? '',
      seoDescriptionBn: existing?.seoDescriptionBn ?? '',
    });
  }, [selectedPageKey, settings.staticPages]);

  useEffect(() => {
    setLangDraft({
      defaultLocale: settings.languageSettings?.defaultLocale ?? 'en',
      banglaEnabled: settings.languageSettings?.banglaEnabled !== false,
      customTranslations: {
        en: { ...(settings.languageSettings?.customTranslations?.en ?? {}) },
        bn: { ...(settings.languageSettings?.customTranslations?.bn ?? {}) },
      },
    });
    setNotifDraft({
      orderConfirmationEmail: settings.notificationSettings?.orderConfirmationEmail ?? true,
      lowStockAlerts: settings.notificationSettings?.lowStockAlerts ?? true,
      reviewModerationAlerts: settings.notificationSettings?.reviewModerationAlerts ?? false,
      alertEmail: settings.notificationSettings?.alertEmail ?? settings.supportEmail,
      alertPhone: settings.notificationSettings?.alertPhone ?? settings.supportPhone,
    });
  }, [settings]);

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const nextPages = { ...(settings.staticPages ?? {}) };
      const hasAnyContent = Boolean(
        pageDraft.title.trim() ||
          pageDraft.titleBn?.trim() ||
          pageDraft.subtitle?.trim() ||
          pageDraft.subtitleBn?.trim() ||
          pageDraft.body.trim() ||
          pageDraft.bodyBn?.trim() ||
          pageDraft.seoTitle?.trim() ||
          pageDraft.seoTitleBn?.trim() ||
          pageDraft.seoDescription?.trim() ||
          pageDraft.seoDescriptionBn?.trim()
      );
      if (!hasAnyContent) {
        delete nextPages[selectedPageKey];
      } else {
        nextPages[selectedPageKey] = {
          title:
            pageDraft.title.trim() ||
            STATIC_PAGE_META.find((p) => p.key === selectedPageKey)?.label ||
            '',
          titleBn: pageDraft.titleBn?.trim() || undefined,
          subtitle: pageDraft.subtitle?.trim() || undefined,
          subtitleBn: pageDraft.subtitleBn?.trim() || undefined,
          body: pageDraft.body.trim(),
          bodyBn: pageDraft.bodyBn?.trim() || undefined,
          seoTitle: pageDraft.seoTitle?.trim() || undefined,
          seoTitleBn: pageDraft.seoTitleBn?.trim() || undefined,
          seoDescription: pageDraft.seoDescription?.trim() || undefined,
          seoDescriptionBn: pageDraft.seoDescriptionBn?.trim() || undefined,
          updatedAt: new Date().toISOString(),
        };
      }
      const nextSettings: StoreSettings = {
        ...settings,
        staticPages: nextPages,
      };
      await updateSettings(nextSettings);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveLanguage = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const normalizedLangDraft: LanguageSettings = {
        ...langDraft,
        banglaEnabled: Boolean(langDraft.banglaEnabled),
        defaultLocale: langDraft.banglaEnabled ? langDraft.defaultLocale : 'en',
      };
      await updateSettings({
        ...settings,
        languageSettings: normalizedLangDraft,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateSettings({
        ...settings,
        notificationSettings: notifDraft,
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (mode === 'pages') {
    const activeMeta = STATIC_PAGE_META.find((m) => m.key === selectedPageKey);
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-4 lg:col-span-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
            <FileText className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>Storefront CMS Pages (7 Pages)</span>
          </h2>
          <p className="mt-1 text-xs text-[#754C62]">
            Customize English &amp; Bangla headings, rich-text copy, and SEO metadata for your
            public information and policy pages.
          </p>
          <ul className="mt-4 space-y-1.5">
            {STATIC_PAGE_META.map((item) => {
              const saved = settings.staticPages?.[item.key];
              const hasOverride = Boolean(
                saved?.body?.trim() ||
                  saved?.bodyBn?.trim() ||
                  saved?.title?.trim() ||
                  saved?.seoTitle?.trim()
              );
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => setSelectedPageKey(item.key)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      selectedPageKey === item.key
                        ? 'bg-[#57243F] text-white'
                        : 'border border-[#E9DCE2] bg-[#FFF9F5] text-[#57243F] hover:border-[var(--jc-accent)]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`text-[10px] ${
                        selectedPageKey === item.key ? 'text-white/80' : 'text-[#754C62]'
                      }`}
                    >
                      {hasOverride ? 'Custom' : item.route}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <form
          onSubmit={handleSavePage}
          className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5 text-xs lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2F0F1] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#57243F]">
                Editing: {activeMeta?.label} ({activeMeta?.route})
              </h3>
              <p className="text-[11px] text-[#754C62]">
                Leave fields blank to use the built-in storefront copy. Missing Bangla text falls
                back automatically to English.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPageDraft(createEmptyPageDraft())}
              className="rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-1.5 text-[11px] font-semibold text-[#754C62] hover:border-[var(--jc-accent)] hover:text-[#57243F]"
            >
              Reset to Built-In Copy
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-[#754C62]">
                Page Heading (English)
              </label>
              <input
                type="text"
                value={pageDraft.title}
                onChange={(e) => setPageDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder={activeMeta?.label}
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#754C62]">
                Page Heading (বাংলা)
              </label>
              <input
                type="text"
                value={pageDraft.titleBn ?? ''}
                onChange={(e) => setPageDraft((p) => ({ ...p, titleBn: e.target.value }))}
                placeholder="বাংলা শিরোনাম (optional)"
                className="font-bangla min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">
                Kicker / Subtitle (English)
              </label>
              <input
                type="text"
                value={pageDraft.subtitle ?? ''}
                onChange={(e) => setPageDraft((p) => ({ ...p, subtitle: e.target.value }))}
                placeholder="Optional editorial kicker"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#754C62]">
                Kicker / Subtitle (বাংলা)
              </label>
              <input
                type="text"
                value={pageDraft.subtitleBn ?? ''}
                onChange={(e) => setPageDraft((p) => ({ ...p, subtitleBn: e.target.value }))}
                placeholder="ঐচ্ছিক বাংলা উপশিরোনাম"
                className="font-bangla min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>
          </div>

          <RichTextToolbarEditor
            label="Page Body Content (English)"
            value={pageDraft.body}
            onChange={(next) => setPageDraft((p) => ({ ...p, body: next }))}
            placeholder="Write custom storefront content for this page..."
            rows={7}
          />

          <RichTextToolbarEditor
            label="Page Body Content (বাংলা — Optional)"
            value={pageDraft.bodyBn ?? ''}
            onChange={(next) => setPageDraft((p) => ({ ...p, bodyBn: next }))}
            placeholder="বাংলায় এই পেজের কন্টেন্ট লিখুন..."
            rows={6}
          />

          <div className="space-y-3 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4">
            <p className="font-semibold text-[#57243F]">SEO Metadata (English &amp; বাংলা)</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                  SEO Title (English)
                </label>
                <input
                  type="text"
                  value={pageDraft.seoTitle ?? ''}
                  onChange={(e) => setPageDraft((p) => ({ ...p, seoTitle: e.target.value }))}
                  placeholder={`${activeMeta?.label ?? 'Page'} | ${settings.storeName}`}
                  className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                  SEO Title (বাংলা)
                </label>
                <input
                  type="text"
                  value={pageDraft.seoTitleBn ?? ''}
                  onChange={(e) => setPageDraft((p) => ({ ...p, seoTitleBn: e.target.value }))}
                  placeholder="বাংলা এসইও শিরোনাম (optional)"
                  className="font-bangla min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                  SEO Meta Description (English)
                </label>
                <textarea
                  rows={2}
                  value={pageDraft.seoDescription ?? ''}
                  onChange={(e) => setPageDraft((p) => ({ ...p, seoDescription: e.target.value }))}
                  placeholder="Search snippet shown in Google results..."
                  className="w-full rounded-lg border border-[#E9DCE2] bg-white p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                  SEO Meta Description (বাংলা)
                </label>
                <textarea
                  rows={2}
                  value={pageDraft.seoDescriptionBn ?? ''}
                  onChange={(e) =>
                    setPageDraft((p) => ({ ...p, seoDescriptionBn: e.target.value }))
                  }
                  placeholder="বাংলা এসইও বিবরণ (optional)"
                  className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-white p-2.5"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save Page Content'}
          </button>
        </form>
      </div>
    );
  }

  if (mode === 'language') {
    return (
      <form
        onSubmit={handleSaveLanguage}
        className="space-y-5 rounded-2xl border border-[#E9DCE2] bg-white p-5 text-xs"
      >
        <div className="border-b border-[#F2F0F1] pb-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
            <Globe className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>Language &amp; Translation Settings</span>
          </h2>
          <p className="mt-1 text-xs text-[#754C62]">
            English is always enabled as the default storefront language. Toggle optional Bangla
            (বাংলা) support and manage global label overrides below. Missing Bangla translations
            always fall back cleanly to English.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4">
            <div>
              <p className="font-semibold text-[#57243F]">Enable Bangla (বাংলা) on Storefront</p>
              <p className="mt-0.5 text-[11px] text-[#754C62]">
                When off, the public EN/বাংলা language switcher is hidden and all visitors see
                English.
              </p>
            </div>
            <input
              type="checkbox"
              checked={langDraft.banglaEnabled !== false}
              onChange={(e) => {
                const enabled = e.target.checked;
                setLangDraft((prev) => ({
                  ...prev,
                  banglaEnabled: enabled,
                  defaultLocale: enabled ? prev.defaultLocale : 'en',
                }));
              }}
              className="h-4 w-4 shrink-0 accent-[var(--jc-accent)]"
            />
          </label>

          <div className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4">
            <label className="mb-1 block font-semibold text-[#57243F]">
              Default Storefront Language
            </label>
            <select
              value={langDraft.banglaEnabled !== false ? langDraft.defaultLocale : 'en'}
              disabled={langDraft.banglaEnabled === false}
              onChange={(e) =>
                setLangDraft((prev) => ({
                  ...prev,
                  defaultLocale: e.target.value as 'en' | 'bn',
                }))
              }
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-medium text-[#57243F] disabled:opacity-60"
            >
              <option value="en">English (EN) — Default</option>
              <option value="bn">বাংলা (BN)</option>
            </select>
          </div>
        </div>

        <div className="space-y-3">
          <p className="font-semibold text-[#57243F]">Bilingual Custom Phrase Overrides</p>
          <div className="grid grid-cols-1 gap-3">
            {CUSTOM_TRANSLATION_KEYS.map((item) => (
              <div
                key={item.key}
                className="grid grid-cols-1 gap-2 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3 sm:grid-cols-3 sm:items-center"
              >
                <div>
                  <p className="font-semibold text-[#57243F]">{item.label}</p>
                  <p className="text-[11px] text-[#754C62]">Default: {item.defaultEn}</p>
                </div>
                <input
                  type="text"
                  value={langDraft.customTranslations?.en?.[item.key] ?? ''}
                  onChange={(e) =>
                    setLangDraft((prev) => ({
                      ...prev,
                      customTranslations: {
                        ...prev.customTranslations,
                        en: {
                          ...(prev.customTranslations?.en ?? {}),
                          [item.key]: e.target.value,
                        },
                      },
                    }))
                  }
                  placeholder="English override (optional)"
                  className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-3"
                />
                <input
                  type="text"
                  value={langDraft.customTranslations?.bn?.[item.key] ?? ''}
                  onChange={(e) =>
                    setLangDraft((prev) => ({
                      ...prev,
                      customTranslations: {
                        ...prev.customTranslations,
                        bn: {
                          ...(prev.customTranslations?.bn ?? {}),
                          [item.key]: e.target.value,
                        },
                      },
                    }))
                  }
                  placeholder="বাংলা অনুবাদ (optional)"
                  className="font-bangla min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-3"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
        >
          {isSaving ? 'Saving...' : 'Save Language Settings'}
        </button>
      </form>
    );
  }

  // NOTIFICATIONS MODE
  return (
    <form
      onSubmit={handleSaveNotifications}
      className="max-w-2xl space-y-5 rounded-2xl border border-[#E9DCE2] bg-white p-5 text-xs"
    >
      <div className="border-b border-[#F2F0F1] pb-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
          <Bell className="h-4 w-4 text-[var(--jc-accent)]" />
          <span>Notification Preferences</span>
        </h2>
        <p className="mt-1 text-xs text-[#754C62]">
          Configure alert channels and operational triggers for orders, low stock, and reviews.
        </p>
      </div>

      <div className="space-y-3">
        <label className="flex items-center justify-between rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5">
          <div>
            <p className="font-semibold text-[#57243F]">Order Confirmation Notifications</p>
            <p className="text-[11px] text-[#754C62]">
              Notify staff inbox when new orders are placed or gateway payments clear.
            </p>
          </div>
          <input
            type="checkbox"
            checked={notifDraft.orderConfirmationEmail}
            onChange={(e) =>
              setNotifDraft((n) => ({ ...n, orderConfirmationEmail: e.target.checked }))
            }
            className="h-4 w-4 accent-[var(--jc-accent)]"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5">
          <div>
            <p className="font-semibold text-[#57243F]">Low-Stock &amp; Expiry Alerts</p>
            <p className="text-[11px] text-[#754C62]">
              Flag SKUs falling below threshold or cosmetic batches within 90 days of expiry.
            </p>
          </div>
          <input
            type="checkbox"
            checked={notifDraft.lowStockAlerts}
            onChange={(e) => setNotifDraft((n) => ({ ...n, lowStockAlerts: e.target.checked }))}
            className="h-4 w-4 accent-[var(--jc-accent)]"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5">
          <div>
            <p className="font-semibold text-[#57243F]">Review Moderation Alerts</p>
            <p className="text-[11px] text-[#754C62]">
              Highlight newly published shopper reviews with photos for moderation.
            </p>
          </div>
          <input
            type="checkbox"
            checked={notifDraft.reviewModerationAlerts}
            onChange={(e) =>
              setNotifDraft((n) => ({ ...n, reviewModerationAlerts: e.target.checked }))
            }
            className="h-4 w-4 accent-[var(--jc-accent)]"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-medium text-[#754C62]">Staff Alert Email</label>
          <input
            type="email"
            value={notifDraft.alertEmail ?? ''}
            onChange={(e) => setNotifDraft((n) => ({ ...n, alertEmail: e.target.value }))}
            placeholder="ops@junihacare.com"
            className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
          />
        </div>
        <div>
          <label className="mb-1 block font-medium text-[#754C62]">Staff SMS / WhatsApp Number</label>
          <input
            type="tel"
            value={notifDraft.alertPhone ?? ''}
            onChange={(e) => setNotifDraft((n) => ({ ...n, alertPhone: e.target.value }))}
            placeholder="017XXXXXXXX"
            className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isSaving}
        className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
      >
        {isSaving ? 'Saving...' : 'Save Notification Settings'}
      </button>
    </form>
  );
}

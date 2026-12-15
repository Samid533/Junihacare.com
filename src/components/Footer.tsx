import { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { StoreView } from '../types/store';
import { isSafeNavigationHref, pickLocalized } from '../utils/websiteHelpers';

export function Footer() {
  const {
    settings,
    activeCategories,
    navigateToView,
    openCategoryBySlug,
    openWishlistView,
    setIsAccountOpen,
    locale,
    banglaEnabled,
    setLocale,
    t,
  } = useStore();
  const [logoImgError, setLogoImgError] = useState(false);

  const footerLogoSrc = settings.footerLogoUrl?.trim() || settings.logoUrl?.trim() || '';

  useEffect(() => {
    setLogoImgError(false);
  }, [footerLogoSrc]);

  const go = (view: StoreView) => {
    navigateToView(view);
  };

  if (settings.footerEnabled === false) return null;

  const taglineDisplay = pickLocalized(
    settings.tagline?.trim() || t.footer.tagline,
    settings.taglineBn,
    locale,
    banglaEnabled
  );

  const socialItems = [
    { label: 'Instagram', url: settings.socialLinks.instagram },
    { label: 'Facebook', url: settings.socialLinks.facebook },
    { label: 'TikTok', url: settings.socialLinks.tiktok },
    { label: 'WhatsApp', url: settings.socialLinks.whatsapp },
    { label: 'YouTube', url: settings.socialLinks.youtube },
  ].filter((entry) => entry.url && isSafeNavigationHref(entry.url));

  return (
    <footer className="border-t border-[#E9DCE2] bg-[var(--jc-footer-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            {footerLogoSrc && !logoImgError ? (
              <img
                src={footerLogoSrc}
                alt={settings.storeName}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setLogoImgError(true)}
                className="h-10 w-auto max-w-[180px] object-contain"
              />
            ) : (
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] font-editorial text-sm font-semibold text-[var(--jc-accent)]">
                  {settings.logoMark || 'JC'}
                </span>
                <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
                  {settings.storeName}
                </p>
              </div>
            )}
            <p className="mt-2 text-xs font-medium text-[var(--jc-accent)]">{taglineDisplay}</p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-[var(--jc-paragraph)]">
              Authentic international skincare, cosmetics, and gentle personal care curated for
              Bangladesh.
            </p>
            <p className="mt-3 text-xs text-[var(--jc-paragraph)]">{settings.showroomAddress}</p>

            {/* Social Links */}
            {socialItems.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-medium text-[var(--jc-heading)]">
                {socialItems.map((social) => (
                  <a
                    key={social.label}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--jc-link)] hover:text-[var(--jc-link-hover)]"
                  >
                    {social.label}
                  </a>
                ))}
              </div>
            )}

            {banglaEnabled && (
              <div className="mt-5 flex items-center gap-2 text-xs">
                <span className="text-[var(--jc-paragraph)]">Language:</span>
                <button
                  type="button"
                  onClick={() => setLocale('en')}
                  className={`rounded px-2 py-0.5 font-semibold ${
                    locale === 'en'
                      ? 'bg-[var(--jc-primary)] text-white'
                      : 'border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-paragraph)]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLocale('bn')}
                  className={`rounded px-2 py-0.5 font-semibold ${
                    locale === 'bn'
                      ? 'bg-[var(--jc-primary)] text-white'
                      : 'border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-paragraph)]'
                  }`}
                >
                  বাংলা
                </button>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-heading)]">
              {t.footer.departments}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[var(--jc-paragraph)]">
              {(activeCategories.filter((c) => !c.parentId).length > 0
                ? activeCategories.filter((c) => !c.parentId)
                : activeCategories
              )
                .slice(0, 6)
                .map((cat) => (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => openCategoryBySlug(cat.slug)}
                      className="hover:text-[var(--jc-link-hover)]"
                    >
                      {pickLocalized(cat.name, cat.nameBn, locale, banglaEnabled)}
                    </button>
                  </li>
                ))}
              <li>
                <button
                  type="button"
                  onClick={() => go('categories')}
                  className="font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
                >
                  View All Categories
                </button>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-heading)]">
              {t.footer.shopLinks}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[var(--jc-paragraph)]">
              <li>
                <button
                  type="button"
                  onClick={() => go('shop')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.shop}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('new-arrivals')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.newArrivals}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('best-sellers')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.bestSellers}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('combos')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.combos}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('brands')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.brands}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('skin-types')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.skinTypes}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('skin-concerns')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.skinConcerns}
                </button>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-heading)]">
              {t.footer.customerCare}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[var(--jc-paragraph)]">
              <li>
                <button
                  type="button"
                  onClick={() => setIsAccountOpen(true)}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.account.title}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('track-order')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.trackOrder}
                </button>
              </li>
              {settings.wishlistEnabled && (
                <li>
                  <button
                    type="button"
                    onClick={openWishlistView}
                    className="hover:text-[var(--jc-link-hover)]"
                  >
                    {t.catalog.saved}
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => go('skin-guide')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.skinGuide}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('about')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.about}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('contact')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  {t.nav.contact}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('faq')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  FAQ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('admin')}
                  className="hover:text-[var(--jc-link-hover)]"
                >
                  Store Owner Portal
                </button>
              </li>
            </ul>
            <div className="mt-4 space-y-1 border-t border-[#F2F0F1] pt-3 text-[11px] text-[var(--jc-paragraph)]">
              <p>Hotline: {settings.supportPhone}</p>
              <p>{settings.supportEmail}</p>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[#F2F0F1] pt-6 text-xs text-[var(--jc-paragraph)] md:flex-row md:items-center">
          <p>
            © {new Date().getFullYear()} {settings.storeName} Bangladesh. {t.footer.rights}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => go('shipping')}
              className="hover:text-[var(--jc-link-hover)]"
            >
              Shipping Policy
            </button>
            <button
              type="button"
              onClick={() => go('returns')}
              className="hover:text-[var(--jc-link-hover)]"
            >
              Return &amp; Refund Policy
            </button>
            <button
              type="button"
              onClick={() => go('privacy')}
              className="hover:text-[var(--jc-link-hover)]"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => go('terms')}
              className="hover:text-[var(--jc-link-hover)]"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

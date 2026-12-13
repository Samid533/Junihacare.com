import { useStore } from '../context/StoreContext';
import { StoreView } from '../types/store';

export function Footer() {
  const {
    settings,
    activeCategories,
    navigateToView,
    openCategoryBySlug,
    openWishlistView,
    setIsAccountOpen,
    locale,
    setLocale,
    t,
  } = useStore();

  const go = (view: StoreView) => {
    navigateToView(view);
  };

  if (settings.footerEnabled === false) return null;

  return (
    <footer className="border-t border-[#E9DCE2] bg-[#FFF9F5]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white font-editorial text-sm font-semibold text-[var(--jc-accent)]">
                {settings.logoMark || 'JC'}
              </span>
              <p className="font-editorial text-2xl font-semibold text-[#57243F]">
                {settings.storeName}
              </p>
            </div>
            <p className="mt-2 text-xs font-medium text-[var(--jc-accent)]">
              {t.footer.tagline}
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#754C62]">
              Authentic international skincare, cosmetics, and gentle personal care curated for
              Bangladesh.
            </p>
            <p className="mt-3 text-xs text-[#754C62]">{settings.showroomAddress}</p>

            {/* Social Links */}
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-medium text-[#57243F]">
              {settings.socialLinks.instagram && (
                <a
                  href={settings.socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--jc-accent)]"
                >
                  Instagram
                </a>
              )}
              {settings.socialLinks.facebook && (
                <a
                  href={settings.socialLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--jc-accent)]"
                >
                  Facebook
                </a>
              )}
              {settings.socialLinks.tiktok && (
                <a
                  href={settings.socialLinks.tiktok}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--jc-accent)]"
                >
                  TikTok
                </a>
              )}
              {settings.socialLinks.whatsapp && (
                <a
                  href={settings.socialLinks.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--jc-accent)]"
                >
                  WhatsApp
                </a>
              )}
            </div>

            <div className="mt-5 flex items-center gap-2 text-xs">
              <span className="text-[#754C62]">Language:</span>
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`rounded px-2 py-0.5 font-semibold ${
                  locale === 'en'
                    ? 'bg-[#57243F] text-white'
                    : 'border border-[#E9DCE2] bg-white text-[#754C62]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale('bn')}
                className={`rounded px-2 py-0.5 font-semibold ${
                  locale === 'bn'
                    ? 'bg-[#57243F] text-white'
                    : 'border border-[#E9DCE2] bg-white text-[#754C62]'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#57243F]">
              {t.footer.departments}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[#754C62]">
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
                      className="hover:text-[var(--jc-accent)]"
                    >
                      {locale === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                    </button>
                  </li>
                ))}
              <li>
                <button
                  type="button"
                  onClick={() => go('categories')}
                  className="font-semibold text-[var(--jc-accent)] hover:underline"
                >
                  View All Categories
                </button>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#57243F]">
              {t.footer.shopLinks}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[#754C62]">
              <li>
                <button type="button" onClick={() => go('shop')} className="hover:text-[var(--jc-accent)]">
                  {t.nav.shop}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('new-arrivals')}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.nav.newArrivals}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('best-sellers')}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.nav.bestSellers}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => go('combos')} className="hover:text-[var(--jc-accent)]">
                  {t.nav.combos}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => go('brands')} className="hover:text-[var(--jc-accent)]">
                  {t.nav.brands}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('skin-types')}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.nav.skinTypes}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('skin-concerns')}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.nav.skinConcerns}
                </button>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#57243F]">
              {t.footer.customerCare}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[#754C62]">
              <li>
                <button
                  type="button"
                  onClick={() => setIsAccountOpen(true)}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.account.title}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => go('track-order')}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.nav.trackOrder}
                </button>
              </li>
              {settings.wishlistEnabled && (
                <li>
                  <button
                    type="button"
                    onClick={openWishlistView}
                    className="hover:text-[var(--jc-accent)]"
                  >
                    {t.catalog.saved}
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => go('skin-guide')}
                  className="hover:text-[var(--jc-accent)]"
                >
                  {t.nav.skinGuide}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => go('about')} className="hover:text-[var(--jc-accent)]">
                  {t.nav.about}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => go('contact')} className="hover:text-[var(--jc-accent)]">
                  {t.nav.contact}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => go('faq')} className="hover:text-[var(--jc-accent)]">
                  FAQ
                </button>
              </li>
              <li>
                <button type="button" onClick={() => go('admin')} className="hover:text-[var(--jc-accent)]">
                  Store Owner Portal
                </button>
              </li>
            </ul>
            <div className="mt-4 space-y-1 border-t border-[#F2F0F1] pt-3 text-[11px] text-[#754C62]">
              <p>Hotline: {settings.supportPhone}</p>
              <p>{settings.supportEmail}</p>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[#F2F0F1] pt-6 text-xs text-[#754C62] md:flex-row md:items-center">
          <p>
            © {new Date().getFullYear()} {settings.storeName} Bangladesh. {t.footer.rights}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => go('shipping')} className="hover:text-[var(--jc-accent)]">
              Shipping Policy
            </button>
            <button type="button" onClick={() => go('returns')} className="hover:text-[var(--jc-accent)]">
              Return &amp; Refund Policy
            </button>
            <button type="button" onClick={() => go('privacy')} className="hover:text-[var(--jc-accent)]">
              Privacy Policy
            </button>
            <button type="button" onClick={() => go('terms')} className="hover:text-[var(--jc-accent)]">
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

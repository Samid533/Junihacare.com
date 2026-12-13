import { ArrowRight, ShieldCheck, Sparkles, Truck, Wallet } from 'lucide-react';
import { HERO_IMAGE_PATH } from '../data/seedCatalog';
import { useStore } from '../context/StoreContext';
import { HomepageSectionConfig } from '../types/store';

export function HeroSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const {
    openCatalogView,
    setActiveView,
    navigateToTarget,
    openCategoryBySlug,
    activeCategories,
    settings,
    locale,
    t,
  } = useStore();

  const featuredRootCategories = activeCategories.filter((c) => !c.parentId).slice(0, 4);
  const quickCategories =
    featuredRootCategories.length > 0 ? featuredRootCategories : activeCategories.slice(0, 4);

  const heroTitle =
    locale === 'bn'
      ? sectionConfig?.titleBn?.trim() || 'আপনার ত্বক সেরা যত্নের দাবিদার।'
      : sectionConfig?.title?.trim() || settings.heroHeadline;

  const heroSubtitle =
    locale === 'bn'
      ? sectionConfig?.subtitleBn?.trim() || t.hero.subtitleDefault
      : sectionConfig?.subtitle?.trim() || settings.heroSubtitle;

  const heroCtaLabel = sectionConfig?.ctaLabel?.trim() || t.hero.shopCta;
  const heroImageUrl = sectionConfig?.bannerImageUrl?.trim() || HERO_IMAGE_PATH;

  const handlePrimaryCta = () => {
    if (sectionConfig?.ctaTarget?.trim()) {
      navigateToTarget(sectionConfig.ctaTarget);
      return;
    }
    const el = document.getElementById('catalog-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      openCatalogView();
    }
  };

  return (
    <section className="border-b border-[#E9DCE2] bg-[#FFF9F5]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:py-14">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Editorial Copy Column */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-[#754C62]">
              <span>{t.hero.locationTag}</span>
            </div>

            <h1 className="font-editorial text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-[#57243F] sm:text-5xl lg:text-[3.5rem]">
              {heroTitle}
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#754C62]">{heroSubtitle}</p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--jc-accent)] px-6 py-3 text-sm font-semibold text-white shadow-xs transition-colors duration-150 hover:bg-[var(--jc-accent-hover)] whitespace-nowrap shrink-0"
              >
                <span>{heroCtaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setActiveView('skin-guide')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#E9A3BD] bg-white px-5 py-3 text-sm font-medium text-[#57243F] transition-colors duration-150 hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)] whitespace-nowrap shrink-0"
              >
                <span>{t.hero.skinMatchCta}</span>
              </button>
            </div>

            {/* Quick Category Jump Links */}
            <div className="mt-8 border-t border-[#E9DCE2] pt-5">
              <p className="mb-2.5 text-xs font-medium text-[#754C62]">
                {t.hero.popularDepartments}
              </p>
              <div className="flex flex-wrap gap-2">
                {quickCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => openCategoryBySlug(cat.slug)}
                    className="rounded-md border border-[#E9DCE2] bg-white px-3 py-1.5 text-xs font-medium text-[#57243F] transition-colors hover:border-[var(--jc-accent)] hover:bg-[#F8DDE9] whitespace-nowrap"
                  >
                    {locale === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Editorial Photography Column */}
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[#EDE9D0] shadow-xs sm:min-h-[340px]">
              <img
                src={heroImageUrl}
                alt="Juniha Care curated skincare and cosmetics editorial showcase"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover lg:h-full"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#57243F]/30 via-transparent to-transparent"
                aria-hidden="true"
              />
              <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-4 rounded-xl border border-[#E9A3BD]/30 bg-[#FFF9F5]/95 px-4 py-3 backdrop-blur-sm">
                <div>
                  <p className="text-xs font-medium text-[#754C62]">{t.hero.featuredEdit}</p>
                  <p className="text-sm font-semibold text-[#57243F]">
                    Glass-Skin Serums &amp; Velvet Lip Tints
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePrimaryCta}
                  className="shrink-0 text-xs font-semibold text-[var(--jc-accent)] hover:underline whitespace-nowrap"
                >
                  {t.hero.browseNow}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 4-column Storefront Trust Strip below Hero Split */}
        <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#E9DCE2] pt-6 lg:grid-cols-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#57243F]">{t.hero.trust1Title}</p>
              <p className="text-xs text-[#754C62]">{t.hero.trust1Sub}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#57243F]">{t.hero.trust2Title}</p>
              <p className="text-xs text-[#754C62]">{t.hero.trust2Sub}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#57243F]">{t.hero.trust3Title}</p>
              <p className="text-xs text-[#754C62]">{t.hero.trust3Sub}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#57243F]">{t.hero.trust4Title}</p>
              <p className="text-xs text-[#754C62]">{t.hero.trust4Sub}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

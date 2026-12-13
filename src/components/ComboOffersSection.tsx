import { ArrowRight, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { HomepageSectionConfig } from '../types/store';
import { formatBdt } from '../utils/format';
import { getProductVariantOrDefault, isProductPubliclyVisible } from '../utils/productHelpers';
import { ProductVisual } from './ProductVisual';

export function ComboOffersSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const { activeCombos, products, addComboToCart, navigateToTarget, locale, t } = useStore();

  const featuredIds = sectionConfig?.featuredIds ?? [];
  const maxItems = sectionConfig?.maxItems ?? activeCombos.length;
  const selectedCombos =
    featuredIds.length > 0
      ? featuredIds
          .map((id) => activeCombos.find((c) => c.id === id))
          .filter((c): c is NonNullable<typeof c> => Boolean(c))
      : activeCombos;
  const visibleCombos = (selectedCombos.length > 0 ? selectedCombos : activeCombos).slice(
    0,
    maxItems
  );

  if (visibleCombos.length === 0) return null;

  const headingTitle =
    (locale === 'bn' && sectionConfig?.titleBn?.trim()
      ? sectionConfig.titleBn
      : sectionConfig?.title?.trim()) || t.combos.title;
  const headingSubtitle =
    (locale === 'bn' && sectionConfig?.subtitleBn?.trim()
      ? sectionConfig.subtitleBn
      : sectionConfig?.subtitle?.trim()) || t.combos.subtitle;

  return (
    <section className="border-b border-[#E9DCE2] bg-[#EDE9D0]/40">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--jc-accent)]">{t.combos.kicker}</p>
            <h2 className="font-editorial mt-1 text-2xl font-semibold text-[#57243F] sm:text-3xl">
              {headingTitle}
            </h2>
            <p className="mt-1 text-xs text-[#754C62]">{headingSubtitle}</p>
          </div>
          {sectionConfig?.ctaLabel && (
            <button
              type="button"
              onClick={() => navigateToTarget(sectionConfig.ctaTarget || 'combos')}
              className="inline-flex min-h-[38px] items-center gap-1.5 self-start text-xs font-semibold text-[var(--jc-accent)] hover:underline sm:self-auto whitespace-nowrap"
            >
              <span>{sectionConfig.ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {visibleCombos.map((combo) => {
            const resolvedItems = combo.items
              .map((ci) => {
                const product = products.find((p) => p.id === ci.productId);
                if (!product || !isProductPubliclyVisible(product)) return null;
                const resolved = getProductVariantOrDefault(product, ci.variantId);
                return resolved ? { product, variant: resolved.variant, effectivePrice: resolved.effectivePrice } : null;
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x));

            const regularPrice = resolvedItems.reduce(
              (sum, x) => sum + x.effectivePrice.effectivePriceBdt,
              0
            );
            const savings = Math.max(0, regularPrice - combo.bundlePriceBdt);
            const inStock =
              resolvedItems.length === combo.items.length &&
              resolvedItems.length > 0 &&
              resolvedItems.every((x) => x.variant.stock > 0);

            return (
              <div
                key={combo.id}
                className="flex flex-col justify-between gap-5 rounded-2xl border border-[#E9DCE2] bg-white p-5 shadow-xs sm:flex-row sm:items-center"
              >
                {/* Paired Thumbnails */}
                <div className="flex shrink-0 items-center -space-x-3">
                  {resolvedItems.slice(0, 2).map(({ product }) => (
                    <div
                      key={product.id}
                      className="h-24 w-24 overflow-hidden rounded-xl border-2 border-white bg-[#F2F0F1] shadow-xs"
                    >
                      <ProductVisual product={product} />
                    </div>
                  ))}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--jc-accent)]">
                    <span>
                      {t.combos.saveLabel} {formatBdt(savings)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#754C62]">{resolvedItems.length} Essentials</span>
                  </div>

                  <h3 className="font-editorial mt-1 text-xl font-semibold text-[#57243F]">
                    {locale === 'bn' && combo.titleBn ? combo.titleBn : combo.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#754C62]">{combo.subtitle}</p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-lg font-bold text-[#57243F]">
                        {formatBdt(combo.bundlePriceBdt)}
                      </span>
                      {regularPrice > combo.bundlePriceBdt && (
                        <span className="text-xs text-[#8E6F80] line-through">
                          {formatBdt(regularPrice)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!inStock}
                      onClick={() => addComboToCart(combo)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#57243F] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jc-accent)] disabled:bg-[#F2F0F1] disabled:text-[#754C62] whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{inStock ? t.combos.addCombo : t.catalog.soldOut}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

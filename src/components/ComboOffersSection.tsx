import { ArrowRight, Calendar, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { HomepageSectionConfig } from '../types/store';
import { formatBdt, formatShortDate } from '../utils/format';
import { evaluateComboOffer } from '../utils/promoHelpers';
import { pickLocalized } from '../utils/websiteHelpers';
import { ProductVisual } from './ProductVisual';

export function ComboOffersSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const { activeCombos, products, addComboToCart, navigateToTarget, locale, banglaEnabled, t } =
    useStore();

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
    pickLocalized(sectionConfig?.title, sectionConfig?.titleBn, locale, banglaEnabled) ||
    t.combos.title;
  const headingSubtitle =
    pickLocalized(sectionConfig?.subtitle, sectionConfig?.subtitleBn, locale, banglaEnabled) ||
    t.combos.subtitle;
  const ctaLabel = pickLocalized(
    sectionConfig?.ctaLabel,
    sectionConfig?.ctaLabelBn,
    locale,
    banglaEnabled
  );

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-secondary)]/40">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--jc-accent)]">{t.combos.kicker}</p>
            <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--jc-heading)] sm:text-3xl">
              {headingTitle}
            </h2>
            <p className="mt-1 text-xs text-[var(--jc-paragraph)]">{headingSubtitle}</p>
          </div>
          {ctaLabel && (
            <button
              type="button"
              onClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'combos')}
              className="inline-flex min-h-[38px] items-center gap-1.5 self-start text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline sm:self-auto whitespace-nowrap"
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {visibleCombos.map((combo) => {
            const evaluated = evaluateComboOffer(combo, products);
            const { resolvedItems, regularPriceBdt, savingsBdt, inStock, availableStock } =
              evaluated;
            const totalUnits = resolvedItems.reduce((sum, item) => sum + item.quantity, 0);
            const comboTitle = pickLocalized(combo.title, combo.titleBn, locale, banglaEnabled);

            return (
              <div
                key={combo.id}
                className="flex flex-col justify-between gap-5 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-5 shadow-xs sm:flex-row sm:items-center"
              >
                {/* Combo Image or Paired Product Thumbnails */}
                {combo.imageUrl ? (
                  <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-[#E9DCE2] bg-[#F2F0F1]">
                    <img
                      src={combo.imageUrl}
                      alt={comboTitle}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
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
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--jc-discount)]">
                    <span className="tabular-nums">
                      {t.combos.saveLabel} {formatBdt(savingsBdt)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--jc-paragraph)] tabular-nums">
                      {totalUnits} Essentials
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`tabular-nums ${
                        inStock ? 'text-[#3F6A4F]' : 'text-[#9E3548]'
                      }`}
                    >
                      {inStock ? `${availableStock} bundles ready` : t.catalog.soldOut}
                    </span>
                  </div>

                  <h3 className="font-editorial mt-1 text-xl font-semibold text-[var(--jc-heading)]">
                    {comboTitle}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                    {combo.description || combo.subtitle}
                  </p>

                  {resolvedItems.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-[11px] text-[var(--jc-paragraph)]">
                      {resolvedItems.map((ri) => (
                        <li
                          key={`${ri.product.id}-${ri.variant.id}`}
                          className="truncate tabular-nums"
                        >
                          <strong className="text-[var(--jc-heading)]">{ri.quantity}×</strong>{' '}
                          {pickLocalized(ri.product.name, ri.product.nameBn, locale, banglaEnabled)}{' '}
                          ({ri.variant.label})
                        </li>
                      ))}
                    </ul>
                  )}

                  {combo.expiresAt && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--jc-paragraph)]">
                      <Calendar className="h-3 w-3 text-[var(--jc-accent)]" aria-hidden="true" />
                      <span>Valid until {formatShortDate(combo.expiresAt)}</span>
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-lg font-bold text-[var(--jc-price)]">
                        {formatBdt(combo.bundlePriceBdt)}
                      </span>
                      {regularPriceBdt > combo.bundlePriceBdt && (
                        <span className="text-xs text-[#754C62] line-through">
                          {formatBdt(regularPriceBdt)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!inStock}
                      onClick={() => addComboToCart(combo)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--jc-btn-bg)] px-4 py-2 text-xs font-semibold text-[var(--jc-btn-text)] transition-colors hover:bg-[var(--jc-btn-hover)] disabled:bg-[#F2F0F1] disabled:text-[#754C62] whitespace-nowrap"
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

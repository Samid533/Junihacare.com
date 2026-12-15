import { Calendar, Edit3, Plus, Search, Tag, Trash2, Upload } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { ComboItem, ComboOffer, PromoCode } from '../types/store';
import { formatBdt, formatShortDate } from '../utils/format';
import { getProductVariantOrDefault, productUsesVariants } from '../utils/productHelpers';
import { evaluateComboOffer } from '../utils/promoHelpers';
import { AdminConfirmDialog } from './AdminConfirmDialog';

interface AdminPromosCombosManagerProps {
  mode: 'coupons' | 'combos';
}

const EMPTY_PROMO: PromoCode = {
  code: '',
  description: '',
  discountType: 'percent',
  discountValue: 10,
  minOrderBdt: 1500,
  maxDiscountBdt: undefined,
  startsAt: '',
  expiresAt: '',
  usageLimitTotal: undefined,
  usageCount: 0,
  perCustomerLimit: undefined,
  allowedProductIds: [],
  allowedCategoryIds: [],
  active: true,
};

export function AdminPromosCombosManager({ mode }: AdminPromosCombosManagerProps) {
  const {
    promos,
    combos,
    products,
    categories,
    upsertPromo,
    deletePromo,
    upsertCombo,
    deleteCombo,
    presignMediaUpload,
    showToast,
  } = useStore();

  // Coupon state
  const [promoForm, setPromoForm] = useState<PromoCode>(EMPTY_PROMO);
  const [promoSearch, setPromoSearch] = useState('');
  const [editingPromoCode, setEditingPromoCode] = useState<string | null>(null);
  const [deletingPromoCode, setDeletingPromoCode] = useState<string | null>(null);

  // Combo state
  const [comboSearch, setComboSearch] = useState('');
  const [editingComboId, setEditingComboId] = useState<string | null>(null);
  const [comboTitle, setComboTitle] = useState('');
  const [comboTitleBn, setComboTitleBn] = useState('');
  const [comboSubtitle, setComboSubtitle] = useState('');
  const [comboDescription, setComboDescription] = useState('');
  const [comboImageUrl, setComboImageUrl] = useState('');
  const [comboBundlePriceBdt, setComboBundlePriceBdt] = useState(2490);
  const [comboStartsAt, setComboStartsAt] = useState('');
  const [comboExpiresAt, setComboExpiresAt] = useState('');
  const [comboActive, setComboActive] = useState(true);
  const [comboItems, setComboItems] = useState<ComboItem[]>(() => {
    const first = products[0];
    const second = products[1] ?? first;
    const list: ComboItem[] = [];
    if (first) {
      list.push({
        productId: first.id,
        variantId: first.variants[0]?.id ?? 'default',
        quantity: 1,
      });
    }
    if (second && second.id !== first?.id) {
      list.push({
        productId: second.id,
        variantId: second.variants[0]?.id ?? 'default',
        quantity: 1,
      });
    }
    return list;
  });
  const [deletingCombo, setDeletingCombo] = useState<ComboOffer | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const filteredPromos = useMemo(() => {
    const q = promoSearch.trim().toLowerCase();
    if (!q) return promos;
    return promos.filter(
      (p) =>
        p.code.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }, [promos, promoSearch]);

  const filteredCombos = useMemo(() => {
    const q = comboSearch.trim().toLowerCase();
    if (!q) return combos;
    return combos.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        (c.description ?? '').toLowerCase().includes(q)
    );
  }, [combos, comboSearch]);

  const comboPreviewRegularBdt = useMemo(() => {
    return comboItems.reduce((sum, ci) => {
      const prod = products.find((p) => p.id === ci.productId);
      if (!prod) return sum;
      const resolved = getProductVariantOrDefault(prod, ci.variantId);
      const unit = resolved?.effectivePrice.effectivePriceBdt ?? 0;
      return sum + unit * Math.max(1, ci.quantity ?? 1);
    }, 0);
  }, [comboItems, products]);

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = promoForm.code.trim().toUpperCase();
    if (cleanedCode.length < 2) {
      showToast('Coupon code must be at least 2 characters.', 'error');
      return;
    }
    if (promoForm.startsAt?.trim() && promoForm.expiresAt?.trim()) {
      const s = Date.parse(promoForm.startsAt.trim());
      const exp = Date.parse(promoForm.expiresAt.trim());
      if (!Number.isNaN(s) && !Number.isNaN(exp) && s > exp) {
        showToast('Coupon expiry date must be on or after the start date.', 'error');
        return;
      }
    }
    setIsBusy(true);
    try {
      await upsertPromo({
        ...promoForm,
        code: cleanedCode,
        description: promoForm.description.trim() || `${cleanedCode} offer`,
        maxDiscountBdt:
          promoForm.maxDiscountBdt && promoForm.maxDiscountBdt > 0
            ? promoForm.maxDiscountBdt
            : undefined,
        startsAt: promoForm.startsAt?.trim() || undefined,
        expiresAt: promoForm.expiresAt?.trim() || undefined,
        usageLimitTotal:
          promoForm.usageLimitTotal && promoForm.usageLimitTotal > 0
            ? promoForm.usageLimitTotal
            : undefined,
        perCustomerLimit:
          promoForm.perCustomerLimit && promoForm.perCustomerLimit > 0
            ? promoForm.perCustomerLimit
            : undefined,
        allowedProductIds:
          promoForm.allowedProductIds && promoForm.allowedProductIds.length > 0
            ? promoForm.allowedProductIds
            : undefined,
        allowedCategoryIds:
          promoForm.allowedCategoryIds && promoForm.allowedCategoryIds.length > 0
            ? promoForm.allowedCategoryIds
            : undefined,
      });
      setPromoForm(EMPTY_PROMO);
      setEditingPromoCode(null);
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartEditPromo = (promo: PromoCode) => {
    setEditingPromoCode(promo.code);
    setPromoForm({
      ...promo,
      startsAt: promo.startsAt ?? '',
      expiresAt: promo.expiresAt ?? '',
      allowedProductIds: promo.allowedProductIds ?? [],
      allowedCategoryIds: promo.allowedCategoryIds ?? [],
    });
  };

  const toggleIdInList = (list: string[] | undefined, id: string): string[] => {
    const current = list ?? [];
    return current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  };

  const resetComboForm = () => {
    setEditingComboId(null);
    setComboTitle('');
    setComboTitleBn('');
    setComboSubtitle('');
    setComboDescription('');
    setComboImageUrl('');
    setComboBundlePriceBdt(2490);
    setComboStartsAt('');
    setComboExpiresAt('');
    setComboActive(true);
    const first = products[0];
    const second = products[1];
    const nextList: ComboItem[] = [];
    if (first) {
      nextList.push({
        productId: first.id,
        variantId: productUsesVariants(first) ? first.variants[0]?.id ?? 'default' : 'default',
        quantity: second ? 1 : 2,
      });
    }
    if (second && second.id !== first?.id) {
      nextList.push({
        productId: second.id,
        variantId: productUsesVariants(second) ? second.variants[0]?.id ?? 'default' : 'default',
        quantity: 1,
      });
    }
    setComboItems(nextList);
  };

  const handleEditCombo = (combo: ComboOffer) => {
    setEditingComboId(combo.id);
    setComboTitle(combo.title);
    setComboTitleBn(combo.titleBn ?? '');
    setComboSubtitle(combo.subtitle);
    setComboDescription(combo.description ?? '');
    setComboImageUrl(combo.imageUrl ?? '');
    setComboBundlePriceBdt(combo.bundlePriceBdt);
    setComboStartsAt(combo.startsAt ?? '');
    setComboExpiresAt(combo.expiresAt ?? '');
    setComboActive(combo.active);
    setComboItems(
      combo.items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity ?? 1,
      }))
    );
  };

  const handleComboImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Use JPEG, PNG, or WebP images.', 'error');
      return;
    }
    const presign = await presignMediaUpload({
      fileName: file.name,
      contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      sizeBytes: file.size,
      folder: 'banners',
    });
    if (presign?.publicUrl?.startsWith('https://')) {
      setComboImageUrl(presign.publicUrl);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setComboImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCombo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (comboTitle.trim().length < 2) {
      showToast('Enter a combo bundle title.', 'error');
      return;
    }
    const totalUnits = comboItems.reduce((sum, ci) => sum + Math.max(1, ci.quantity ?? 1), 0);
    if (comboItems.length === 0 || totalUnits < 2) {
      showToast('A combo bundle must include at least 2 total units.', 'error');
      return;
    }
    if (comboStartsAt.trim() && comboExpiresAt.trim()) {
      const s = Date.parse(comboStartsAt.trim());
      const exp = Date.parse(comboExpiresAt.trim());
      if (!Number.isNaN(s) && !Number.isNaN(exp) && s > exp) {
        showToast('Combo expiry date must be on or after the start date.', 'error');
        return;
      }
    }
    setIsBusy(true);
    try {
      const payload: ComboOffer = {
        id: editingComboId || `combo-${Date.now()}`,
        title: comboTitle.trim(),
        titleBn: comboTitleBn.trim() || comboTitle.trim(),
        subtitle:
          comboSubtitle.trim() ||
          `${comboItems.reduce((s, i) => s + (i.quantity ?? 1), 0)}-item curated bundle`,
        description: comboDescription.trim() || undefined,
        imageUrl: comboImageUrl.trim() || undefined,
        items: comboItems.map((ci) => ({
          productId: ci.productId,
          variantId: ci.variantId,
          quantity: Math.max(1, Math.round(ci.quantity ?? 1)),
        })),
        bundlePriceBdt: Math.max(0, Math.round(comboBundlePriceBdt)),
        startsAt: comboStartsAt.trim() || undefined,
        expiresAt: comboExpiresAt.trim() || undefined,
        active: comboActive,
      };
      await upsertCombo(payload);
      resetComboForm();
    } finally {
      setIsBusy(false);
    }
  };

  if (mode === 'coupons') {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Existing Coupons List */}
        <div className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#57243F]">
                Promo Coupons ({promos.length})
              </h2>
              <p className="text-xs text-[#754C62]">
                Server-validated discounts, limits, schedules, and category/product scope.
              </p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
              <input
                type="search"
                value={promoSearch}
                onChange={(e) => setPromoSearch(e.target.value)}
                placeholder="Search coupon code..."
                className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-8 text-xs"
              />
            </div>
          </div>

          {filteredPromos.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#754C62]">No matching coupon codes.</p>
          ) : (
            <div className="divide-y divide-[#F2F0F1]">
              {filteredPromos.map((p) => (
                <div
                  key={p.code}
                  className="flex flex-col justify-between gap-3 py-3.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded bg-[#F8DDE9] px-2 py-0.5 font-mono font-bold text-[#57243F]">
                        <Tag className="h-3 w-3 text-[var(--jc-accent)]" />
                        {p.code}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          p.active
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                        }`}
                      >
                        {p.active ? 'Active' : 'Inactive'}
                      </span>
                      <span className="font-semibold text-[var(--jc-accent)] tabular-nums">
                        {p.discountType === 'percent'
                          ? `${p.discountValue}% off`
                          : `${formatBdt(p.discountValue)} off`}
                        {p.maxDiscountBdt ? ` (max ${formatBdt(p.maxDiscountBdt)})` : ''}
                      </span>
                    </div>
                    <p className="text-[#57243F]">{p.description}</p>
                    <p className="text-[11px] text-[#754C62] tabular-nums">
                      Min order {formatBdt(p.minOrderBdt)} · Used {p.usageCount ?? 0}
                      {p.usageLimitTotal ? `/${p.usageLimitTotal}` : ''}
                      {p.perCustomerLimit ? ` · Max ${p.perCustomerLimit}/customer` : ''}
                      {p.expiresAt ? ` · Expires ${formatShortDate(p.expiresAt)}` : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void upsertPromo({ ...p, active: !p.active })}
                      className="rounded border border-[#E9DCE2] px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      {p.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEditPromo(p)}
                      aria-label={`Edit ${p.code}`}
                      className="rounded border border-[#E9DCE2] p-1.5 text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingPromoCode(p.code)}
                      aria-label={`Delete ${p.code}`}
                      className="rounded border border-[#E9DCE2] p-1.5 text-[#8A6779] hover:border-[#DF9AA7] hover:text-[#9E3548]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Create / Edit Coupon Form */}
        <form
          onSubmit={handleSavePromo}
          className="space-y-3 rounded-2xl border border-[#E9DCE2] bg-white p-5 text-xs lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#57243F]">
              {editingPromoCode ? `Edit Coupon ${editingPromoCode}` : 'Create New Coupon'}
            </h3>
            {editingPromoCode && (
              <button
                type="button"
                onClick={() => {
                  setEditingPromoCode(null);
                  setPromoForm(EMPTY_PROMO);
                }}
                className="text-[11px] font-semibold text-[var(--jc-accent)] hover:underline"
              >
                New Coupon
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Coupon Code *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingPromoCode)}
                value={promoForm.code}
                onChange={(e) =>
                  setPromoForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                }
                placeholder="EIDGLOW15"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono uppercase disabled:opacity-60"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Discount Type</label>
              <select
                value={promoForm.discountType}
                onChange={(e) =>
                  setPromoForm((p) => ({
                    ...p,
                    discountType: e.target.value as 'percent' | 'fixed',
                  }))
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5"
              >
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed Amount (৳ BDT)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Discount Value *</label>
              <input
                type="number"
                required
                min={1}
                value={promoForm.discountValue}
                onChange={(e) =>
                  setPromoForm((p) => ({ ...p, discountValue: Number(e.target.value) || 0 }))
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Max Discount Cap (৳)</label>
              <input
                type="number"
                min={0}
                value={promoForm.maxDiscountBdt ?? ''}
                onChange={(e) =>
                  setPromoForm((p) => ({
                    ...p,
                    maxDiscountBdt: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
                placeholder="Optional"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Min Order Amount (৳)</label>
              <input
                type="number"
                min={0}
                value={promoForm.minOrderBdt}
                onChange={(e) =>
                  setPromoForm((p) => ({ ...p, minOrderBdt: Number(e.target.value) || 0 }))
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Total Usage Limit</label>
              <input
                type="number"
                min={1}
                value={promoForm.usageLimitTotal ?? ''}
                onChange={(e) =>
                  setPromoForm((p) => ({
                    ...p,
                    usageLimitTotal: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
                placeholder="Unlimited"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Per-Customer Limit</label>
              <input
                type="number"
                min={1}
                value={promoForm.perCustomerLimit ?? ''}
                onChange={(e) =>
                  setPromoForm((p) => ({
                    ...p,
                    perCustomerLimit: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
                placeholder="Unlimited"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Status</label>
              <label className="inline-flex min-h-[38px] items-center gap-2 font-medium text-[#57243F]">
                <input
                  type="checkbox"
                  checked={promoForm.active}
                  onChange={(e) => setPromoForm((p) => ({ ...p, active: e.target.checked }))}
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Coupon Active</span>
              </label>
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Starts Date</label>
              <input
                type="date"
                value={promoForm.startsAt ?? ''}
                onChange={(e) => setPromoForm((p) => ({ ...p, startsAt: e.target.value }))}
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Expiry Date</label>
              <input
                type="date"
                value={promoForm.expiresAt ?? ''}
                onChange={(e) => setPromoForm((p) => ({ ...p, expiresAt: e.target.value }))}
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-[#754C62]">Description</label>
            <input
              type="text"
              value={promoForm.description}
              onChange={(e) => setPromoForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="15% off skincare orders above ৳2,000"
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
            />
          </div>

          {/* Optional Category Restrictions */}
          <div>
            <p className="mb-1 font-medium text-[#754C62]">
              Restrict to Categories (Optional — leave empty for all)
            </p>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2">
              {categories.map((cat) => {
                const selected = promoForm.allowedCategoryIds?.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setPromoForm((p) => ({
                        ...p,
                        allowedCategoryIds: toggleIdInList(p.allowedCategoryIds, cat.id),
                      }))
                    }
                    className={`rounded px-2 py-1 text-[11px] font-medium ${
                      selected
                        ? 'bg-[#57243F] text-white'
                        : 'border border-[#E9DCE2] bg-white text-[#57243F]'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Product Restrictions */}
          <div>
            <p className="mb-1 font-medium text-[#754C62]">
              Restrict to Specific Products (Optional)
            </p>
            <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2">
              {products.map((prod) => {
                const checked = Boolean(promoForm.allowedProductIds?.includes(prod.id));
                return (
                  <label key={prod.id} className="flex items-center gap-2 text-[11px] text-[#57243F]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPromoForm((p) => ({
                          ...p,
                          allowedProductIds: toggleIdInList(p.allowedProductIds, prod.id),
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                    />
                    <span className="truncate">{prod.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="min-h-[42px] w-full rounded-lg bg-[var(--jc-accent)] font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
          >
            {isBusy ? 'Saving...' : editingPromoCode ? 'Update Coupon' : 'Save Coupon'}
          </button>
        </form>

        <AdminConfirmDialog
          open={Boolean(deletingPromoCode)}
          title={`Delete Coupon ${deletingPromoCode ?? ''}?`}
          description="Shoppers will no longer be able to apply this coupon code at checkout."
          confirmLabel="Delete Coupon"
          busy={isBusy}
          onCancel={() => setDeletingPromoCode(null)}
          onConfirm={async () => {
            if (!deletingPromoCode) return;
            setIsBusy(true);
            try {
              await deletePromo(deletingPromoCode);
              setDeletingPromoCode(null);
            } finally {
              setIsBusy(false);
            }
          }}
        />
      </div>
    );
  }

  // COMBO OFFERS MODE
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Existing Combo Bundles */}
      <div className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#57243F]">
              Combo Offers ({combos.length})
            </h2>
            <p className="text-xs text-[#754C62]">
              Multi-product bundles with per-item quantities, stock checks, and FEFO deduction.
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
            <input
              type="search"
              value={comboSearch}
              onChange={(e) => setComboSearch(e.target.value)}
              placeholder="Search combos..."
              className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        {filteredCombos.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#754C62]">No matching combo offers.</p>
        ) : (
          <div className="divide-y divide-[#F2F0F1]">
            {filteredCombos.map((c) => {
              const ev = evaluateComboOffer(c, products);
              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 py-3.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {c.imageUrl && (
                      <img
                        src={c.imageUrl}
                        alt={c.title}
                        className="h-14 w-14 shrink-0 rounded-lg border border-[#E9DCE2] object-cover"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[#57243F]">{c.title}</p>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            ev.inStock
                              ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                              : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                          }`}
                        >
                          {c.active
                            ? ev.inStock
                              ? `${ev.availableStock} ready`
                              : 'Unavailable'
                            : 'Inactive'}
                        </span>
                      </div>
                      <p className="text-[#754C62]">{c.description || c.subtitle}</p>
                      <p className="text-[11px] text-[#57243F] tabular-nums">
                        Bundle {formatBdt(c.bundlePriceBdt)} vs Regular{' '}
                        {formatBdt(ev.regularPriceBdt)} · Save {formatBdt(ev.savingsBdt)}
                      </p>
                      {(c.startsAt || c.expiresAt) && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-[#754C62]">
                          <Calendar className="h-3 w-3" />
                          <span>
                            {c.startsAt ? formatShortDate(c.startsAt) : 'Now'} –{' '}
                            {c.expiresAt ? formatShortDate(c.expiresAt) : 'Ongoing'}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void upsertCombo({ ...c, active: !c.active })}
                      className="rounded border border-[#E9DCE2] px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      {c.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditCombo(c)}
                      aria-label={`Edit ${c.title}`}
                      className="rounded border border-[#E9DCE2] p-1.5 text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingCombo(c)}
                      aria-label={`Delete ${c.title}`}
                      className="rounded border border-[#E9DCE2] p-1.5 text-[#8A6779] hover:border-[#DF9AA7] hover:text-[#9E3548]"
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

      {/* Create / Edit Combo Offer */}
      <form
        onSubmit={handleSaveCombo}
        className="space-y-3 rounded-2xl border border-[#E9DCE2] bg-white p-5 text-xs lg:col-span-5"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#57243F]">
            {editingComboId ? 'Edit Combo Bundle' : 'Create Combo Bundle'}
          </h3>
          {editingComboId && (
            <button
              type="button"
              onClick={resetComboForm}
              className="text-[11px] font-semibold text-[var(--jc-accent)] hover:underline"
            >
              Create New
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium text-[#754C62]">Title (English) *</label>
            <input
              type="text"
              required
              value={comboTitle}
              onChange={(e) => setComboTitle(e.target.value)}
              placeholder="Barrier Repair Duo"
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#754C62]">Title (বাংলা Optional)</label>
            <input
              type="text"
              value={comboTitleBn}
              onChange={(e) => setComboTitleBn(e.target.value)}
              placeholder="ব্যারিয়ার রিপেয়ার ডুও"
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium text-[#754C62]">Subtitle / Tagline</label>
          <input
            type="text"
            value={comboSubtitle}
            onChange={(e) => setComboSubtitle(e.target.value)}
            placeholder="Glass-skin AM/PM routine pair"
            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
          />
        </div>

        <div>
          <label className="mb-1 block font-medium text-[#754C62]">Description</label>
          <textarea
            rows={2}
            value={comboDescription}
            onChange={(e) => setComboDescription(e.target.value)}
            placeholder="Full details about how these steps pair together..."
            className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5"
          />
        </div>

        <div>
          <label className="mb-1 block font-medium text-[#754C62]">Combo Banner Image (Optional)</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={comboImageUrl}
              onChange={(e) => setComboImageUrl(e.target.value)}
              placeholder="https://... or upload"
              className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
            />
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleComboImageUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Included Products + Quantities */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="font-medium text-[#754C62]">Included Products &amp; Quantities *</label>
            <button
              type="button"
              onClick={() => {
                const fallback = products[0];
                if (!fallback) return;
                setComboItems((prev) => [
                  ...prev,
                  {
                    productId: fallback.id,
                    variantId: fallback.variants[0]?.id ?? 'default',
                    quantity: 1,
                  },
                ]);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--jc-accent)] hover:underline"
            >
              <Plus className="h-3 w-3" />
              <span>Add Product</span>
            </button>
          </div>

          <div className="space-y-2 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-2.5">
            {comboItems.map((ci, idx) => {
              const selectedProd = products.find((p) => p.id === ci.productId) ?? products[0];
              return (
                <div key={idx} className="grid grid-cols-12 items-center gap-1.5">
                  <select
                    value={ci.productId}
                    onChange={(e) => {
                      const nextProd = products.find((p) => p.id === e.target.value);
                      setComboItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                productId: e.target.value,
                                variantId: nextProd?.variants[0]?.id ?? 'default',
                              }
                            : row
                        )
                      );
                    }}
                    className="col-span-6 min-h-[34px] rounded border border-[#E9DCE2] bg-white px-2 text-[11px]"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={ci.variantId}
                    onChange={(e) =>
                      setComboItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, variantId: e.target.value } : row
                        )
                      )
                    }
                    className="col-span-3 min-h-[34px] rounded border border-[#E9DCE2] bg-white px-1.5 text-[11px]"
                  >
                    {selectedProd && productUsesVariants(selectedProd) ? (
                      selectedProd.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))
                    ) : (
                      <option value="default">
                        {selectedProd?.weightLabel?.trim() || 'Standard Single Unit'}
                      </option>
                    )}
                  </select>

                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={ci.quantity ?? 1}
                    onChange={(e) =>
                      setComboItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) }
                            : row
                        )
                      )
                    }
                    aria-label="Quantity in combo"
                    className="col-span-2 min-h-[34px] rounded border border-[#E9DCE2] bg-white px-1.5 text-center text-[11px] tabular-nums"
                  />

                  <button
                    type="button"
                    disabled={comboItems.length <= 1}
                    onClick={() =>
                      setComboItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove product from combo"
                    className="col-span-1 flex h-8 items-center justify-center text-[#8A6779] hover:text-[#9E3548] disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium text-[#754C62]">
              Combo Selling Price (৳ BDT) *
            </label>
            <input
              type="number"
              required
              min={1}
              value={comboBundlePriceBdt}
              onChange={(e) => setComboBundlePriceBdt(Number(e.target.value) || 0)}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 tabular-nums"
            />
            <p className="mt-1 text-[11px] text-[#3F6A4F] tabular-nums">
              Combined regular: {formatBdt(comboPreviewRegularBdt)} · Savings:{' '}
              {formatBdt(Math.max(0, comboPreviewRegularBdt - comboBundlePriceBdt))}
            </p>
          </div>
          <div className="flex items-center pt-4">
            <label className="inline-flex items-center gap-2 font-medium text-[#57243F]">
              <input
                type="checkbox"
                checked={comboActive}
                onChange={(e) => setComboActive(e.target.checked)}
                className="h-4 w-4 accent-[var(--jc-accent)]"
              />
              <span>Bundle Active</span>
            </label>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#754C62]">Start Date (Optional)</label>
            <input
              type="date"
              value={comboStartsAt}
              onChange={(e) => setComboStartsAt(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#754C62]">Expiry Date (Optional)</label>
            <input
              type="date"
              value={comboExpiresAt}
              onChange={(e) => setComboExpiresAt(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="min-h-[42px] w-full rounded-lg bg-[var(--jc-accent)] font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
        >
          {isBusy ? 'Saving...' : editingComboId ? 'Update Combo Bundle' : 'Publish Combo Offer'}
        </button>
      </form>

      <AdminConfirmDialog
        open={Boolean(deletingCombo)}
        title={`Delete "${deletingCombo?.title ?? ''}"?`}
        description="This combo offer will be removed from the storefront and future bag calculations."
        confirmLabel="Delete Combo"
        busy={isBusy}
        onCancel={() => setDeletingCombo(null)}
        onConfirm={async () => {
          if (!deletingCombo) return;
          setIsBusy(true);
          try {
            await deleteCombo(deletingCombo.id);
            setDeletingCombo(null);
          } finally {
            setIsBusy(false);
          }
        }}
      />
    </div>
  );
}

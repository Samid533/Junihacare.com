import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  Edit3,
  ExternalLink,
  Globe2,
  ImagePlus,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import type { BrandReferencesResponse } from '../services/apiClient';
import type { BrandRecord } from '../types/store';
import {
  normalizeBrandSlug,
  productMatchesBrand,
  sortBrands,
} from '../utils/brandHelpers';

const BANNER_TONE_PRESETS = [
  { label: 'Soft Blush', hex: '#F8DDE9' },
  { label: 'Original Beige', hex: '#EDE9D0' },
  { label: 'Soft Lavender', hex: '#E9E0F2' },
  { label: 'Warm Cream', hex: '#FFF9F5' },
  { label: 'Rose Mist', hex: '#F4E1E8' },
  { label: 'Sandstone', hex: '#EAE4DA' },
];

const BRAND_BANNER_PRESETS = [
  { label: 'Rose Dropper Editorial', url: '/src/assets/images/product_rose_serum_1796322591617.jpg' },
  { label: 'Velvet Lip Editorial', url: '/src/assets/images/product_velvet_liptint_1796322591859.jpg' },
  { label: 'Barrier Cream Editorial', url: '/src/assets/images/product_barrier_cream_1796322592842.jpg' },
  { label: 'Daily Glow Sun Editorial', url: '/src/assets/images/product_glow_sunscreen_1796322592919.jpg' },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function safeWebsiteHref(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

export function AdminBrandManager() {
  const {
    brands,
    products,
    upsertBrand,
    deleteBrand,
    assignBrandProducts,
    resolveBrandRemoval,
    presignMediaUpload,
    openBrandBySlug,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [originFilter, setOriginFilter] = useState<string>('all');

  // Create / Edit Brand Modal State
  const [editingModal, setEditingModal] = useState<{
    mode: 'create' | 'edit';
    brand: BrandRecord;
    slugTouched: boolean;
  } | null>(null);
  const [formError, setFormError] = useState('');
  const [logoNote, setLogoNote] = useState('');
  const [bannerNote, setBannerNote] = useState('');
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Assign / Remove Products Modal State
  const [assigningBrand, setAssigningBrand] = useState<BrandRecord | null>(null);
  const [assignProductSearch, setAssignProductSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [isSavingAssignments, setIsSavingAssignments] = useState(false);

  // Safe Delete / Archive / Reassign Modal State
  const [removalTarget, setRemovalTarget] = useState<{
    brand: BrandRecord;
    references: BrandReferencesResponse;
  } | null>(null);
  const [reassignDestinationId, setReassignDestinationId] = useState('');
  const [isResolvingRemoval, setIsResolvingRemoval] = useState(false);

  const sortedBrands = useMemo(() => sortBrands(brands), [brands]);

  const originOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of brands) {
      if (b.origin.trim()) set.add(b.origin.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [brands]);

  const brandProductCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of brands) {
      map.set(
        b.id,
        products.filter((p) => productMatchesBrand(p, b)).length
      );
    }
    return map;
  }, [brands, products]);

  const filteredBrands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedBrands.filter((b) => {
      if (statusFilter === 'active' && (!b.active || b.archived)) return false;
      if (statusFilter === 'inactive' && (b.active || b.archived)) return false;
      if (statusFilter === 'archived' && !b.archived) return false;
      if (originFilter !== 'all' && b.origin.trim().toLowerCase() !== originFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return `${b.name} ${b.nameBn ?? ''} ${b.slug} ${b.origin} ${b.description} ${b.descriptionBn ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [sortedBrands, searchQuery, statusFilter, originFilter]);

  const openCreateModal = () => {
    const maxOrder = sortedBrands.reduce((max, b) => Math.max(max, b.sortOrder ?? 0), 0);
    setFormError('');
    setLogoNote('');
    setBannerNote('');
    setEditingModal({
      mode: 'create',
      slugTouched: false,
      brand: {
        id: `br-${Date.now()}`,
        slug: '',
        name: '',
        nameBn: '',
        origin: 'South Korea',
        description: '',
        descriptionBn: '',
        logoMark: '',
        logoUrl: '',
        websiteUrl: '',
        bannerTone: '#F8DDE9',
        bannerUrl: '',
        sortOrder: maxOrder + 1,
        active: true,
        archived: false,
        seoTitle: '',
        seoTitleBn: '',
        seoDescription: '',
        seoDescriptionBn: '',
      },
    });
  };

  const openEditModal = (brand: BrandRecord) => {
    setFormError('');
    setLogoNote('');
    setBannerNote('');
    setEditingModal({
      mode: 'edit',
      slugTouched: true,
      brand: {
        ...brand,
        nameBn: brand.nameBn ?? '',
        descriptionBn: brand.descriptionBn ?? '',
        logoUrl: brand.logoUrl ?? '',
        websiteUrl: brand.websiteUrl ?? '',
        bannerUrl: brand.bannerUrl ?? '',
        bannerTone: brand.bannerTone ?? '#F8DDE9',
        seoTitle: brand.seoTitle ?? '',
        seoTitleBn: brand.seoTitleBn ?? '',
        seoDescription: brand.seoDescription ?? '',
        seoDescriptionBn: brand.seoDescriptionBn ?? '',
        archived: Boolean(brand.archived),
      },
    });
  };

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoUrl' | 'bannerUrl'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingModal) return;

    if (
      file.type !== 'image/jpeg' &&
      file.type !== 'image/png' &&
      file.type !== 'image/webp'
    ) {
      setFormError('Please upload a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size <= 0 || file.size > 1_800_000) {
      setFormError('Brand media image must be under 1.8 MB.');
      return;
    }

    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'brand.jpg';
    const descriptor = await presignMediaUpload({
      fileName: cleanName,
      contentType: file.type,
      sizeBytes: file.size,
      folder: 'brands',
    });

    const setNote = field === 'logoUrl' ? setLogoNote : setBannerNote;
    if (descriptor?.publicUrl?.startsWith('https://')) {
      setFormError('');
      setNote(`${descriptor.provider.toUpperCase()}: Ready (${descriptor.objectKey})`);
      setEditingModal((prev) =>
        prev
          ? { ...prev, brand: { ...prev.brand, [field]: descriptor.publicUrl } }
          : prev
      );
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setFormError('');
      setNote('Image uploaded and embedded for storefront display.');
      setEditingModal((prev) =>
        prev ? { ...prev, brand: { ...prev.brand, [field]: dataUrl } } : prev
      );
    } catch {
      setFormError('Could not read the selected image file.');
    }
  };

  const handleSaveBrandModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModal) return;
    setFormError('');

    const draft = editingModal.brand;
    if (!draft.name.trim()) {
      setFormError('English brand name is required.');
      return;
    }
    if (draft.websiteUrl?.trim() && !/^https?:\/\//i.test(draft.websiteUrl.trim())) {
      setFormError('Official website URL must start with https:// or http://.');
      return;
    }

    const finalSlug = normalizeBrandSlug(draft.slug.trim() || draft.name);
    const derivedMark =
      draft.logoMark.trim().toUpperCase() ||
      draft.name
        .trim()
        .replace(/[^A-Za-z0-9 ]/g, '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase() ||
      draft.name.trim().slice(0, 2).toUpperCase();

    setIsSavingForm(true);
    try {
      const result = await upsertBrand({
        ...draft,
        name: draft.name.trim(),
        nameBn: draft.nameBn?.trim() || undefined,
        slug: finalSlug,
        origin: draft.origin.trim() || 'International',
        description:
          draft.description.trim() ||
          `Authentic ${draft.name.trim()} skincare & personal care essentials curated by JUNIHA CARE.`,
        descriptionBn: draft.descriptionBn?.trim() || undefined,
        logoMark: derivedMark,
        logoUrl: draft.logoUrl?.trim() || undefined,
        websiteUrl: draft.websiteUrl?.trim() || undefined,
        bannerUrl: draft.bannerUrl?.trim() || undefined,
        bannerTone: draft.bannerTone || '#F8DDE9',
        sortOrder: Math.max(0, Number(draft.sortOrder) || 0),
        seoTitle: draft.seoTitle?.trim() || undefined,
        seoTitleBn: draft.seoTitleBn?.trim() || undefined,
        seoDescription: draft.seoDescription?.trim() || undefined,
        seoDescriptionBn: draft.seoDescriptionBn?.trim() || undefined,
      });

      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      setEditingModal(null);
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleMoveBrandOrder = async (brand: BrandRecord, dir: -1 | 1) => {
    const idx = sortedBrands.findIndex((b) => b.id === brand.id);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sortedBrands.length) return;
    const neighbor = sortedBrands[swapIdx];
    const currentOrder = brand.sortOrder ?? idx + 1;
    const neighborOrder =
      (neighbor.sortOrder ?? swapIdx + 1) === currentOrder
        ? currentOrder + dir
        : neighbor.sortOrder ?? swapIdx + 1;
    await upsertBrand({ ...brand, sortOrder: neighborOrder });
    await upsertBrand({ ...neighbor, sortOrder: currentOrder });
  };

  const openAssignProducts = (brand: BrandRecord) => {
    const initialSet = new Set(
      products.filter((p) => productMatchesBrand(p, brand)).map((p) => p.id)
    );
    setSelectedProductIds(initialSet);
    setAssignProductSearch('');
    setAssigningBrand(brand);
  };

  const handleSaveProductAssignments = async () => {
    if (!assigningBrand) return;
    setIsSavingAssignments(true);
    try {
      const ok = await assignBrandProducts(
        assigningBrand.id,
        Array.from(selectedProductIds)
      );
      if (ok) setAssigningBrand(null);
    } finally {
      setIsSavingAssignments(false);
    }
  };

  const handleRequestDeleteBrand = async (brand: BrandRecord) => {
    const res = await deleteBrand(brand.id);
    if (res.ok) return;

    if (res.references) {
      const validTargets = sortedBrands.filter((b) => b.id !== brand.id && !b.archived);
      setReassignDestinationId(validTargets[0]?.id ?? '');
      setRemovalTarget({ brand, references: res.references });
    }
  };

  const filteredAssignProducts = useMemo(() => {
    const q = assignProductSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.nameBn ?? ''} ${p.sku ?? ''} ${p.brand} ${p.category} ${p.variants.map((v) => v.sku).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [products, assignProductSearch]);

  const validReassignTargets = useMemo(() => {
    if (!removalTarget) return [];
    return sortedBrands.filter((b) => b.id !== removalTarget.brand.id);
  }, [removalTarget, sortedBrands]);

  return (
    <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
      <div className="flex flex-col justify-between gap-3 border-b border-[#F2F0F1] pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
            <Award className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>Brand Partners &amp; Directory ({brands.length})</span>
          </h2>
          <p className="mt-1 text-xs text-[#754C62]">
            Create, edit, reorder, archive, or safely remove brands with bilingual details, logo &amp;
            banner uploads, SEO metadata, and direct product assignments.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Brand</span>
        </button>
      </div>

      {/* Search & Filter Controls */}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by brand name, Bangla name, origin, slug, or description..."
            aria-label="Search brands"
            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-9 text-xs text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter brands by status"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Hidden / Inactive</option>
            <option value="archived">Archived</option>
          </select>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value)}
            aria-label="Filter brands by origin"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
          >
            <option value="all">All Origins</option>
            {originOptions.map((origin) => (
              <option key={origin} value={origin}>
                {origin}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Brands List */}
      <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
        {filteredBrands.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E9DCE2] bg-[#FFF9F5] p-8 text-center text-xs text-[#754C62]">
            No brands match your current search or filter criteria.
          </div>
        ) : (
          filteredBrands.map((b, idx) => {
            const productCount = brandProductCounts.get(b.id) ?? 0;
            const website = safeWebsiteHref(b.websiteUrl);
            const globalIndex = sortedBrands.findIndex((item) => item.id === b.id);
            const isFirst = globalIndex <= 0;
            const isLast = globalIndex >= sortedBrands.length - 1;

            return (
              <div
                key={b.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center ${
                  b.archived
                    ? 'border-[#E5DCE0] bg-[#FAF7F8] opacity-75'
                    : b.active
                      ? 'border-[#E9DCE2] bg-[#FFF9F5]'
                      : 'border-[#E9DCE2] bg-[#F7F4F5] opacity-85'
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {/* Brand Logo / Monogram */}
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E9DCE2] font-editorial text-sm font-semibold text-[#57243F]"
                    style={{ backgroundColor: b.bannerTone || '#F8DDE9' }}
                  >
                    {b.logoUrl ? (
                      <img
                        src={b.logoUrl}
                        alt={b.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain bg-white p-1"
                      />
                    ) : (
                      <span>{b.logoMark}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-[#57243F]">{b.name}</span>
                      {b.nameBn && (
                        <span className="font-bangla text-xs text-[#754C62]">
                          ({b.nameBn})
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded border border-[#E9DCE2] bg-white px-2 py-0.5 text-[10px] font-medium text-[#754C62]">
                        <Globe2 className="h-2.5 w-2.5" />
                        {b.origin}
                      </span>
                      {b.archived && (
                        <span className="rounded border border-[#D8C5CC] bg-[#EFE8EB] px-2 py-0.5 text-[10px] font-semibold text-[#57243F]">
                          Archived
                        </span>
                      )}
                      {!b.active && !b.archived && (
                        <span className="rounded border border-[#E9DCE2] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#754C62]">
                          Inactive
                        </span>
                      )}
                      {b.bannerUrl && (
                        <span className="rounded border border-[#E9DCE2] bg-white px-1.5 py-0.5 text-[10px] text-[#754C62]">
                          Banner
                        </span>
                      )}
                    </div>

                    <p className="mt-1 line-clamp-1 text-xs text-[#754C62]">{b.description}</p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[#754C62]">
                      <span className="font-mono text-[10px] text-[#8A6779]">
                        /brands/{b.slug}
                      </span>
                      <span>
                        Order: <strong className="text-[#57243F]">{b.sortOrder ?? idx + 1}</strong>
                      </span>
                      <span>
                        Products: <strong className="text-[#57243F]">{productCount}</strong>
                      </span>
                      {website && (
                        <a
                          href={website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--jc-accent)] hover:underline"
                        >
                          <span>Website</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                  <button
                    type="button"
                    disabled={isFirst}
                    onClick={() => handleMoveBrandOrder(b, -1)}
                    title="Move up in display order"
                    aria-label={`Move ${b.name} up`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)] disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isLast}
                    onClick={() => handleMoveBrandOrder(b, 1)}
                    title="Move down in display order"
                    aria-label={`Move ${b.name} down`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)] disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>

                  {b.active && !b.archived && (
                    <button
                      type="button"
                      onClick={() => openBrandBySlug(b.slug)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-[11px] font-medium text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      <span>View Page</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openAssignProducts(b)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-[11px] font-medium text-[#57243F] hover:border-[var(--jc-accent)]"
                  >
                    <Package className="h-3 w-3" />
                    <span>Products ({productCount})</span>
                  </button>

                  {!b.archived && (
                    <button
                      type="button"
                      onClick={() => upsertBrand({ ...b, active: !b.active })}
                      className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold ${
                        b.active
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E9DCE2] bg-white text-[#754C62]'
                      }`}
                    >
                      {b.active ? 'Active' : 'Inactive'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      resolveBrandRemoval(b.id, b.archived ? 'unarchive' : 'archive')
                    }
                    title={b.archived ? 'Restore archived brand' : 'Archive brand'}
                    aria-label={b.archived ? `Restore ${b.name}` : `Archive ${b.name}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-[11px] font-medium text-[#57243F] hover:border-[var(--jc-accent)]"
                  >
                    {b.archived ? (
                      <>
                        <RotateCcw className="h-3 w-3" />
                        <span>Restore</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-3 w-3" />
                        <span>Archive</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(b)}
                    aria-label={`Edit ${b.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRequestDeleteBrand(b)}
                    aria-label={`Delete ${b.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#8A6779] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* CREATE / EDIT BRAND MODAL */}
      {editingModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingModal.mode === 'edit' ? 'Edit Brand' : 'New Brand'}
        >
          <form
            onSubmit={handleSaveBrandModal}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4 sm:px-6">
              <h3 className="font-editorial text-2xl font-semibold text-[#57243F]">
                {editingModal.mode === 'edit' ? 'Edit Brand Partner' : 'Add Brand Partner'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingModal(null)}
                aria-label="Close brand modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              {formError && (
                <div className="rounded-lg border border-[#DF9AA7] bg-[var(--jc-accent-wash)] px-3.5 py-2.5 text-xs font-medium text-[#8C223D]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Brand Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.brand.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setEditingModal((prev) => {
                        if (!prev) return prev;
                        return {
                          ...prev,
                          brand: {
                            ...prev.brand,
                            name: nextName,
                            slug: prev.slugTouched
                              ? prev.brand.slug
                              : normalizeBrandSlug(nextName),
                          },
                        };
                      });
                    }}
                    placeholder="e.g. La Roche-Posay"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Brand Name (Bangla / বাংলা)
                  </label>
                  <input
                    type="text"
                    value={editingModal.brand.nameBn ?? ''}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, brand: { ...prev.brand, nameBn: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="যেমন: লা রোশ-পোজে"
                    className="font-bangla min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    URL Slug (/brands/[slug]) *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.brand.slug}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              slugTouched: true,
                              brand: {
                                ...prev.brand,
                                slug: normalizeBrandSlug(e.target.value),
                              },
                            }
                          : prev
                      )
                    }
                    placeholder="la-roche-posay"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Country of Origin *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.brand.origin}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, brand: { ...prev.brand, origin: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="South Korea / France / USA"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Monogram Fallback (1–4 chars)
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={editingModal.brand.logoMark}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              brand: { ...prev.brand, logoMark: e.target.value.toUpperCase() },
                            }
                          : prev
                      )
                    }
                    placeholder="e.g. LRP"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm uppercase"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingModal.brand.sortOrder}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              brand: {
                                ...prev.brand,
                                sortOrder: Math.max(0, Number(e.target.value) || 0),
                              },
                            }
                          : prev
                      )
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Official Website URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={editingModal.brand.websiteUrl ?? ''}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, brand: { ...prev.brand, websiteUrl: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="https://www.example.com"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Description (English) *
                  </label>
                  <textarea
                    rows={2}
                    value={editingModal.brand.description}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, brand: { ...prev.brand, description: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="Brand heritage, formulation philosophy, and key benefits..."
                    className="w-full rounded-lg border border-[#E9DCE2] bg-white p-3 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Description (Bangla / বাংলা)
                  </label>
                  <textarea
                    rows={2}
                    value={editingModal.brand.descriptionBn ?? ''}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, brand: { ...prev.brand, descriptionBn: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="ব্র্যান্ড সম্পর্কে বাংলা বিবরণ..."
                    className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-white p-3 text-sm"
                  />
                </div>
              </div>

              {/* Brand Logo Upload & Replacement */}
              <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                  <span>Brand Logo Upload / URL (Optional)</span>
                </p>

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div
                    className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E9DCE2]"
                    style={{ backgroundColor: editingModal.brand.bannerTone || '#F8DDE9' }}
                  >
                    {editingModal.brand.logoUrl ? (
                      <img
                        src={editingModal.brand.logoUrl}
                        alt="Brand logo preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain bg-white p-1"
                      />
                    ) : (
                      <span className="font-editorial text-lg font-semibold text-[#57243F]">
                        {editingModal.brand.logoMark || 'JC'}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={editingModal.brand.logoUrl ?? ''}
                        onChange={(e) =>
                          setEditingModal((prev) =>
                            prev
                              ? { ...prev, brand: { ...prev.brand, logoUrl: e.target.value } }
                              : prev
                          )
                        }
                        placeholder="https://... or upload logo image"
                        className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                      />
                      <label className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Logo</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleUploadImage(e, 'logoUrl')}
                          className="hidden"
                        />
                      </label>
                      {editingModal.brand.logoUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setLogoNote('');
                            setEditingModal((prev) =>
                              prev ? { ...prev, brand: { ...prev.brand, logoUrl: '' } } : prev
                            );
                          }}
                          className="min-h-[38px] rounded-lg border border-[#E9DCE2] px-3 text-xs text-[#754C62] hover:text-[var(--jc-accent)]"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    {logoNote && <p className="text-[11px] text-[#754C62]">{logoNote}</p>}
                  </div>
                </div>
              </div>

              {/* Brand Banner Image & Tone */}
              <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
                <p className="text-xs font-semibold text-[#57243F]">
                  Brand Banner Image &amp; Backdrop Tint
                </p>

                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[#754C62]">Backdrop tint:</span>
                    {BANNER_TONE_PRESETS.map((tone) => (
                      <button
                        key={tone.hex}
                        type="button"
                        onClick={() =>
                          setEditingModal((prev) =>
                            prev
                              ? { ...prev, brand: { ...prev.brand, bannerTone: tone.hex } }
                              : prev
                          )
                        }
                        title={tone.label}
                        aria-label={`Select backdrop tint ${tone.label}`}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          editingModal.brand.bannerTone === tone.hex
                            ? 'scale-110 border-[#57243F]'
                            : 'border-[#E9DCE2]'
                        }`}
                        style={{ backgroundColor: tone.hex }}
                      />
                    ))}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={editingModal.brand.bannerUrl ?? ''}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? { ...prev, brand: { ...prev.brand, bannerUrl: e.target.value } }
                            : prev
                        )
                      }
                      placeholder="Optional wide banner image URL or upload below"
                      className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                    />
                    <label className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Banner</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleUploadImage(e, 'bannerUrl')}
                        className="hidden"
                      />
                    </label>
                    {editingModal.brand.bannerUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setBannerNote('');
                          setEditingModal((prev) =>
                            prev ? { ...prev, brand: { ...prev.brand, bannerUrl: '' } } : prev
                          );
                        }}
                        className="min-h-[38px] rounded-lg border border-[#E9DCE2] px-3 text-xs text-[#754C62] hover:text-[var(--jc-accent)]"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {BRAND_BANNER_PRESETS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() =>
                          setEditingModal((prev) =>
                            prev
                              ? { ...prev, brand: { ...prev.brand, bannerUrl: preset.url } }
                              : prev
                          )
                        }
                        className={`rounded-md border px-2 py-1 text-[10px] font-medium ${
                          editingModal.brand.bannerUrl === preset.url
                            ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)] text-[#57243F]'
                            : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  {bannerNote && <p className="text-[11px] text-[#754C62]">{bannerNote}</p>}
                </div>
              </div>

              {/* SEO Metadata */}
              <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
                <p className="text-xs font-semibold text-[#57243F]">
                  SEO Title &amp; Description (English &amp; বাংলা)
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      SEO Title (English)
                    </label>
                    <input
                      type="text"
                      value={editingModal.brand.seoTitle ?? ''}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? { ...prev, brand: { ...prev.brand, seoTitle: e.target.value } }
                            : prev
                        )
                      }
                      placeholder="e.g. COSRX Authentic Products in Bangladesh | JUNIHA CARE"
                      className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      SEO Title (বাংলা)
                    </label>
                    <input
                      type="text"
                      value={editingModal.brand.seoTitleBn ?? ''}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? { ...prev, brand: { ...prev.brand, seoTitleBn: e.target.value } }
                            : prev
                        )
                      }
                      placeholder="বাংলা এসইও শিরোনাম (optional)"
                      className="font-bangla min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      SEO Meta Description (English)
                    </label>
                    <textarea
                      rows={2}
                      value={editingModal.brand.seoDescription ?? ''}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                brand: { ...prev.brand, seoDescription: e.target.value },
                              }
                            : prev
                        )
                      }
                      placeholder="Search engine snippet shown when customers discover this brand page..."
                      className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      SEO Meta Description (বাংলা)
                    </label>
                    <textarea
                      rows={2}
                      value={editingModal.brand.seoDescriptionBn ?? ''}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                brand: { ...prev.brand, seoDescriptionBn: e.target.value },
                              }
                            : prev
                        )
                      }
                      placeholder="বাংলা এসইও বিবরণ (optional)"
                      className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#57243F]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editingModal.brand.active}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, brand: { ...prev.brand, active: e.target.checked } }
                          : prev
                      )
                    }
                    className="h-4 w-4 accent-[var(--jc-accent)]"
                  />
                  <span>Active on Public Brand Directory &amp; Pages</span>
                </label>

                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editingModal.brand.archived)}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              brand: {
                                ...prev.brand,
                                archived: e.target.checked,
                                active: e.target.checked ? false : prev.brand.active,
                              },
                            }
                          : prev
                      )
                    }
                    className="h-4 w-4 accent-[#57243F]"
                  />
                  <span>Archived (Hide from Public Storefront)</span>
                </label>
              </div>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-3 border-t border-[#E9DCE2] bg-white px-5 py-4 sm:px-6">
              <button
                type="button"
                onClick={() => setEditingModal(null)}
                className="min-h-[42px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingForm}
                className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingForm
                  ? 'Saving...'
                  : editingModal.mode === 'edit'
                    ? 'Save Brand'
                    : 'Create Brand'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ASSIGN / REMOVE PRODUCTS MODAL */}
      {assigningBrand && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Assign products to ${assigningBrand.name}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#57243F]">
                  Assign Products to {assigningBrand.name}
                </h3>
                <p className="text-xs text-[#754C62]">
                  {selectedProductIds.size} selected · Unchecked products previously under{' '}
                  {assigningBrand.name} will be marked Unassigned.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssigningBrand(null)}
                aria-label="Close product assignment modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#F2F0F1] bg-white px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
                <input
                  type="search"
                  value={assignProductSearch}
                  onChange={(e) => setAssignProductSearch(e.target.value)}
                  placeholder="Search products by name, current brand, category, or SKU..."
                  className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-9 text-xs text-[#57243F]"
                />
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {filteredAssignProducts.map((p) => {
                const checked = selectedProductIds.has(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                      checked
                        ? 'border-[var(--jc-accent)] bg-white'
                        : 'border-[#E9DCE2] bg-[#FFF9F5]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedProductIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(p.id)) next.delete(p.id);
                            else next.add(p.id);
                            return next;
                          })
                        }
                        className="h-4 w-4 accent-[var(--jc-accent)]"
                      />
                      <div>
                        <p className="text-xs font-semibold text-[#57243F]">{p.name}</p>
                        <p className="text-[11px] text-[#754C62]">
                          Current brand: <strong>{p.brand}</strong> · {p.category}
                        </p>
                      </div>
                    </div>
                    {checked && <Check className="h-4 w-4 shrink-0 text-[var(--jc-accent)]" />}
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-3 border-t border-[#E9DCE2] bg-white px-5 py-4">
              <button
                type="button"
                onClick={() => setAssigningBrand(null)}
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingAssignments}
                onClick={handleSaveProductAssignments}
                className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingAssignments ? 'Saving...' : 'Save Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAFE REMOVAL / ARCHIVE / REASSIGN MODAL */}
      {removalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Safe brand removal for ${removalTarget.brand.name}`}
        >
          <div className="w-full max-w-lg rounded-t-2xl border border-[#E9DCE2] bg-white p-6 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#57243F]">
                  Brand Is Referenced ({removalTarget.brand.name})
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#754C62]">
                  To preserve catalog integrity and order history, brands linked to products or past
                  orders cannot be deleted blindly. Choose a safe option below:
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-3 text-xs">
              <div>
                <span className="text-[#754C62]">Linked products:</span>{' '}
                <strong className="text-[#57243F]">
                  {removalTarget.references.productCount}
                </strong>
              </div>
              <div>
                <span className="text-[#754C62]">Historical order lines:</span>{' '}
                <strong className="text-[#57243F]">
                  {removalTarget.references.orderItemCount}
                </strong>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {/* Option 1: Reassign products */}
              {validReassignTargets.length > 0 && (
                <div className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5">
                  <p className="text-xs font-semibold text-[#57243F]">
                    Reassign {removalTarget.references.productCount} product(s) &amp;{' '}
                    {removalTarget.references.orderItemCount > 0 ? 'Archive' : 'Remove'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#754C62]">
                    Moves linked products to another brand, then removes this brand cleanly (or
                    archives it if past orders exist).
                  </p>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <select
                      value={reassignDestinationId}
                      onChange={(e) => setReassignDestinationId(e.target.value)}
                      className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs text-[#57243F]"
                    >
                      {validReassignTargets.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.origin})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!reassignDestinationId || isResolvingRemoval}
                      onClick={async () => {
                        setIsResolvingRemoval(true);
                        try {
                          const ok = await resolveBrandRemoval(
                            removalTarget.brand.id,
                            'reassign',
                            reassignDestinationId
                          );
                          if (ok) setRemovalTarget(null);
                        } finally {
                          setIsResolvingRemoval(false);
                        }
                      }}
                      className="min-h-[38px] rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
                    >
                      Reassign &amp;{' '}
                      {removalTarget.references.orderItemCount > 0 ? 'Archive' : 'Delete'}
                    </button>
                  </div>
                </div>
              )}

              {/* Option 2: Archive or Deactivate */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={isResolvingRemoval}
                  onClick={async () => {
                    setIsResolvingRemoval(true);
                    try {
                      const ok = await resolveBrandRemoval(
                        removalTarget.brand.id,
                        'deactivate'
                      );
                      if (ok) setRemovalTarget(null);
                    } finally {
                      setIsResolvingRemoval(false);
                    }
                  }}
                  className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                >
                  Deactivate Only
                </button>
                <button
                  type="button"
                  disabled={isResolvingRemoval}
                  onClick={async () => {
                    setIsResolvingRemoval(true);
                    try {
                      const ok = await resolveBrandRemoval(
                        removalTarget.brand.id,
                        'archive'
                      );
                      if (ok) setRemovalTarget(null);
                    } finally {
                      setIsResolvingRemoval(false);
                    }
                  }}
                  className="min-h-[40px] rounded-lg border border-[#57243F] bg-[#57243F] px-3 text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
                >
                  Archive Brand
                </button>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setRemovalTarget(null)}
                className="min-h-[38px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#754C62]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

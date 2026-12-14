import {
  ArrowDown,
  ArrowUp,
  Check,
  Droplets,
  Edit3,
  ExternalLink,
  Feather,
  Flame,
  Heart,
  Layers,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import type { SkinConcernRecord, SkinTypeRecord } from '../types/store';
import {
  normalizeTaxonomySlug,
  productMatchesSkinConcern,
  productMatchesSkinType,
  sortSkinTaxonomy,
} from '../utils/skinTaxonomyHelpers';

const ICON_OPTIONS = [
  { key: 'droplets', label: 'Droplets (Hydration / Oil)', Icon: Droplets },
  { key: 'sun', label: 'Sun (Brightness / UV)', Icon: Sun },
  { key: 'layers', label: 'Layers (Combination / Texture)', Icon: Layers },
  { key: 'feather', label: 'Feather (Sensitive / Gentle)', Icon: Feather },
  { key: 'sparkles', label: 'Sparkles (Glow / Balance)', Icon: Sparkles },
  { key: 'shield', label: 'Shield (Skin Barrier)', Icon: ShieldCheck },
  { key: 'heart', label: 'Heart (Daily Care)', Icon: Heart },
  { key: 'flame', label: 'Flame (Breakouts / Relief)', Icon: Flame },
] as const;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function TaxonomyIcon({ iconKey, className }: { iconKey?: string; className?: string }) {
  const matched = ICON_OPTIONS.find((opt) => opt.key === iconKey) ?? ICON_OPTIONS[0];
  const Icon = matched.Icon;
  return <Icon className={className} aria-hidden="true" />;
}

export function AdminSkinTaxonomyManager({
  initialMode,
}: {
  initialMode?: 'skin-types' | 'skin-concerns';
} = {}) {
  const {
    skinTypes,
    skinConcerns,
    products,
    upsertSkinType,
    assignSkinTypeProducts,
    deleteSkinType,
    upsertSkinConcern,
    assignSkinConcernProducts,
    deleteSkinConcern,
    presignMediaUpload,
    openSkinTypeBySlug,
    openSkinConcernBySlug,
    showToast,
  } = useStore();

  const [mode, setMode] = useState<'skin-types' | 'skin-concerns'>(initialMode ?? 'skin-types');

  useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
    }
  }, [initialMode]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [editingModal, setEditingModal] = useState<{
    kind: 'skin-type' | 'skin-concern';
    action: 'create' | 'edit';
    slugTouched: boolean;
    id: string;
    slug: string;
    name: string;
    nameBn: string;
    description: string;
    descriptionBn: string;
    hint: string;
    imageUrl: string;
    iconKey: string;
    sortOrder: number;
    active: boolean;
  } | null>(null);
  const [formError, setFormError] = useState('');
  const [mediaNote, setMediaNote] = useState('');
  const [isSavingForm, setIsSavingForm] = useState(false);

  const [assignModal, setAssignModal] = useState<{
    kind: 'skin-type' | 'skin-concern';
    recordId: string;
    recordName: string;
  } | null>(null);
  const [assignSearch, setAssignSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [isSavingAssign, setIsSavingAssign] = useState(false);

  const sortedSkinTypes = useMemo(() => sortSkinTaxonomy(skinTypes), [skinTypes]);
  const sortedConcerns = useMemo(() => sortSkinTaxonomy(skinConcerns), [skinConcerns]);

  const skinTypeCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of skinTypes) {
      map.set(st.id, products.filter((p) => productMatchesSkinType(p, st)).length);
    }
    return map;
  }, [skinTypes, products]);

  const concernCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const sc of skinConcerns) {
      map.set(sc.id, products.filter((p) => productMatchesSkinConcern(p, sc)).length);
    }
    return map;
  }, [skinConcerns, products]);

  const filteredSkinTypes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedSkinTypes.filter((st) => {
      if (statusFilter === 'active' && !st.active) return false;
      if (statusFilter === 'inactive' && st.active) return false;
      if (!q) return true;
      return `${st.name} ${st.nameBn} ${st.slug} ${st.description} ${st.descriptionBn ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [sortedSkinTypes, searchQuery, statusFilter]);

  const filteredConcerns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedConcerns.filter((sc) => {
      if (statusFilter === 'active' && !sc.active) return false;
      if (statusFilter === 'inactive' && sc.active) return false;
      if (!q) return true;
      return `${sc.name} ${sc.nameBn} ${sc.slug} ${sc.description} ${sc.descriptionBn ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [sortedConcerns, searchQuery, statusFilter]);

  const openCreateModal = (kind: 'skin-type' | 'skin-concern') => {
    const list = kind === 'skin-type' ? sortedSkinTypes : sortedConcerns;
    const maxOrder = list.reduce((max, item) => Math.max(max, item.sortOrder), 0);
    setFormError('');
    setMediaNote('');
    setEditingModal({
      kind,
      action: 'create',
      slugTouched: false,
      id: `${kind === 'skin-type' ? 'st' : 'sc'}-${Date.now()}`,
      slug: '',
      name: '',
      nameBn: '',
      description: '',
      descriptionBn: '',
      hint: '',
      imageUrl: '',
      iconKey: kind === 'skin-type' ? 'droplets' : 'sparkles',
      sortOrder: maxOrder + 1,
      active: true,
    });
  };

  const openEditSkinType = (st: SkinTypeRecord) => {
    setFormError('');
    setMediaNote('');
    setEditingModal({
      kind: 'skin-type',
      action: 'edit',
      slugTouched: true,
      id: st.id,
      slug: st.slug,
      name: st.name,
      nameBn: st.nameBn,
      description: st.description,
      descriptionBn: st.descriptionBn ?? '',
      hint: st.climateNote ?? '',
      imageUrl: st.imageUrl ?? '',
      iconKey: st.iconKey ?? 'droplets',
      sortOrder: st.sortOrder,
      active: st.active,
    });
  };

  const openEditConcern = (sc: SkinConcernRecord) => {
    setFormError('');
    setMediaNote('');
    setEditingModal({
      kind: 'skin-concern',
      action: 'edit',
      slugTouched: true,
      id: sc.id,
      slug: sc.slug,
      name: sc.name,
      nameBn: sc.nameBn,
      description: sc.description,
      descriptionBn: sc.descriptionBn ?? '',
      hint: sc.routineHint ?? '',
      imageUrl: sc.imageUrl ?? '',
      iconKey: sc.iconKey ?? 'sparkles',
      sortOrder: sc.sortOrder,
      active: sc.active,
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingModal) return;
    if (
      file.type !== 'image/jpeg' &&
      file.type !== 'image/png' &&
      file.type !== 'image/webp'
    ) {
      setFormError('Please select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setFormError('Image size must be under 5 MB.');
      return;
    }

    const folder = editingModal.kind === 'skin-type' ? 'skin-types' : 'skin-concerns';
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'badge.jpg';
    const descriptor = await presignMediaUpload({
      fileName: cleanName,
      contentType: file.type,
      sizeBytes: file.size,
      folder,
    });

    if (descriptor?.publicUrl?.startsWith('https://')) {
      setEditingModal((prev) => (prev ? { ...prev, imageUrl: descriptor.publicUrl } : null));
      setMediaNote(`${descriptor.provider.toUpperCase()}: Uploaded to object storage.`);
      return;
    }

    if (file.size <= 1_800_000) {
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setEditingModal((prev) => (prev ? { ...prev, imageUrl: dataUrl } : null));
        setMediaNote('Attached local image preview (ready for Cloudinary/S3 when configured).');
      } catch {
        setFormError('Unable to read image file.');
      }
    } else {
      setFormError(
        'Local preview uploads must be under 1.8 MB unless Cloudinary/S3 is configured.'
      );
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModal) return;
    setFormError('');

    if (!editingModal.name.trim()) {
      setFormError('English name is required.');
      return;
    }

    const resolvedSlug = normalizeTaxonomySlug(editingModal.slug.trim() || editingModal.name);
    setIsSavingForm(true);
    try {
      if (editingModal.kind === 'skin-type') {
        const res = await upsertSkinType({
          id: editingModal.id,
          slug: resolvedSlug,
          name: editingModal.name.trim(),
          nameBn: editingModal.nameBn.trim(),
          description: editingModal.description.trim(),
          descriptionBn: editingModal.descriptionBn.trim() || undefined,
          climateNote: editingModal.hint.trim() || undefined,
          imageUrl: editingModal.imageUrl.trim() || undefined,
          iconKey: editingModal.iconKey,
          sortOrder: editingModal.sortOrder,
          active: editingModal.active,
        });
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
      } else {
        const res = await upsertSkinConcern({
          id: editingModal.id,
          slug: resolvedSlug,
          name: editingModal.name.trim(),
          nameBn: editingModal.nameBn.trim(),
          description: editingModal.description.trim(),
          descriptionBn: editingModal.descriptionBn.trim() || undefined,
          routineHint: editingModal.hint.trim() || undefined,
          imageUrl: editingModal.imageUrl.trim() || undefined,
          iconKey: editingModal.iconKey,
          sortOrder: editingModal.sortOrder,
          active: editingModal.active,
        });
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
      }
      setEditingModal(null);
    } finally {
      setIsSavingForm(false);
    }
  };

  const moveOrder = async (
    kind: 'skin-type' | 'skin-concern',
    index: number,
    direction: -1 | 1
  ) => {
    const list = kind === 'skin-type' ? sortedSkinTypes : sortedConcerns;
    const target = list[index];
    const neighbor = list[index + direction];
    if (!target || !neighbor) return;

    const targetOrder = target.sortOrder;
    const neighborOrder = neighbor.sortOrder === targetOrder ? targetOrder + direction : neighbor.sortOrder;

    if (kind === 'skin-type') {
      await upsertSkinType({ ...(target as SkinTypeRecord), sortOrder: neighborOrder });
      await upsertSkinType({ ...(neighbor as SkinTypeRecord), sortOrder: targetOrder });
    } else {
      await upsertSkinConcern({ ...(target as SkinConcernRecord), sortOrder: neighborOrder });
      await upsertSkinConcern({ ...(neighbor as SkinConcernRecord), sortOrder: targetOrder });
    }
  };

  const openAssignProducts = (kind: 'skin-type' | 'skin-concern', item: SkinTypeRecord | SkinConcernRecord) => {
    const initialIds = new Set(
      products
        .filter((p) =>
          kind === 'skin-type'
            ? productMatchesSkinType(p, item as SkinTypeRecord)
            : productMatchesSkinConcern(p, item as SkinConcernRecord)
        )
        .map((p) => p.id)
    );
    setSelectedProductIds(initialIds);
    setAssignSearch('');
    setAssignModal({ kind, recordId: item.id, recordName: item.name });
  };

  const handleSaveAssignments = async () => {
    if (!assignModal) return;
    setIsSavingAssign(true);
    try {
      const ids = Array.from(selectedProductIds);
      const ok =
        assignModal.kind === 'skin-type'
          ? await assignSkinTypeProducts(assignModal.recordId, ids)
          : await assignSkinConcernProducts(assignModal.recordId, ids);
      if (ok) {
        setAssignModal(null);
      }
    } finally {
      setIsSavingAssign(false);
    }
  };

  const handleDelete = async (kind: 'skin-type' | 'skin-concern', id: string) => {
    const res =
      kind === 'skin-type' ? await deleteSkinType(id) : await deleteSkinConcern(id);
    if (!res.ok) {
      showToast(res.error, 'error');
    }
  };

  const filteredAssignProducts = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return products.filter((p) =>
      !q
        ? true
        : `${p.name} ${p.brand} ${p.category}`.toLowerCase().includes(q)
    );
  }, [products, assignSearch]);

  const activeList = mode === 'skin-types' ? filteredSkinTypes : filteredConcerns;

  return (
    <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-[#F2F0F1] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#57243F]">
            Skin Types &amp; Skin Concerns
          </h2>
          <p className="mt-1 text-xs text-[#754C62]">
            Manage cosmetic suitability filters, Bangla translations, display order, icons/images,
            and multi-product assignments without medical claims.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-1">
            <button
              type="button"
              onClick={() => setMode('skin-types')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'skin-types'
                  ? 'bg-[#57243F] text-white'
                  : 'text-[#57243F] hover:text-[var(--jc-accent)]'
              }`}
            >
              Skin Types ({skinTypes.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('skin-concerns')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'skin-concerns'
                  ? 'bg-[#57243F] text-white'
                  : 'text-[#57243F] hover:text-[var(--jc-accent)]'
              }`}
            >
              Skin Concerns ({skinConcerns.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal(mode === 'skin-types' ? 'skin-type' : 'skin-concern')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{mode === 'skin-types' ? 'Add Skin Type' : 'Add Skin Concern'}</span>
          </button>
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#754C62]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              mode === 'skin-types'
                ? 'Search skin types (EN / বাংলা / slug)...'
                : 'Search skin concerns (EN / বাংলা / slug)...'
            }
            className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-9 text-xs text-[#57243F]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'active', 'inactive'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium capitalize ${
                statusFilter === status
                  ? 'bg-[#57243F] text-white'
                  : 'border border-[#E9DCE2] bg-white text-[#57243F]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Table List */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-[#E9DCE2]">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
            <tr>
              <th className="px-4 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Visual &amp; Name</th>
              <th className="px-4 py-3 font-medium">Bangla &amp; Slug</th>
              <th className="px-4 py-3 font-medium">Products</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2F0F1] bg-white">
            {activeList.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#754C62]">
                  No matching entries found.
                </td>
              </tr>
            ) : (
              activeList.map((item) => {
                const isType = mode === 'skin-types';
                const kind = isType ? 'skin-type' : 'skin-concern';
                const count = isType
                  ? skinTypeCounts.get(item.id) ?? 0
                  : concernCounts.get(item.id) ?? 0;
                const fullList = isType ? sortedSkinTypes : sortedConcerns;
                const globalIndex = fullList.findIndex((x) => x.id === item.id);

                return (
                  <tr key={item.id} className="hover:bg-[#FFF9F5]/60">
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1">
                        <span className="w-6 font-mono text-[11px] font-semibold text-[#754C62] tabular-nums">
                          {item.sortOrder}
                        </span>
                        <button
                          type="button"
                          disabled={globalIndex <= 0}
                          onClick={() => moveOrder(kind, globalIndex, -1)}
                          aria-label={`Move ${item.name} up`}
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] text-[#57243F] disabled:opacity-30 hover:border-[var(--jc-accent)]"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={globalIndex < 0 || globalIndex >= fullList.length - 1}
                          onClick={() => moveOrder(kind, globalIndex, 1)}
                          aria-label={`Move ${item.name} down`}
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] text-[#57243F] disabled:opacity-30 hover:border-[var(--jc-accent)]"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-lg border border-[#E9DCE2] object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E9DCE2] bg-[#F8DDE9]/55 text-[var(--jc-accent)]">
                            <TaxonomyIcon iconKey={item.iconKey} className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0 max-w-[230px]">
                          <p className="truncate font-semibold text-[#57243F]">{item.name}</p>
                          <p className="truncate text-[11px] text-[#754C62]">{item.description}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <p className="font-medium text-[#57243F]">{item.nameBn || '—'}</p>
                      <p className="font-mono text-[11px] text-[#754C62]">
                        /{isType ? 'skin-types' : 'skin-concerns'}/{item.slug}
                      </p>
                    </td>

                    <td className="px-4 py-3 tabular-nums font-semibold text-[#57243F]">
                      {count}
                    </td>

                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          isType
                            ? upsertSkinType({ ...(item as SkinTypeRecord), active: !item.active })
                            : upsertSkinConcern({
                                ...(item as SkinConcernRecord),
                                active: !item.active,
                              })
                        }
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                          item.active
                            ? 'border-[#C3DEC9] bg-[#EEF8F0] text-[#2F6A41]'
                            : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                        }`}
                      >
                        {item.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            isType
                              ? openSkinTypeBySlug(item.slug)
                              : openSkinConcernBySlug(item.slug)
                          }
                          title="View Public Page"
                          aria-label={`View ${item.name} page`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] text-[#754C62] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openAssignProducts(kind, item)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E9DCE2] px-2.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                        >
                          <Package className="h-3 w-3" />
                          <span>Products</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            isType
                              ? openEditSkinType(item as SkinTypeRecord)
                              : openEditConcern(item as SkinConcernRecord)
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E9DCE2] px-2.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(kind, item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] text-[#8A6779] hover:border-[#E9A3BD] hover:bg-[var(--jc-accent-wash)] hover:text-[var(--jc-accent)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {editingModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveModal}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4 sm:px-6">
              <h3 className="font-editorial text-2xl font-semibold text-[#57243F]">
                {editingModal.action === 'create'
                  ? editingModal.kind === 'skin-type'
                    ? 'Add Skin Type'
                    : 'Add Skin Concern'
                  : editingModal.kind === 'skin-type'
                  ? `Edit Skin Type: ${editingModal.name}`
                  : `Edit Skin Concern: ${editingModal.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingModal(null)}
                aria-label="Close modal"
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
                    English Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              name: val,
                              slug: prev.slugTouched ? prev.slug : normalizeTaxonomySlug(val),
                            }
                          : null
                      );
                    }}
                    placeholder={
                      editingModal.kind === 'skin-type'
                        ? 'e.g. Oily Skin'
                        : 'e.g. Hyperpigmentation'
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Bangla Name (বাংলা নাম)
                  </label>
                  <input
                    type="text"
                    value={editingModal.nameBn}
                    onChange={(e) =>
                      setEditingModal((prev) => (prev ? { ...prev, nameBn: e.target.value } : null))
                    }
                    placeholder="e.g. তৈলাক্ত ত্বক"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    URL Slug *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.slug}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              slugTouched: true,
                              slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
                            }
                          : null
                      )
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={editingModal.sortOrder}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev ? { ...prev, sortOrder: Number(e.target.value) || 0 } : null
                      )
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    {editingModal.kind === 'skin-type'
                      ? 'Texture / Climate Note'
                      : 'Cosmetic Routine Hint'}
                  </label>
                  <input
                    type="text"
                    value={editingModal.hint}
                    onChange={(e) =>
                      setEditingModal((prev) => (prev ? { ...prev, hint: e.target.value } : null))
                    }
                    placeholder={
                      editingModal.kind === 'skin-type'
                        ? 'e.g. Breathable finishes suited for humid weather'
                        : 'e.g. Pair brightening serums with daily broad-spectrum SPF'
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    English Description (Non-medical cosmetic guidance)
                  </label>
                  <textarea
                    rows={2}
                    value={editingModal.description}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev ? { ...prev, description: e.target.value } : null
                      )
                    }
                    className="w-full rounded-lg border border-[#E9DCE2] bg-white p-3 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Bangla Description (বাংলা বিবরণ)
                  </label>
                  <textarea
                    rows={2}
                    value={editingModal.descriptionBn}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev ? { ...prev, descriptionBn: e.target.value } : null
                      )
                    }
                    className="w-full rounded-lg border border-[#E9DCE2] bg-white p-3 text-sm"
                  />
                </div>

                {/* Icon Picker */}
                <div className="sm:col-span-2 rounded-xl border border-[#E9DCE2] bg-white p-4">
                  <p className="mb-2 text-xs font-semibold text-[#57243F]">Badge Icon</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {ICON_OPTIONS.map((opt) => {
                      const active = editingModal.iconKey === opt.key;
                      const Icon = opt.Icon;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setEditingModal((prev) =>
                              prev ? { ...prev, iconKey: opt.key } : null
                            )
                          }
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium ${
                            active
                              ? 'border-[var(--jc-accent)] bg-[#F8DDE9]/75 text-[#57243F]'
                              : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--jc-accent)]" />
                          <span className="truncate">{opt.label.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Image Upload */}
                <div className="sm:col-span-2 rounded-xl border border-[#E9DCE2] bg-white p-4">
                  <p className="mb-2 text-xs font-semibold text-[#57243F]">
                    Optional Custom Image (overrides icon on storefront cards)
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={editingModal.imageUrl}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev ? { ...prev, imageUrl: e.target.value } : null
                        )
                      }
                      placeholder="https://... or upload JPEG/PNG/WebP"
                      className="min-h-[40px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                    />
                    <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3.5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                    {editingModal.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingModal((prev) => (prev ? { ...prev, imageUrl: '' } : null))
                        }
                        className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-3 text-xs font-medium text-[#754C62] hover:text-[#57243F]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {mediaNote && <p className="mt-1.5 text-[11px] text-[#754C62]">{mediaNote}</p>}
                  {editingModal.imageUrl && (
                    <div className="mt-3 flex items-center gap-3">
                      <img
                        src={editingModal.imageUrl}
                        alt={editingModal.name || 'Preview'}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-xl border border-[#E9DCE2] object-cover"
                      />
                      <span className="text-[11px] text-[#754C62]">Live badge preview</span>
                    </div>
                  )}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#57243F]">
                <input
                  type="checkbox"
                  checked={editingModal.active}
                  onChange={(e) =>
                    setEditingModal((prev) =>
                      prev ? { ...prev, active: e.target.checked } : null
                    )
                  }
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Active &amp; visible on public storefront</span>
              </label>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-3 border-t border-[#E9DCE2] bg-white px-5 py-4 sm:px-6">
              <button
                type="button"
                onClick={() => setEditingModal(null)}
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingForm}
                className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingForm ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Products Modal */}
      {assignModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#57243F]">
                  Assign Products to {assignModal.recordName}
                </h3>
                <p className="text-[11px] text-[#754C62]">
                  {selectedProductIds.size} selected (multiple selections supported per product)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModal(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#E9DCE2] bg-white px-5 py-3">
              <input
                type="search"
                value={assignSearch}
                onChange={(e) => setAssignSearch(e.target.value)}
                placeholder="Filter products by name, brand, or category..."
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
              />
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {filteredAssignProducts.map((prod) => {
                const checked = selectedProductIds.has(prod.id);
                return (
                  <label
                    key={prod.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-xs transition-colors ${
                      checked
                        ? 'border-[var(--jc-accent)] bg-white'
                        : 'border-[#E9DCE2] bg-white/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedProductIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(prod.id)) next.delete(prod.id);
                            else next.add(prod.id);
                            return next;
                          })
                        }
                        className="h-4 w-4 accent-[var(--jc-accent)]"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#57243F]">{prod.name}</p>
                        <p className="truncate text-[11px] text-[#754C62]">
                          {prod.brand} · {prod.category}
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
                onClick={() => setAssignModal(null)}
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingAssign}
                onClick={handleSaveAssignments}
                className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingAssign ? 'Updating...' : 'Save Product Links'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

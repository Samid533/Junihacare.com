import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  FolderPlus,
  FolderTree,
  ImagePlus,
  Layers,
  Package,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import type { CategoryReferencesResponse } from '../services/apiClient';
import type { CategoryRecord } from '../types/store';
import {
  flattenCategoryTree,
  getDescendantIds,
  normalizeCategorySlug,
  productMatchesCategory,
} from '../utils/categoryTree';

const CATEGORY_VISUAL_PRESETS = [
  { label: 'Rose Serum Studio', url: '/src/assets/images/product_rose_serum_1796322591617.jpg' },
  { label: 'Velvet Lip Studio', url: '/src/assets/images/product_velvet_liptint_1796322591859.jpg' },
  { label: 'Barrier Cream Studio', url: '/src/assets/images/product_barrier_cream_1796322592842.jpg' },
  { label: 'Sunscreen Studio', url: '/src/assets/images/product_glow_sunscreen_1796322592919.jpg' },
  { label: 'Petal Blush Studio', url: '/src/assets/images/product_petal_blush_1796322593397.jpg' },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminCategoryManager() {
  const {
    categories,
    products,
    upsertCategory,
    deleteCategory,
    assignCategoryProducts,
    resolveCategoryRemoval,
    presignMediaUpload,
    openCategoryBySlug,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | 'root' | 'sub'>('all');

  // Create / Edit Category Modal State
  const [editingModal, setEditingModal] = useState<{
    mode: 'create' | 'edit';
    category: CategoryRecord;
    slugTouched: boolean;
  } | null>(null);
  const [formError, setFormError] = useState('');
  const [mediaNote, setMediaNote] = useState('');
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Assign / Remove Products Modal State
  const [assigningCategory, setAssigningCategory] = useState<CategoryRecord | null>(null);
  const [assignProductSearch, setAssignProductSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [isSavingAssignments, setIsSavingAssignments] = useState(false);

  // Safe Delete / Reassignment Modal State
  const [removalTarget, setRemovalTarget] = useState<{
    category: CategoryRecord;
    references: CategoryReferencesResponse;
  } | null>(null);
  const [reassignDestinationId, setReassignDestinationId] = useState('');
  const [isResolvingRemoval, setIsResolvingRemoval] = useState(false);

  const flattenedTree = useMemo(() => flattenCategoryTree(categories), [categories]);

  const directProductCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of categories) {
      map.set(
        cat.id,
        products.filter((p) => productMatchesCategory(p, cat)).length
      );
    }
    return map;
  }, [categories, products]);

  const directChildCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of categories) {
      if (cat.parentId) {
        map.set(cat.parentId, (map.get(cat.parentId) ?? 0) + 1);
      }
    }
    return map;
  }, [categories]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return flattenedTree.filter(({ category, depth }) => {
      if (statusFilter === 'active' && !category.active) return false;
      if (statusFilter === 'inactive' && category.active) return false;
      if (levelFilter === 'root' && depth > 0) return false;
      if (levelFilter === 'sub' && depth === 0) return false;
      if (!q) return true;
      return `${category.name} ${category.nameBn} ${category.slug} ${category.description ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [flattenedTree, searchQuery, statusFilter, levelFilter]);

  const openCreateModal = (parentId: string | null = null) => {
    const siblingCount = categories.filter((c) => (c.parentId ?? null) === parentId).length;
    setFormError('');
    setMediaNote('');
    setEditingModal({
      mode: 'create',
      slugTouched: false,
      category: {
        id: `cat-${Date.now()}`,
        slug: '',
        name: '',
        nameBn: '',
        description: '',
        descriptionBn: '',
        imageUrl: '',
        parentId,
        sortOrder: siblingCount + 1,
        active: true,
        seoTitle: '',
        seoTitleBn: '',
        seoDescription: '',
        seoDescriptionBn: '',
      },
    });
  };

  const openEditModal = (cat: CategoryRecord) => {
    setFormError('');
    setMediaNote('');
    setEditingModal({
      mode: 'edit',
      slugTouched: true,
      category: {
        ...cat,
        description: cat.description ?? '',
        descriptionBn: cat.descriptionBn ?? '',
        imageUrl: cat.imageUrl ?? '',
        parentId: cat.parentId ?? null,
        seoTitle: cat.seoTitle ?? '',
        seoTitleBn: cat.seoTitleBn ?? '',
        seoDescription: cat.seoDescription ?? '',
        seoDescriptionBn: cat.seoDescriptionBn ?? '',
      },
    });
  };

  const excludedParentIds = useMemo(() => {
    if (!editingModal || editingModal.mode === 'create') return new Set<string>();
    const desc = getDescendantIds(categories, editingModal.category.id);
    desc.add(editingModal.category.id);
    return desc;
  }, [editingModal, categories]);

  const handleCategoryImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      setFormError('Category image must be under 1.8 MB.');
      return;
    }

    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'category.jpg';
    const descriptor = await presignMediaUpload({
      fileName: cleanName,
      contentType: file.type,
      sizeBytes: file.size,
      folder: 'categories',
    });

    if (descriptor?.publicUrl?.startsWith('https://')) {
      setFormError('');
      setMediaNote(`${descriptor.provider.toUpperCase()}: Ready (${descriptor.objectKey})`);
      setEditingModal((prev) =>
        prev ? { ...prev, category: { ...prev.category, imageUrl: descriptor.publicUrl } } : prev
      );
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setFormError('');
      setMediaNote('Image uploaded and embedded for storefront display.');
      setEditingModal((prev) =>
        prev ? { ...prev, category: { ...prev.category, imageUrl: dataUrl } } : prev
      );
    } catch {
      setFormError('Could not read the selected image file.');
    }
  };

  const handleSaveCategoryModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModal) return;
    setFormError('');

    const draft = editingModal.category;
    if (!draft.name.trim()) {
      setFormError('English category name is required.');
      return;
    }

    const finalSlug = normalizeCategorySlug(draft.slug.trim() || draft.name);
    setIsSavingForm(true);
    try {
      const result = await upsertCategory({
        ...draft,
        name: draft.name.trim(),
        nameBn: draft.nameBn.trim(),
        slug: finalSlug,
        description: draft.description?.trim() ?? '',
        descriptionBn: draft.descriptionBn?.trim() || undefined,
        imageUrl: draft.imageUrl?.trim() || undefined,
        parentId: draft.parentId || null,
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

  const handleMoveSibling = async (cat: CategoryRecord, dir: -1 | 1) => {
    const siblings = categories
      .filter((c) => (c.parentId ?? null) === (cat.parentId ?? null))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    const idx = siblings.findIndex((s) => s.id === cat.id);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;
    const neighbor = siblings[swapIdx];
    const currentOrder = cat.sortOrder;
    const neighborOrder =
      neighbor.sortOrder === currentOrder
        ? currentOrder + dir
        : neighbor.sortOrder;
    await upsertCategory({ ...cat, sortOrder: neighborOrder });
    await upsertCategory({ ...neighbor, sortOrder: currentOrder });
  };

  const openAssignProducts = (cat: CategoryRecord) => {
    const initialSet = new Set(
      products.filter((p) => productMatchesCategory(p, cat)).map((p) => p.id)
    );
    setSelectedProductIds(initialSet);
    setAssignProductSearch('');
    setAssigningCategory(cat);
  };

  const handleSaveProductAssignments = async () => {
    if (!assigningCategory) return;
    setIsSavingAssignments(true);
    try {
      const ok = await assignCategoryProducts(
        assigningCategory.id,
        Array.from(selectedProductIds)
      );
      if (ok) setAssigningCategory(null);
    } finally {
      setIsSavingAssignments(false);
    }
  };

  const handleRequestDeleteCategory = async (cat: CategoryRecord) => {
    const res = await deleteCategory(cat.id);
    if (res.ok) return;

    if (res.references) {
      const excluded = getDescendantIds(categories, cat.id);
      excluded.add(cat.id);
      const validTargets = flattenedTree.filter(
        ({ category }) => !excluded.has(category.id)
      );
      setReassignDestinationId(validTargets[0]?.category.id ?? '');
      setRemovalTarget({ category: cat, references: res.references });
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
    const excluded = getDescendantIds(categories, removalTarget.category.id);
    excluded.add(removalTarget.category.id);
    return flattenedTree.filter(({ category }) => !excluded.has(category.id));
  }, [removalTarget, categories, flattenedTree]);

  return (
    <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
      <div className="flex flex-col justify-between gap-3 border-b border-[#F2F0F1] pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
            <FolderTree className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>Categories &amp; Nested Subcategories ({categories.length})</span>
          </h2>
          <p className="mt-1 text-xs text-[#754C62]">
            Create unlimited nested subcategories, edit bilingual labels, upload images, reorder
            sibling display order, and assign products directly.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal(null)}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Category</span>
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
            placeholder="Search by English/Bangla name, slug, or description..."
            aria-label="Search categories"
            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-9 text-xs text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter categories by status"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive / Hidden</option>
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as typeof levelFilter)}
            aria-label="Filter categories by hierarchy level"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F]"
          >
            <option value="all">All Levels</option>
            <option value="root">Top-Level Only</option>
            <option value="sub">Subcategories Only</option>
          </select>
        </div>
      </div>

      {/* Category Tree Table */}
      <div className="mt-4 space-y-2">
        {filteredRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E9DCE2] bg-[#FFF9F5] p-8 text-center text-xs text-[#754C62]">
            No categories match your current search or filter criteria.
          </div>
        ) : (
          filteredRows.map(({ category, depth, breadcrumbLabel }) => {
            const prodCount = directProductCounts.get(category.id) ?? 0;
            const childCount = directChildCounts.get(category.id) ?? 0;
            const siblings = categories
              .filter((c) => (c.parentId ?? null) === (category.parentId ?? null))
              .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
            const siblingIdx = siblings.findIndex((s) => s.id === category.id);

            return (
              <div
                key={category.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#F2F0F1] bg-[#FFF9F5]/75 p-3 transition-colors hover:border-[#E9A3BD] md:flex-row md:items-center"
                style={{
                  marginLeft: depth > 0 && levelFilter === 'all' && !searchQuery ? `${Math.min(depth, 4) * 20}px` : undefined,
                }}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {category.imageUrl ? (
                    <img
                      src={category.imageUrl}
                      alt={category.name}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 shrink-0 rounded-lg border border-[#E9DCE2] object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#E9DCE2] bg-white font-editorial text-xs font-semibold text-[#57243F]">
                      {category.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {depth > 0 && (
                        <span className="text-[11px] text-[#754C62]" aria-hidden="true">
                          └
                        </span>
                      )}
                      <span className="font-semibold text-[#57243F]">{category.name}</span>
                      {category.nameBn && (
                        <span className="text-[#754C62]">({category.nameBn})</span>
                      )}
                      <button
                        type="button"
                        onClick={() => openCategoryBySlug(category.slug)}
                        className="font-mono text-[10px] text-[var(--jc-accent)] hover:underline"
                      >
                        /categories/{category.slug}
                      </button>
                    </div>

                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#754C62]">
                      {depth > 0 && <span>{breadcrumbLabel} ·</span>}
                      <span className="tabular-nums">Order #{category.sortOrder}</span>
                      <span>· {prodCount} products</span>
                      {childCount > 0 && <span>· {childCount} subcategories</span>}
                    </div>

                    {category.description && (
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[#754C62]">
                        {category.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={siblingIdx <= 0}
                    onClick={() => handleMoveSibling(category, -1)}
                    aria-label={`Move ${category.name} up`}
                    title="Move up"
                    className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] bg-white disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={siblingIdx < 0 || siblingIdx >= siblings.length - 1}
                    onClick={() => handleMoveSibling(category, 1)}
                    aria-label={`Move ${category.name} down`}
                    title="Move down"
                    className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] bg-white disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => openAssignProducts(category)}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#E9DCE2] bg-white px-2 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                  >
                    <Package className="h-3 w-3 text-[var(--jc-accent)]" />
                    <span>Products ({prodCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCreateModal(category.id)}
                    title={`Add subcategory under ${category.name}`}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#E9DCE2] bg-white px-2 text-[11px] font-medium text-[#57243F] hover:border-[var(--jc-accent)]"
                  >
                    <FolderPlus className="h-3 w-3 text-[var(--jc-accent)]" />
                    <span>+ Sub</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(category)}
                    aria-label={`Edit ${category.name}`}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#E9DCE2] bg-white px-2 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => upsertCategory({ ...category, active: !category.active })}
                    className={`h-7 rounded border px-2 text-[10px] font-semibold ${
                      category.active
                        ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                        : 'border-[#E9DCE2] bg-white text-[#754C62]'
                    }`}
                  >
                    {category.active ? 'Active' : 'Inactive'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRequestDeleteCategory(category)}
                    aria-label={`Delete or archive ${category.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] bg-white text-[#8A6779] hover:border-[#E9A3BD] hover:bg-[var(--jc-accent-wash)] hover:text-[var(--jc-accent)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* CREATE / EDIT CATEGORY MODAL */}
      {editingModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingModal.mode === 'edit' ? 'Edit Category' : 'Create Category'}
        >
          <form
            onSubmit={handleSaveCategoryModal}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <h3 className="font-editorial text-2xl font-semibold text-[#57243F]">
                {editingModal.mode === 'edit'
                  ? `Edit Category: ${editingModal.category.name}`
                  : editingModal.category.parentId
                  ? 'Create Nested Subcategory'
                  : 'Create Category'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingModal(null)}
                aria-label="Close category modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#DF9AA7] bg-[var(--jc-accent-wash)] px-3.5 py-2.5 text-xs font-medium text-[#8C223D]"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    English Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.category.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingModal((prev) => {
                        if (!prev) return prev;
                        return {
                          ...prev,
                          category: {
                            ...prev.category,
                            name: val,
                            slug: prev.slugTouched
                              ? prev.category.slug
                              : normalizeCategorySlug(val),
                          },
                        };
                      });
                    }}
                    placeholder="e.g. Vitamin C Serums"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Bangla Name (বাংলা নাম)
                  </label>
                  <input
                    type="text"
                    value={editingModal.category.nameBn}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? { ...prev, category: { ...prev.category, nameBn: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="e.g. ভিটামিন সি সিরাম"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    URL Slug *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingModal.category.slug}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              slugTouched: true,
                              category: {
                                ...prev.category,
                                slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                              },
                            }
                          : prev
                      )
                    }
                    placeholder="vitamin-c-serums"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs text-[#57243F]"
                  />
                  <p className="mt-1 text-[10px] text-[#754C62]">
                    Route: /categories/{editingModal.category.slug || 'slug'}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Parent Category (Unlimited Nesting)
                  </label>
                  <select
                    value={editingModal.category.parentId ?? ''}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              category: {
                                ...prev.category,
                                parentId: e.target.value || null,
                              },
                            }
                          : prev
                      )
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                  >
                    <option value="">Top-Level Category (No Parent)</option>
                    {flattenedTree
                      .filter(({ category }) => !excludedParentIds.has(category.id))
                      .map(({ category, breadcrumbLabel }) => (
                        <option key={category.id} value={category.id}>
                          {breadcrumbLabel}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Category Description (English)
                  </label>
                  <textarea
                    rows={2}
                    value={editingModal.category.description ?? ''}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              category: { ...prev.category, description: e.target.value },
                            }
                          : prev
                      )
                    }
                    placeholder="Short editorial overview shown on /categories/[slug]"
                    className="w-full rounded-lg border border-[#E9DCE2] bg-white p-2.5 text-xs text-[#57243F]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Category Description (বাংলা)
                  </label>
                  <textarea
                    rows={2}
                    value={editingModal.category.descriptionBn ?? ''}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              category: { ...prev.category, descriptionBn: e.target.value },
                            }
                          : prev
                      )
                    }
                    placeholder="বিভাগের বাংলা বিবরণ (optional)"
                    className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-white p-2.5 text-xs text-[#57243F]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Category Banner / Thumbnail Image
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={editingModal.category.imageUrl ?? ''}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                category: { ...prev.category, imageUrl: e.target.value },
                              }
                            : prev
                        )
                      }
                      placeholder="https://... or upload an image file"
                      className="min-h-[40px] flex-1 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                    />
                    <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Image</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleCategoryImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {CATEGORY_VISUAL_PRESETS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() =>
                          setEditingModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  category: { ...prev.category, imageUrl: preset.url },
                                }
                              : prev
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#E9DCE2] bg-white px-2 py-1 text-[10px] font-medium text-[#57243F] hover:border-[var(--jc-accent)]"
                      >
                        <ImagePlus className="h-3 w-3 text-[var(--jc-accent)]" />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                    {editingModal.category.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  category: { ...prev.category, imageUrl: '' },
                                }
                              : prev
                          )
                        }
                        className="rounded border border-[#E9DCE2] bg-white px-2 py-1 text-[10px] font-medium text-[#8C223D]"
                      >
                        Remove Image
                      </button>
                    )}
                  </div>

                  {editingModal.category.imageUrl && (
                    <div className="mt-2 flex items-center gap-3 rounded-lg border border-[#E9DCE2] bg-white p-2">
                      <img
                        src={editingModal.category.imageUrl}
                        alt="Category preview"
                        className="h-12 w-16 rounded object-cover"
                      />
                      <span className="text-[11px] text-[#754C62]">
                        {mediaNote || 'Current category visual ready'}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={editingModal.category.sortOrder}
                    onChange={(e) =>
                      setEditingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              category: {
                                ...prev.category,
                                sortOrder: Math.max(0, Number(e.target.value) || 0),
                              },
                            }
                          : prev
                      )
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs tabular-nums"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#57243F]">
                    <input
                      type="checkbox"
                      checked={editingModal.category.active}
                      onChange={(e) =>
                        setEditingModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                category: { ...prev.category, active: e.target.checked },
                              }
                            : prev
                        )
                      }
                      className="h-4 w-4 accent-[var(--jc-accent)]"
                    />
                    <span>Active &amp; visible on public storefront</span>
                  </label>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[#E9DCE2] bg-white p-3.5 sm:col-span-2">
                  <p className="text-xs font-semibold text-[#57243F]">
                    SEO Metadata (English &amp; বাংলা)
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        SEO Title (English)
                      </label>
                      <input
                        type="text"
                        value={editingModal.category.seoTitle ?? ''}
                        onChange={(e) =>
                          setEditingModal((prev) =>
                            prev
                              ? { ...prev, category: { ...prev.category, seoTitle: e.target.value } }
                              : prev
                          )
                        }
                        placeholder="e.g. Serums & Essences | Juniha Care"
                        className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        SEO Title (বাংলা)
                      </label>
                      <input
                        type="text"
                        value={editingModal.category.seoTitleBn ?? ''}
                        onChange={(e) =>
                          setEditingModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  category: { ...prev.category, seoTitleBn: e.target.value },
                                }
                              : prev
                          )
                        }
                        placeholder="বাংলা এসইও শিরোনাম (optional)"
                        className="font-bangla min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        SEO Description (English)
                      </label>
                      <input
                        type="text"
                        value={editingModal.category.seoDescription ?? ''}
                        onChange={(e) =>
                          setEditingModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  category: { ...prev.category, seoDescription: e.target.value },
                                }
                              : prev
                          )
                        }
                        placeholder="Search meta description..."
                        className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        SEO Description (বাংলা)
                      </label>
                      <input
                        type="text"
                        value={editingModal.category.seoDescriptionBn ?? ''}
                        onChange={(e) =>
                          setEditingModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  category: { ...prev.category, seoDescriptionBn: e.target.value },
                                }
                              : prev
                          )
                        }
                        placeholder="বাংলা এসইও বিবরণ (optional)"
                        className="font-bangla min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[#E9DCE2] bg-white px-5 py-3.5">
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
                className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingForm
                  ? 'Saving...'
                  : editingModal.mode === 'edit'
                  ? 'Save Changes'
                  : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ASSIGN & REMOVE PRODUCTS MODAL */}
      {assigningCategory && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Assign products to ${assigningCategory.name}`}
        >
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <div>
                <p className="text-[11px] font-medium text-[var(--jc-accent)]">
                  Product Assignments
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#57243F]">
                  {assigningCategory.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAssigningCategory(null)}
                aria-label="Close product assignment modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#E9DCE2] bg-white px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
                  <input
                    type="search"
                    value={assignProductSearch}
                    onChange={(e) => setAssignProductSearch(e.target.value)}
                    placeholder="Filter products by name or brand..."
                    className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-9 text-xs"
                  />
                </div>
                <span className="text-xs font-medium text-[#754C62] tabular-nums">
                  {selectedProductIds.size} selected
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-4">
              {filteredAssignProducts.map((prod) => {
                const checked = selectedProductIds.has(prod.id);
                return (
                  <label
                    key={prod.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-xs transition-colors ${
                      checked
                        ? 'border-[var(--jc-accent)] bg-[#F8DDE9]/45'
                        : 'border-[#E9DCE2] bg-white hover:border-[#E9A3BD]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedProductIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(prod.id)) next.delete(prod.id);
                            else next.add(prod.id);
                            return next;
                          });
                        }}
                        className="h-4 w-4 accent-[var(--jc-accent)]"
                      />
                      <div>
                        <p className="font-semibold text-[#57243F]">{prod.name}</p>
                        <p className="text-[11px] text-[#754C62]">
                          {prod.brand} · Primary: {prod.category}
                          {!prod.active && ' · Hidden'}
                        </p>
                      </div>
                    </div>
                    {checked && <Check className="h-4 w-4 shrink-0 text-[var(--jc-accent)]" />}
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E9DCE2] bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => setAssigningCategory(null)}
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
                {isSavingAssignments ? 'Saving...' : 'Save Assigned Products'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAFE DEACTIVATION / REASSIGNMENT DIALOG FOR REFERENCED CATEGORIES */}
      {removalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Safe Category Removal Options"
        >
          <div className="w-full max-w-lg rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] p-6 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-editorial text-2xl font-semibold text-[#57243F]">
                  “{removalTarget.category.name}” Cannot Be Deleted
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#754C62]">
                  To protect catalog consistency and historical order records, referenced categories
                  cannot be permanently deleted directly:
                </p>
                <ul className="mt-2 space-y-0.5 text-xs font-medium text-[#57243F]">
                  <li>· Assigned products: {removalTarget.references.productCount}</li>
                  <li>· Nested subcategories: {removalTarget.references.childCount}</li>
                  <li>· Historical order items: {removalTarget.references.orderItemCount}</li>
                </ul>
              </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-[#E9DCE2] pt-4">
              <div className="rounded-xl border border-[#E9DCE2] bg-white p-3.5">
                <p className="text-xs font-semibold text-[#57243F]">
                  Option 1: Deactivate Category (Recommended)
                </p>
                <p className="mt-0.5 text-[11px] text-[#754C62]">
                  Hides the category from customers while keeping all products and historical order
                  links intact.
                </p>
                <button
                  type="button"
                  disabled={isResolvingRemoval}
                  onClick={async () => {
                    setIsResolvingRemoval(true);
                    try {
                      const ok = await resolveCategoryRemoval(
                        removalTarget.category.id,
                        'deactivate'
                      );
                      if (ok) setRemovalTarget(null);
                    } finally {
                      setIsResolvingRemoval(false);
                    }
                  }}
                  className="mt-2.5 min-h-[36px] rounded-lg bg-[#57243F] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
                >
                  Deactivate Category
                </button>
              </div>

              {validReassignTargets.length > 0 && (
                <div className="rounded-xl border border-[#E9DCE2] bg-white p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                    <Layers className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                    <span>Option 2: Safely Reassign Products &amp; Subcategories</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#754C62]">
                    Moves all products and subcategories to your chosen destination category.
                    {removalTarget.references.orderItemCount > 0
                      ? ' Historical order references will keep this record archived safely.'
                      : ''}
                  </p>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <select
                      value={reassignDestinationId}
                      onChange={(e) => setReassignDestinationId(e.target.value)}
                      className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
                    >
                      {validReassignTargets.map(({ category, breadcrumbLabel }) => (
                        <option key={category.id} value={category.id}>
                          {breadcrumbLabel}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isResolvingRemoval || !reassignDestinationId}
                      onClick={async () => {
                        setIsResolvingRemoval(true);
                        try {
                          const ok = await resolveCategoryRemoval(
                            removalTarget.category.id,
                            'reassign',
                            reassignDestinationId
                          );
                          if (ok) setRemovalTarget(null);
                        } finally {
                          setIsResolvingRemoval(false);
                        }
                      }}
                      className="min-h-[38px] shrink-0 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
                    >
                      Reassign &amp; Remove
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setRemovalTarget(null)}
                className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-4 text-xs font-semibold text-[#57243F]"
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

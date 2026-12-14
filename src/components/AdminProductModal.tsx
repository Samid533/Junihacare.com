import {
  ArrowDown,
  ArrowUp,
  Eye,
  ImagePlus,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ProductMutationResult, useStore } from '../context/StoreContext';
import {
  IllustrationStyle,
  Product,
  ProductCategory,
  ProductImage,
  ProductStatus,
  ProductVariant,
  VariantOptionType,
} from '../types/store';
import { flattenCategoryTree } from '../utils/categoryTree';
import { formatBdt, slugify } from '../utils/format';
import {
  getDiscountPercentage,
  getOrderedProductImages,
  productUsesVariants,
  resolveProductStatus,
} from '../utils/productHelpers';
import {
  productMatchesSkinConcern,
  productMatchesSkinType,
  sortSkinTaxonomy,
} from '../utils/skinTaxonomyHelpers';

interface AdminProductModalProps {
  initialProduct?: Product | null;
  onClose: () => void;
  onSave: (
    product: Product
  ) => Promise<ProductMutationResult | void> | ProductMutationResult | void;
}

const VISUAL_PRESETS: { label: string; imageUrl?: string; illustrationStyle?: IllustrationStyle }[] = [
  {
    label: 'Studio Photo: Rose Dropper Serum',
    imageUrl: '/src/assets/images/product_rose_serum_1796322591617.jpg',
  },
  {
    label: 'Studio Photo: Velvet Lip Tint',
    imageUrl: '/src/assets/images/product_velvet_liptint_1796322591859.jpg',
  },
  {
    label: 'Studio Photo: Barrier Moisturizer Jar',
    imageUrl: '/src/assets/images/product_barrier_cream_1796322592842.jpg',
  },
  {
    label: 'Studio Photo: Daily Glow Sunscreen',
    imageUrl: '/src/assets/images/product_glow_sunscreen_1796322592919.jpg',
  },
  {
    label: 'Studio Photo: Embossed Petal Blush',
    imageUrl: '/src/assets/images/product_petal_blush_1796322593397.jpg',
  },
  { label: 'Editorial Bottle: Hydrating Essence', illustrationStyle: 'essence' },
  { label: 'Editorial Bottle: Gentle Cleanser', illustrationStyle: 'toner' },
  { label: 'Editorial Jar: Berry Lip Mask', illustrationStyle: 'lipmask' },
  { label: 'Editorial Bottle: Exfoliating Toner', illustrationStyle: 'balm' },
  { label: 'Editorial Bottle: Silk Hair Elixir', illustrationStyle: 'hairoil' },
];

const OPTION_TYPES: VariantOptionType[] = ['Size', 'Volume', 'Shade', 'Package Option'];

function isoToDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function datetimeLocalToIso(val: string): string | undefined {
  if (!val.trim()) return undefined;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function AdminProductModal({ initialProduct, onClose, onSave }: AdminProductModalProps) {
  const {
    settings,
    categories,
    brands,
    skinTypes: dbSkinTypes,
    skinConcerns: dbConcerns,
    presignMediaUpload,
    openProductPreviewModal,
    hasAdminPermission,
  } = useStore();

  const canViewCost = hasAdminPermission('reports.profit');
  const isEditing = Boolean(initialProduct);
  const sortedDbSkinTypes = sortSkinTaxonomy(dbSkinTypes);
  const sortedDbConcerns = sortSkinTaxonomy(dbConcerns);
  const flattenedCategories = flattenCategoryTree(categories);

  const initialMatchedCategory =
    (initialProduct?.categoryId
      ? categories.find((c) => c.id === initialProduct.categoryId)
      : undefined) ??
    categories.find(
      (c) => initialProduct && c.name.toLowerCase() === initialProduct.category.toLowerCase()
    ) ??
    flattenedCategories[0]?.category;

  const initialMatchedBrand =
    (initialProduct?.brandId
      ? brands.find((b) => b.id === initialProduct.brandId)
      : undefined) ??
    brands.find(
      (b) => initialProduct && b.name.toLowerCase() === initialProduct.brand.trim().toLowerCase()
    );

  const defaultBrand = brands.find((b) => b.active && !b.archived) ?? brands[0];

  // Basic info
  const [name, setName] = useState(initialProduct?.name ?? '');
  const [nameBn, setNameBn] = useState(initialProduct?.nameBn ?? '');
  const [status, setStatus] = useState<ProductStatus>(() =>
    initialProduct ? resolveProductStatus(initialProduct) : 'active'
  );
  const [slug, setSlug] = useState(initialProduct?.slug ?? '');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(initialProduct?.slug));
  const [sku, setSku] = useState(
    initialProduct?.sku ?? `JC-${Math.floor(1000 + Math.random() * 8999)}`
  );
  const [brandId, setBrandId] = useState<string>(
    initialMatchedBrand?.id ?? (initialProduct ? '' : defaultBrand?.id ?? '')
  );
  const [brand, setBrand] = useState(
    initialMatchedBrand?.name ?? initialProduct?.brand ?? defaultBrand?.name ?? 'Unassigned'
  );
  const [originCountry, setOriginCountry] = useState(
    initialProduct?.originCountry ?? initialMatchedBrand?.origin ?? defaultBrand?.origin ?? 'South Korea'
  );
  const [categoryId, setCategoryId] = useState<string>(initialMatchedCategory?.id ?? '');
  const [extraCategoryIds, setExtraCategoryIds] = useState<string[]>(
    initialProduct?.categoryIds ?? (initialMatchedCategory ? [initialMatchedCategory.id] : [])
  );
  const [shortSummary, setShortSummary] = useState(initialProduct?.shortSummary ?? '');
  const [shortSummaryBn, setShortSummaryBn] = useState(initialProduct?.shortSummaryBn ?? '');
  const [description, setDescription] = useState(initialProduct?.description ?? '');
  const [descriptionBn, setDescriptionBn] = useState(initialProduct?.descriptionBn ?? '');

  // Pricing & Scheduled Sale (BDT)
  const initialFirstVariant = initialProduct?.variants?.[0];
  const [regularPriceBdt, setRegularPriceBdt] = useState<number>(() => {
    if (initialProduct?.regularPriceBdt && initialProduct.regularPriceBdt > 0) {
      return initialProduct.regularPriceBdt;
    }
    if (initialFirstVariant) {
      return (
        initialFirstVariant.regularPriceBdt ??
        initialFirstVariant.compareAtBdt ??
        initialFirstVariant.priceBdt
      );
    }
    return 1850;
  });
  const [salePriceInput, setSalePriceInput] = useState<string>(() => {
    if (initialProduct?.salePriceBdt && initialProduct.salePriceBdt > 0) {
      return String(initialProduct.salePriceBdt);
    }
    if (
      initialFirstVariant?.salePriceBdt &&
      initialFirstVariant.salePriceBdt > 0
    ) {
      return String(initialFirstVariant.salePriceBdt);
    }
    if (
      initialFirstVariant?.compareAtBdt &&
      initialFirstVariant.compareAtBdt > initialFirstVariant.priceBdt
    ) {
      return String(initialFirstVariant.priceBdt);
    }
    return '';
  });
  const [costPriceInput, setCostPriceInput] = useState<string>(() => {
    if (typeof initialProduct?.costPriceBdt === 'number') {
      return String(initialProduct.costPriceBdt);
    }
    if (typeof initialFirstVariant?.costPriceBdt === 'number') {
      return String(initialFirstVariant.costPriceBdt);
    }
    return '';
  });
  const [saleStartsLocal, setSaleStartsLocal] = useState<string>(() =>
    isoToDatetimeLocal(initialProduct?.saleStartsAt)
  );
  const [saleEndsLocal, setSaleEndsLocal] = useState<string>(() =>
    isoToDatetimeLocal(initialProduct?.saleEndsAt)
  );

  // Gallery Images
  const [images, setImages] = useState<ProductImage[]>(() =>
    initialProduct ? getOrderedProductImages(initialProduct) : []
  );
  const [newImageUrlInput, setNewImageUrlInput] = useState('');
  const [newImageAltInput, setNewImageAltInput] = useState('');
  const initialPresetIdx = Math.max(
    0,
    VISUAL_PRESETS.findIndex(
      (p) =>
        (initialProduct?.imageUrl && p.imageUrl === initialProduct.imageUrl) ||
        (initialProduct?.illustrationStyle &&
          p.illustrationStyle === initialProduct.illustrationStyle)
    )
  );
  const [visualPresetIdx, setVisualPresetIdx] = useState(initialPresetIdx);
  const [mediaNote, setMediaNote] = useState('');

  // Product Details
  const [ingredientsText, setIngredientsText] = useState(
    initialProduct?.keyIngredients.join(', ') ?? ''
  );
  const [benefitsText, setBenefitsText] = useState(
    initialProduct?.benefits?.join('\n') ?? ''
  );
  const [benefitsBnText, setBenefitsBnText] = useState(
    initialProduct?.benefitsBn?.join('\n') ?? ''
  );
  const [howToUse, setHowToUse] = useState(initialProduct?.howToUse ?? '');
  const [howToUseBn, setHowToUseBn] = useState(initialProduct?.howToUseBn ?? '');
  const [authenticityNote, setAuthenticityNote] = useState(
    initialProduct?.authenticityNote ?? ''
  );
  const [weightLabel, setWeightLabel] = useState(initialProduct?.weightLabel ?? '');
  const [shelfLife, setShelfLife] = useState(initialProduct?.shelfLife ?? '');
  const [expiryInfo, setExpiryInfo] = useState(initialProduct?.expiryInfo ?? '');
  const [storageInstructions, setStorageInstructions] = useState(
    initialProduct?.storageInstructions ?? ''
  );

  // Classification, flags & SEO
  const [selectedSkinTypeIds, setSelectedSkinTypeIds] = useState<string[]>(() => {
    if (initialProduct) {
      const matched = sortedDbSkinTypes
        .filter((st) => productMatchesSkinType(initialProduct, st))
        .map((st) => st.id);
      if (matched.length > 0) return matched;
    }
    const fallback = sortedDbSkinTypes.find((st) => st.active) ?? sortedDbSkinTypes[0];
    return fallback ? [fallback.id] : [];
  });
  const [selectedConcernIds, setSelectedConcernIds] = useState<string[]>(() => {
    if (initialProduct) {
      const matched = sortedDbConcerns
        .filter((sc) => productMatchesSkinConcern(initialProduct, sc))
        .map((sc) => sc.id);
      if (matched.length > 0) return matched;
    }
    const fallback = sortedDbConcerns.find((sc) => sc.active) ?? sortedDbConcerns[0];
    return fallback ? [fallback.id] : [];
  });
  const [featured, setFeatured] = useState(initialProduct?.featured ?? true);
  const [newArrival, setNewArrival] = useState(initialProduct?.newArrival ?? false);
  const [bestSeller, setBestSeller] = useState(initialProduct?.bestSeller ?? false);
  const [seoTitle, setSeoTitle] = useState(initialProduct?.seoTitle ?? '');
  const [seoTitleBn, setSeoTitleBn] = useState(initialProduct?.seoTitleBn ?? '');
  const [seoDescription, setSeoDescription] = useState(initialProduct?.seoDescription ?? '');
  const [seoDescriptionBn, setSeoDescriptionBn] = useState(
    initialProduct?.seoDescriptionBn ?? ''
  );

  // Optional Variants vs Simple Single-SKU Stock
  const [hasVariants, setHasVariants] = useState<boolean>(() =>
    initialProduct ? productUsesVariants(initialProduct) : false
  );
  const [singleStock, setSingleStock] = useState<number>(() => {
    if (typeof initialProduct?.stock === 'number') return initialProduct.stock;
    return initialFirstVariant?.stock ?? 15;
  });
  const [singleLowStockThreshold, setSingleLowStockThreshold] = useState<string>(() =>
    typeof initialProduct?.lowStockThreshold === 'number'
      ? String(initialProduct.lowStockThreshold)
      : ''
  );
  const [variants, setVariants] = useState<ProductVariant[]>(() => {
    if (initialProduct?.variants && initialProduct.variants.length > 0) {
      return initialProduct.variants.map((v) => ({
        ...v,
        optionType: v.optionType ?? 'Size',
        regularPriceBdt: v.regularPriceBdt ?? v.compareAtBdt ?? v.priceBdt,
        salePriceBdt:
          v.salePriceBdt ??
          (v.compareAtBdt && v.compareAtBdt > v.priceBdt ? v.priceBdt : undefined),
      }));
    }
    return [
      {
        id: `var-${Date.now()}`,
        optionType: 'Size',
        label: 'Standard Size',
        regularPriceBdt: 1850,
        priceBdt: 1850,
        stock: 12,
        sku: `JC-${Math.floor(100 + Math.random() * 899)}-V1`,
      },
    ];
  });

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  // Derived pricing & margin preview
  const pricingSummary = useMemo(() => {
    const parsedSale = salePriceInput.trim() ? Number(salePriceInput) : undefined;
    const parsedCost = costPriceInput.trim() ? Number(costPriceInput) : undefined;
    const hasSale =
      typeof parsedSale === 'number' &&
      Number.isFinite(parsedSale) &&
      parsedSale > 0 &&
      parsedSale < regularPriceBdt;
    const effective = hasSale ? parsedSale! : regularPriceBdt;
    const discountPct = hasSale ? getDiscountPercentage(regularPriceBdt, effective) : 0;
    const profitBdt =
      typeof parsedCost === 'number' && Number.isFinite(parsedCost) && parsedCost >= 0
        ? effective - parsedCost
        : undefined;
    const marginPct =
      typeof profitBdt === 'number' && effective > 0
        ? Math.round((profitBdt / effective) * 100)
        : undefined;
    return { effective, hasSale, discountPct, profitBdt, marginPct };
  }, [regularPriceBdt, salePriceInput, costPriceInput]);

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!slugManuallyEdited) {
      setSlug(slugify(`${brand}-${nextName}`));
    }
  };

  const handlePresignFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (
      file.type !== 'image/jpeg' &&
      file.type !== 'image/png' &&
      file.type !== 'image/webp'
    ) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setError('Image size must be between 1 byte and 5 MB.');
      return;
    }

    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.jpg';
    const descriptor = await presignMediaUpload({
      fileName: cleanName,
      contentType: file.type,
      sizeBytes: file.size,
      folder: 'products',
    });

    if (descriptor) {
      setError('');
      setMediaNote(`${descriptor.provider.toUpperCase()}: ${descriptor.uploadInstructions}`);
      if (descriptor.publicUrl?.startsWith('https://')) {
        addImageRecord(descriptor.publicUrl, name ? `${brand} ${name}` : cleanName);
        return;
      }
    }

    // Fallback preview for local files when external storage isn't configured (max 1.5 MB)
    if (file.size <= 1.5 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          addImageRecord(reader.result, name ? `${brand} ${name}` : cleanName);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const addImageRecord = (url: string, altText?: string) => {
    const cleanUrl = url.trim();
    if (!cleanUrl) return;
    setImages((prev) => {
      const next: ProductImage = {
        id: `img-${Date.now()}-${prev.length}`,
        url: cleanUrl,
        altText: (altText ?? '').trim() || `${brand} ${name || 'Product'}`.trim(),
        isMain: prev.length === 0,
        sortOrder: prev.length,
      };
      return [...prev, next];
    });
  };

  const handleAddImageUrl = () => {
    const clean = newImageUrlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\/|^\/|^data:image\//i.test(clean)) {
      setError('Image URL must start with https:// or /.');
      return;
    }
    setError('');
    addImageRecord(clean, newImageAltInput);
    setNewImageUrlInput('');
    setNewImageAltInput('');
  };

  const handleAddPresetToGallery = () => {
    const chosen = VISUAL_PRESETS[visualPresetIdx];
    if (chosen?.imageUrl) {
      addImageRecord(chosen.imageUrl, `${brand} ${name || chosen.label}`.trim());
    }
  };

  const setMainImage = (idx: number) => {
    setImages((prev) =>
      prev.map((img, i) => ({
        ...img,
        isMain: i === idx,
      }))
    );
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    setImages((prev) => {
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy.map((img, i) => ({ ...img, sortOrder: i }));
    });
  };

  const updateImage = (idx: number, patch: Partial<ProductImage>) => {
    setImages((prev) => prev.map((img, i) => (i === idx ? { ...img, ...patch } : img)));
  };

  const removeImage = (idx: number) => {
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length > 0 && !next.some((img) => img.isMain)) {
        next[0] = { ...next[0], isMain: true };
      }
      return next.map((img, i) => ({ ...img, sortOrder: i }));
    });
  };

  const toggleSkinType = (id: string) => {
    setSelectedSkinTypeIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const toggleConcern = (id: string) => {
    setSelectedConcernIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const updateVariant = (idx: number, patch: Partial<ProductVariant>) => {
    setVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const addVariant = () => {
    setVariants((prev) => [
      ...prev,
      {
        id: `var-${Date.now()}-${prev.length}`,
        optionType: 'Size',
        label: 'New Option',
        regularPriceBdt: regularPriceBdt || 1500,
        priceBdt: pricingSummary.effective || 1500,
        stock: 10,
        sku: `${sku.trim() || 'JC'}-V${prev.length + 1}`,
      },
    ]);
  };

  const removeVariant = (idx: number) => {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildCandidateProduct = (overrideStatus?: ProductStatus): Product => {
    const effectiveStatus = overrideStatus ?? status;
    const chosenVisual = VISUAL_PRESETS[visualPresetIdx] ?? VISUAL_PRESETS[0];
    const primaryCategory =
      categories.find((c) => c.id === categoryId) ?? flattenedCategories[0]?.category;
    const categoryName: ProductCategory =
      primaryCategory?.name ?? (initialProduct?.category || 'Uncategorized');
    const mergedCategoryIds = Array.from(
      new Set([...extraCategoryIds, ...(primaryCategory ? [primaryCategory.id] : [])])
    );

    const selectedTypeRecords = sortedDbSkinTypes.filter((st) =>
      selectedSkinTypeIds.includes(st.id)
    );
    const selectedConcernRecords = sortedDbConcerns.filter((sc) =>
      selectedConcernIds.includes(sc.id)
    );

    const parsedSalePrice = salePriceInput.trim() ? Number(salePriceInput) : undefined;
    const validSalePrice =
      typeof parsedSalePrice === 'number' &&
      Number.isFinite(parsedSalePrice) &&
      parsedSalePrice > 0
        ? Math.round(parsedSalePrice)
        : undefined;

    const parsedCostPrice = costPriceInput.trim() ? Number(costPriceInput) : undefined;
    const validCostPrice =
      typeof parsedCostPrice === 'number' &&
      Number.isFinite(parsedCostPrice) &&
      parsedCostPrice >= 0
        ? Math.round(parsedCostPrice)
        : undefined;

    const normalizedGallery: ProductImage[] = images
      .filter((img) => Boolean(img.url.trim()))
      .map((img, i) => ({
        ...img,
        url: img.url.trim(),
        altText: (img.altText ?? '').trim() || `${brand.trim()} ${name.trim()}`.trim(),
        sortOrder: i,
      }));

    if (normalizedGallery.length > 0 && !normalizedGallery.some((img) => img.isMain)) {
      normalizedGallery[0] = { ...normalizedGallery[0], isMain: true };
    }

    const mainGalleryImage =
      normalizedGallery.find((img) => img.isMain) ?? normalizedGallery[0];

    const normalizedVariants: ProductVariant[] = hasVariants
      ? variants.map((v) => {
          const vReg = Math.max(1, Math.round(v.regularPriceBdt ?? v.priceBdt));
          const vSale =
            typeof v.salePriceBdt === 'number' && v.salePriceBdt > 0 && v.salePriceBdt < vReg
              ? Math.round(v.salePriceBdt)
              : undefined;
          const vEff = vSale ?? vReg;
          return {
            ...v,
            optionType: v.optionType ?? 'Size',
            label: v.label.trim(),
            regularPriceBdt: vReg,
            salePriceBdt: vSale,
            costPriceBdt: canViewCost
              ? typeof v.costPriceBdt === 'number' && v.costPriceBdt >= 0
                ? Math.round(v.costPriceBdt)
                : undefined
              : initialProduct?.variants.find((iv) => iv.id === v.id)?.costPriceBdt,
            priceBdt: vEff,
            compareAtBdt: vSale ? vReg : undefined,
            stock: Math.max(0, Math.round(v.stock)),
            lowStockThreshold:
              typeof v.lowStockThreshold === 'number' &&
              Number.isFinite(v.lowStockThreshold) &&
              v.lowStockThreshold >= 0
                ? Math.round(v.lowStockThreshold)
                : undefined,
            sku: v.sku.trim().toUpperCase(),
          };
        })
      : [];

    const resolvedSlug =
      slugify(slug.trim() || `${brand}-${name}`) || `product-${Date.now()}`;
    const resolvedSku = sku.trim().toUpperCase() || `JC-${Date.now()}`;

    return {
      id: initialProduct?.id ?? `prod-${Date.now()}`,
      sku: resolvedSku,
      slug: resolvedSlug,
      name: name.trim() || 'Untitled Beauty Product',
      nameBn: nameBn.trim() || undefined,
      brandId: brandId || undefined,
      brand: brand.trim() || 'Unassigned',
      originCountry: originCountry.trim() || 'International',
      category: categoryName,
      categoryId: primaryCategory?.id,
      categoryIds: mergedCategoryIds,
      skinTypes: selectedTypeRecords.map((st) => st.name),
      skinTypeIds: selectedTypeRecords.map((st) => st.id),
      concerns: selectedConcernRecords.map((sc) => sc.name),
      concernIds: selectedConcernRecords.map((sc) => sc.id),
      shortSummary: shortSummary.trim() || `${brand.trim()} ${name.trim()} beauty essential.`,
      shortSummaryBn: shortSummaryBn.trim() || undefined,
      description:
        description.trim() ||
        shortSummary.trim() ||
        'Authentic international beauty product curated by Juniha Care.',
      descriptionBn: descriptionBn.trim() || undefined,
      keyIngredients: ingredientsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      benefits: benefitsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      benefitsBn:
        benefitsBnText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean).length > 0
          ? benefitsBnText
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      howToUse:
        howToUse.trim() || 'Apply evenly to clean skin as part of your daily routine.',
      howToUseBn: howToUseBn.trim() || undefined,
      authenticityNote: authenticityNote.trim() || undefined,
      weightLabel: weightLabel.trim() || undefined,
      shelfLife: shelfLife.trim() || undefined,
      expiryInfo: expiryInfo.trim() || undefined,
      storageInstructions: storageInstructions.trim() || undefined,
      status: effectiveStatus,
      active: effectiveStatus === 'active',
      currency: 'BDT',
      regularPriceBdt: Math.max(1, Math.round(regularPriceBdt)),
      salePriceBdt: validSalePrice,
      costPriceBdt: canViewCost ? validCostPrice : initialProduct?.costPriceBdt,
      saleStartsAt: datetimeLocalToIso(saleStartsLocal),
      saleEndsAt: datetimeLocalToIso(saleEndsLocal),
      stock: hasVariants
        ? normalizedVariants.reduce((sum, v) => sum + v.stock, 0)
        : Math.max(0, Math.round(singleStock)),
      lowStockThreshold:
        !hasVariants && singleLowStockThreshold.trim() !== ''
          ? Math.max(0, Math.round(Number(singleLowStockThreshold) || 0))
          : initialProduct?.lowStockThreshold,
      hasVariants,
      variants: normalizedVariants,
      images: normalizedGallery.length > 0 ? normalizedGallery : undefined,
      imageUrl: mainGalleryImage?.url ?? chosenVisual.imageUrl,
      illustrationStyle: mainGalleryImage?.url ? undefined : chosenVisual.illustrationStyle,
      accentTone: initialProduct?.accentTone ?? '#F7ECEE',
      featured,
      newArrival,
      bestSeller,
      seoTitle: seoTitle.trim() || undefined,
      seoTitleBn: seoTitleBn.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
      seoDescriptionBn: seoDescriptionBn.trim() || undefined,
      createdAt: initialProduct?.createdAt ?? new Date().toISOString(),
    };
  };

  const validateAndSubmit = async (overrideStatus?: ProductStatus) => {
    setError('');
    if (!name.trim() || !brand.trim()) {
      setError('Product name and brand are required.');
      return;
    }
    if (!sku.trim()) {
      setError('A unique product SKU is required.');
      return;
    }
    if (!slugify(slug.trim() || `${brand}-${name}`)) {
      setError('A valid URL slug is required.');
      return;
    }
    if (!Number.isFinite(regularPriceBdt) || regularPriceBdt <= 0) {
      setError('Regular price must be greater than ৳0.');
      return;
    }
    const parsedSale = salePriceInput.trim() ? Number(salePriceInput) : undefined;
    if (parsedSale !== undefined) {
      if (!Number.isFinite(parsedSale) || parsedSale <= 0) {
        setError('Sale price must be a positive amount.');
        return;
      }
      if (parsedSale >= regularPriceBdt) {
        setError('Sale price must be lower than the regular price.');
        return;
      }
    }
    const startIso = datetimeLocalToIso(saleStartsLocal);
    const endIso = datetimeLocalToIso(saleEndsLocal);
    if (startIso && endIso && Date.parse(startIso) > Date.parse(endIso)) {
      setError('Scheduled sale end date must be after the start date.');
      return;
    }

    if (selectedSkinTypeIds.length === 0 || selectedConcernIds.length === 0) {
      setError('Select at least one skin type and one skin concern.');
      return;
    }

    if (hasVariants) {
      if (variants.length === 0) {
        setError('Add at least one variant or uncheck "Enable multiple variants".');
        return;
      }
      if (
        variants.some(
          (v) =>
            !v.label.trim() ||
            !v.sku.trim() ||
            (v.regularPriceBdt ?? v.priceBdt) <= 0 ||
            v.stock < 0
        )
      ) {
        setError('Each variant must have a valid label, unique SKU, positive price, and stock.');
        return;
      }
      for (const v of variants) {
        const reg = v.regularPriceBdt ?? v.priceBdt;
        if (typeof v.salePriceBdt === 'number' && v.salePriceBdt >= reg) {
          setError(`Variant "${v.label}" sale price must be lower than its regular price.`);
          return;
        }
      }
    } else if (singleStock < 0) {
      setError('Stock quantity cannot be negative.');
      return;
    }

    const product = buildCandidateProduct(overrideStatus);

    setIsSaving(true);
    try {
      const result = await onSave(product);
      if (result && typeof result === 'object' && 'ok' in result && !result.ok) {
        setError(result.error || 'Could not save product. Check SKU and slug uniqueness.');
        return;
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await validateAndSubmit();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit Product' : 'Add Product'}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[93vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4 sm:px-6">
          <div>
            <h3 className="font-editorial text-2xl font-semibold text-[#57243F]">
              {isEditing ? 'Edit Catalog Product' : 'Add New Product'}
            </h3>
            <p className="text-[11px] text-[#754C62]">
              Bilingual catalog details, BDT pricing &amp; staff cost, media gallery, and optional
              variants.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product editor"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:bg-[#F2F0F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#DF9AA7] bg-[var(--jc-accent-wash)] px-3.5 py-2.5 text-xs font-medium text-[#8C223D]"
            >
              {error}
            </div>
          )}

          {/* 1. BASIC INFORMATION */}
          <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#57243F]">
              Basic Information &amp; Status
            </h4>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Product Name (English) *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. Snail 96 Mucin Power Essence"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Product Name (Bangla / বাংলা)
                </label>
                <input
                  type="text"
                  value={nameBn}
                  onChange={(e) => setNameBn(e.target.value)}
                  placeholder="যেমন: কসআরএক্স স্নেইল ৯৬ মিউসিন এসেন্স"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Unique Product SKU *
                </label>
                <input
                  type="text"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value.toUpperCase())}
                  placeholder="JC-COS-096"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-sm uppercase"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Unique URL Slug *
                </label>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlugManuallyEdited(true);
                    setSlug(e.target.value);
                  }}
                  placeholder="cosrx-snail-96-mucin-essence"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">Brand *</label>
                <select
                  required
                  value={brandId || '__unassigned__'}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (nextVal === '__unassigned__' || !nextVal) {
                      setBrandId('');
                      setBrand('Unassigned');
                      return;
                    }
                    const selected = brands.find((b) => b.id === nextVal);
                    if (selected) {
                      setBrandId(selected.id);
                      setBrand(selected.name);
                      if (!isEditing) {
                        setOriginCountry(selected.origin);
                      }
                      if (!slugManuallyEdited) {
                        setSlug(slugify(`${selected.name}-${name}`));
                      }
                    }
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                >
                  <option value="__unassigned__">Unassigned</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.origin})
                      {b.archived ? ' [Archived]' : !b.active ? ' [Inactive]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Publishing Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProductStatus)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm font-medium text-[#57243F]"
                >
                  <option value="active">Active (Live on Storefront)</option>
                  <option value="draft">Draft (Hidden, Admin Preview Only)</option>
                  <option value="inactive">Inactive (Archived / Off Shelf)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Primary Category
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCategoryId(nextId);
                    setExtraCategoryIds((prev) =>
                      prev.includes(nextId) ? prev : [...prev, nextId]
                    );
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                >
                  {flattenedCategories.map(({ category: c, breadcrumbLabel }) => (
                    <option key={c.id} value={c.id}>
                      {breadcrumbLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Origin Country
                </label>
                <input
                  type="text"
                  value={originCountry}
                  onChange={(e) => setOriginCountry(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Short Summary (English)
                </label>
                <input
                  type="text"
                  value={shortSummary}
                  onChange={(e) => setShortSummary(e.target.value)}
                  placeholder="1-line benefit shown on catalog cards"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Short Summary (বাংলা)
                </label>
                <input
                  type="text"
                  value={shortSummaryBn}
                  onChange={(e) => setShortSummaryBn(e.target.value)}
                  placeholder="কার্ডে দেখানোর জন্য বাংলা সংক্ষিপ্ত বিবরণ"
                  className="font-bangla min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Full Description (English)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Full Description (বাংলা)
                </label>
                <textarea
                  rows={3}
                  value={descriptionBn}
                  onChange={(e) => setDescriptionBn(e.target.value)}
                  placeholder="পণ্যের বিস্তারিত বাংলা বিবরণ (optional)"
                  className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 2. PRICING, SCHEDULED SALE & STAFF COST (BDT) */}
          <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#57243F]">
                Pricing, Scheduled Sales &amp; Purchase Cost (BDT)
              </h4>
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <span className="font-semibold text-[#57243F]">
                  Selling: {formatBdt(pricingSummary.effective)}
                </span>
                {pricingSummary.hasSale && (
                  <span className="font-semibold text-[var(--jc-accent)]">
                    {pricingSummary.discountPct}% OFF
                  </span>
                )}
                {canViewCost && typeof pricingSummary.profitBdt === 'number' && (
                  <span className="text-[#2F633B]">
                    Est. Margin: {formatBdt(pricingSummary.profitBdt)} (
                    {pricingSummary.marginPct ?? 0}%)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Regular Price (৳ BDT) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={regularPriceBdt}
                  onChange={(e) => setRegularPriceBdt(Math.max(0, Number(e.target.value) || 0))}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Sale Price (৳ BDT, Optional)
                </label>
                <input
                  type="number"
                  min={1}
                  value={salePriceInput}
                  onChange={(e) => setSalePriceInput(e.target.value)}
                  placeholder="Leave blank if no sale"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm tabular-nums"
                />
              </div>

              {canViewCost && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Purchase Cost (৳ Staff Only)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={costPriceInput}
                    onChange={(e) => setCostPriceInput(e.target.value)}
                    placeholder="Hidden from public API"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#F8DDE9]/30 px-3 text-sm tabular-nums"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Sale Starts At (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={saleStartsLocal}
                  onChange={(e) => setSaleStartsLocal(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Sale Ends At (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={saleEndsLocal}
                  onChange={(e) => setSaleEndsLocal(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
              </div>

              <div className="flex items-end">
                <p className="text-[11px] leading-relaxed text-[#754C62]">
                  Prices &amp; sale windows are always recomputed and verified on the server at
                  checkout.
                </p>
              </div>
            </div>
          </div>

          {/* 3. MULTI-IMAGE GALLERY MANAGER */}
          <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#57243F]">
                  Product Images ({images.length})
                </h4>
                <p className="text-[11px] text-[#754C62]">
                  Add multiple photos, choose the Main Image, edit alt text, and reorder display.
                </p>
              </div>
              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]">
                <Upload className="h-3.5 w-3.5" />
                <span>Presign Upload</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePresignFile}
                  className="hidden"
                />
              </label>
            </div>

            {mediaNote && (
              <p className="mb-3 rounded-lg bg-[#F8DDE9]/45 px-3 py-2 text-[11px] text-[#57243F]">
                {mediaNote}
              </p>
            )}

            {/* Existing Gallery Rows */}
            {images.length > 0 && (
              <div className="mb-3 space-y-2">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    className="flex flex-col gap-2 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-2.5 sm:flex-row sm:items-center"
                  >
                    <img
                      src={img.url}
                      alt={img.altText || 'Product photo'}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 shrink-0 rounded-lg border border-[#E9DCE2] bg-white object-cover"
                    />
                    <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="url"
                        value={img.url}
                        onChange={(e) => updateImage(idx, { url: e.target.value })}
                        placeholder="Image URL"
                        aria-label={`Image ${idx + 1} URL`}
                        className="h-8 rounded border border-[#E9DCE2] bg-white px-2 text-xs"
                      />
                      <input
                        type="text"
                        value={img.altText}
                        onChange={(e) => updateImage(idx, { altText: e.target.value })}
                        placeholder="Descriptive Alt Text"
                        aria-label={`Image ${idx + 1} Alt Text`}
                        className="h-8 rounded border border-[#E9DCE2] bg-white px-2 text-xs"
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setMainImage(idx)}
                        className={`inline-flex h-8 items-center gap-1 rounded border px-2 text-[11px] font-semibold ${
                          img.isMain
                            ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#A60062]'
                            : 'border-[#E9DCE2] bg-white text-[#754C62] hover:text-[#57243F]'
                        }`}
                      >
                        <Star className={`h-3 w-3 ${img.isMain ? 'fill-current' : ''}`} />
                        <span>{img.isMain ? 'Main' : 'Set Main'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveImage(idx, -1)}
                        aria-label="Move image up"
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === images.length - 1}
                        onClick={() => moveImage(idx, 1)}
                        aria-label="Move image down"
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#E9DCE2] bg-white text-[#57243F] disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        aria-label="Delete image"
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#E9DCE2] bg-white text-[#8A6779] hover:text-[var(--jc-accent)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Add URL / Studio Preset */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="url"
                value={newImageUrlInput}
                onChange={(e) => setNewImageUrlInput(e.target.value)}
                placeholder="https://... or /assets/image.jpg"
                className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs sm:col-span-5"
              />
              <input
                type="text"
                value={newImageAltInput}
                onChange={(e) => setNewImageAltInput(e.target.value)}
                placeholder="Alt text (e.g. Bottle front view)"
                className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs sm:col-span-4"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-[#57243F] px-3 text-xs font-semibold text-white hover:bg-[var(--jc-accent)] sm:col-span-3"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Add Image URL</span>
              </button>
            </div>

            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={visualPresetIdx}
                onChange={(e) => setVisualPresetIdx(Number(e.target.value))}
                aria-label="Fallback studio preset"
                className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
              >
                {VISUAL_PRESETS.map((preset, idx) => (
                  <option key={preset.label} value={idx}>
                    {preset.label}
                  </option>
                ))}
              </select>
              {VISUAL_PRESETS[visualPresetIdx]?.imageUrl && (
                <button
                  type="button"
                  onClick={handleAddPresetToGallery}
                  className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)] whitespace-nowrap"
                >
                  + Add Preset Photo to Gallery
                </button>
              )}
            </div>
          </div>

          {/* 4. OPTIONAL VARIANTS vs SINGLE-SKU STOCK */}
          <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#57243F]">
                  Inventory &amp; Optional Variants
                </h4>
                <p className="text-[11px] text-[#754C62]">
                  Keep variants disabled for single-pack products, or enable Size, Volume, Shade, or
                  Package Options.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#57243F]">
                <input
                  type="checkbox"
                  checked={hasVariants}
                  onChange={(e) => setHasVariants(e.target.checked)}
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Enable Multiple Variants</span>
              </label>
            </div>

            {!hasVariants ? (
              <div className="mt-4 grid grid-cols-1 gap-3.5 rounded-lg border border-[#F2F0F1] bg-[#FFF9F5] p-3.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    {isEditing ? 'Current Stock Units *' : 'Opening Stock Units *'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={singleStock}
                    onChange={(e) => setSingleStock(Math.max(0, Number(e.target.value) || 0))}
                    className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Low-Stock Alert Threshold
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={singleLowStockThreshold}
                    onChange={(e) => setSingleLowStockThreshold(e.target.value)}
                    placeholder={`Default (${settings.defaultLowStockThreshold ?? 5})`}
                    className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="flex items-center text-xs leading-relaxed text-[#754C62]">
                  <span>
                    SKU <strong className="font-mono text-[#57243F]">{sku || 'TBD'}</strong> ·{' '}
                    <strong className="tabular-nums text-[#57243F]">
                      {formatBdt(pricingSummary.effective)}
                    </strong>
                    . Use Stock &amp; Batches for purchase lots and audited adjustments.
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={addVariant}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 py-1 text-xs font-semibold text-[var(--jc-accent)] hover:border-[var(--jc-accent)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Variant</span>
                  </button>
                </div>

                {variants.map((v, idx) => (
                  <div
                    key={v.id}
                    className="grid grid-cols-2 gap-2 rounded-lg border border-[#F2F0F1] bg-[#FFF9F5] p-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-[#754C62]">Type</label>
                      <select
                        value={v.optionType ?? 'Size'}
                        onChange={(e) =>
                          updateVariant(idx, {
                            optionType: e.target.value as VariantOptionType,
                          })
                        }
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-1.5 text-xs"
                      >
                        {OPTION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-[#754C62]">Option Label *</label>
                      <input
                        type="text"
                        required
                        value={v.label}
                        onChange={(e) => updateVariant(idx, { label: e.target.value })}
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-[#754C62]">Variant SKU *</label>
                      <input
                        type="text"
                        required
                        value={v.sku}
                        onChange={(e) => updateVariant(idx, { sku: e.target.value.toUpperCase() })}
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-2 font-mono text-xs uppercase"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="text-[10px] text-[#754C62]">Reg ৳</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={v.regularPriceBdt ?? v.priceBdt}
                        onChange={(e) => {
                          const reg = Math.max(0, Number(e.target.value) || 0);
                          updateVariant(idx, {
                            regularPriceBdt: reg,
                            priceBdt: v.salePriceBdt && v.salePriceBdt < reg ? v.salePriceBdt : reg,
                          });
                        }}
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="text-[10px] text-[#754C62]">Sale ৳</label>
                      <input
                        type="number"
                        min={1}
                        value={v.salePriceBdt ?? ''}
                        onChange={(e) => {
                          const val = e.target.value.trim() ? Number(e.target.value) : undefined;
                          updateVariant(idx, { salePriceBdt: val });
                        }}
                        placeholder="—"
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    {canViewCost && (
                      <div className="sm:col-span-1">
                        <label className="text-[10px] text-[#754C62]">Cost ৳</label>
                        <input
                          type="number"
                          min={0}
                          value={v.costPriceBdt ?? ''}
                          onChange={(e) => {
                            const val = e.target.value.trim() ? Number(e.target.value) : undefined;
                            updateVariant(idx, { costPriceBdt: val });
                          }}
                          placeholder="—"
                          className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-[#F8DDE9]/30 px-1.5 text-xs tabular-nums"
                        />
                      </div>
                    )}
                    <div className="sm:col-span-1">
                      <label className="text-[10px] text-[#754C62]">Stock</label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={v.stock}
                        onChange={(e) =>
                          updateVariant(idx, { stock: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="text-[10px] text-[#754C62]">Alert ≤</label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={v.lowStockThreshold ?? ''}
                        onChange={(e) => {
                          const val = e.target.value.trim()
                            ? Math.max(0, Number(e.target.value) || 0)
                            : undefined;
                          updateVariant(idx, { lowStockThreshold: val });
                        }}
                        placeholder={String(settings.defaultLowStockThreshold ?? 5)}
                        className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-1 sm:col-span-1">
                      <div className="flex-1 min-w-0">
                        <label className="text-[10px] text-[#754C62]">Shade</label>
                        <input
                          type="text"
                          placeholder="#D98A9C"
                          value={v.shadeHex ?? ''}
                          onChange={(e) =>
                            updateVariant(idx, { shadeHex: e.target.value || undefined })
                          }
                          className="mt-0.5 h-8 w-full rounded border border-[#E9DCE2] bg-white px-1.5 font-mono text-[11px]"
                        />
                      </div>
                      {variants.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeVariant(idx)}
                          aria-label="Remove variant"
                          className="flex h-8 w-7 shrink-0 items-center justify-center rounded text-[#8A6779] hover:bg-[var(--jc-accent-wash)] hover:text-[var(--jc-accent)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. PRODUCT FORMULA, WEIGHT, SHELF LIFE & STORAGE DETAILS */}
          <div className="rounded-xl border border-[#E9DCE2] bg-white p-4">
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#57243F]">
              Ingredients, Benefits, Weight &amp; Care Details
            </h4>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Key Ingredients (comma separated)
                </label>
                <input
                  type="text"
                  value={ingredientsText}
                  onChange={(e) => setIngredientsText(e.target.value)}
                  placeholder="Niacinamide, Ceramides, Panthenol"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Product Weight / Net Content
                </label>
                <input
                  type="text"
                  value={weightLabel}
                  onChange={(e) => setWeightLabel(e.target.value)}
                  placeholder="e.g. 100 ml / 3.38 fl. oz."
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Benefits (English, one bullet per line)
                </label>
                <textarea
                  rows={3}
                  value={benefitsText}
                  onChange={(e) => setBenefitsText(e.target.value)}
                  placeholder="Supports skin barrier hydration&#10;Lightweight fast-absorbing texture"
                  className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Benefits (বাংলা, প্রতি লাইনে একটি)
                </label>
                <textarea
                  rows={3}
                  value={benefitsBnText}
                  onChange={(e) => setBenefitsBnText(e.target.value)}
                  placeholder="ত্বকের আর্দ্রতা ধরে রাখতে সাহায্য করে&#10;হালকা ও দ্রুত শোষিত হয়"
                  className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  How to Use (English)
                </label>
                <textarea
                  rows={3}
                  value={howToUse}
                  onChange={(e) => setHowToUse(e.target.value)}
                  placeholder="Apply 2-3 drops evenly after toner morning and evening."
                  className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  How to Use (বাংলা)
                </label>
                <textarea
                  rows={3}
                  value={howToUseBn}
                  onChange={(e) => setHowToUseBn(e.target.value)}
                  placeholder="ব্যবহারবিধি বাংলায় লিখুন (optional)"
                  className="font-bangla w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Shelf-Life Information
                </label>
                <input
                  type="text"
                  value={shelfLife}
                  onChange={(e) => setShelfLife(e.target.value)}
                  placeholder="36 months unopened · 12M PAO"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Expiry Info (where applicable)
                </label>
                <input
                  type="text"
                  value={expiryInfo}
                  onChange={(e) => setExpiryInfo(e.target.value)}
                  placeholder="Batch expires 2027+"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Storage Instructions
                </label>
                <input
                  type="text"
                  value={storageInstructions}
                  onChange={(e) => setStorageInstructions(e.target.value)}
                  placeholder="Keep cool, dry, away from direct sunlight."
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Authenticity Information
                </label>
                <input
                  type="text"
                  value={authenticityNote}
                  onChange={(e) => setAuthenticityNote(e.target.value)}
                  placeholder="Direct Korean distributor batch with holographic seal."
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
              </div>
            </div>
          </div>

          {/* 6. CLASSIFICATION & MERCHANDISING FLAGS & SEO */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E9DCE2] bg-white p-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold text-[#57243F]">
                Skin Types (Multi-Select)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sortedDbSkinTypes.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => toggleSkinType(st.id)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                      selectedSkinTypeIds.includes(st.id)
                        ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)] text-[var(--jc-accent-hover)]'
                        : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]'
                    }`}
                  >
                    {st.name}
                    {!st.active ? ' [Inactive]' : ''}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-[#57243F]">
                Skin Concerns (Multi-Select)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sortedDbConcerns.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => toggleConcern(sc.id)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                      selectedConcernIds.includes(sc.id)
                        ? 'border-[#57243F] bg-[#57243F] text-white'
                        : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]'
                    }`}
                  >
                    {sc.name}
                    {!sc.active ? ' [Inactive]' : ''}
                  </button>
                ))}
              </div>
            </div>

            {flattenedCategories.length > 0 && (
              <div className="border-t border-[#F2F0F1] pt-3 sm:col-span-2">
                <p className="mb-2 text-xs font-semibold text-[#57243F]">
                  Multiple Categories &amp; Featured Collections
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {flattenedCategories.map(({ category: c, breadcrumbLabel }) => {
                    const isPrimary = c.id === categoryId;
                    const checked = isPrimary || extraCategoryIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={isPrimary}
                        onClick={() =>
                          setExtraCategoryIds((prev) =>
                            prev.includes(c.id)
                              ? prev.filter((id) => id !== c.id)
                              : [...prev, c.id]
                          )
                        }
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          checked
                            ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)] text-[#57243F]'
                            : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]'
                        } ${isPrimary ? 'opacity-80' : ''}`}
                      >
                        {breadcrumbLabel}
                        {isPrimary ? ' (Primary)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 border-t border-[#F2F0F1] pt-3 text-xs font-medium text-[#57243F] sm:col-span-2">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Featured Product</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newArrival}
                  onChange={(e) => setNewArrival(e.target.checked)}
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>New Arrival</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={bestSeller}
                  onChange={(e) => setBestSeller(e.target.checked)}
                  className="h-4 w-4 accent-[var(--jc-accent)]"
                />
                <span>Best Seller</span>
              </label>
            </div>

            <div className="border-t border-[#F2F0F1] pt-3 sm:col-span-2">
              <p className="mb-2 text-xs font-semibold text-[#57243F]">
                Search Engine Metadata (SEO — English &amp; বাংলা)
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                    SEO Title (English)
                  </label>
                  <input
                    type="text"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder={`${brand} ${name || 'Product'} | Juniha Care`}
                    className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                    SEO Title (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={seoTitleBn}
                    onChange={(e) => setSeoTitleBn(e.target.value)}
                    placeholder="বাংলা এসইও শিরোনাম (optional)"
                    className="font-bangla min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                    SEO Description (English)
                  </label>
                  <input
                    type="text"
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder="Authentic international formula with fast Dhaka delivery."
                    className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                    SEO Description (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={seoDescriptionBn}
                    onChange={(e) => setSeoDescriptionBn(e.target.value)}
                    placeholder="বাংলা এসইও বিবরণ (optional)"
                    className="font-bangla min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#E9DCE2] bg-white px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={() => openProductPreviewModal(buildCandidateProduct())}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-4 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
          >
            <Eye className="h-4 w-4" />
            <span>Preview</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => validateAndSubmit('draft')}
              className="min-h-[42px] rounded-lg border border-[#E9A3BD] bg-[#F8DDE9]/55 px-4 text-xs font-semibold text-[#57243F] hover:bg-[#F8DDE9] disabled:opacity-50"
            >
              Save as Draft
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
            >
              {isSaving
                ? 'Saving...'
                : status === 'draft'
                ? 'Save Draft Product'
                : status === 'inactive'
                ? 'Save Inactive'
                : isEditing
                ? 'Save Changes'
                : 'Publish Product'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

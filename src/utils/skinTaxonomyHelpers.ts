import type { Product, SkinConcernRecord, SkinTypeRecord } from '../types/store.ts';

export function normalizeTaxonomySlug(raw: string): string {
  return (
    raw
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ')
      .replace(/['’]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item'
  );
}

export function sortSkinTaxonomy<T extends { sortOrder: number; name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

const LEGACY_SKIN_TYPE_ALIASES: Record<string, string> = {
  oily: 'oily skin',
  dry: 'dry skin',
  combination: 'combination skin',
  sensitive: 'sensitive skin',
  normal: 'normal skin',
  'acne-prone': 'acne-prone skin',
};

const LEGACY_CONCERN_ALIASES: Record<string, string[]> = {
  hydration: ['dehydrated skin', 'dryness'],
  brightening: ['dark spots', 'uneven skin tone', 'dull skin', 'hyperpigmentation'],
  'acne & pores': ['acne & breakouts', 'enlarged pores', 'excess oil'],
  'barrier repair': ['skin barrier care', 'redness'],
  'sun protection': ['uneven skin tone', 'dark spots'],
  'daily glow': ['dull skin'],
  'lip care': ['dryness', 'dehydrated skin'],
  'smooth texture': ['fine lines & wrinkles', 'enlarged pores', 'uneven skin tone'],
};

export function productMatchesSkinType(product: Product, skinType: SkinTypeRecord): boolean {
  if (Array.isArray(product.skinTypeIds) && product.skinTypeIds.includes(skinType.id)) {
    return true;
  }
  const targetName = skinType.name.trim().toLowerCase();
  return product.skinTypes.some((entry) => {
    const lower = entry.trim().toLowerCase();
    if (lower === targetName) return true;
    return LEGACY_SKIN_TYPE_ALIASES[lower] === targetName;
  });
}

export function productMatchesSkinConcern(
  product: Product,
  concern: SkinConcernRecord
): boolean {
  if (Array.isArray(product.concernIds) && product.concernIds.includes(concern.id)) {
    return true;
  }
  const targetName = concern.name.trim().toLowerCase();
  return product.concerns.some((entry) => {
    const lower = entry.trim().toLowerCase();
    if (lower === targetName) return true;
    const mapped = LEGACY_CONCERN_ALIASES[lower];
    return Array.isArray(mapped) ? mapped.includes(targetName) : false;
  });
}

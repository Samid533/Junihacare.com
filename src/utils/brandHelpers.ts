import type { BrandRecord, Product } from '../types/store.ts';

export function normalizeBrandSlug(raw: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'brand';
}

export function sortBrands(brands: BrandRecord[]): BrandRecord[] {
  return [...brands].sort(
    (a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name)
  );
}

export function productMatchesBrand(product: Product, brand: BrandRecord): boolean {
  if (product.brandId && product.brandId === brand.id) {
    return true;
  }
  return product.brand.trim().toLowerCase() === brand.name.trim().toLowerCase();
}

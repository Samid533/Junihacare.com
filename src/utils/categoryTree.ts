import type { CategoryRecord, Product } from '../types/store.ts';

export interface CategoryTreeNode {
  category: CategoryRecord;
  depth: number;
  breadcrumbLabel: string;
  children: CategoryTreeNode[];
}

export interface FlattenedCategory {
  category: CategoryRecord;
  depth: number;
  breadcrumbLabel: string;
  hasChildren: boolean;
}

export function normalizeCategorySlug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `category-${Date.now()}`;
}

/**
 * Returns all descendant category IDs of `categoryId` (excluding `categoryId` itself).
 * Guarded against pre-existing corrupt cycles via a visited set.
 */
export function getDescendantIds(
  categories: CategoryRecord[],
  categoryId: string
): Set<string> {
  const byParent = new Map<string, CategoryRecord[]>();
  for (const cat of categories) {
    const pid = cat.parentId ?? '';
    if (!pid) continue;
    const list = byParent.get(pid) ?? [];
    list.push(cat);
    byParent.set(pid, list);
  }

  const descendants = new Set<string>();
  const queue: string[] = [categoryId];
  const visited = new Set<string>([categoryId]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = byParent.get(current) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      descendants.add(child.id);
      queue.push(child.id);
    }
  }

  return descendants;
}

/**
 * Returns true if assigning `candidateParentId` as the parent of `categoryId`
 * would create a self-parent or circular ancestor-descendant loop.
 */
export function wouldCreateCycle(
  categories: CategoryRecord[],
  categoryId: string,
  candidateParentId?: string | null
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === categoryId) return true;
  const descendants = getDescendantIds(categories, categoryId);
  return descendants.has(candidateParentId);
}

/**
 * Returns the ordered ancestor breadcrumb trail from root down to `categoryId`.
 */
export function getCategoryBreadcrumbs(
  categories: CategoryRecord[],
  categoryId: string
): CategoryRecord[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const trail: CategoryRecord[] = [];
  const seen = new Set<string>();

  let current = byId.get(categoryId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    trail.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }

  return trail;
}

/**
 * Builds a deterministic sorted forest of categories (unlimited depth).
 * Any orphaned category whose parent does not exist (or is filtered out) is promoted to root cleanly.
 */
export function buildCategoryTree(
  categories: CategoryRecord[],
  options: { activeOnly?: boolean } = {}
): CategoryTreeNode[] {
  const pool = options.activeOnly
    ? categories.filter((c) => c.active)
    : [...categories];

  const sorted = [...pool].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );
  const validIds = new Set(sorted.map((c) => c.id));
  const childrenByParent = new Map<string, CategoryRecord[]>();

  for (const cat of sorted) {
    const parentKey = cat.parentId && validIds.has(cat.parentId) ? cat.parentId : '__root__';
    const list = childrenByParent.get(parentKey) ?? [];
    list.push(cat);
    childrenByParent.set(parentKey, list);
  }

  const visited = new Set<string>();

  const buildBranch = (
    cat: CategoryRecord,
    depth: number,
    ancestorNames: string[]
  ): CategoryTreeNode => {
    visited.add(cat.id);
    const pathNames = [...ancestorNames, cat.name];
    const directChildren = (childrenByParent.get(cat.id) ?? []).filter(
      (c) => !visited.has(c.id)
    );
    return {
      category: cat,
      depth,
      breadcrumbLabel: pathNames.join(' › '),
      children: directChildren.map((child) => buildBranch(child, depth + 1, pathNames)),
    };
  };

  const roots = childrenByParent.get('__root__') ?? [];
  const tree = roots.map((root) => buildBranch(root, 0, []));

  // Guard against any detached cyclic fragments
  for (const cat of sorted) {
    if (!visited.has(cat.id)) {
      tree.push(buildBranch(cat, 0, []));
    }
  }

  return tree;
}

export function flattenCategoryTree(
  categories: CategoryRecord[],
  options: { activeOnly?: boolean } = {}
): FlattenedCategory[] {
  const tree = buildCategoryTree(categories, options);
  const result: FlattenedCategory[] = [];

  const walk = (nodes: CategoryTreeNode[]) => {
    for (const node of nodes) {
      result.push({
        category: node.category,
        depth: node.depth,
        breadcrumbLabel: node.breadcrumbLabel,
        hasChildren: node.children.length > 0,
      });
      if (node.children.length > 0) {
        walk(node.children);
      }
    }
  };

  walk(tree);
  return result;
}

/**
 * Checks whether a product belongs to `category` (either primary categoryId,
 * secondary categoryIds assignment, or legacy category name match).
 */
export function productMatchesCategory(
  product: Product,
  category: CategoryRecord
): boolean {
  if (product.categoryId && product.categoryId === category.id) return true;
  if (Array.isArray(product.categoryIds) && product.categoryIds.includes(category.id)) {
    return true;
  }
  if (!product.categoryId && product.category.toLowerCase() === category.name.toLowerCase()) {
    return true;
  }
  return false;
}

/**
 * Checks whether a product belongs to `categoryId` OR any of its descendant categories.
 */
export function productMatchesCategoryBranch(
  product: Product,
  categories: CategoryRecord[],
  categoryId: string,
  includeDescendants = true
): boolean {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const target = byId.get(categoryId);
  if (!target) return false;

  const targetIds = new Set<string>([categoryId]);
  if (includeDescendants) {
    for (const descId of getDescendantIds(categories, categoryId)) {
      targetIds.add(descId);
    }
  }

  for (const id of targetIds) {
    const cat = byId.get(id);
    if (cat && productMatchesCategory(product, cat)) {
      return true;
    }
  }
  return false;
}

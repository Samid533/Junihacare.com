import type { AdminPermissionKey, AdminRole } from '../types/store.ts';

export const ADMIN_ROLES: AdminRole[] = [
  'Super Admin',
  'Admin',
  'Order Manager',
  'Product Manager',
  'Content Manager',
];

export const ADMIN_PERMISSION_META: {
  key: AdminPermissionKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'dashboard.view',
    label: 'Dashboard Overview',
    description: 'View live revenue, orders, and stock health KPIs.',
  },
  {
    key: 'catalog.manage',
    label: 'Catalog & Taxonomy',
    description: 'Create and edit products, categories, brands, skin types, and concerns.',
  },
  {
    key: 'inventory.manage',
    label: 'Inventory & Batches',
    description: 'Record purchases, adjust stock, manage batches/expiry, and log returns.',
  },
  {
    key: 'orders.manage',
    label: 'Orders & Payments',
    description: 'View order details, update statuses, verify payments, and issue refunds.',
  },
  {
    key: 'customers.manage',
    label: 'Customers',
    description: 'Inspect customer profiles and activate/suspend accounts.',
  },
  {
    key: 'reviews.manage',
    label: 'Reviews Moderation',
    description: 'Approve, hide, feature, or remove customer product reviews.',
  },
  {
    key: 'promotions.manage',
    label: 'Coupons & Combo Offers',
    description: 'Configure coupon codes, usage limits, and multi-product combo bundles.',
  },
  {
    key: 'website.manage',
    label: 'Website & Appearance',
    description: 'Edit homepage banners, navigation menus, CMS pages, theme, and translations.',
  },
  {
    key: 'reports.view',
    label: 'Sales & Stock Reports',
    description: 'Access sales, product performance, and inventory valuation reports.',
  },
  {
    key: 'reports.profit',
    label: 'Profit & Cost Access',
    description: 'View purchase cost prices, COGS, and gross margin profit reports.',
  },
  {
    key: 'settings.manage',
    label: 'Store Settings',
    description: 'Update general store info, delivery zones, payment settings, and notifications.',
  },
  {
    key: 'rbac.manage',
    label: 'Admin Users & Permissions',
    description: 'Manage staff accounts, roles, and role permission defaults.',
  },
  {
    key: 'audit.view',
    label: 'Audit Logs',
    description: 'View chronological staff action and security audit trail.',
  },
];

export const ALL_ADMIN_PERMISSIONS: AdminPermissionKey[] = ADMIN_PERMISSION_META.map(
  (p) => p.key
);

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminRole, AdminPermissionKey[]> = {
  'Super Admin': [...ALL_ADMIN_PERMISSIONS],
  Admin: [
    'dashboard.view',
    'catalog.manage',
    'inventory.manage',
    'orders.manage',
    'customers.manage',
    'reviews.manage',
    'promotions.manage',
    'website.manage',
    'reports.view',
    'reports.profit',
    'settings.manage',
    'audit.view',
  ],
  'Order Manager': [
    'dashboard.view',
    'orders.manage',
    'customers.manage',
    'inventory.manage',
    'reports.view',
  ],
  'Product Manager': [
    'dashboard.view',
    'catalog.manage',
    'inventory.manage',
    'promotions.manage',
    'reviews.manage',
    'reports.view',
  ],
  'Content Manager': [
    'dashboard.view',
    'website.manage',
    'reviews.manage',
    'promotions.manage',
  ],
};

export function resolveRolePermissionsMap(
  overrides?: Partial<Record<AdminRole, AdminPermissionKey[]>>
): Record<AdminRole, AdminPermissionKey[]> {
  const next: Record<AdminRole, AdminPermissionKey[]> = {
    'Super Admin': [...ALL_ADMIN_PERMISSIONS],
    Admin: [...DEFAULT_ROLE_PERMISSIONS.Admin],
    'Order Manager': [...DEFAULT_ROLE_PERMISSIONS['Order Manager']],
    'Product Manager': [...DEFAULT_ROLE_PERMISSIONS['Product Manager']],
    'Content Manager': [...DEFAULT_ROLE_PERMISSIONS['Content Manager']],
  };
  if (overrides) {
    for (const role of ADMIN_ROLES) {
      if (role === 'Super Admin') continue; // Super Admin always retains full access
      const custom = overrides[role];
      if (Array.isArray(custom)) {
        next[role] = Array.from(new Set(custom));
      }
    }
  }
  return next;
}

export function resolveUserPermissions(
  role: AdminRole,
  rolePermissionsMap?: Partial<Record<AdminRole, AdminPermissionKey[]>>,
  customPermissions?: AdminPermissionKey[]
): AdminPermissionKey[] {
  if (role === 'Super Admin') {
    return [...ALL_ADMIN_PERMISSIONS];
  }
  const map = resolveRolePermissionsMap(rolePermissionsMap);
  if (Array.isArray(customPermissions) && customPermissions.length > 0) {
    return Array.from(new Set(customPermissions));
  }
  return map[role] ?? [];
}

export function hasAdminPermission(
  permissions: AdminPermissionKey[] | undefined,
  required: AdminPermissionKey
): boolean {
  if (!permissions || permissions.length === 0) return false;
  return permissions.includes(required);
}

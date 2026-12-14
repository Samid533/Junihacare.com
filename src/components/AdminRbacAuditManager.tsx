import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import {
  AdminPermissionKey,
  AdminRole,
  AdminUserPublic,
  AuditCategory,
  CustomerAccountStatus,
  ProductReview,
} from '../types/store';
import { formatBdt, formatDateTime, formatShortDate } from '../utils/format';
import {
  ADMIN_PERMISSION_META,
  ADMIN_ROLES,
  resolveRolePermissionsMap,
} from '../utils/rbacHelpers';
import { AdminConfirmDialog } from './AdminConfirmDialog';

interface AdminRbacAuditManagerProps {
  mode: 'customers' | 'reviews' | 'rbac' | 'audit';
}

export function AdminRbacAuditManager({ mode }: AdminRbacAuditManagerProps) {
  const {
    snapshot,
    orders,
    products,
    reviews,
    adminUsers,
    rolePermissions,
    auditLogsPage,
    refreshAdminStore,
    refreshAuditLogs,
    updateCustomerStatus,
    moderateReview,
    deleteReview,
    upsertAdminUser,
    deleteAdminUser,
    saveRolePermissions,
    hasAdminPermission,
  } = useStore();

  // Customers state
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerStatusConfirm, setCustomerStatusConfirm] = useState<{
    id: string;
    name: string;
    nextStatus: CustomerAccountStatus;
  } | null>(null);

  // Reviews state
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'active' | 'hidden' | 'featured'>('all');
  const [deletingReview, setDeletingReview] = useState<ProductReview | null>(null);

  // RBAC Staff & Matrix state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<AdminRole>('Order Manager');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffActive, setStaffActive] = useState(true);
  const [deletingUser, setDeletingUser] = useState<AdminUserPublic | null>(null);
  const [roleMatrixDraft, setRoleMatrixDraft] = useState<Record<AdminRole, AdminPermissionKey[]>>(
    () => resolveRolePermissionsMap(rolePermissions)
  );
  const [rbacError, setRbacError] = useState('');

  // Audit logs state
  const [auditCategory, setAuditCategory] = useState<AuditCategory | 'all'>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setRoleMatrixDraft(resolveRolePermissionsMap(rolePermissions));
  }, [rolePermissions]);

  useEffect(() => {
    if (mode === 'rbac' && hasAdminPermission('rbac.manage') && adminUsers.length === 0) {
      void refreshAdminStore();
    }
  }, [mode, hasAdminPermission, adminUsers.length, refreshAdminStore]);

  useEffect(() => {
    if (mode === 'audit' && hasAdminPermission('audit.view')) {
      void refreshAuditLogs({
        category: auditCategory,
        search: auditSearch.trim() || undefined,
        page: auditPage,
        pageSize: 20,
      });
    }
  }, [mode, auditCategory, auditSearch, auditPage, hasAdminPermission, refreshAuditLogs]);

  // CUSTOMERS VIEW
  const customerRows = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return snapshot.customers
      .map((c) => {
        const custOrders = orders.filter(
          (o) => o.customerId === c.id || o.customer.phone === c.phone
        );
        const totalSpent = custOrders
          .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded')
          .reduce((sum, o) => sum + o.totalBdt, 0);
        return {
          customer: c,
          orderCount: custOrders.length,
          totalSpent,
        };
      })
      .filter(({ customer }) => {
        if (!q) return true;
        return (
          customer.fullName.toLowerCase().includes(q) ||
          customer.phone.toLowerCase().includes(q) ||
          (customer.email ?? '').toLowerCase().includes(q)
        );
      });
  }, [snapshot.customers, orders, customerSearch]);

  // REVIEWS VIEW
  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return reviews.filter((r) => {
      if (reviewFilter === 'active' && !r.active) return false;
      if (reviewFilter === 'hidden' && r.active) return false;
      if (reviewFilter === 'featured' && !r.featuredOnHome) return false;
      if (!q) return true;
      const prodName = products.find((p) => p.id === r.productId)?.name ?? '';
      return (
        r.authorName.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        prodName.toLowerCase().includes(q)
      );
    });
  }, [reviews, products, reviewSearch, reviewFilter]);

  if (mode === 'customers') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DCE2] bg-white p-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
              <Users className="h-4 w-4 text-[var(--jc-accent)]" />
              <span>Customers ({snapshot.customers.length})</span>
            </h2>
            <p className="text-xs text-[#754C62]">
              Inspect shopper order history and suspend or reactivate customer accounts.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
            <input
              type="search"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search name, phone, email..."
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
              <tr>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Mobile &amp; Email</th>
                <th className="px-4 py-3 font-semibold">Delivery Area</th>
                <th className="px-4 py-3 text-right font-semibold">Orders</th>
                <th className="px-4 py-3 text-right font-semibold">Lifetime Spend</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Account Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F0F1]">
              {customerRows.map(({ customer, orderCount, totalSpent }) => {
                const status = customer.accountStatus ?? 'active';
                return (
                  <tr key={customer.id} className="hover:bg-[#FFF9F5]/75">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#57243F]">{customer.fullName}</p>
                      <p className="text-[11px] text-[#754C62]">
                        Joined {formatShortDate(customer.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="tabular-nums text-[#57243F]">{customer.phone}</p>
                      {customer.email && (
                        <p className="text-[11px] text-[#754C62]">{customer.email}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#754C62]">
                      {customer.savedArea}, {customer.savedDistrict || 'Dhaka'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#57243F]">
                      {orderCount}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-[#57243F]">
                      {formatBdt(totalSpent)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          status === 'active'
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : status === 'suspended'
                            ? 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                            : 'border-[#DF9AA7] bg-[#FBECEF] text-[#9E3548]'
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <select
                        value={status}
                        aria-label={`Change status for ${customer.fullName}`}
                        onChange={(e) =>
                          setCustomerStatusConfirm({
                            id: customer.id,
                            name: customer.fullName,
                            nextStatus: e.target.value as CustomerAccountStatus,
                          })
                        }
                        className="h-8 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-[11px] font-semibold text-[#57243F]"
                      >
                        <option value="active">Active</option>
                        <option value="suspended">Suspended</option>
                        <option value="deactivated">Deactivated</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <AdminConfirmDialog
          open={Boolean(customerStatusConfirm)}
          title={`Set ${customerStatusConfirm?.name ?? 'Customer'} to ${
            customerStatusConfirm?.nextStatus ?? ''
          }?`}
          description={
            customerStatusConfirm?.nextStatus === 'active'
              ? 'This customer will regain normal sign-in access.'
              : 'Suspended or deactivated accounts are blocked from customer sign-in until reactivated.'
          }
          confirmLabel="Update Account Status"
          tone={customerStatusConfirm?.nextStatus === 'active' ? 'neutral' : 'danger'}
          busy={isBusy}
          onCancel={() => setCustomerStatusConfirm(null)}
          onConfirm={async () => {
            if (!customerStatusConfirm) return;
            setIsBusy(true);
            try {
              await updateCustomerStatus(
                customerStatusConfirm.id,
                customerStatusConfirm.nextStatus
              );
              setCustomerStatusConfirm(null);
            } finally {
              setIsBusy(false);
            }
          }}
        />
      </div>
    );
  }

  if (mode === 'reviews') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DCE2] bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#57243F]">
              Product Reviews ({reviews.length})
            </h2>
            {(['all', 'active', 'hidden', 'featured'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setReviewFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                  reviewFilter === tab
                    ? 'bg-[#57243F] text-white'
                    : 'border border-[#E9DCE2] bg-[#FFF9F5] text-[#57243F]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
            <input
              type="search"
              value={reviewSearch}
              onChange={(e) => setReviewSearch(e.target.value)}
              placeholder="Search reviewer or product..."
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="space-y-3">
          {filteredReviews.length === 0 ? (
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-8 text-center text-xs text-[#754C62]">
              No reviews match your filter.
            </div>
          ) : (
            filteredReviews.map((rev) => {
              const prod = products.find((p) => p.id === rev.productId);
              return (
                <div
                  key={rev.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E9DCE2] bg-white p-4 text-xs sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-0.5 text-[var(--jc-accent)]">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${
                              i < rev.rating ? 'fill-current' : 'text-[#E9DCE2]'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-semibold text-[#57243F]">{rev.authorName}</span>
                      {rev.verifiedPurchase && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#C5DEC9] bg-[#F1F8F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#2F633B]">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified Buyer
                        </span>
                      )}
                      {prod && (
                        <span className="text-[11px] font-medium text-[#754C62]">
                          on {prod.name}
                        </span>
                      )}
                    </div>
                    {rev.title && <p className="font-semibold text-[#57243F]">{rev.title}</p>}
                    <p className="leading-relaxed text-[#754C62]">{rev.comment}</p>
                    {rev.images && rev.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {rev.images.map((imgUrl, idx) => (
                          <img
                            key={idx}
                            src={imgUrl}
                            alt={`Customer upload ${idx + 1}`}
                            className="h-14 w-14 rounded-lg border border-[#E9DCE2] object-cover"
                          />
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-[#8A6779]">
                      {formatShortDate(rev.createdAt)}
                      {rev.orderId ? ` · Order ${rev.orderId}` : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void moderateReview(rev.id, { active: !rev.active })}
                      className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold ${
                        rev.active
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                      }`}
                    >
                      {rev.active ? 'Published' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void moderateReview(rev.id, { featuredOnHome: !rev.featuredOnHome })
                      }
                      className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold ${
                        rev.featuredOnHome
                          ? 'border-[#E9A3BD] bg-[#F8DDE9] text-[var(--jc-accent)]'
                          : 'border-[#E9DCE2] bg-white text-[#57243F]'
                      }`}
                    >
                      {rev.featuredOnHome ? 'Featured Home' : 'Feature'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingReview(rev)}
                      aria-label={`Delete review by ${rev.authorName}`}
                      className="rounded border border-[#E9DCE2] p-1.5 text-[#8A6779] hover:border-[#DF9AA7] hover:text-[#9E3548]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <AdminConfirmDialog
          open={Boolean(deletingReview)}
          title="Delete Customer Review?"
          description={`Remove review by ${deletingReview?.authorName ?? 'customer'} permanently?`}
          confirmLabel="Delete Review"
          busy={isBusy}
          onCancel={() => setDeletingReview(null)}
          onConfirm={async () => {
            if (!deletingReview) return;
            setIsBusy(true);
            try {
              await deleteReview(deletingReview.id);
              setDeletingReview(null);
            } finally {
              setIsBusy(false);
            }
          }}
        />
      </div>
    );
  }

  if (mode === 'rbac') {
    const resetStaffForm = () => {
      setEditingUserId(null);
      setStaffName('');
      setStaffEmail('');
      setStaffRole('Order Manager');
      setStaffPassword('');
      setStaffActive(true);
      setRbacError('');
    };

    const handleSaveStaffUser = async (e: React.FormEvent) => {
      e.preventDefault();
      setRbacError('');
      if (staffName.trim().length < 2) {
        setRbacError('Enter staff member full name.');
        return;
      }
      if (!staffEmail.includes('@')) {
        setRbacError('Enter a valid staff email address.');
        return;
      }
      if (!editingUserId && staffPassword.length < 6) {
        setRbacError('New staff accounts require an initial password of at least 6 characters.');
        return;
      }
      setIsBusy(true);
      try {
        const res = await upsertAdminUser({
          id: editingUserId ?? undefined,
          name: staffName.trim(),
          email: staffEmail.trim().toLowerCase(),
          role: staffRole,
          active: staffActive,
          password: staffPassword.trim() || undefined,
        });
        if (!res.ok) {
          setRbacError(res.error ?? 'Failed to save staff account.');
          return;
        }
        resetStaffForm();
      } finally {
        setIsBusy(false);
      }
    };

    const toggleRolePerm = (role: AdminRole, perm: AdminPermissionKey) => {
      if (role === 'Super Admin') return;
      setRoleMatrixDraft((prev) => {
        const existing = prev[role] ?? [];
        const next = existing.includes(perm)
          ? existing.filter((p) => p !== perm)
          : [...existing, perm];
        return { ...prev, [role]: next };
      });
    };

    const handleSaveMatrix = async () => {
      setIsBusy(true);
      try {
        await saveRolePermissions(roleMatrixDraft);
      } finally {
        setIsBusy(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Staff Directory */}
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
              <UserCheck className="h-4 w-4 text-[var(--jc-accent)]" />
              <span>Admin Staff Users ({adminUsers.length})</span>
            </h2>
            <p className="mt-1 text-xs text-[#754C62]">
              Role-based staff accounts. Each account logs in with email and password.
            </p>

            <div className="mt-4 divide-y divide-[#F2F0F1]">
              {adminUsers.map((user) => (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#57243F]">{user.name}</span>
                      <span className="rounded bg-[#F8DDE9] px-2 py-0.5 text-[10px] font-semibold text-[#57243F]">
                        {user.role}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          user.active
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                        }`}
                      >
                        {user.active ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#754C62]">
                      {user.email}
                      {user.lastLoginAt
                        ? ` · Last login ${formatShortDate(user.lastLoginAt)}`
                        : ' · Never logged in'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUserId(user.id);
                        setStaffName(user.name);
                        setStaffEmail(user.email);
                        setStaffRole(user.role);
                        setStaffActive(user.active);
                        setStaffPassword('');
                        setRbacError('');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#E9DCE2] px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingUser(user)}
                      aria-label={`Delete ${user.name}`}
                      className="rounded border border-[#E9DCE2] p-1.5 text-[#8A6779] hover:border-[#DF9AA7] hover:text-[#9E3548]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Add / Edit Staff Form */}
          <form
            onSubmit={handleSaveStaffUser}
            className="space-y-3 rounded-2xl border border-[#E9DCE2] bg-white p-5 text-xs lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                <Plus className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>{editingUserId ? 'Edit Staff Account' : 'Add Staff Account'}</span>
              </h3>
              {editingUserId && (
                <button
                  type="button"
                  onClick={resetStaffForm}
                  className="text-[11px] font-semibold text-[var(--jc-accent)] hover:underline"
                >
                  New Account
                </button>
              )}
            </div>

            {rbacError && (
              <div
                role="alert"
                className="rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 py-2 font-medium text-[#9E3548]"
              >
                {rbacError}
              </div>
            )}

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Full Name *</label>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="e.g. Farhana Yasmin"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">Staff Email *</label>
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="staff@junihacare.com"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-[#754C62]">Role *</label>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as AdminRole)}
                  className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5"
                >
                  {ADMIN_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center pt-4">
                <label className="inline-flex items-center gap-2 font-medium text-[#57243F]">
                  <input
                    type="checkbox"
                    checked={staffActive}
                    onChange={(e) => setStaffActive(e.target.checked)}
                    className="h-4 w-4 accent-[var(--jc-accent)]"
                  />
                  <span>Account Active</span>
                </label>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#754C62]">
                {editingUserId ? 'New Password (Leave blank to keep)' : 'Initial Password *'}
              </label>
              <input
                type="password"
                required={!editingUserId}
                minLength={6}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3"
              />
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[42px] w-full rounded-lg bg-[var(--jc-accent)] font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
            >
              {isBusy ? 'Saving...' : editingUserId ? 'Update Staff User' : 'Create Staff User'}
            </button>
          </form>
        </div>

        {/* Role Permission Matrix */}
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
                <ShieldCheck className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>Role Permission Matrix</span>
              </h3>
              <p className="text-xs text-[#754C62]">
                Configure which dashboard modules each staff role can access. Super Admin always
                retains full system access.
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleSaveMatrix}
              className="min-h-[40px] rounded-lg bg-[#57243F] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-50"
            >
              Save Role Permissions
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Module Permission</th>
                  {ADMIN_ROLES.map((role) => (
                    <th key={role} className="px-3 py-2.5 text-center font-semibold">
                      {role}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {ADMIN_PERMISSION_META.map((perm) => (
                  <tr key={perm.key} className="hover:bg-[#FFF9F5]/60">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#57243F]">{perm.label}</p>
                      <p className="text-[11px] text-[#754C62]">{perm.description}</p>
                    </td>
                    {ADMIN_ROLES.map((role) => {
                      const checked = roleMatrixDraft[role]?.includes(perm.key) ?? false;
                      return (
                        <td key={role} className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={role === 'Super Admin'}
                            aria-label={`${role} ${perm.label}`}
                            onChange={() => toggleRolePerm(role, perm.key)}
                            className="h-4 w-4 accent-[var(--jc-accent)] disabled:opacity-50"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <AdminConfirmDialog
          open={Boolean(deletingUser)}
          title={`Remove Staff User "${deletingUser?.name ?? ''}"?`}
          description="They will immediately lose access to the Juniha Care admin dashboard."
          confirmLabel="Remove User"
          busy={isBusy}
          onCancel={() => setDeletingUser(null)}
          onConfirm={async () => {
            if (!deletingUser) return;
            setIsBusy(true);
            try {
              await deleteAdminUser(deletingUser.id);
              setDeletingUser(null);
            } finally {
              setIsBusy(false);
            }
          }}
        />
      </div>
    );
  }

  // AUDIT LOGS VIEW
  const entries = auditLogsPage?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((auditLogsPage?.total ?? 0) / 20));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DCE2] bg-white p-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
            <ClipboardList className="h-4 w-4 text-[var(--jc-accent)]" />
            <span>Staff Activity &amp; Audit Logs</span>
          </h2>
          <p className="text-xs text-[#754C62]">
            Chronological log of admin sign-ins, catalog edits, stock updates, orders, and RBAC
            changes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={auditCategory}
            onChange={(e) => {
              setAuditCategory(e.target.value as AuditCategory | 'all');
              setAuditPage(1);
            }}
            aria-label="Filter audit logs by category"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F]"
          >
            <option value="all">All Categories</option>
            <option value="auth">Auth</option>
            <option value="catalog">Catalog</option>
            <option value="inventory">Inventory</option>
            <option value="orders">Orders</option>
            <option value="customers">Customers</option>
            <option value="reviews">Reviews</option>
            <option value="promotions">Promotions</option>
            <option value="settings">Settings</option>
            <option value="rbac">RBAC &amp; Users</option>
          </select>

          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#754C62]" />
            <input
              type="search"
              value={auditSearch}
              onChange={(e) => {
                setAuditSearch(e.target.value);
                setAuditPage(1);
              }}
              placeholder="Search actor or summary..."
              className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
        {entries.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#754C62]">No audit log entries found.</p>
        ) : (
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Staff Actor</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F0F1]">
              {entries.map((log) => (
                <tr key={log.id} className="hover:bg-[#FFF9F5]/65">
                  <td className="px-4 py-3 font-mono text-[11px] text-[#754C62] whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#57243F]">{log.actorName}</p>
                    <p className="text-[11px] text-[#754C62]">{log.actorRole}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-[#F2F0F1] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#57243F]">
                      {log.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[var(--jc-accent)]">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-[#57243F]">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#754C62]">
          <span className="tabular-nums">
            Page {auditPage} of {totalPages} ({auditLogsPage?.total ?? 0} total entries)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={auditPage <= 1}
              onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-[#E9DCE2] bg-white px-3 py-1.5 font-semibold text-[#57243F] disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={auditPage >= totalPages}
              onClick={() => setAuditPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-[#E9DCE2] bg-white px-3 py-1.5 font-semibold text-[#57243F] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { Check, KeyRound, LogOut, MapPin, Package, Pencil, Plus, Trash2, User, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { DeliveryZone, SavedCustomerAddress } from '../types/store';
import { BANGLADESH_DISTRICTS, getActiveDeliveryZones } from '../utils/deliveryHelpers';
import { formatBdt, formatShortDate, isValidBangladeshPhone } from '../utils/format';
import { getOrderStatusTone, getPaymentStatusTone } from '../utils/paymentHelpers';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function CustomerAccountModal() {
  const {
    settings,
    isAccountOpen,
    setIsAccountOpen,
    activeCustomer,
    signInCustomer,
    registerCustomer,
    updateCustomerProfile,
    requestPasswordReset,
    confirmPasswordReset,
    saveCustomerAddress,
    deleteCustomerAddress,
    signOutCustomer,
    customerOrders,
    wishlist,
    openWishlistView,
    openOrderTracker,
    t,
  } = useStore();

  const activeZones = useMemo(() => getActiveDeliveryZones(settings), [settings]);
  const defaultZone = activeZones[0]?.name ?? 'Inside Dhaka';

  const [mode, setMode] = useState<'signin' | 'register' | 'reset'>('signin');
  const [signInPhone, setSignInPhone] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [savedZone, setSavedZone] = useState<DeliveryZone>(defaultZone);
  const [savedDistrict, setSavedDistrict] = useState('Dhaka');
  const [savedArea, setSavedArea] = useState('');
  const [savedAddress, setSavedAddress] = useState('');

  // Password reset state
  const [resetPhone, setResetPhone] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetPreviewCode, setResetPreviewCode] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // Profile editor state when signed in
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCurrentPassword, setEditCurrentPassword] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');

  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  // Saved Address Book state when signed in
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [addrLabel, setAddrLabel] = useState('');
  const [addrFullName, setAddrFullName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrZone, setAddrZone] = useState<DeliveryZone>(defaultZone);
  const [addrDistrict, setAddrDistrict] = useState('Dhaka');
  const [addrArea, setAddrArea] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrNote, setAddrNote] = useState('');
  const [addrDefault, setAddrDefault] = useState(true);

  if (!isAccountOpen) return null;

  const savedAddresses: SavedCustomerAddress[] = activeCustomer
    ? activeCustomer.addresses && activeCustomer.addresses.length > 0
      ? activeCustomer.addresses
      : [
          {
            id: 'primary-address',
            label: 'Primary',
            fullName: activeCustomer.fullName,
            phone: activeCustomer.phone,
            deliveryZone: activeCustomer.savedZone,
            district: activeCustomer.savedDistrict || 'Dhaka',
            areaOrUpazila: activeCustomer.savedArea,
            streetAddress: activeCustomer.savedAddress,
            isDefault: true,
          },
        ]
    : [];

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusNotice('');
    if (!isValidBangladeshPhone(signInPhone)) {
      setError('Enter a valid Bangladesh phone number (e.g. 01712345678).');
      return;
    }
    setIsBusy(true);
    try {
      const ok = await signInCustomer(signInPhone, signInPassword || undefined);
      if (!ok) {
        setError(
          'Could not sign in. Check your phone number and password, or switch to Create Account.'
        );
      } else {
        setSignInPassword('');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusNotice('');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!isValidBangladeshPhone(phone)) {
      setError('Enter a valid Bangladesh mobile number (01XXXXXXXXX).');
      return;
    }
    if (regPassword && regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (regPassword && regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsBusy(true);
    try {
      const created = await registerCustomer({
        fullName,
        phone,
        email,
        password: regPassword || undefined,
        savedZone: savedZone || defaultZone,
        savedDistrict: savedDistrict.trim() || 'Dhaka',
        savedArea: savedArea || 'Dhaka',
        savedAddress: savedAddress || 'Address saved on file',
      });
      if (!created) {
        setError('Could not register account. Please verify your details.');
      } else {
        setRegPassword('');
        setRegConfirmPassword('');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusNotice('');
    setResetPreviewCode('');
    if (!isValidBangladeshPhone(resetPhone)) {
      setError('Enter your registered Bangladesh mobile number (01XXXXXXXXX).');
      return;
    }
    setIsBusy(true);
    try {
      const res = await requestPasswordReset(resetPhone);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setStatusNotice(res.message);
      if (res.resetCodePreview) {
        setResetPreviewCode(res.resetCodePreview);
      }
      setResetStep('confirm');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusNotice('');
    if (resetCode.trim().length < 4) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    if (resetNewPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setIsBusy(true);
    try {
      const res = await confirmPasswordReset({
        phone: resetPhone,
        code: resetCode.trim(),
        newPassword: resetNewPassword,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMode('signin');
      setSignInPhone(resetPhone);
      setSignInPassword('');
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetPreviewCode('');
      setResetStep('request');
      setStatusNotice('Password updated successfully. You can now sign in.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    setError('');
    setStatusNotice('');
    if (editFullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (editPhone.trim() && !isValidBangladeshPhone(editPhone)) {
      setError('Enter a valid Bangladesh phone number.');
      return;
    }
    if (editNewPassword && editNewPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setIsBusy(true);
    try {
      const res = await updateCustomerProfile({
        fullName: editFullName.trim(),
        email: editEmail.trim() || undefined,
        phone: editPhone.trim() || undefined,
        currentPassword: editCurrentPassword || undefined,
        newPassword: editNewPassword || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setShowEditProfile(false);
      setEditCurrentPassword('');
      setEditNewPassword('');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveNewAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    setError('');
    const targetName = addrFullName.trim() || activeCustomer.fullName;
    const targetPhone = addrPhone.trim() || activeCustomer.phone;
    if (!isValidBangladeshPhone(targetPhone)) {
      setError('Enter a valid Bangladesh mobile number for this address.');
      return;
    }
    if (
      addrDistrict.trim().length < 2 ||
      addrArea.trim().length < 2 ||
      addrStreet.trim().length < 5
    ) {
      setError('Please provide district, area/upazila, and full street address.');
      return;
    }
    setIsBusy(true);
    try {
      const updated = await saveCustomerAddress({
        label: addrLabel.trim() || undefined,
        fullName: targetName,
        phone: targetPhone,
        deliveryZone: addrZone || defaultZone,
        district: addrDistrict.trim(),
        areaOrUpazila: addrArea.trim(),
        streetAddress: addrStreet.trim(),
        deliveryNote: addrNote.trim() || undefined,
        isDefault: addrDefault,
      });
      if (updated) {
        setShowAddAddress(false);
        setAddrLabel('');
        setAddrArea('');
        setAddrStreet('');
        setAddrNote('');
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.account.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsAccountOpen(false);
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <User className="h-5 w-5 text-[var(--jc-accent)]" aria-hidden="true" />
            <h2 className="font-editorial text-2xl font-semibold text-[#57243F]">
              {t.account.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setIsAccountOpen(false)}
            aria-label="Close account modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:bg-[#F2F0F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-[#DF9AA7] bg-[var(--jc-accent-wash)] px-3.5 py-2.5 text-xs text-[#8C223D]">
              {error}
            </div>
          )}

          {statusNotice && (
            <div className="mb-4 rounded-lg border border-[#B9DEC5] bg-[#EDF7F0] px-3.5 py-2.5 text-xs text-[#2F633B]">
              {statusNotice}
            </div>
          )}

          {activeCustomer ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#E9DCE2] bg-white p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-medium text-[var(--jc-accent)]">
                        Signed In Member
                      </p>
                      {activeCustomer.accountStatus &&
                        activeCustomer.accountStatus !== 'active' && (
                          <span className="rounded bg-[#FBECEF] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#9E3548]">
                            {activeCustomer.accountStatus}
                          </span>
                        )}
                    </div>
                    <p className="mt-0.5 text-lg font-semibold text-[#57243F]">
                      {activeCustomer.fullName}
                    </p>
                    <p className="text-xs text-[#754C62] tabular-nums">
                      {activeCustomer.phone}
                      {activeCustomer.email ? ` · ${activeCustomer.email}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setShowEditProfile((prev) => !prev);
                        setEditFullName(activeCustomer.fullName);
                        setEditEmail(activeCustomer.email ?? '');
                        setEditPhone(activeCustomer.phone);
                        setEditCurrentPassword('');
                        setEditNewPassword('');
                        setError('');
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>{showEditProfile ? 'Cancel' : 'Edit Profile'}</span>
                    </Button>
                    <Button variant="outline" size="sm" onClick={signOutCustomer}>
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{t.account.signOut}</span>
                    </Button>
                  </div>
                </div>

                {showEditProfile && (
                  <form
                    onSubmit={handleSaveProfile}
                    className="mt-4 space-y-2.5 border-t border-[#F2F0F1] pt-3 text-xs"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                          Full Name *
                        </label>
                        <Input
                          type="text"
                          required
                          value={editFullName}
                          onChange={(e) => setEditFullName(e.target.value)}
                          className="bg-[#FFF9F5] text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                          Mobile Number *
                        </label>
                        <Input
                          type="tel"
                          required
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          className="bg-[#FFF9F5] text-xs tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                          Email
                        </label>
                        <Input
                          type="email"
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="bg-[#FFF9F5] text-xs"
                        />
                      </div>
                      {activeCustomer.hasPassword && (
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                            Current Password (if changing)
                          </label>
                          <Input
                            type="password"
                            value={editCurrentPassword}
                            onChange={(e) => setEditCurrentPassword(e.target.value)}
                            placeholder="••••••••"
                            className="bg-[#FFF9F5] text-xs"
                          />
                        </div>
                      )}
                      <div className={activeCustomer.hasPassword ? '' : 'sm:col-span-2'}>
                        <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                          {activeCustomer.hasPassword
                            ? 'New Password (Optional)'
                            : 'Set Account Password (Optional)'}
                        </label>
                        <Input
                          type="password"
                          value={editNewPassword}
                          onChange={(e) => setEditNewPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="bg-[#FFF9F5] text-xs"
                        />
                      </div>
                    </div>
                    <Button type="submit" size="sm" disabled={isBusy} className="w-full">
                      {isBusy ? 'Saving Profile...' : 'Save Profile Changes'}
                    </Button>
                  </form>
                )}
              </div>

              <div className="rounded-2xl border border-[#E9DCE2] bg-white p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 font-semibold text-[#57243F]">
                    <MapPin className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                    <span>
                      {t.account.savedAddresses} ({savedAddresses.length})
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddAddress((prev) => !prev);
                      setAddrFullName(activeCustomer.fullName);
                      setAddrPhone(activeCustomer.phone);
                      setAddrZone(defaultZone);
                      setError('');
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--jc-accent)] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showAddAddress ? 'Cancel' : 'Add Address'}</span>
                  </button>
                </div>

                {showAddAddress && (
                  <form
                    onSubmit={handleSaveNewAddress}
                    className="mt-3 space-y-2.5 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        type="text"
                        value={addrLabel}
                        onChange={(e) => setAddrLabel(e.target.value)}
                        placeholder="Label (e.g. Home, Office)"
                        className="bg-white text-xs"
                      />
                      <select
                        value={addrZone}
                        onChange={(e) => setAddrZone(e.target.value)}
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs"
                      >
                        {activeZones.map((zone) => (
                          <option key={zone.id} value={zone.name}>
                            {zone.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="text"
                        value={addrFullName}
                        onChange={(e) => setAddrFullName(e.target.value)}
                        placeholder="Recipient name"
                        className="bg-white text-xs"
                      />
                      <Input
                        type="tel"
                        value={addrPhone}
                        onChange={(e) => setAddrPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="bg-white text-xs tabular-nums"
                      />
                      <Input
                        type="text"
                        list="jc-account-districts"
                        value={addrDistrict}
                        onChange={(e) => setAddrDistrict(e.target.value)}
                        placeholder="District (e.g. Dhaka)"
                        className="bg-white text-xs"
                      />
                      <Input
                        type="text"
                        value={addrArea}
                        onChange={(e) => setAddrArea(e.target.value)}
                        placeholder="Area / Upazila"
                        className="bg-white text-xs"
                      />
                      <div className="sm:col-span-2">
                        <Input
                          type="text"
                          value={addrStreet}
                          onChange={(e) => setAddrStreet(e.target.value)}
                          placeholder="Full street address, house, flat"
                          className="bg-white text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="text"
                          value={addrNote}
                          onChange={(e) => setAddrNote(e.target.value)}
                          placeholder="Delivery note (optional)"
                          className="bg-white text-xs"
                        />
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 text-[11px] text-[#57243F]">
                      <input
                        type="checkbox"
                        checked={addrDefault}
                        onChange={(e) => setAddrDefault(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                      />
                      <span>Set as default checkout address</span>
                    </label>
                    <Button type="submit" size="sm" disabled={isBusy} className="w-full">
                      {isBusy ? 'Saving...' : 'Save Address'}
                    </Button>
                  </form>
                )}

                <ul className="mt-3 space-y-2.5">
                  {savedAddresses.map((addr) => (
                    <li
                      key={addr.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#57243F]">
                            {addr.label || 'Saved Address'}
                          </span>
                          {addr.isDefault && (
                            <span className="rounded bg-[#EDE9D0] px-1.5 py-0.5 text-[10px] font-medium text-[#57243F]">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[#57243F]">{addr.streetAddress}</p>
                        <p className="text-[11px] text-[#754C62]">
                          {addr.areaOrUpazila}, {addr.district} · {addr.deliveryZone}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {!addr.isDefault && activeCustomer.addresses?.length ? (
                          <button
                            type="button"
                            onClick={() => void saveCustomerAddress({ ...addr, isDefault: true })}
                            title="Make default"
                            className="rounded p-1.5 text-[#754C62] hover:bg-white hover:text-[var(--jc-accent)]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        {activeCustomer.addresses && activeCustomer.addresses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void deleteCustomerAddress(addr.id)}
                            title="Delete address"
                            className="rounded p-1.5 text-[#8A6779] hover:bg-white hover:text-[#9E3548]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                <datalist id="jc-account-districts">
                  {BANGLADESH_DISTRICTS.map((dist) => (
                    <option key={dist} value={dist} />
                  ))}
                </datalist>

                {settings.wishlistEnabled && (
                  <p className="mt-3 text-[#754C62] tabular-nums">
                    {t.account.wishlistCount}:{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountOpen(false);
                        openWishlistView();
                      }}
                      className="font-semibold text-[var(--jc-accent)] hover:underline"
                    >
                      {wishlist.length}
                    </button>
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[#E9DCE2] bg-white p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                  <Package className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                  <span>
                    {t.account.myOrders} ({customerOrders.length})
                  </span>
                </p>
                {customerOrders.length === 0 ? (
                  <p className="mt-3 text-xs text-[#754C62]">
                    You haven’t placed any orders under this account yet.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#F2F0F1]">
                    {customerOrders.map((ord) => {
                      const stTone = getOrderStatusTone(ord.status);
                      const payTone = getPaymentStatusTone(ord.paymentStatus);
                      return (
                        <li
                          key={ord.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold text-[var(--jc-accent)]">
                                {ord.id}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${stTone.bg} ${stTone.border} ${stTone.text}`}
                              >
                                {ord.status}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${payTone.bg} ${payTone.border} ${payTone.text}`}
                              >
                                {ord.paymentStatus}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-[#754C62]">
                              {formatShortDate(ord.createdAt)} · {ord.items.length} item(s) ·{' '}
                              {ord.paymentMethod}
                              {(ord.refundedAmountBdt ?? 0) > 0
                                ? ` · Refunded ${formatBdt(ord.refundedAmountBdt ?? 0)}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-semibold text-[#57243F] tabular-nums">
                              {formatBdt(ord.totalBdt)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsAccountOpen(false);
                                openOrderTracker(ord.id, activeCustomer.phone);
                              }}
                              className="font-semibold text-[var(--jc-accent)] hover:underline"
                            >
                              Track
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[#754C62]">{t.account.guestNote}</p>

              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F2F0F1] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError('');
                  }}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                    mode === 'signin'
                      ? 'bg-white text-[#57243F] shadow-xs'
                      : 'text-[#754C62] hover:text-[#57243F]'
                  }`}
                >
                  {t.account.signInTab}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-white text-[#57243F] shadow-xs'
                      : 'text-[#754C62] hover:text-[#57243F]'
                  }`}
                >
                  {t.account.registerTab}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setResetStep('request');
                    setError('');
                    setStatusNotice('');
                  }}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                    mode === 'reset'
                      ? 'bg-white text-[#57243F] shadow-xs'
                      : 'text-[#754C62] hover:text-[#57243F]'
                  }`}
                >
                  Reset Password
                </button>
              </div>

              {mode === 'signin' && (
                <form onSubmit={handleSignIn} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Registered Mobile Number
                    </label>
                    <Input
                      type="tel"
                      required
                      value={signInPhone}
                      onChange={(e) => setSignInPhone(e.target.value)}
                      placeholder="01712345678"
                      className="min-h-[42px] bg-white text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-[#754C62]">
                        Password (if set on account)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setResetPhone(signInPhone);
                          setResetStep('request');
                          setError('');
                        }}
                        className="text-[11px] font-medium text-[var(--jc-accent)] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <Input
                      type="password"
                      value={signInPassword}
                      onChange={(e) => setSignInPassword(e.target.value)}
                      placeholder="Enter account password"
                      className="min-h-[42px] bg-white text-sm"
                    />
                  </div>
                  <Button type="submit" size="lg" disabled={isBusy} className="w-full">
                    {isBusy ? 'Signing In...' : 'Sign In'}
                  </Button>
                  <div className="flex items-center justify-between rounded-lg border border-[#F2F0F1] bg-white px-3 py-2 text-[11px] text-[#754C62]">
                    <span>Sample shopper phone: 01712345678</span>
                    <button
                      type="button"
                      onClick={() => void signInCustomer('01712345678')}
                      className="font-semibold text-[var(--jc-accent)] hover:underline"
                    >
                      Try Sample
                    </button>
                  </div>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={handleRegister} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Full Name *
                      </label>
                      <Input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Mobile *
                      </label>
                      <Input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Email (Optional)
                      </label>
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Password (Min 6 chars)
                      </label>
                      <Input
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create password"
                        className="bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Confirm Password
                      </label>
                      <Input
                        type="password"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="bg-white text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Default Delivery Zone
                      </label>
                      <select
                        value={savedZone}
                        onChange={(e) => setSavedZone(e.target.value as DeliveryZone)}
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-sm"
                      >
                        {activeZones.map((zone) => (
                          <option key={zone.id} value={zone.name}>
                            {zone.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        District
                      </label>
                      <Input
                        type="text"
                        list="jc-reg-districts"
                        value={savedDistrict}
                        onChange={(e) => setSavedDistrict(e.target.value)}
                        placeholder="e.g. Dhaka"
                        className="bg-white text-sm"
                      />
                      <datalist id="jc-reg-districts">
                        {BANGLADESH_DISTRICTS.map((dist) => (
                          <option key={dist} value={dist} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Area / Upazila
                      </label>
                      <Input
                        type="text"
                        value={savedArea}
                        onChange={(e) => setSavedArea(e.target.value)}
                        placeholder="e.g. Banani"
                        className="bg-white text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Street Address
                      </label>
                      <Input
                        type="text"
                        value={savedAddress}
                        onChange={(e) => setSavedAddress(e.target.value)}
                        placeholder="House, Road, Flat"
                        className="bg-white text-sm"
                      />
                    </div>
                  </div>
                  <Button type="submit" size="lg" disabled={isBusy} className="w-full">
                    {isBusy ? 'Saving Account...' : 'Create Account & Sign In'}
                  </Button>
                </form>
              )}

              {mode === 'reset' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border border-[#E9DCE2] bg-white p-3 text-xs text-[#754C62]">
                    <KeyRound className="h-4 w-4 shrink-0 text-[var(--jc-accent)]" />
                    <span>
                      Request a 6-digit verification code for your mobile number, then choose a new
                      password.
                    </span>
                  </div>

                  {resetStep === 'request' ? (
                    <form onSubmit={handleRequestReset} className="space-y-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#754C62]">
                          Registered Mobile Number
                        </label>
                        <Input
                          type="tel"
                          required
                          value={resetPhone}
                          onChange={(e) => setResetPhone(e.target.value)}
                          placeholder="017XXXXXXXX"
                          className="min-h-[42px] bg-white text-sm tabular-nums"
                        />
                      </div>
                      <Button type="submit" size="lg" disabled={isBusy} className="w-full">
                        {isBusy ? 'Sending Code...' : 'Send Reset Code'}
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleConfirmReset} className="space-y-3">
                      {resetPreviewCode && (
                        <div className="rounded-lg border border-[#E9A3BD] bg-[#F8DDE9]/55 px-3 py-2 text-xs text-[#57243F]">
                          Demo SMS Verification Code:{' '}
                          <strong className="font-mono text-sm tracking-wider">
                            {resetPreviewCode}
                          </strong>
                        </div>
                      )}
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#754C62]">
                          6-Digit Reset Code
                        </label>
                        <Input
                          type="text"
                          required
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value)}
                          placeholder="Enter 6-digit code"
                          className="min-h-[42px] bg-white font-mono text-sm tracking-widest"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#754C62]">
                          New Password (Min 6 chars)
                        </label>
                        <Input
                          type="password"
                          required
                          minLength={6}
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          className="bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#754C62]">
                          Confirm New Password
                        </label>
                        <Input
                          type="password"
                          required
                          minLength={6}
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          className="bg-white text-sm"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setResetStep('request')}
                          className="flex-1"
                        >
                          Back
                        </Button>
                        <Button type="submit" disabled={isBusy} className="flex-1">
                          {isBusy ? 'Updating...' : 'Set New Password'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

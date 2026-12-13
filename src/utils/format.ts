/**
 * Formatting & validation helpers tailored for Bangladesh BDT retail.
 */

export function formatBdt(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `৳${safe.toLocaleString('en-US')}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function normalizeBangladeshPhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, '');
}

export function isValidBangladeshPhone(raw: string): boolean {
  const cleaned = normalizeBangladeshPhone(raw);
  return /^(\+?8801|01)[3-9]\d{8}$/.test(cleaned);
}

export function generateOrderId(existingIds: string[]): string {
  let maxNum = 1043;
  for (const id of existingIds) {
    const match = /^JC-(\d+)$/.exec(id);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `JC-${maxNum + 1}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

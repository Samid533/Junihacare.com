import type { AuditLogEntry } from '../../types/store.ts';
import type { ServerStoreState } from '../repositories/storeRepository.ts';

export interface RecordAuditInput {
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  actorRole?: string;
  category: AuditLogEntry['category'];
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  timestamp?: string;
}

const SENSITIVE_FIELD_PATTERN = /(passcode|password|secret|token|authorization|hash)/gi;

function sanitizeAuditSummary(summary: string): string {
  return summary
    .replace(SENSITIVE_FIELD_PATTERN, '[redacted]')
    .slice(0, 360)
    .trim();
}

export function appendAuditLogInState(
  state: ServerStoreState,
  input: RecordAuditInput
): AuditLogEntry {
  if (!Array.isArray(state.auditLogs)) {
    state.auditLogs = [];
  }
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: input.timestamp ?? new Date().toISOString(),
    actorId: input.actorId,
    actorName: input.actorName?.trim() || 'Store Owner',
    actorEmail: input.actorEmail?.trim() || undefined,
    actorRole: input.actorRole?.trim() || 'Super Admin',
    category: input.category,
    action: input.action.trim(),
    entityType: input.entityType.trim(),
    entityId: input.entityId?.trim() || undefined,
    summary: sanitizeAuditSummary(input.summary),
  };
  state.auditLogs.unshift(entry);
  if (state.auditLogs.length > 2000) {
    state.auditLogs = state.auditLogs.slice(0, 2000);
  }
  return entry;
}

export function queryAuditLogs(
  logs: AuditLogEntry[],
  filters?: {
    category?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }
): {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
} {
  let filtered = logs;
  if (filters?.category && filters.category !== 'all') {
    filtered = filtered.filter((l) => l.category === filters.category);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter((l) =>
      `${l.actorName} ${l.actorEmail ?? ''} ${l.actorRole} ${l.action} ${l.entityType} ${
        l.entityId ?? ''
      } ${l.summary}`
        .toLowerCase()
        .includes(q)
    );
  }
  const total = filtered.length;
  const pageSize = Math.max(1, Math.min(100, filters?.pageSize ?? 25));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, filters?.page ?? 1));
  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
  };
}

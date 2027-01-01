import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AdminModule, AdminRole } from '../types';
import { db } from './firebase';
import { sanitizeString } from './firestoreValidation';

export const ALL_ADMIN_MODULES: AdminModule[] = [
  'overview',
  'packages',
  'trekking',
  'destinations',
  'itineraries',
  'activities',
  'bookings',
  'finance',
  'customers',
  'reviews',
  'blog',
  'gallery',
  'faqs',
  'team',
  'settings',
  'roles',
  'activity_logs',
];

export const ROLE_ORDER: AdminRole[] = [
  'super_admin',
  'administrator',
  'content_manager',
  'booking_manager',
  'staff',
];

export const ROLE_DEFAULT_MODULES: Record<AdminRole, AdminModule[]> = {
  super_admin: ALL_ADMIN_MODULES,
  administrator: ALL_ADMIN_MODULES.filter((m) => m !== 'roles'),
  content_manager: [
    'overview',
    'destinations',
    'itineraries',
    'blog',
    'gallery',
    'faqs',
    'team',
    'reviews',
  ],
  booking_manager: ['overview', 'bookings', 'customers', 'reviews'],
  staff: ['overview'],
};

export function normalizeAdminRole(raw?: string | null): AdminRole {
  if (!raw) return 'staff';
  if (raw === 'admin') return 'administrator';
  if (
    raw === 'super_admin' ||
    raw === 'administrator' ||
    raw === 'content_manager' ||
    raw === 'booking_manager' ||
    raw === 'staff'
  ) {
    return raw;
  }
  return 'staff';
}

export function canAccessAdminModule(
  role: AdminRole | null,
  assignedModules: AdminModule[] = [],
  moduleId: AdminModule,
): boolean {
  if (!role) return false;
  if (moduleId === 'overview') return true;
  if (role === 'super_admin') return true;
  if (role === 'staff') {
    return assignedModules.includes(moduleId);
  }
  return ROLE_DEFAULT_MODULES[role].includes(moduleId);
}

export function getAllowedModules(role: AdminRole | null, assignedModules: AdminModule[] = []): AdminModule[] {
  if (!role) return [];
  return ALL_ADMIN_MODULES.filter((m) => canAccessAdminModule(role, assignedModules, m));
}

export interface LogActivityInput {
  actorUid?: string | null;
  actorEmail?: string | null;
  actorRole?: AdminRole | null;
  action: 'create' | 'update' | 'delete' | 'archive' | 'publish' | 'unpublish' | 'status_change' | 'settings' | 'role_change' | 'login' | 'export';
  module: AdminModule | 'auth';
  targetId?: string;
  targetLabel?: string;
  summary: string;
}

export async function logAdminActivity(input: LogActivityInput): Promise<void> {
  if (!input.actorUid || !input.actorEmail || !input.actorRole) return;
  try {
    const id = `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(doc(db, 'adminActivityLogs', id), {
      actorUid: sanitizeString(input.actorUid, 128),
      actorEmail: sanitizeString(input.actorEmail, 160),
      actorRole: input.actorRole,
      action: input.action,
      module: input.module,
      targetId: input.targetId ? sanitizeString(input.targetId, 128) : '',
      targetLabel: input.targetLabel ? sanitizeString(input.targetLabel, 160) : '',
      summary: sanitizeString(input.summary, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log skipped:', err);
  }
}

import type { AdminModule, AdminRole } from '../types';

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

export const SENSITIVE_ADMIN_MODULES: AdminModule[] = [
  'finance',
  'settings',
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

export function isAdministratorRole(role: AdminRole | null): boolean {
  return role === 'super_admin' || role === 'administrator';
}

export function canDeleteSensitiveRecords(role: AdminRole | null): boolean {
  return isAdministratorRole(role);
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
    if (moduleId === 'roles') return false;
    return assignedModules.includes(moduleId);
  }
  return ROLE_DEFAULT_MODULES[role].includes(moduleId);
}

export function getAllowedModules(role: AdminRole | null, assignedModules: AdminModule[] = []): AdminModule[] {
  if (!role) return [];
  return ALL_ADMIN_MODULES.filter((m) => canAccessAdminModule(role, assignedModules, m));
}

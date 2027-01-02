import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AdminModule, AdminRole } from '../types';
import { db } from './firebase';
import { sanitizeString } from './firestoreValidation';

export {
  ALL_ADMIN_MODULES,
  canAccessAdminModule,
  canDeleteSensitiveRecords,
  getAllowedModules,
  isAdministratorRole,
  normalizeAdminRole,
  ROLE_DEFAULT_MODULES,
  ROLE_ORDER,
  SENSITIVE_ADMIN_MODULES,
} from './adminRbacLogic';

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

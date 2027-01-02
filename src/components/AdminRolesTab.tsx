import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Pencil, Plus, Search, Shield, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ALL_ADMIN_MODULES, logAdminActivity, normalizeAdminRole, ROLE_ORDER, SENSITIVE_ADMIN_MODULES } from '../lib/adminRbac';
import { BOOTSTRAPPED_ADMIN_EMAIL, db } from '../lib/firebase';
import { isValidEmail, sanitizeString } from '../lib/firestoreValidation';
import { ConfirmDialog } from './ConfirmDialog';
import { AdminModule, AdminRole, AdminUserRecord } from '../types';

interface AdminRolesTabProps {
  adminUsers: AdminUserRecord[];
  onReload: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

const ASSIGNABLE_MODULES: AdminModule[] = ALL_ADMIN_MODULES.filter((m) => m !== 'roles' && m !== 'overview');

const MODULE_TAB_KEY: Record<AdminModule, string> = {
  overview: 'overview',
  packages: 'packages',
  trekking: 'trekking',
  destinations: 'destinations',
  itineraries: 'itineraries',
  activities: 'activities',
  bookings: 'inquiries',
  finance: 'finance',
  customers: 'customers',
  reviews: 'reviews',
  blog: 'blog',
  gallery: 'gallery',
  faqs: 'faqs',
  team: 'team',
  settings: 'settings',
  roles: 'roles',
  activity_logs: 'activity_logs',
};

export function AdminRolesTab({ adminUsers, onReload, onFlash, onError }: AdminRolesTabProps) {
  const { user, adminRole, t } = useApp();
  const isSuper = adminRole === 'super_admin';

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AdminUserRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminUserRecord | null>(null);

  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminRole>('content_manager');
  const [active, setActive] = useState(true);
  const [modules, setModules] = useState<AdminModule[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return adminUsers.filter((u) => {
      const nr = normalizeAdminRole(u.role);
      if (roleFilter !== 'all' && nr !== roleFilter) return false;
      if (q) {
        const hay = `${u.email} ${u.displayName || ''} ${u.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [adminUsers, search, roleFilter]);

  const startNew = () => {
    setEditing(null);
    setUid('');
    setEmail('');
    setDisplayName('');
    setRole('content_manager');
    setActive(true);
    setModules([]);
    setShowForm(true);
  };

  const startEdit = (rec: AdminUserRecord) => {
    setEditing(rec);
    setUid(rec.id);
    setEmail(rec.email);
    setDisplayName(rec.displayName || '');
    setRole(normalizeAdminRole(rec.role));
    setActive(rec.active !== false);
    setModules(Array.isArray(rec.assignedModules) ? rec.assignedModules : []);
    setShowForm(true);
  };

  const toggleModule = (mod: AdminModule) => {
    setModules((prev) => (prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuper) {
      onError(t('admin.rolesCms.superAdminOnly'));
      return;
    }
    const cleanUid = uid.trim();
    if (!/^[a-zA-Z0-9_-]{6,128}$/.test(cleanUid)) {
      onError(t('admin.rolesCms.invalidUid'));
      return;
    }
    if (!isValidEmail(email)) {
      onError(t('forms.validation.email'));
      return;
    }
    setBusy(true);
    try {
      const payload = {
        email: sanitizeString(email.toLowerCase(), 160),
        displayName: sanitizeString(displayName, 100),
        role,
        assignedModules: role === 'staff' ? modules : [],
        active,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'admins', cleanUid), payload);
      } else {
        await setDoc(doc(db, 'admins', cleanUid), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'role_change',
        module: 'roles',
        targetId: cleanUid,
        targetLabel: payload.email,
        summary: `${editing ? 'Updated' : 'Assigned'} role ${role} for ${payload.email}`,
      });

      setShowForm(false);
      setEditing(null);
      await onReload();
      onFlash(t('admin.rolesCms.saved'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.rolesCms.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete || !isSuper) return;
    if (confirmDelete.id === user?.uid) {
      onError('You cannot revoke your own active admin account.');
      setConfirmDelete(null);
      return;
    }
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'admins', confirmDelete.id));
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'role_change',
        module: 'roles',
        targetId: confirmDelete.id,
        targetLabel: confirmDelete.email,
        summary: `Revoked admin access for ${confirmDelete.email}`,
      });
      setConfirmDelete(null);
      await onReload();
      onFlash(t('admin.rolesCms.deleted'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.rolesCms.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.rolesCms.subtitle')}</p>
        </div>
        {isSuper && (
          <button
            type="button"
            onClick={startNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {t('admin.rolesCms.addTitle')}
          </button>
        )}
      </div>

      {/* Role Reference */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {ROLE_ORDER.map((r) => (
          <div key={r} className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4 space-y-1">
            <p className="text-xs font-semibold text-[#1A3C2F]">{t(`admin.roleNames.${r}`)}</p>
            <p className="text-[11px] text-[#5A625D] leading-snug">{t(`admin.roleDescriptions.${r}`)}</p>
          </div>
        ))}
      </div>

      {/* Bootstrapped Primary Super Admin Row */}
      <div className="bg-white border border-[#1A3C2F]/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#1C201E]">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
            <p className="text-xs text-[#5A625D]">{t('admin.rolesCms.bootstrappedBadge')}</p>
          </div>
        </div>
        <span className="text-xs font-medium text-[#1A3C2F]">
          {t('admin.roleNames.super_admin')} · {t('admin.rolesCms.allModulesLabel')}
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.rolesCms.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.rolesCms.allRoles')}</option>
          {ROLE_ORDER.map((r) => (
            <option key={r} value={r}>{t(`admin.roleNames.${r}`)}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 border border-[#1C201E]/10">
          {t('admin.rolesCms.empty')}
        </p>
      ) : (
        <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                <th className="py-3 px-4 font-medium">{t('admin.rolesCms.colMember')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.rolesCms.colRole')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.rolesCms.colAccess')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.rolesCms.colStatus')}</th>
                <th className="py-3 px-4 font-medium text-right">{t('admin.rolesCms.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C201E]/8">
              {filtered.map((rec) => {
                const nr = normalizeAdminRole(rec.role);
                const isActive = rec.active !== false;
                return (
                  <tr key={rec.id} className="hover:bg-[#F5F2EC]/40">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#1C201E]">{rec.displayName || rec.email}</p>
                      <p className="text-xs text-[#5A625D] font-mono">{rec.email} · {rec.id}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#1A3C2F]">{t(`admin.roleNames.${nr}`)}</td>
                    <td className="py-3 px-4 text-xs text-[#5A625D]">
                      {nr === 'staff'
                        ? t('admin.rolesCms.moduleCount', { count: (rec.assignedModules || []).length })
                        : t('admin.rolesCms.allModulesLabel')}
                    </td>
                    <td className={`py-3 px-4 text-xs font-medium ${isActive ? 'text-[#15803D]' : 'text-[#991B1B]'}`}>
                      {isActive ? t('admin.rolesCms.statusActive') : t('admin.rolesCms.statusInactive')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      {isSuper && (
                        <>
                          <button type="button" onClick={() => startEdit(rec)} aria-label={t('admin.contentCms.edit')} className="p-1.5 text-[#1E4D6B] cursor-pointer">
                            <Pencil className="w-4 h-4" />
                          </button>
                          {rec.id !== user?.uid && (
                            <button type="button" onClick={() => setConfirmDelete(rec)} aria-label={t('common.delete')} className="p-1.5 text-[#991B1B] cursor-pointer">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 bg-[#122920]/60 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white p-6 sm:p-8 space-y-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1C201E]/12 pb-3">
              <h3 className="font-display text-2xl text-[#1A3C2F]">
                {editing ? t('admin.rolesCms.editTitle') : t('admin.rolesCms.addTitle')}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 text-[#5A625D] cursor-pointer" aria-label={t('admin.rolesCms.cancel')}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.rolesCms.uidLabel')}</span>
                <input type="text" required disabled={Boolean(editing)} value={uid} onChange={(e) => setUid(e.target.value)} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm font-mono disabled:bg-[#F5F2EC]" />
                <span className="text-xs text-[#5A625D] mt-1 block">{t('admin.rolesCms.uidHint')}</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.rolesCms.emailLabel')}</span>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.rolesCms.displayNameLabel')}</span>
                  <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.rolesCms.roleLabel')}</span>
                <select value={role} onChange={(e) => setRole(e.target.value as AdminRole)} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm">
                  {ROLE_ORDER.map((r) => (
                    <option key={r} value={r}>{t(`admin.roleNames.${r}`)}</option>
                  ))}
                </select>
              </label>

              {role === 'staff' && (
                <div className="bg-[#F5F2EC] p-4 space-y-2 border border-[#1C201E]/10">
                  <p className="text-xs font-medium text-[#1A3C2F]">{t('admin.rolesCms.modulesLabel')}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {ASSIGNABLE_MODULES.map((mod) => (
                      <label key={mod} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={modules.includes(mod)}
                          onChange={() => toggleModule(mod)}
                        />
                        <span>
                          {t(`admin.tabs.${MODULE_TAB_KEY[mod]}`)}
                          {SENSITIVE_ADMIN_MODULES.includes(mod) ? ' (sensitive)' : ''}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                <span>{t('admin.rolesCms.activeLabel')}</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#1C201E]/12">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-[#1C201E]/20 cursor-pointer">
                  {t('admin.rolesCms.cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white disabled:opacity-50 cursor-pointer">
                  {t('admin.rolesCms.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={t('admin.rolesCms.confirmDeleteTitle')}
        message={t('admin.rolesCms.confirmDeleteMsg', { email: confirmDelete?.email || '' })}
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

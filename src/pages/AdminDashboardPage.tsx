import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Activity,
  BookOpen,
  CalendarCheck,
  Check,
  Compass,
  Copy,
  CreditCard,
  ExternalLink,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Mountain,
  Package,
  Pencil,
  Route,
  Search,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canAccessAdminModule, logAdminActivity } from '../lib/adminRbac';
import { normalizeBookingStatus } from '../lib/bookingUtils';
import { db } from '../lib/firebase';
import { isValidEmail, sanitizeString } from '../lib/firestoreValidation';
import { usePageSeo } from '../lib/seo';
import { ConfirmDialog } from '../components/ConfirmDialog';

const AdminActivitiesTab = React.lazy(() =>
  import('../components/AdminActivitiesTab').then((m) => ({ default: m.AdminActivitiesTab })),
);
const AdminActivityLogsTab = React.lazy(() =>
  import('../components/AdminActivityLogsTab').then((m) => ({ default: m.AdminActivityLogsTab })),
);
const AdminBlogTab = React.lazy(() =>
  import('../components/AdminBlogTab').then((m) => ({ default: m.AdminBlogTab })),
);
const AdminBookingsTab = React.lazy(() =>
  import('../components/AdminBookingsTab').then((m) => ({ default: m.AdminBookingsTab })),
);
const AdminCustomersTab = React.lazy(() =>
  import('../components/AdminCustomersTab').then((m) => ({ default: m.AdminCustomersTab })),
);
const AdminDestinationsTab = React.lazy(() =>
  import('../components/AdminDestinationsTab').then((m) => ({ default: m.AdminDestinationsTab })),
);
const AdminFinanceTab = React.lazy(() =>
  import('../components/AdminFinanceTab').then((m) => ({ default: m.AdminFinanceTab })),
);
const AdminGalleryTab = React.lazy(() =>
  import('../components/AdminGalleryTab').then((m) => ({ default: m.AdminGalleryTab })),
);
const AdminItinerariesTab = React.lazy(() =>
  import('../components/AdminItinerariesTab').then((m) => ({ default: m.AdminItinerariesTab })),
);
const AdminOverviewTab = React.lazy(() =>
  import('../components/AdminOverviewTab').then((m) => ({ default: m.AdminOverviewTab })),
);
const AdminPackagesTab = React.lazy(() =>
  import('../components/AdminPackagesTab').then((m) => ({ default: m.AdminPackagesTab })),
);
const AdminRolesTab = React.lazy(() =>
  import('../components/AdminRolesTab').then((m) => ({ default: m.AdminRolesTab })),
);
const AdminSettingsTab = React.lazy(() =>
  import('../components/AdminSettingsTab').then((m) => ({ default: m.AdminSettingsTab })),
);
const AdminTrekkingTab = React.lazy(() =>
  import('../components/AdminTrekkingTab').then((m) => ({ default: m.AdminTrekkingTab })),
);
import {
  AdminActivityLog,
  AdminModule,
  AdminUserRecord,
  BlogPost,
  CustomerRecord,
  FaqItem,
  FinancialPaymentRecord,
  GalleryItem,
  InquiryRecord,
  InvoiceRecord,
  PaymentAuditLogEntry,
  PaymentProviderConfig,
  RefundRecord,
  ReviewRecord,
  ReviewStatus,
  TeamMember,
} from '../types';

interface NavGroup {
  groupKey: string;
  items: { id: AdminModule; tabKey: string; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupKey: 'workspace',
    items: [{ id: 'overview', tabKey: 'overview', icon: LayoutDashboard }],
  },
  {
    groupKey: 'inventory',
    items: [
      { id: 'packages', tabKey: 'packages', icon: Package },
      { id: 'trekking', tabKey: 'trekking', icon: Mountain },
      { id: 'destinations', tabKey: 'destinations', icon: MapPin },
      { id: 'itineraries', tabKey: 'itineraries', icon: Route },
      { id: 'activities', tabKey: 'activities', icon: Compass },
    ],
  },
  {
    groupKey: 'operations',
    items: [
      { id: 'bookings', tabKey: 'inquiries', icon: CalendarCheck },
      { id: 'finance', tabKey: 'finance', icon: CreditCard },
      { id: 'customers', tabKey: 'customers', icon: Users },
      { id: 'reviews', tabKey: 'reviews', icon: MessageSquare },
    ],
  },
  {
    groupKey: 'content',
    items: [
      { id: 'blog', tabKey: 'blog', icon: BookOpen },
      { id: 'gallery', tabKey: 'gallery', icon: ImageIcon },
      { id: 'faqs', tabKey: 'faqs', icon: HelpCircle },
      { id: 'team', tabKey: 'team', icon: UserCheck },
    ],
  },
  {
    groupKey: 'administration',
    items: [
      { id: 'settings', tabKey: 'settings', icon: Settings },
      { id: 'roles', tabKey: 'roles', icon: Shield },
      { id: 'activity_logs', tabKey: 'activity_logs', icon: Activity },
    ],
  },
];

export function AdminDashboardPage() {
  const {
    user,
    authReady,
    isAdmin,
    adminRole,
    assignedModules,
    adminInactive,
    signInAdmin,
    signInWithEmail,
    sendPasswordReset,
    signOutUser,
    settings,
    destinations,
    packageCategories,
    packages,
    itineraries,
    adventureActivities,
    blogPosts,
    galleryItems,
    faqs,
    teamMembers,
    usingLiveDatabase,
    refreshPublicContent,
    seedBaselineContentToFirestore,
    t,
  } = useApp();

  usePageSeo({
    title: t('meta.admin.title'),
    description: t('meta.admin.description'),
    brandName: settings.companyName,
    noIndex: true,
  });

  const [activeModule, setActiveModule] = useState<AdminModule>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [uidCopied, setUidCopied] = useState(false);

  // Login form state
  const [authTab, setAuthTab] = useState<'google' | 'email' | 'reset'>('google');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);

  // Admin-fetched collections (includes drafts/archived & PII collections)
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [allReviews, setAllReviews] = useState<ReviewRecord[]>([]);
  const [allBlogPosts, setAllBlogPosts] = useState<BlogPost[]>([]);
  const [allGalleryItems, setAllGalleryItems] = useState<GalleryItem[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<AdminActivityLog[]>([]);
  const [payments, setPayments] = useState<FinancialPaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [paymentConfigs, setPaymentConfigs] = useState<PaymentProviderConfig[]>([]);
  const [paymentAuditLogs, setPaymentAuditLogs] = useState<PaymentAuditLogEntry[]>([]);

  // Inline FAQs/Team/Reviews states
  const [faqSearch, setFaqSearch] = useState('');
  const [editingFaq, setEditingFaq] = useState<FaqItem | null>(null);
  const [faqForm, setFaqForm] = useState({ category: 'Booking & Pricing', question: '', answer: '' });

  const [teamSearch, setTeamSearch] = useState('');
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [memberForm, setMemberForm] = useState({
    name: '',
    role: '',
    specialty: '',
    languages: 'English, Nepali',
    bio: '',
  });

  const [reviewSearch, setReviewSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<{ col: 'reviews' | 'faqs' | 'teamMembers'; id: string; msg: string } | null>(null);

  const canSee = useCallback(
    (mod: AdminModule) => canAccessAdminModule(adminRole, assignedModules, mod),
    [adminRole, assignedModules],
  );

  const loadAdminRecords = useCallback(async () => {
    if (!isAdmin || !adminRole) return;
    try {
      const tasks: Promise<void>[] = [];

      if (canSee('bookings')) {
        tasks.push(
          getDocs(collection(db, 'inquiries')).then((snap) => {
            setInquiries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryRecord, 'id'>) })));
          }),
        );
      }
      if (canSee('customers')) {
        tasks.push(
          getDocs(collection(db, 'customers')).then((snap) => {
            setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerRecord, 'id'>) })));
          }),
        );
      }
      if (canSee('reviews')) {
        tasks.push(
          getDocs(collection(db, 'reviews')).then((snap) => {
            setAllReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewRecord, 'id'>) })));
          }),
        );
      }
      if (canSee('blog')) {
        tasks.push(
          getDocs(collection(db, 'blogPosts')).then((snap) => {
            if (!snap.empty) {
              setAllBlogPosts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BlogPost, 'id'>) })));
            } else {
              setAllBlogPosts(blogPosts);
            }
          }),
        );
      }
      if (canSee('gallery')) {
        tasks.push(
          getDocs(collection(db, 'galleryItems')).then((snap) => {
            if (!snap.empty) {
              setAllGalleryItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) })));
            } else {
              setAllGalleryItems(galleryItems);
            }
          }),
        );
      }
      if (adminRole === 'super_admin' || adminRole === 'administrator') {
        tasks.push(
          getDocs(collection(db, 'admins')).then((snap) => {
            setAdminUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminUserRecord, 'id'>) })));
          }),
        );
      }
      if (canSee('activity_logs')) {
        tasks.push(
          getDocs(collection(db, 'adminActivityLogs')).then((snap) => {
            setActivityLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminActivityLog, 'id'>) })));
          }),
        );
      }

      if (canSee('finance')) {
        tasks.push(
          getDocs(collection(db, 'payments')).then((snap) => {
            setPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinancialPaymentRecord, 'id'>) })));
          }),
          getDocs(collection(db, 'refunds')).then((snap) => {
            setRefunds(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RefundRecord, 'id'>) })));
          }),
          getDocs(collection(db, 'invoices')).then((snap) => {
            setInvoices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) })));
          }),
          getDocs(collection(db, 'paymentConfig')).then((snap) => {
            setPaymentConfigs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentProviderConfig, 'id'>) })));
          }),
          getDocs(collection(db, 'paymentAuditLogs')).then((snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentAuditLogEntry, 'id'>) }));
            list.sort((a, b) => {
              const ta = a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function' ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
              const tb = b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function' ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
              return tb - ta;
            });
            setPaymentAuditLogs(list);
          }),
        );
      }

      await Promise.all(tasks);
    } catch (err) {
      console.error('Admin records load failed:', err);
      setErrorMsg(t('admin.notices.loadFailed'));
    }
  }, [isAdmin, adminRole, canSee, blogPosts, galleryItems, t]);

  useEffect(() => {
    if (isAdmin && adminRole) {
      loadAdminRecords();
    }
  }, [isAdmin, adminRole, loadAdminRecords]);

  useEffect(() => {
    if (isAdmin && !canSee(activeModule)) {
      setActiveModule('overview');
    }
  }, [isAdmin, activeModule, canSee]);

  const flash = useCallback((msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  }, []);

  const refreshAll = useCallback(async () => {
    await refreshPublicContent();
    await loadAdminRecords();
  }, [refreshPublicContent, loadAdminRecords]);

  const pendingInquiriesCount = useMemo(
    () =>
      inquiries.filter((i) => {
        const st = normalizeBookingStatus(i.status);
        return st === 'new_inquiry' || st === 'under_review' || st === 'payment_pending';
      }).length,
    [inquiries],
  );
  const pendingReviewsCount = useMemo(
    () => allReviews.filter((r) => r.status === 'pending').length,
    [allReviews],
  );

  const activeNavTabKey = useMemo(() => {
    for (const grp of NAV_GROUPS) {
      const found = grp.items.find((i) => i.id === activeModule);
      if (found) return found.tabKey;
    }
    return 'overview';
  }, [activeModule]);

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setUidCopied(true);
      setTimeout(() => setUidCopied(false), 2500);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  if (!authReady) {
    return (
      <main className="max-w-3xl mx-auto px-6 py-24 text-center text-sm text-[#5A625D]">
        {t('admin.checkingAuth')}
      </main>
    );
  }

  if (!user) {
    return (
      <main className="max-w-md mx-auto px-6 py-20">
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-8 space-y-6">
          <div className="text-center space-y-2">
            <Shield className="w-8 h-8 text-[#1A3C2F] mx-auto stroke-[1.5]" aria-hidden="true" />
            <h1 className="font-display text-3xl text-[#1A3C2F]">{t('admin.login.title')}</h1>
            <p className="text-sm text-[#5A625D] leading-relaxed">{t('admin.login.body')}</p>
          </div>

          <div className="flex border-b border-[#1C201E]/12 text-xs font-medium">
            <button
              type="button"
              onClick={() => { setAuthTab('google'); setErrorMsg(''); setResetSent(false); }}
              className={`flex-1 py-2 border-b-2 -mb-px cursor-pointer ${
                authTab === 'google' ? 'border-[#1A3C2F] text-[#1A3C2F]' : 'border-transparent text-[#5A625D]'
              }`}
            >
              {t('admin.login.googleTab')}
            </button>
            <button
              type="button"
              onClick={() => { setAuthTab('email'); setErrorMsg(''); setResetSent(false); }}
              className={`flex-1 py-2 border-b-2 -mb-px cursor-pointer ${
                authTab === 'email' ? 'border-[#1A3C2F] text-[#1A3C2F]' : 'border-transparent text-[#5A625D]'
              }`}
            >
              {t('admin.login.emailTab')}
            </button>
          </div>

          {authTab === 'google' && (
            <button
              type="button"
              onClick={async () => {
                setErrorMsg('');
                try {
                  await signInAdmin();
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : t('admin.login.failed'));
                }
              }}
              className="w-full py-3 px-5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors cursor-pointer"
            >
              {t('admin.login.button')}
            </button>
          )}

          {authTab === 'email' && (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg('');
                if (!isValidEmail(loginEmail)) return setErrorMsg(t('admin.login.invalidEmail'));
                if (!loginPassword) return setErrorMsg(t('admin.login.passwordRequired'));
                setBusy(true);
                try {
                  await signInWithEmail(loginEmail, loginPassword);
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : t('admin.login.failed'));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.login.emailLabel')}</span>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.login.passwordLabel')}</span>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer"
              >
                {t('admin.login.emailSignInBtn')}
              </button>
              <div className="flex justify-between items-center pt-1">
                <button
                  type="button"
                  onClick={() => { setAuthTab('reset'); setErrorMsg(''); setResetSent(false); }}
                  className="text-xs text-[#1E4D6B] underline underline-offset-4 cursor-pointer"
                >
                  {t('admin.login.forgotPassword')}
                </button>
              </div>
              <p className="text-[11px] text-[#5A625D] leading-snug">{t('admin.login.emailNote')}</p>
            </form>
          )}

          {authTab === 'reset' && (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg('');
                if (!isValidEmail(loginEmail)) return setErrorMsg(t('admin.login.invalidEmail'));
                setBusy(true);
                try {
                  await sendPasswordReset(loginEmail);
                  setResetSent(true);
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : t('admin.login.failed'));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.login.emailLabel')}</span>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 text-sm font-medium bg-[#1A3C2F] text-white disabled:opacity-50 cursor-pointer"
              >
                {t('admin.login.resetBtn')}
              </button>
              {resetSent && <p className="text-xs text-[#1A3C2F]">{t('admin.login.resetSent')}</p>}
              <button
                type="button"
                onClick={() => { setAuthTab('email'); setErrorMsg(''); }}
                className="text-xs text-[#1E4D6B] underline underline-offset-4 cursor-pointer"
              >
                {t('admin.login.backToSignIn')}
              </button>
            </form>
          )}

          {errorMsg && <p className="text-xs text-[#991B1B] text-center">{errorMsg}</p>}
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="max-w-lg mx-auto px-6 py-24">
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-8 space-y-5 text-center">
          <Shield className="w-7 h-7 text-[#991B1B] mx-auto stroke-[1.5]" aria-hidden="true" />
          <h1 className="font-display text-2xl text-[#1A3C2F]">{t('admin.restricted.title')}</h1>
          <p className="text-sm text-[#5A625D]">
            {adminInactive
              ? t('admin.restricted.inactiveNote')
              : (
                <>
                  {t('admin.restricted.bodyLead')} <strong>{user.email}</strong>.{' '}
                  {t('admin.restricted.bodyTail')}
                </>
              )}
          </p>
          <div className="bg-white border border-[#1C201E]/10 p-4 text-left space-y-2">
            <p className="text-xs text-[#5A625D]">{t('admin.restricted.uidHint')}</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono text-[#1C201E] bg-[#F5F2EC] px-2.5 py-1.5 break-all">
                {user.uid}
              </code>
              <button
                type="button"
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#1C201E]/20 cursor-pointer shrink-0"
              >
                {uidCopied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{t('admin.copyUid')}</span>
              </button>
            </div>
            {uidCopied && <p className="text-[11px] text-[#1A3C2F]">{t('admin.uidCopied')}</p>}
          </div>
          <button
            type="button"
            onClick={signOutUser}
            className="px-5 py-2.5 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-white cursor-pointer"
          >
            {t('admin.signOut')}
          </button>
        </div>
      </main>
    );
  }

  const handleSeed = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await seedBaselineContentToFirestore();
      await logAdminActivity({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'create',
        module: 'settings',
        summary: 'Seeded baseline catalog content into Firestore',
      });
      await loadAdminRecords();
      flash(t('admin.notices.seedSuccess'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('admin.notices.seedFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const targetMod: AdminModule = confirmDelete.col === 'reviews' ? 'reviews' : confirmDelete.col === 'faqs' ? 'faqs' : 'team';
    if (!canSee(targetMod)) {
      setErrorMsg('You do not have permission to modify this module.');
      setConfirmDelete(null);
      return;
    }
    setBusy(true);
    try {
      await deleteDoc(doc(db, confirmDelete.col, confirmDelete.id));
      await logAdminActivity({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'delete',
        module: confirmDelete.col === 'reviews' ? 'reviews' : confirmDelete.col === 'faqs' ? 'faqs' : 'team',
        targetId: confirmDelete.id,
        summary: `Deleted record from ${confirmDelete.col}`,
      });
      if (confirmDelete.col === 'reviews') {
        setAllReviews((prev) => prev.filter((x) => x.id !== confirmDelete.id));
      } else {
        await refreshPublicContent();
      }
      setConfirmDelete(null);
      flash(t('admin.notices.deleted'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('admin.notices.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const updateReviewStatus = async (id: string, status: ReviewStatus) => {
    if (!canSee('reviews')) {
      setErrorMsg('You do not have permission to moderate reviews.');
      return;
    }
    setBusy(true);
    try {
      await updateDoc(doc(db, 'reviews', id), { status });
      await logAdminActivity({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'status_change',
        module: 'reviews',
        targetId: id,
        summary: `Changed review status to ${status}`,
      });
      setAllReviews((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      await refreshPublicContent();
      flash(t('admin.notices.reviewUpdated', { status }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const saveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSee('faqs')) {
      setErrorMsg('You do not have permission to manage FAQs.');
      return;
    }
    setBusy(true);
    try {
      const id = editingFaq?.id || `faq-${Date.now()}`;
      const payload = {
        category: sanitizeString(faqForm.category, 80),
        question: sanitizeString(faqForm.question, 300),
        answer: sanitizeString(faqForm.answer, 2000),
        order: editingFaq ? editingFaq.order : faqs.length + 1,
        updatedAt: serverTimestamp(),
      };
      if (editingFaq) {
        await updateDoc(doc(db, 'faqs', id), payload);
      } else {
        await setDoc(doc(db, 'faqs', id), payload);
      }
      await logAdminActivity({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: editingFaq ? 'update' : 'create',
        module: 'faqs',
        targetId: id,
        summary: `${editingFaq ? 'Updated' : 'Added'} FAQ: ${payload.question.slice(0, 80)}`,
      });
      setEditingFaq(null);
      setFaqForm({ category: 'Booking & Pricing', question: '', answer: '' });
      await refreshPublicContent();
      flash(editingFaq ? t('admin.contentCms.updated') : t('admin.notices.faqAdded'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('admin.notices.faqAddFailed'));
    } finally {
      setBusy(false);
    }
  };

  const saveTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSee('team')) {
      setErrorMsg('You do not have permission to manage team members.');
      return;
    }
    setBusy(true);
    try {
      const id = editingMember?.id || `team-${Date.now()}`;
      const payload = {
        name: sanitizeString(memberForm.name, 100),
        role: sanitizeString(memberForm.role, 100),
        specialty: sanitizeString(memberForm.specialty, 140),
        languages: sanitizeString(memberForm.languages, 120),
        bio: sanitizeString(memberForm.bio, 1000),
        order: editingMember ? editingMember.order : teamMembers.length + 1,
        updatedAt: serverTimestamp(),
      };
      if (editingMember) {
        await updateDoc(doc(db, 'teamMembers', id), payload);
      } else {
        await setDoc(doc(db, 'teamMembers', id), payload);
      }
      await logAdminActivity({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: editingMember ? 'update' : 'create',
        module: 'team',
        targetId: id,
        targetLabel: payload.name,
        summary: `${editingMember ? 'Updated' : 'Added'} team member ${payload.name}`,
      });
      setEditingMember(null);
      setMemberForm({ name: '', role: '', specialty: '', languages: 'English, Nepali', bio: '' });
      await refreshPublicContent();
      flash(editingMember ? t('admin.contentCms.updated') : t('admin.notices.teamAdded'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('admin.notices.teamAddFailed'));
    } finally {
      setBusy(false);
    }
  };

  const renderSidebarNav = () => (
    <nav className="space-y-6 p-4">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter((item) => canSee(item.id));
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.groupKey} className="space-y-1">
            <p className="px-3 text-[11px] font-medium text-[#F5F2EC]/50 uppercase tracking-wider mb-2">
              {t(`admin.groups.${group.groupKey}`)}
            </p>
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              const badge =
                item.id === 'bookings' && pendingInquiriesCount > 0
                  ? pendingInquiriesCount
                  : item.id === 'reviews' && pendingReviewsCount > 0
                    ? pendingReviewsCount
                    : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveModule(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors cursor-pointer text-left ${
                    isActive
                      ? 'bg-[#1A3C2F] text-white font-medium'
                      : 'text-[#F5F2EC]/80 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(`admin.tabs.${item.tabKey}`)}</span>
                  </span>
                  {badge !== null && (
                    <span className="text-xs font-mono text-[#FDE68A] tabular-nums">{badge}</span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-[calc(100vh-4.5rem)] flex bg-[#FAF9F6]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#122920] text-[#F5F2EC] border-r border-white/10">
        <div className="p-5 border-b border-white/10 space-y-1">
          <p className="text-xs text-[#F5F2EC]/60">{t('admin.eyebrow')}</p>
          <p className="font-display text-xl text-white leading-tight">{settings.companyName}</p>
        </div>
        <div className="flex-1 overflow-y-auto">{renderSidebarNav()}</div>
        <div className="p-4 border-t border-white/10 space-y-2 text-xs text-[#F5F2EC]/75">
          <p className="truncate font-medium text-white">{user.email}</p>
          <p>{t('admin.yourRole')}: {adminRole ? t(`admin.roleNames.${adminRole}`) : '—'}</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#122920] text-[#F5F2EC] h-full flex flex-col z-10 shadow-2xl">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <span className="font-display text-lg text-white">{t('admin.title')}</span>
              <button type="button" onClick={() => setSidebarOpen(false)} aria-label={t('admin.closeMenu')} className="p-1 text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderSidebarNav()}</div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#1C201E]/10 px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label={t('admin.openMenu')}
              className="lg:hidden p-2 border border-[#1C201E]/15 text-[#1C201E] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl text-[#1A3C2F] leading-tight">
                {t(`admin.tabs.${activeNavTabKey}`)}
              </h1>
              <p className="text-xs text-[#5A625D]">
                {t('admin.signedInAs', { email: user.email || '' })} · {adminRole ? t(`admin.roleNames.${adminRole}`) : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!usingLiveDatabase && (adminRole === 'super_admin' || adminRole === 'administrator') && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSeed}
                className="px-3.5 py-2 text-xs font-medium bg-[#1E4D6B] text-white hover:bg-[#163A52] disabled:opacity-60 cursor-pointer"
              >
                {t('admin.seedButton')}
              </button>
            )}
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1C201E]/20 text-[#1C201E] hover:bg-[#F5F2EC]"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              {t('admin.viewSite')}
            </Link>
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1C201E]/20 hover:bg-[#F5F2EC] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t('admin.signOut')}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {notice && (
            <div className="bg-[#ECFDF5] border border-[#1A3C2F]/25 text-[#1A3C2F] px-4 py-3 text-sm">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] px-4 py-3 text-sm">
              {errorMsg}
            </div>
          )}

          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-[#5A625D]">{t('common.loading')}</div>
            }
          >
          {activeModule === 'overview' && (
            <AdminOverviewTab
              packages={packages}
              destinations={destinations}
              itineraries={itineraries}
              adventureActivities={adventureActivities}
              blogPosts={allBlogPosts.length ? allBlogPosts : blogPosts}
              galleryItems={allGalleryItems.length ? allGalleryItems : galleryItems}
              inquiries={inquiries}
              customers={customers}
              reviews={allReviews}
              adminRole={adminRole}
              assignedModules={assignedModules}
              onNavigate={setActiveModule}
            />
          )}

          {activeModule === 'packages' && canSee('packages') && (
            <AdminPackagesTab
              destinations={destinations}
              packageCategories={packageCategories}
              usingLiveDatabase={usingLiveDatabase}
              refreshPublicContent={refreshAll}
              onOpenDestinations={() => setActiveModule('destinations')}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'trekking' && canSee('trekking') && (
            <AdminTrekkingTab
              packages={packages}
              itineraries={itineraries}
              refreshPublicContent={refreshAll}
              onOpenPackages={() => setActiveModule('packages')}
              onOpenItineraries={() => setActiveModule('itineraries')}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'destinations' && canSee('destinations') && (
            <AdminDestinationsTab
              packages={packages}
              usingLiveDatabase={usingLiveDatabase}
              refreshPublicContent={refreshAll}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'itineraries' && canSee('itineraries') && (
            <AdminItinerariesTab
              packages={packages}
              usingLiveDatabase={usingLiveDatabase}
              refreshPublicContent={refreshAll}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'activities' && canSee('activities') && (
            <AdminActivitiesTab
              usingLiveDatabase={usingLiveDatabase}
              refreshPublicContent={refreshAll}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'bookings' && canSee('bookings') && (
            <AdminBookingsTab
              inquiries={inquiries}
              onReload={loadAdminRecords}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'customers' && canSee('customers') && (
            <AdminCustomersTab
              customers={customers}
              inquiries={inquiries}
              onReload={loadAdminRecords}
              onOpenBookings={() => setActiveModule('bookings')}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'reviews' && canSee('reviews') && (
            <div className="space-y-4">
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder={t('admin.contentCms.searchPlaceholder')}
                  className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
                />
              </div>
              {allReviews.filter((r) =>
                `${r.reviewerName} ${r.tripTitle} ${r.comment}`.toLowerCase().includes(reviewSearch.trim().toLowerCase()),
              ).length === 0 ? (
                <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8">{t('admin.reviews.empty')}</p>
              ) : (
                allReviews
                  .filter((r) =>
                    `${r.reviewerName} ${r.tripTitle} ${r.comment}`.toLowerCase().includes(reviewSearch.trim().toLowerCase()),
                  )
                  .map((rev) => (
                    <div key={rev.id} className="bg-white border border-[#1C201E]/10 p-6 flex flex-col sm:flex-row justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-xs text-[#1E4D6B] tabular-nums">
                          {rev.rating}/5 · {rev.tripTitle} · {t('admin.reviews.statusPrefix', { status: rev.status })}
                        </p>
                        <p className="font-semibold text-sm text-[#1C201E]">{rev.reviewerName}</p>
                        <p className="text-sm text-[#5A625D] leading-relaxed">{rev.comment}</p>
                      </div>
                      <div className="flex flex-wrap items-start gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateReviewStatus(rev.id, 'approved')}
                          className="px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer"
                        >
                          {t('admin.reviews.approve')}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateReviewStatus(rev.id, 'rejected')}
                          className="px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 cursor-pointer"
                        >
                          {t('admin.reviews.reject')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              col: 'reviews',
                              id: rev.id,
                              msg: t('admin.contentCms.confirmDeleteReview'),
                            })
                          }
                          aria-label={t('admin.reviews.deleteAria')}
                          className="p-1.5 text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          )}

          {activeModule === 'blog' && canSee('blog') && (
            <AdminBlogTab
              posts={allBlogPosts.length ? allBlogPosts : blogPosts}
              refreshPublicContent={refreshAll}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'gallery' && canSee('gallery') && (
            <AdminGalleryTab
              items={allGalleryItems.length ? allGalleryItems : galleryItems}
              refreshPublicContent={refreshAll}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'faqs' && canSee('faqs') && (
            <div className="space-y-8">
              <form onSubmit={saveFaq} className="bg-[#F5F2EC] p-6 border border-[#1C201E]/10 space-y-3">
                <h2 className="font-display text-xl text-[#1A3C2F]">
                  {editingFaq ? t('admin.contentCms.editFaqHeading') : t('admin.faqs.addHeading')}
                </h2>
                <input
                  type="text"
                  placeholder={t('admin.faqs.categoryPlaceholder')}
                  value={faqForm.category}
                  onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder={t('admin.faqs.questionPlaceholder')}
                  value={faqForm.question}
                  onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  required
                  placeholder={t('admin.faqs.answerPlaceholder')}
                  value={faqForm.answer}
                  onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white cursor-pointer">
                    {editingFaq ? t('admin.contentCms.update') : t('admin.faqs.add')}
                  </button>
                  {editingFaq && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFaq(null);
                        setFaqForm({ category: 'Booking & Pricing', question: '', answer: '' });
                      }}
                      className="px-4 py-2 text-sm border border-[#1C201E]/20 bg-white cursor-pointer"
                    >
                      {t('admin.contentCms.cancel')}
                    </button>
                  )}
                </div>
              </form>

              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={faqSearch}
                  onChange={(e) => setFaqSearch(e.target.value)}
                  placeholder={t('admin.contentCms.searchPlaceholder')}
                  className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
                />
              </div>

              <div className="bg-white border border-[#1C201E]/10 divide-y divide-[#1C201E]/10">
                {faqs
                  .filter((f) => `${f.question} ${f.category} ${f.answer}`.toLowerCase().includes(faqSearch.trim().toLowerCase()))
                  .map((f) => (
                    <div key={f.id} className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-sm text-[#1C201E]">{f.question}</p>
                        <p className="text-xs text-[#5A625D]">{f.category}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFaq(f);
                            setFaqForm({ category: f.category, question: f.question, answer: f.answer });
                          }}
                          aria-label={t('admin.contentCms.edit')}
                          className="p-2 text-[#1E4D6B] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              col: 'faqs',
                              id: f.id,
                              msg: t('admin.contentCms.confirmDeleteFaq'),
                            })
                          }
                          aria-label={t('common.delete')}
                          className="p-2 text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {activeModule === 'team' && canSee('team') && (
            <div className="space-y-8">
              <form onSubmit={saveTeamMember} className="bg-[#F5F2EC] p-6 border border-[#1C201E]/10 space-y-3">
                <h2 className="font-display text-xl text-[#1A3C2F]">
                  {editingMember ? t('admin.contentCms.editTeamHeading') : t('admin.team.addHeading')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder={t('admin.team.namePlaceholder')}
                    value={memberForm.name}
                    onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                    className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder={t('admin.team.rolePlaceholder')}
                    value={memberForm.role}
                    onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                    className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder={t('admin.team.specialtyPlaceholder')}
                    value={memberForm.specialty}
                    onChange={(e) => setMemberForm({ ...memberForm, specialty: e.target.value })}
                    className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder={t('admin.contentCms.languagesPlaceholder')}
                    value={memberForm.languages}
                    onChange={(e) => setMemberForm({ ...memberForm, languages: e.target.value })}
                    className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder={t('admin.team.bioPlaceholder')}
                  value={memberForm.bio}
                  onChange={(e) => setMemberForm({ ...memberForm, bio: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white cursor-pointer">
                    {editingMember ? t('admin.contentCms.update') : t('admin.team.add')}
                  </button>
                  {editingMember && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMember(null);
                        setMemberForm({ name: '', role: '', specialty: '', languages: 'English, Nepali', bio: '' });
                      }}
                      className="px-4 py-2 text-sm border border-[#1C201E]/20 bg-white cursor-pointer"
                    >
                      {t('admin.contentCms.cancel')}
                    </button>
                  )}
                </div>
              </form>

              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  placeholder={t('admin.contentCms.searchPlaceholder')}
                  className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
                />
              </div>

              <div className="bg-white border border-[#1C201E]/10 divide-y divide-[#1C201E]/10">
                {teamMembers
                  .filter((m) => `${m.name} ${m.role} ${m.specialty || ''}`.toLowerCase().includes(teamSearch.trim().toLowerCase()))
                  .map((m) => (
                    <div key={m.id} className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-sm text-[#1C201E]">{m.name}</p>
                        <p className="text-xs text-[#5A625D]">{m.role}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMember(m);
                            setMemberForm({
                              name: m.name,
                              role: m.role,
                              specialty: m.specialty || '',
                              languages: m.languages || 'English, Nepali',
                              bio: m.bio,
                            });
                          }}
                          aria-label={t('admin.contentCms.edit')}
                          className="p-2 text-[#1E4D6B] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              col: 'teamMembers',
                              id: m.id,
                              msg: t('admin.contentCms.confirmDeleteTeam'),
                            })
                          }
                          aria-label={t('common.delete')}
                          className="p-2 text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {activeModule === 'finance' && canSee('finance') && (
            <AdminFinanceTab
              inquiries={inquiries}
              payments={payments}
              refunds={refunds}
              invoices={invoices}
              providerConfigs={paymentConfigs}
              auditLogs={paymentAuditLogs}
              onReload={loadAdminRecords}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'settings' && canSee('settings') && (
            <AdminSettingsTab
              settings={settings}
              refreshPublicContent={refreshAll}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'roles' && canSee('roles') && (
            <AdminRolesTab
              adminUsers={adminUsers}
              onReload={loadAdminRecords}
              onFlash={flash}
              onError={setErrorMsg}
            />
          )}

          {activeModule === 'activity_logs' && canSee('activity_logs') && (
            <AdminActivityLogsTab logs={activityLogs} onReload={loadAdminRecords} />
          )}
          </Suspense>
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={t('admin.contentCms.confirmDeleteTitle')}
        message={confirmDelete?.msg || ''}
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

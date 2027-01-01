import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AdminModule,
  AdminRole,
  AdminUserRecord,
  AdventureActivity,
  BlogPost,
  CurrencyCode,
  Destination,
  FaqItem,
  GalleryItem,
  ItineraryTemplate,
  LanguageCode,
  PackageCategoryRecord,
  ReviewRecord,
  SiteSettings,
  TeamMember,
  TravelPackage,
} from '../types';
import {
  DEFAULT_BLOG_POSTS,
  DEFAULT_FAQS,
  DEFAULT_GALLERY_ITEMS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TEAM,
} from '../data/catalog';
import { COMPLETE_DESTINATIONS_DIRECTORY } from '../data/destinationsDirectory';
import { DEFAULT_PACKAGE_CATEGORIES } from '../data/packageCategories';
import { COMPLETE_PACKAGES_CATALOG } from '../data/packagesCatalog';
import { DEFAULT_ADVENTURE_ACTIVITIES } from '../data/adventureActivities';
import { DEFAULT_ITINERARIES } from '../data/itinerariesCatalog';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import { normalizeAdminRole } from '../lib/adminRbac';
import { normalizePackageStatus } from '../lib/packageHelpers';
import { syncGscVerificationMeta } from '../lib/analytics';
import { isSafeHttpOrRelativeUrl, resolveAssetUrl } from '../lib/firestoreValidation';
import {
  AVAILABLE_LOCALES,
  DEFAULT_LANGUAGE,
  isLocaleAvailable,
  LANGUAGE_SWITCHER_ENABLED,
  LocaleMeta,
  translate,
  TranslationVars,
} from '../lib/i18n';

interface AppContextValue {
  // Preferences
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  language: LanguageCode;
  setLanguage: (l: LanguageCode) => void;
  availableLocales: LocaleMeta[];
  languageSwitcherEnabled: boolean;
  t: (key: string, vars?: TranslationVars) => string;

  // Auth
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  assignedModules: AdminModule[];
  adminInactive: boolean;
  signInAdmin: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;

  // Public content (Firestore-backed with baseline defaults)
  settings: SiteSettings;
  destinations: Destination[];
  packageCategories: PackageCategoryRecord[];
  packages: TravelPackage[];
  adventureActivities: AdventureActivity[];
  itineraries: ItineraryTemplate[];
  blogPosts: BlogPost[];
  galleryItems: GalleryItem[];
  approvedReviews: ReviewRecord[];
  faqs: FaqItem[];
  teamMembers: TeamMember[];
  contentLoading: boolean;
  usingLiveDatabase: boolean;

  // Actions
  refreshPublicContent: () => Promise<void>;
  seedBaselineContentToFirestore: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem('nhj_currency') as CurrencyCode | null;
    return saved && ['NPR', 'USD', 'EUR', 'GBP', 'INR'].includes(saved) ? saved : 'NPR';
  });
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('nhj_lang');
    return isLocaleAvailable(saved) ? saved : DEFAULT_LANGUAGE;
  });

  const setLanguage = useCallback((next: LanguageCode) => {
    setLanguageState(isLocaleAvailable(next) ? next : DEFAULT_LANGUAGE);
  }, []);

  const t = useCallback(
    (key: string, vars?: TranslationVars) => translate(language, key, vars),
    [language],
  );

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [assignedModules, setAssignedModules] = useState<AdminModule[]>([]);
  const [adminInactive, setAdminInactive] = useState(false);

  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [destinations, setDestinations] = useState<Destination[]>(COMPLETE_DESTINATIONS_DIRECTORY);
  const [packageCategories, setPackageCategories] = useState<PackageCategoryRecord[]>(DEFAULT_PACKAGE_CATEGORIES);
  const [packages, setPackages] = useState<TravelPackage[]>(COMPLETE_PACKAGES_CATALOG);
  const [adventureActivities, setAdventureActivities] = useState<AdventureActivity[]>(DEFAULT_ADVENTURE_ACTIVITIES);
  const [itineraries, setItineraries] = useState<ItineraryTemplate[]>(
    DEFAULT_ITINERARIES.filter((it) => it.published),
  );
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>(DEFAULT_BLOG_POSTS);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>(DEFAULT_GALLERY_ITEMS);
  const [approvedReviews, setApprovedReviews] = useState<ReviewRecord[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>(DEFAULT_FAQS);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(DEFAULT_TEAM);
  const [contentLoading, setContentLoading] = useState(true);
  const [usingLiveDatabase, setUsingLiveDatabase] = useState(false);

  useEffect(() => {
    localStorage.setItem('nhj_currency', currency);
  }, [currency]);

  useEffect(() => {
    localStorage.setItem('nhj_lang', language);
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (settings.faviconUrl && isSafeHttpOrRelativeUrl(settings.faviconUrl)) {
      let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!icon) {
        icon = document.createElement('link');
        icon.rel = 'icon';
        document.head.appendChild(icon);
      }
      icon.href = resolveAssetUrl(settings.faviconUrl);
    }
    if (settings.seoKeywords) {
      let meta = document.querySelector<HTMLMetaElement>('meta[name="keywords"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'keywords';
        document.head.appendChild(meta);
      }
      meta.content = settings.seoKeywords;
    }
    syncGscVerificationMeta(settings.gscVerificationToken);
  }, [settings.faviconUrl, settings.seoKeywords, settings.gscVerificationToken]);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAdminInactive(false);
      if (nextUser && nextUser.emailVerified) {
        if (nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
          setIsAdmin(true);
          setAdminRole('super_admin');
          setAssignedModules([]);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
            if (adminSnap.exists()) {
              const data = adminSnap.data() as Omit<AdminUserRecord, 'id'>;
              if (data.active === false) {
                setIsAdmin(false);
                setAdminRole(null);
                setAssignedModules([]);
                setAdminInactive(true);
              } else {
                const role = normalizeAdminRole(data.role);
                setIsAdmin(true);
                setAdminRole(role);
                setAssignedModules(Array.isArray(data.assignedModules) ? data.assignedModules : []);
              }
            } else {
              setIsAdmin(false);
              setAdminRole(null);
              setAssignedModules([]);
            }
          } catch {
            setIsAdmin(false);
            setAdminRole(null);
            setAssignedModules([]);
          }
        }
      } else {
        setIsAdmin(false);
        setAdminRole(null);
        setAssignedModules([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshPublicContent = useCallback(async () => {
    setContentLoading(true);
    try {
      let foundLive = false;

      const settingsSnap = await getDoc(doc(db, 'siteSettings', 'company'));
      if (settingsSnap.exists()) {
        setSettings({ ...DEFAULT_SITE_SETTINGS, ...(settingsSnap.data() as SiteSettings) });
        foundLive = true;
      }

      const [destSnap, pkgCatSnap, pkgSnap, actSnap, itinSnap, blogSnap, galSnap, revSnap, faqSnap, teamSnap] = await Promise.all([
        getDocs(query(collection(db, 'destinations'), where('published', '==', true), limit(80))),
        getDocs(query(collection(db, 'packageCategories'), limit(40))),
        getDocs(query(collection(db, 'packages'), where('published', '==', true), limit(80))),
        getDocs(query(collection(db, 'adventureActivities'), where('published', '==', true), limit(40))),
        getDocs(query(collection(db, 'itineraries'), where('published', '==', true), limit(50))),
        getDocs(query(collection(db, 'blogPosts'), where('published', '==', true), limit(40))),
        getDocs(query(collection(db, 'galleryItems'), limit(60))),
        getDocs(query(collection(db, 'reviews'), where('status', '==', 'approved'), limit(40))),
        getDocs(query(collection(db, 'faqs'), limit(40))),
        getDocs(query(collection(db, 'teamMembers'), limit(20))),
      ]);

      if (!destSnap.empty) {
        const docs = destSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Destination, 'id'>) }))
          .filter((d) => !d.archived);
        setDestinations(docs);
        foundLive = true;
      }
      if (!pkgCatSnap.empty) {
        const cats = pkgCatSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PackageCategoryRecord, 'id'>) }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setPackageCategories(cats);
      }
      if (!pkgSnap.empty) {
        const pkgs = pkgSnap.docs
          .map((d) => {
            const raw = { id: d.id, ...(d.data() as Omit<TravelPackage, 'id'>) };
            return { ...raw, status: normalizePackageStatus(raw) };
          })
          .filter((p) => !p.archived && p.status === 'published');
        setPackages(pkgs);
        foundLive = true;
      }
      if (!actSnap.empty) {
        const acts = actSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdventureActivity, 'id'>) }))
          .filter((a) => !a.archived);
        setAdventureActivities(acts);
        foundLive = true;
      }
      if (!itinSnap.empty) {
        setItineraries(itinSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItineraryTemplate, 'id'>) })));
        foundLive = true;
      }
      if (!blogSnap.empty) {
        setBlogPosts(blogSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BlogPost, 'id'>) })));
        foundLive = true;
      }
      if (!galSnap.empty) {
        const items = galSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }))
          .filter((g) => !g.archived);
        setGalleryItems(items);
        foundLive = true;
      }
      setApprovedReviews(revSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewRecord, 'id'>) })));
      if (!faqSnap.empty) {
        const list = faqSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FaqItem, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setFaqs(list);
      }
      if (!teamSnap.empty) {
        const list = teamSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setTeamMembers(list);
      }
      setUsingLiveDatabase(foundLive);
    } catch (err) {
      console.warn('Loading baseline content (Firestore rules may not be deployed yet):', err);
    } finally {
      setContentLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPublicContent();
  }, [refreshPublicContent]);

  const signInAdmin = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setIsAdmin(false);
    setAdminRole(null);
    setAssignedModules([]);
    setAdminInactive(false);
  }, []);

  const seedBaselineContentToFirestore = useCallback(async () => {
    try {
      const { id: _ignoredSettingsId, ...settingsPayload } = DEFAULT_SITE_SETTINGS as SiteSettings & {
        id?: string;
      };
      void _ignoredSettingsId;
      await setDoc(doc(db, 'siteSettings', 'company'), {
        ...settingsPayload,
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      for (const d of COMPLETE_DESTINATIONS_DIRECTORY) {
        const { id, ...data } = d;
        batch.set(doc(db, 'destinations', id), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const c of DEFAULT_PACKAGE_CATEGORIES) {
        const { id, ...data } = c;
        batch.set(doc(db, 'packageCategories', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      }
      for (const p of COMPLETE_PACKAGES_CATALOG) {
        const { id, ...data } = p;
        batch.set(doc(db, 'packages', id), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const a of DEFAULT_ADVENTURE_ACTIVITIES) {
        const { id, ...data } = a;
        batch.set(doc(db, 'adventureActivities', id), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const it of DEFAULT_ITINERARIES) {
        const { id, ...data } = it;
        batch.set(doc(db, 'itineraries', id), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const b of DEFAULT_BLOG_POSTS) {
        const { id, ...data } = b;
        batch.set(doc(db, 'blogPosts', id), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const g of DEFAULT_GALLERY_ITEMS) {
        const { id, ...data } = g;
        batch.set(doc(db, 'galleryItems', id), {
          ...data,
          createdAt: serverTimestamp(),
        });
      }
      for (const f of DEFAULT_FAQS) {
        const { id, ...data } = f;
        batch.set(doc(db, 'faqs', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      }
      for (const m of DEFAULT_TEAM) {
        const { id, ...data } = m;
        batch.set(doc(db, 'teamMembers', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await refreshPublicContent();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'seed');
    }
  }, [refreshPublicContent]);

  return (
    <AppContext.Provider
      value={{
        currency,
        setCurrency,
        language,
        setLanguage,
        availableLocales: AVAILABLE_LOCALES,
        languageSwitcherEnabled: LANGUAGE_SWITCHER_ENABLED,
        t,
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
        adventureActivities,
        itineraries,
        blogPosts,
        galleryItems,
        approvedReviews,
        faqs,
        teamMembers,
        contentLoading,
        usingLiveDatabase,
        refreshPublicContent,
        seedBaselineContentToFirestore,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CURRENCY_OPTIONS } from '../lib/currency';
import { isSafeHttpOrRelativeUrl, resolveAssetUrl } from '../lib/firestoreValidation';
import { CurrencyCode, LanguageCode } from '../types';

interface DropdownGroup {
  labelKey: string;
  defaultPath: string;
  items: { key: string; to: string }[];
}

const NAV_GROUPS: DropdownGroup[] = [
  {
    labelKey: 'nav.groups.destinations',
    defaultPath: '/destinations',
    items: [
      { key: 'allDestinations', to: '/destinations' },
      { key: 'everestRegion', to: '/destinations?region=Everest Region' },
      { key: 'annapurnaRegion', to: '/destinations?region=Annapurna Region' },
      { key: 'kathmanduValley', to: '/destinations?region=Kathmandu Valley' },
      { key: 'chitwanTerai', to: '/destinations?region=Wildlife Destinations' },
    ],
  },
  {
    labelKey: 'nav.groups.trekking',
    defaultPath: '/trekking',
    items: [
      { key: 'trekkingPackages', to: '/trekking' },
      { key: 'shortScenicTreks', to: '/trekking?subcategory=short' },
    ],
  },
  {
    labelKey: 'nav.groups.tours',
    defaultPath: '/tour-packages',
    items: [
      { key: 'tourPackages', to: '/tour-packages' },
      { key: 'wildlifeRetreats', to: '/wildlife-safari' },
      { key: 'pilgrimageCircuits', to: '/pilgrimage-tours' },
      { key: 'internationalTours', to: '/international-tours' },
    ],
  },
  {
    labelKey: 'nav.groups.guides',
    defaultPath: '/travel-guide',
    items: [
      { key: 'travelGuide', to: '/travel-guide' },
      { key: 'blogStories', to: '/blog' },
      { key: 'photoGallery', to: '/gallery' },
      { key: 'videoGallery', to: '/videos' },
      { key: 'faqs', to: '/faqs' },
    ],
  },
  {
    labelKey: 'nav.groups.about',
    defaultPath: '/about',
    items: [
      { key: 'aboutUs', to: '/about' },
      { key: 'ourTeam', to: '/team' },
      { key: 'ourServices', to: '/services' },
      { key: 'customerReviews', to: '/reviews' },
      { key: 'contactUs', to: '/contact' },
    ],
  },
];

export function Header() {
  const {
    settings,
    language,
    setLanguage,
    availableLocales,
    languageSwitcherEnabled,
    currency,
    setCurrency,
    isAdmin,
    t,
  } = useApp();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const isHomeActive = location.pathname === '/' || location.pathname === '';
  const isAdventureActive =
    location.pathname === '/adventure' || location.pathname.startsWith('/adventure/');

  const handleHomeClick = () => {
    setOpenMenu(null);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-50 transition-colors duration-200 ${
        scrolled
          ? 'bg-white/95 backdrop-blur-md border-b border-[#1C201E]/10'
          : 'bg-white border-b border-[#1C201E]/8'
      }`}
    >
      {/* Strict 3-zone flexible Top Bar */}
      <div className="max-w-7xl mx-auto px-5 sm:px-8 min-h-16 md:min-h-[72px] py-2 flex items-center justify-between gap-4 xl:gap-6">
        {/* Zone 1: Brand Wordmark */}
        <Link
          to="/"
          onClick={handleHomeClick}
          className="inline-flex items-center gap-2.5 font-display text-lg sm:text-xl font-semibold tracking-tight text-[#1A3C2F] shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1A3C2F]"
        >
          {settings.logoUrl && isSafeHttpOrRelativeUrl(settings.logoUrl) && (
            <img
              src={resolveAssetUrl(settings.logoUrl)}
              alt={settings.companyName}
              className="h-8 w-auto object-contain"
            />
          )}
          <span>{settings.companyName}</span>
        </Link>

        {/* Zone 2: Primary nav links with flexible dropdown menus */}
        <nav
          aria-label={t('nav.ariaMain')}
          className="hidden lg:flex items-center flex-nowrap justify-center gap-x-4 xl:gap-x-6 text-sm font-medium text-[#1C201E]"
        >
          <Link
            to="/"
            onClick={handleHomeClick}
            aria-current={isHomeActive ? 'page' : undefined}
            className={`py-2 whitespace-nowrap transition-colors ${
              isHomeActive
                ? 'text-[#1A3C2F]'
                : 'text-[#1C201E]/85 hover:text-[#1A3C2F]'
            }`}
          >
            {t('common.home')}
          </Link>

          {NAV_GROUPS.map((group) => {
            const isOpen = openMenu === group.labelKey;
            const isGroupActive = group.items.some((item) => {
              const basePath = item.to.split('?')[0];
              if (!basePath || basePath === '/') return false;
              return location.pathname === basePath || location.pathname.startsWith(`${basePath}/`);
            });
            return (
              <React.Fragment key={group.labelKey}>
                <div
                  className="relative"
                  onMouseEnter={() => setOpenMenu(group.labelKey)}
                  onMouseLeave={() => setOpenMenu(null)}
                >
                  <button
                    type="button"
                    onClick={() => setOpenMenu(isOpen ? null : group.labelKey)}
                    aria-expanded={isOpen}
                    aria-haspopup="true"
                    className={`flex items-center gap-1 py-2 whitespace-nowrap transition-colors cursor-pointer ${
                      isGroupActive
                        ? 'text-[#1A3C2F]'
                        : 'text-[#1C201E]/85 hover:text-[#1A3C2F]'
                    }`}
                  >
                    <span>{t(group.labelKey)}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen && (
                    <div className="absolute left-0 top-full pt-1 min-w-[16rem] max-w-[22rem] w-max">
                      <div className="bg-white border border-[#1C201E]/10 shadow-xl shadow-[#1A3C2F]/8 py-2">
                        {group.items.map((item) => (
                          <Link
                            key={item.to + item.key}
                            to={item.to}
                            className="block px-4 py-2.5 hover:bg-[#F5F2EC] transition-colors"
                          >
                            <div className="text-sm font-medium text-[#1C201E]">
                              {t(`nav.items.${item.key}.label`)}
                            </div>
                            <div className="text-xs text-[#5A625D] mt-0.5 leading-snug">
                              {t(`nav.items.${item.key}.desc`)}
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {group.labelKey === 'nav.groups.tours' && (
                  <Link
                    to="/adventure"
                    onMouseEnter={() => setOpenMenu(null)}
                    onClick={() => {
                      setOpenMenu(null);
                      setMobileOpen(false);
                    }}
                    aria-current={isAdventureActive ? 'page' : undefined}
                    className={`py-2 whitespace-nowrap transition-colors ${
                      isAdventureActive
                        ? 'text-[#1A3C2F]'
                        : 'text-[#1C201E]/85 hover:text-[#1A3C2F]'
                    }`}
                  >
                    {t('nav.groups.adventure')}
                  </Link>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Zone 3: Primary CTA + mobile menu trigger */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/custom-trip"
            className="hidden sm:inline-flex items-center justify-center text-center whitespace-nowrap min-h-[42px] px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
          >
            {t('common.planYourTrip')}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-[#1C201E] hover:bg-[#F5F2EC] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="lg:hidden absolute inset-x-0 top-full h-[calc(100dvh-4rem)] bg-white overflow-y-auto border-t border-[#1C201E]/10 z-50"
        >
          <div className="px-6 py-6 space-y-6">
            <div className="flex flex-col gap-3 pb-5 border-b border-[#1C201E]/10">
              <Link
                to="/custom-trip"
                className="w-full min-h-[44px] flex items-center justify-center text-center px-5 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
              >
                {t('common.planYourTrip')}
              </Link>
              <Link
                to="/booking"
                className="w-full min-h-[44px] flex items-center justify-center text-center px-5 py-3 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors"
              >
                {t('common.requestInquiry')}
              </Link>
            </div>

            <div className="pb-4 border-b border-[#1C201E]/8">
              <Link
                to="/"
                onClick={handleHomeClick}
                aria-current={isHomeActive ? 'page' : undefined}
                className={`flex items-center min-h-[44px] font-display text-sm font-semibold transition-colors ${
                  isHomeActive
                    ? 'text-[#1A3C2F]'
                    : 'text-[#1C201E]/85 hover:text-[#1A3C2F]'
                }`}
              >
                {t('common.home')}
              </Link>
            </div>

            {NAV_GROUPS.map((group) => (
              <React.Fragment key={group.labelKey}>
                <div className="pb-4 border-b border-[#1C201E]/8">
                  <p className="font-display text-sm font-semibold text-[#1A3C2F] mb-2">
                    {t(group.labelKey)}
                  </p>
                  <div className="grid grid-cols-1 gap-0.5">
                    {group.items.map((item) => (
                      <Link
                        key={item.to + item.key}
                        to={item.to}
                        className="flex items-center min-h-[44px] text-sm text-[#1C201E]/85 hover:text-[#1A3C2F]"
                      >
                        {t(`nav.items.${item.key}.label`)}
                      </Link>
                    ))}
                  </div>
                </div>

                {group.labelKey === 'nav.groups.tours' && (
                  <div className="pb-4 border-b border-[#1C201E]/8">
                    <Link
                      to="/adventure"
                      onClick={() => setMobileOpen(false)}
                      aria-current={isAdventureActive ? 'page' : undefined}
                      className={`flex items-center min-h-[44px] font-display text-sm font-semibold transition-colors ${
                        isAdventureActive
                          ? 'text-[#1A3C2F]'
                          : 'text-[#1C201E]/85 hover:text-[#1A3C2F]'
                      }`}
                    >
                      {t('nav.groups.adventure')}
                    </Link>
                  </div>
                )}
              </React.Fragment>
            ))}

            <div
              className={`grid gap-4 pt-2 ${
                languageSwitcherEnabled ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <label className="block">
                <span className="text-xs text-[#5A625D] block mb-1">{t('common.currency')}</span>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm bg-white"
                >
                  {CURRENCY_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Language switcher stays hidden until additional locale files are registered */}
              {languageSwitcherEnabled && (
                <label className="block">
                  <span className="text-xs text-[#5A625D] block mb-1">{t('common.language')}</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm bg-white"
                  >
                    {availableLocales.map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.nativeLabel}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="pt-2 pb-10">
              <Link
                to="/admin"
                className="text-xs text-[#5A625D] underline underline-offset-4 hover:text-[#1A3C2F]"
              >
                {isAdmin ? t('common.openAdminDashboard') : t('common.adminPortal')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

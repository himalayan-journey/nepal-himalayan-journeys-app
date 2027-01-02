import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { AnalyticsConsentBanner } from './components/AnalyticsConsentBanner';
import { LoadingState } from './components/ui/PublicUi';
import { HomePage } from './pages/HomePage';

const AboutPage = lazy(() => import('./pages/AboutPages').then((m) => ({ default: m.AboutPage })));
const ServicesPage = lazy(() => import('./pages/AboutPages').then((m) => ({ default: m.ServicesPage })));
const TeamPage = lazy(() => import('./pages/AboutPages').then((m) => ({ default: m.TeamPage })));
const DestinationsPage = lazy(() => import('./pages/DestinationsPage').then((m) => ({ default: m.DestinationsPage })));
const DestinationDetailPage = lazy(() => import('./pages/DestinationDetailPage').then((m) => ({ default: m.DestinationDetailPage })));
const PackagesListPage = lazy(() => import('./pages/PackagesListPage').then((m) => ({ default: m.PackagesListPage })));
const PackageDetailPage = lazy(() => import('./pages/PackageDetailPage').then((m) => ({ default: m.PackageDetailPage })));
const TrekkingHubPage = lazy(() => import('./pages/TrekkingHubPage').then((m) => ({ default: m.TrekkingHubPage })));
const AdventureListPage = lazy(() => import('./pages/AdventureListPage').then((m) => ({ default: m.AdventureListPage })));
const AdventureDetailPage = lazy(() => import('./pages/AdventureDetailPage').then((m) => ({ default: m.AdventureDetailPage })));
const BlogListPage = lazy(() => import('./pages/GuideAndBlogPages').then((m) => ({ default: m.BlogListPage })));
const BlogDetailPage = lazy(() => import('./pages/GuideAndBlogPages').then((m) => ({ default: m.BlogDetailPage })));
const TravelGuidePage = lazy(() => import('./pages/GuideAndBlogPages').then((m) => ({ default: m.TravelGuidePage })));
const PhotoGalleryPage = lazy(() => import('./pages/GalleryPages').then((m) => ({ default: m.PhotoGalleryPage })));
const VideoGalleryPage = lazy(() => import('./pages/GalleryPages').then((m) => ({ default: m.VideoGalleryPage })));
const ReviewsPage = lazy(() => import('./pages/ReviewsPage').then((m) => ({ default: m.ReviewsPage })));
const FaqsPage = lazy(() => import('./pages/FaqsPage').then((m) => ({ default: m.FaqsPage })));
const BookingInquiryPage = lazy(() => import('./pages/InquiryPages').then((m) => ({ default: m.BookingInquiryPage })));
const CustomTripPage = lazy(() => import('./pages/InquiryPages').then((m) => ({ default: m.CustomTripPage })));
const ContactPage = lazy(() => import('./pages/InquiryPages').then((m) => ({ default: m.ContactPage })));
const PrivacyPolicyPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.PrivacyPolicyPage })));
const TermsPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.TermsPage })));
const CancellationPolicyPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.CancellationPolicyPage })));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const SharedItineraryPage = lazy(() => import('./pages/SharedItineraryPage').then((m) => ({ default: m.SharedItineraryPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function AppRoutes() {
  const { t } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1C201E]">
      <a href="#main-content" className="skip-link">
        {t('common.skipToMain')}
      </a>
      <Header />
      <div id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <Suspense fallback={<LoadingState label={t('common.loading')} />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/services" element={<ServicesPage />} />

            <Route path="/destinations" element={<DestinationsPage />} />
            <Route path="/destinations/:slug" element={<DestinationDetailPage />} />

            <Route
              path="/tour-packages"
              element={
                <PackagesListPage
                  eyebrow={t('meta.routes.tours.eyebrow')}
                  title={t('meta.routes.tours.title')}
                  description={t('meta.routes.tours.description')}
                  categoryFilter="all"
                />
              }
            />
            <Route path="/tour-packages/:slug" element={<PackageDetailPage />} />

            <Route path="/trekking" element={<TrekkingHubPage />} />
            <Route path="/trekking/:slug" element={<PackageDetailPage />} />

            <Route path="/adventure" element={<AdventureListPage />} />
            <Route path="/adventure/:slug" element={<AdventureDetailPage />} />
            <Route path="/itineraries/:slug" element={<SharedItineraryPage />} />
            <Route
              path="/wildlife-safari"
              element={
                <PackagesListPage
                  eyebrow={t('meta.routes.wildlife.eyebrow')}
                  title={t('meta.routes.wildlife.title')}
                  description={t('meta.routes.wildlife.description')}
                  categoryFilter="wildlife"
                />
              }
            />
            <Route
              path="/pilgrimage-tours"
              element={
                <PackagesListPage
                  eyebrow={t('meta.routes.pilgrimage.eyebrow')}
                  title={t('meta.routes.pilgrimage.title')}
                  description={t('meta.routes.pilgrimage.description')}
                  categoryFilter="pilgrimage"
                />
              }
            />
            <Route
              path="/international-tours"
              element={
                <PackagesListPage
                  eyebrow={t('meta.routes.international.eyebrow')}
                  title={t('meta.routes.international.title')}
                  description={t('meta.routes.international.description')}
                  categoryFilter="international"
                />
              }
            />

            <Route path="/custom-trip" element={<CustomTripPage />} />
            <Route path="/travel-guide" element={<TravelGuidePage />} />
            <Route path="/blog" element={<BlogListPage />} />
            <Route path="/blog/:slug" element={<BlogDetailPage />} />
            <Route path="/gallery" element={<PhotoGalleryPage />} />
            <Route path="/videos" element={<VideoGalleryPage />} />
            <Route path="/reviews" element={<ReviewsPage />} />
            <Route path="/faqs" element={<FaqsPage />} />
            <Route path="/booking" element={<BookingInquiryPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms-and-conditions" element={<TermsPage />} />
            <Route path="/cancellation-policy" element={<CancellationPolicyPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </div>
      <Footer />
      <AnalyticsConsentBanner />
    </div>
  );
}

function resolveRouterBasename(): string {
  const configuredBase = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  if (!configuredBase || configuredBase === '/') {
    return '/';
  }
  if (typeof window !== 'undefined') {
    const pathname = window.location.pathname;
    if (pathname === configuredBase || pathname.startsWith(`${configuredBase}/`)) {
      return configuredBase;
    }
  }
  return '/';
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter basename={resolveRouterBasename()}>
          <ScrollToTop />
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Inbox, Loader2, ShieldAlert } from 'lucide-react';
import { Destination } from '../../types';
import { BreadcrumbItem } from '../../lib/seo';
import { Breadcrumbs } from '../Breadcrumbs';
import { SafeImage } from '../SafeImage';

export function LoadingState({
  label = 'Loading…',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`max-w-7xl mx-auto px-6 sm:px-8 py-20 flex items-center justify-center gap-2.5 text-sm text-[#5A625D] ${className}`}
    >
      <Loader2 className="w-4 h-4 animate-spin text-[#1A3C2F] shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon = 'inbox',
  className = '',
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: 'inbox' | 'none';
  className?: string;
}) {
  return (
    <div
      className={`bg-[#F5F2EC] border border-[#1C201E]/10 p-10 sm:p-12 text-center space-y-3 ${className}`}
    >
      {icon === 'inbox' && (
        <Inbox className="w-6 h-6 text-[#5A625D] mx-auto" aria-hidden="true" />
      )}
      <h2 className="font-display text-2xl text-[#1A3C2F]">{title}</h2>
      {description && (
        <p className="text-sm text-[#5A625D] max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="pt-2 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  action,
  className = '',
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`bg-[#FEF2F2] border border-[#DC2626]/25 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-start gap-4 text-[#991B1B] ${className}`}
    >
      <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-1.5 flex-1 min-w-0">
        <h2 className="font-display text-xl text-[#991B1B]">{title}</h2>
        <p className="text-sm leading-relaxed break-words">{message}</p>
        {action && <div className="pt-2 flex flex-wrap gap-3">{action}</div>}
      </div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  breadcrumbs,
  actions,
  maxWidthClass = 'max-w-3xl',
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  maxWidthClass?: string;
}) {
  return (
    <header className="space-y-4">
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className={maxWidthClass}>
          {eyebrow && (
            <p className="text-xs text-[#1E4D6B] font-medium mb-2">{eyebrow}</p>
          )}
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl text-[#1A3C2F] tracking-tight mb-3">
            {title}
          </h1>
          {description && (
            <p className="text-base text-[#5A625D] leading-relaxed">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div>
        )}
      </div>
    </header>
  );
}

export function SafetyNotice({
  title,
  body,
  className = '',
}: {
  title: string;
  body: string;
  className?: string;
}) {
  return (
    <aside
      aria-label={title}
      className={`bg-[#F5F2EC] border border-[#1C201E]/12 p-5 sm:p-6 flex items-start gap-3.5 ${className}`}
    >
      <ShieldAlert className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-1 text-sm">
        <p className="font-semibold text-[#1A3C2F]">{title}</p>
        <p className="text-[#5A625D] leading-relaxed">{body}</p>
      </div>
    </aside>
  );
}

export function DestinationCard({
  dest,
  exploreLabel,
  elevationLabel,
  imageAlt,
  variant = 'default',
}: {
  dest: Destination;
  exploreLabel: string;
  elevationLabel?: string;
  imageAlt?: string;
  variant?: 'default' | 'compact';
}) {
  const isCompact = variant === 'compact';
  const detailPath = `/destinations/${dest.slug}`;

  return (
    <article className="group nhj-card flex flex-col h-full">
      <Link to={detailPath} className="block aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
        <SafeImage
          src={dest.imageUrl}
          alt={imageAlt || dest.name}
          fallbackLabel={dest.name}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </Link>
      <div className={`${isCompact ? 'p-4' : 'p-6'} flex flex-col flex-1`}>
        {!isCompact && (
          <p className="text-xs text-[#5A625D] mb-1.5 tabular-nums">
            {elevationLabel || dest.region}
            {dest.durationLabel ? ` · ${dest.durationLabel}` : ''}
          </p>
        )}
        <h3
          className={`font-display ${
            isCompact ? 'text-lg mb-1' : 'text-xl mb-2'
          } text-[#1C201E] leading-snug group-hover:text-[#1A3C2F] transition-colors`}
        >
          <Link to={detailPath}>{dest.name}</Link>
        </h3>
        <p
          className={`${
            isCompact ? 'text-xs mb-3' : 'text-sm mb-3'
          } text-[#5A625D] leading-relaxed line-clamp-2 flex-1`}
        >
          {dest.summary}
        </p>
        {dest.popularActivities && dest.popularActivities.length > 0 && (
          <p
            className={`${
              isCompact ? 'text-[11px] mb-4' : 'text-xs mb-4'
            } text-[#1E4D6B] line-clamp-1`}
          >
            {dest.popularActivities.join(' · ')}
          </p>
        )}
        <Link
          to={detailPath}
          className={`mt-auto inline-flex items-center gap-1.5 ${
            isCompact
              ? 'text-xs'
              : 'text-sm pt-3 border-t border-[#1C201E]/8'
          } font-medium text-[#1A3C2F] hover:text-[#1E4D6B] whitespace-nowrap`}
        >
          <span>{exploreLabel}</span>
          <ArrowRight className={`${isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0`} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

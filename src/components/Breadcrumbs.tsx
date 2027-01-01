import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BreadcrumbItem } from '../lib/seo';

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumbs({ items, className = '' }: BreadcrumbsProps) {
  const { t } = useApp();

  if (!items.length) return null;

  return (
    <nav aria-label={t('breadcrumbs.ariaLabel')} className={`text-xs text-[#5A625D] ${className}`}>
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#5A625D]/60 shrink-0" aria-hidden="true" />}
              {item.to && !isLast ? (
                <Link to={item.to} className="hover:text-[#1A3C2F] underline-offset-4 hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={isLast ? 'page' : undefined} className="text-[#1C201E] font-medium">
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

import React, { useState } from 'react';
import { Check, Facebook, Link2, MessageCircle, Share2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { trackConversion } from '../lib/analytics';

interface SocialShareBarProps {
  title: string;
  url?: string;
}

export function SocialShareBar({ title, url }: SocialShareBarProps) {
  const { t } = useApp();
  const [copied, setCopied] = useState(false);

  const shareUrl = url || (typeof window !== 'undefined' ? window.location.href : '');
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(title);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      trackConversion('share', { method: 'copy_link', item_title: title });
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard API unavailable in some frames
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5 pt-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A625D] mr-1">
        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
        {t('share.label')}
      </span>
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackConversion('share', { method: 'facebook', item_title: title })}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#1C201E]/18 text-[#1C201E] hover:border-[#1A3C2F] hover:text-[#1A3C2F] transition-colors"
      >
        <Facebook className="w-3.5 h-3.5" aria-hidden="true" />
        {t('share.facebook')}
      </a>
      <a
        href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackConversion('share', { method: 'whatsapp', item_title: title })}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#1C201E]/18 text-[#1C201E] hover:border-[#1A3C2F] hover:text-[#1A3C2F] transition-colors"
      >
        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
        {t('share.whatsapp')}
      </a>
      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackConversion('share', { method: 'linkedin', item_title: title })}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#1C201E]/18 text-[#1C201E] hover:border-[#1A3C2F] hover:text-[#1A3C2F] transition-colors"
      >
        {t('share.linkedin')}
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#1C201E]/18 text-[#1C201E] hover:border-[#1A3C2F] hover:text-[#1A3C2F] transition-colors cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-[#1A3C2F]" aria-hidden="true" /> : <Link2 className="w-3.5 h-3.5" aria-hidden="true" />}
        {copied ? t('share.copied') : t('share.copyLink')}
      </button>
    </div>
  );
}

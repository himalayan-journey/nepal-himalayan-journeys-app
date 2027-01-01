import React, { useEffect, useState } from 'react';
import { Mountain } from 'lucide-react';
import { resolveAssetUrl } from '../lib/firestoreValidation';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function SafeImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
  loading = 'lazy',
  fetchPriority,
}: SafeImageProps) {
  const resolvedSrc = resolveAssetUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1A3C2F] via-[#1E4D6B] to-[#122920] text-[#F5F2EC] p-6 text-center ${className}`}
      >
        <Mountain className="w-8 h-8 opacity-65 mb-2 stroke-[1.5]" aria-hidden="true" />
        {fallbackLabel ? (
          <span className="font-display text-sm tracking-tight opacity-90 max-w-[20ch]">
            {fallbackLabel}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

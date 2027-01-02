export function sanitizeString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 160;
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9-]+$/.test(slug) && slug.length >= 2 && slug.length <= 120;
}

export function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 100);
}

export function generateReferenceCode(prefix = 'NHJ'): string {
  const randomPart = Math.random().toString(36).substring(2, 7).toUpperCase();
  const timePart = Date.now().toString(36).slice(-3).toUpperCase();
  return `${prefix}-${timePart}${randomPart}`;
}

export function isSafeHttpOrRelativeUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return true;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveAssetUrl(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  const viteBase =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL
      ? (import.meta as unknown as { env: { BASE_URL: string } }).env.BASE_URL
      : '/';
  const base = (viteBase || '/').replace(/\/+$/, '');
  if (!base || base === '/') return trimmed;
  if (trimmed.startsWith(`${base}/`) || trimmed === base) return trimmed;
  if (trimmed.startsWith('/')) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}

export function toSafeVideoEmbedUrl(raw?: string): string {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    if (host === 'www.youtube.com' || host === 'youtube.com') {
      if (parsed.pathname.startsWith('/embed/')) return `https://www.youtube.com${parsed.pathname}`;
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return `https://www.youtube.com/embed/${v}`;
    }
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace('/', '').trim();
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) return `https://www.youtube.com/embed/${id}`;
    }
    if (host === 'player.vimeo.com' && parsed.pathname.startsWith('/video/')) {
      return `https://player.vimeo.com${parsed.pathname}`;
    }
    if (host === 'vimeo.com') {
      const id = parsed.pathname.replace('/', '').trim();
      if (/^[0-9]{5,15}$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

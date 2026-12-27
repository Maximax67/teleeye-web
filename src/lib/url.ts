/** Only these schemes are ever turned into clickable links. Everything else is rendered as text. */
const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'tg:', 'mailto:', 'tel:']);

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
/** "example.com", "www.example.com/path?x=1", "sub.example.co.uk:8080" */
const LOOKS_LIKE_HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i;

/**
 * Returns a navigable URL or null. Telegram's `url` entities often carry scheme-less text
 * ("example.com") which clients open over http(s).
 */
export function safeHref(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!value || value.length > 4096) return null;
  let candidate = value;
  // "example.com:8080/x" is a host and port, not the scheme "example.com:", so test hosts first
  if (LOOKS_LIKE_HOST.test(candidate)) candidate = `https://${candidate}`;
  else if (!HAS_SCHEME.test(candidate)) return null;
  try {
    const u = new URL(candidate);
    return SAFE_PROTOCOLS.has(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

export function isHttpUrl(raw: string | null | undefined): boolean {
  const href = safeHref(raw);
  return !!href && /^https?:/i.test(href);
}

export function hostOf(raw: string | null | undefined): string | null {
  const href = safeHref(raw);
  if (!href) return null;
  try {
    return new URL(href).host.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Telegram `@username` / `t.me` link for a mention entity. */
export function mentionHref(text: string): string | null {
  const name = text.replace(/^@/, '');
  return /^[A-Za-z0-9_]{3,64}$/.test(name) ? `https://t.me/${name}` : null;
}

/** Wraps blobs so that an active document can never be navigated to inline. */
export function isActiveContentType(type: string | null | undefined): boolean {
  const t = (type ?? '').toLowerCase();
  return (
    t.includes('html') ||
    t.includes('svg') ||
    t.includes('xml') ||
    t.includes('javascript') ||
    t === 'application/x-shockwave-flash'
  );
}

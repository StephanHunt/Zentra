import type { InternalPageKind, SearchEngineId } from './types.ts';

export const HOME_URL = 'zentra://home';
export const ORBITAL_LAB_URL = 'zentra://orbital-lab';
export const DEEP_ARCHIVE_URL = 'zentra://deep-archive';
export const DEFAULT_SEARCH_URL = 'https://duckduckgo.com/?q=';

export const SEARCH_ENGINES: Record<
  SearchEngineId,
  { id: SearchEngineId; label: string; searchUrl: string }
> = {
  duckduckgo: {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    searchUrl: 'https://duckduckgo.com/?q=',
  },
  google: {
    id: 'google',
    label: 'Google',
    searchUrl: 'https://www.google.com/search?q=',
  },
  brave: {
    id: 'brave',
    label: 'Brave Search',
    searchUrl: 'https://search.brave.com/search?q=',
  },
  startpage: {
    id: 'startpage',
    label: 'Startpage',
    searchUrl: 'https://www.startpage.com/do/search?query=',
  },
};

export function getSearchBaseUrl(engine: SearchEngineId): string {
  return SEARCH_ENGINES[engine]?.searchUrl ?? DEFAULT_SEARCH_URL;
}

export function getInternalPageKind(rawUrl: string): InternalPageKind | null {
  const normalized = rawUrl.trim().toLowerCase();
  if (normalized === HOME_URL) {
    return 'home';
  }
  if (normalized === ORBITAL_LAB_URL) {
    return 'orbital-lab';
  }
  if (normalized === DEEP_ARCHIVE_URL) {
    return 'deep-archive';
  }
  return null;
}

export function getInternalPageUrl(page: InternalPageKind): string {
  switch (page) {
    case 'home':
      return HOME_URL;
    case 'orbital-lab':
      return ORBITAL_LAB_URL;
    case 'deep-archive':
      return DEEP_ARCHIVE_URL;
  }
}

export function getInternalPageTitle(page: InternalPageKind): string {
  switch (page) {
    case 'home':
      return 'Zentra Home';
    case 'orbital-lab':
      return 'Orbital Lab';
    case 'deep-archive':
      return 'Deep Archive';
  }
}

export type NormalizedInputResult =
  | { kind: 'home' }
  | { kind: 'internal'; page: InternalPageKind; url: string }
  | { kind: 'url'; url: string }
  | { kind: 'blocked'; reason: string };

const EXPLICIT_SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
const LOCALHOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?(\/.*)?$/i;
const BARE_DOMAIN_RE = /^[^\s/]+\.[^\s/]+(\/.*)?$/;
const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?(\/.*)?$/;

export function isAllowedNavigationUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isAllowedFaviconUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return true;
    }
    return (
      parsed.protocol === 'data:' &&
      parsed.pathname.toLowerCase().startsWith('image/')
    );
  } catch {
    return false;
  }
}

export function getDisplayHost(rawUrl: string): string {
  const internalKind = getInternalPageKind(rawUrl);
  if (internalKind) {
    return getInternalPageTitle(internalKind);
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname || rawUrl;
  } catch {
    return rawUrl;
  }
}

function isValidIpv4Host(candidate: string): boolean {
  const host = candidate.split('/')[0].split(':')[0];
  const parts = host.split('.');
  if (parts.length !== 4) {
    return false;
  }
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) {
      return false;
    }
    const value = Number(part);
    return value >= 0 && value <= 255;
  });
}

function isLikelyDomain(candidate: string): boolean {
  if (!BARE_DOMAIN_RE.test(candidate) || candidate.includes(' ')) {
    return false;
  }
  const hostPort = candidate.split('/')[0].split('?')[0].split('#')[0];
  const colonIdx = hostPort.lastIndexOf(':');
  const host = colonIdx > 0 ? hostPort.slice(0, colonIdx) : hostPort;
  const portPart = colonIdx > 0 ? hostPort.slice(colonIdx + 1) : '';
  if (portPart && !/^\d{1,5}$/.test(portPart)) {
    return false;
  }
  if (
    !host ||
    host.startsWith('.') ||
    host.endsWith('.') ||
    host.includes('..')
  ) {
    return false;
  }
  const labels = host.split('.');
  const tld = labels[labels.length - 1];
  return /^[a-zA-Z]{2,63}$/.test(tld);
}

export function normalizeUserInput(
  input: string,
  searchBaseUrl = DEFAULT_SEARCH_URL,
): NormalizedInputResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { kind: 'home' };
  }

  const internalPage = getInternalPageKind(trimmed);
  if (internalPage === 'home') {
    return { kind: 'home' };
  }
  if (internalPage) {
    return {
      kind: 'internal',
      page: internalPage,
      url: getInternalPageUrl(internalPage),
    };
  }

  const schemeMatch = EXPLICIT_SCHEME_RE.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    // Treat "localhost:3000" or "host:8080/path" as host:port instead of an unknown scheme.
    if (LOCALHOST_RE.test(trimmed)) {
      const candidate = `http://${trimmed}`;
      if (isAllowedNavigationUrl(candidate)) {
        return { kind: 'url', url: new URL(candidate).href };
      }
    }
    if (scheme === 'http' || scheme === 'https') {
      try {
        const parsed = new URL(trimmed);
        return { kind: 'url', url: parsed.href };
      } catch {
        return { kind: 'blocked', reason: `Invalid URL: "${trimmed}"` };
      }
    }
    return {
      kind: 'blocked',
      reason: `Blocked unsupported URL scheme "${scheme}:". Only http: and https: are allowed.`,
    };
  }

  if (LOCALHOST_RE.test(trimmed)) {
    const candidate = `http://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { kind: 'url', url: parsed.href };
      }
    } catch {
      return { kind: 'blocked', reason: `Invalid URL: "${trimmed}"` };
    }
  }

  if (IPV4_RE.test(trimmed) && isValidIpv4Host(trimmed)) {
    const candidate = `http://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      return { kind: 'url', url: parsed.href };
    } catch {
      return { kind: 'blocked', reason: `Invalid URL: "${trimmed}"` };
    }
  }

  if (isLikelyDomain(trimmed)) {
    const candidate = `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      return { kind: 'url', url: parsed.href };
    } catch {
      return { kind: 'blocked', reason: `Invalid URL: "${trimmed}"` };
    }
  }

  return {
    kind: 'url',
    url: `${searchBaseUrl}${encodeURIComponent(trimmed)}`,
  };
}

export function extractExternalUrlFromArgv(
  argv: readonly string[],
): string | null {
  let afterDoubleDash = false;
  for (let i = 1; i < argv.length; i += 1) {
    const raw = argv[i];
    if (typeof raw !== 'string') {
      continue;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      continue;
    }
    if (!afterDoubleDash) {
      if (trimmed === '--') {
        afterDoubleDash = true;
        continue;
      }
      if (trimmed.startsWith('-')) {
        continue;
      }
    }
    if (isAllowedNavigationUrl(trimmed)) {
      try {
        return new URL(trimmed).href;
      } catch {
        return null;
      }
    }
    if (afterDoubleDash) {
      return null;
    }
  }
  return null;
}

const DOMAIN_RULE_RE = /^\|\|([a-z0-9.-]+)\^(?:\$(.+))?$/i;
const EXCEPTION_DOMAIN_RE = /^@@\|\|([a-z0-9.-]+)\^(?:\$(.+))?$/i;
const HOSTS_RULE_RE = /^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([a-z0-9.-]+)(?:\s|$)/i;
const VALID_DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

export interface ShouldBlockParams {
  requestUrl: string;
  pageUrl?: string | null;
  resourceType?: string;
  allowlist: ReadonlySet<string>;
}

function getHostname(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.hostname.toLowerCase().replace(/\.$/, '') || null;
  } catch {
    return null;
  }
}

export function matchesHost(
  host: string,
  domainSet: ReadonlySet<string>,
): boolean {
  let current = host.toLowerCase();
  while (current) {
    if (domainSet.has(current)) {
      return true;
    }
    const dotIndex = current.indexOf('.');
    if (dotIndex === -1) {
      break;
    }
    current = current.slice(dotIndex + 1);
  }
  return false;
}

function getBaseDomain(host: string): string {
  const parts = host.toLowerCase().split('.');
  if (parts.length <= 2) {
    return host.toLowerCase();
  }
  return parts.slice(-2).join('.');
}

function isThirdPartyRequest(requestHost: string, pageHost: string): boolean {
  if (requestHost === pageHost) {
    return false;
  }
  return getBaseDomain(requestHost) !== getBaseDomain(pageHost);
}

function hasThirdPartyOption(optionsRaw?: string): boolean {
  if (!optionsRaw) {
    return false;
  }
  const tokens = optionsRaw.toLowerCase().split(',');
  return tokens.includes('third-party') || tokens.includes('3p');
}

function isSupportedSubstringRule(line: string): boolean {
  if (line.length < 6 || !line.startsWith('/')) {
    return false;
  }
  if (
    line.includes('$') ||
    line.includes('*') ||
    line.includes('#') ||
    line.includes('@@') ||
    line.includes('|') ||
    line.includes('^')
  ) {
    return false;
  }
  return true;
}

export class FilterEngine {
  private readonly blockedDomains = new Set<string>();
  private readonly thirdPartyBlockedDomains = new Set<string>();
  private readonly exceptionDomains = new Set<string>();
  private readonly urlSubstrings = new Set<string>();
  private totalRules = 0;

  get ruleCount(): number {
    return this.totalRules;
  }

  clear(): void {
    this.blockedDomains.clear();
    this.thirdPartyBlockedDomains.clear();
    this.exceptionDomains.clear();
    this.urlSubstrings.clear();
    this.totalRules = 0;
  }

  loadFilterText(text: string): number {
    let added = 0;
    const lines = text.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (
        !line ||
        line.startsWith('!') ||
        line.startsWith('#') ||
        line.startsWith('[')
      ) {
        continue;
      }

      // Skip cosmetic/element-hiding rules (not applicable to webRequest blocking).
      if (line.includes('##') || line.includes('#@#') || line.includes('#?#')) {
        continue;
      }

      const exceptionMatch = EXCEPTION_DOMAIN_RE.exec(line);
      if (exceptionMatch) {
        const domain = exceptionMatch[1]
          .toLowerCase()
          .replace(/^\.+|\.+$/g, '');
        if (VALID_DOMAIN_RE.test(domain)) {
          this.exceptionDomains.add(domain);
          added += 1;
        }
        continue;
      }

      const domainMatch = DOMAIN_RULE_RE.exec(line);
      if (domainMatch) {
        const domain = domainMatch[1].toLowerCase().replace(/^\.+|\.+$/g, '');
        const options = domainMatch[2];
        if (VALID_DOMAIN_RE.test(domain)) {
          if (hasThirdPartyOption(options)) {
            this.thirdPartyBlockedDomains.add(domain);
          } else {
            this.blockedDomains.add(domain);
          }
          added += 1;
        }
        continue;
      }

      const hostsMatch = HOSTS_RULE_RE.exec(line);
      if (hostsMatch) {
        const domain = hostsMatch[1].toLowerCase().replace(/^\.+|\.+$/g, '');
        if (domain !== 'localhost' && VALID_DOMAIN_RE.test(domain)) {
          this.blockedDomains.add(domain);
          added += 1;
        }
        continue;
      }

      if (isSupportedSubstringRule(line)) {
        this.urlSubstrings.add(line.toLowerCase());
        added += 1;
      }
    }

    this.totalRules += added;
    return added;
  }

  shouldBlock(params: ShouldBlockParams): boolean {
    if (params.resourceType === 'mainFrame') {
      return false;
    }

    const requestHost = getHostname(params.requestUrl);
    if (!requestHost) {
      return false;
    }

    const pageHost = params.pageUrl ? getHostname(params.pageUrl) : null;
    if (pageHost && matchesHost(pageHost, params.allowlist)) {
      return false;
    }

    if (matchesHost(requestHost, this.exceptionDomains)) {
      return false;
    }

    if (matchesHost(requestHost, this.blockedDomains)) {
      return true;
    }

    if (
      pageHost &&
      isThirdPartyRequest(requestHost, pageHost) &&
      matchesHost(requestHost, this.thirdPartyBlockedDomains)
    ) {
      return true;
    }

    if (this.urlSubstrings.size > 0) {
      const lowerUrl = params.requestUrl.toLowerCase();
      for (const pattern of this.urlSubstrings) {
        if (lowerUrl.includes(pattern)) {
          return true;
        }
      }
    }

    return false;
  }
}

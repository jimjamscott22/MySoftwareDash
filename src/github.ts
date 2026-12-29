import type {
  GitHubEvent,
  GitHubOrg,
  GitHubRateLimit,
  GitHubRawBundle,
  GitHubRepo,
  GitHubSearchTotals,
  GitHubUser,
} from './types';

const API_BASE = 'https://api.github.com';
const CACHE_PREFIX = 'folio.gh.cache.v1.';
const RECENT_KEY = 'folio.gh.recent.v1';
const PAT_STORAGE_KEY = 'folio.gh.pat.v1';
const CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes
const MAX_AUTH_REPO_PAGES = 5; // Up to 500 repositories when authenticated

export const PRESET_USERNAMES = ['sindresorhus', 'torvalds', 'gaearon', 'yyx990803', 'tj'] as const;
export const DEFAULT_USERNAME = 'sindresorhus';

let memoryPat = '';

export type GitHubApiErrorCode =
  | 'INVALID_USERNAME'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED'
  | 'NETWORK';

export class GitHubApiError extends Error {
  status: number;
  code: GitHubApiErrorCode;
  resetAt: number | null;

  constructor(
    message: string,
    code: GitHubApiErrorCode,
    status = 0,
    resetAt: number | null = null
  ) {
    super(message);
    this.name = 'GitHubApiError';
    this.code = code;
    this.status = status;
    this.resetAt = resetAt;
  }
}

export function getGitHubToken(): string {
  try {
    const stored = sessionStorage.getItem(PAT_STORAGE_KEY);
    if (typeof stored === 'string' && stored.trim().length > 0) {
      memoryPat = stored.trim();
      return memoryPat;
    }
  } catch {
    // fallback to in-memory token if sessionStorage is restricted
  }
  return memoryPat;
}

export function hasGitHubToken(): boolean {
  return getGitHubToken().length > 0;
}

export function setGitHubToken(rawToken: string): { persisted: boolean } {
  const clean = rawToken.trim();
  memoryPat = clean;
  try {
    if (clean) {
      sessionStorage.setItem(PAT_STORAGE_KEY, clean);
    } else {
      sessionStorage.removeItem(PAT_STORAGE_KEY);
    }
    return { persisted: true };
  } catch {
    return { persisted: false };
  }
}

function buildGitHubHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').split('/')[0].trim();
}

export function isValidGitHubUsername(username: string): boolean {
  return /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(username);
}

export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function getRecentUsernames(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((u): u is string => typeof u === 'string' && isValidGitHubUsername(u)).slice(0, 6);
  } catch {
    return [];
  }
}

export function recordRecentUsername(username: string): string[] {
  const clean = username.trim();
  const prev = getRecentUsernames().filter((u) => u.toLowerCase() !== clean.toLowerCase());
  const next = [clean, ...prev].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function getCachedUsernames(): string[] {
  const logins: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as GitHubRawBundle;
          if (parsed && parsed.user && parsed.user.login) {
            logins.push(parsed.user.login);
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return logins;
}

function readCache(username: string, allowStale = false): GitHubRawBundle | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + username.toLowerCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GitHubRawBundle;
    if (!parsed || !parsed.user || !Array.isArray(parsed.repos)) return null;
    const age = Date.now() - parsed.fetchedAt;
    if (!allowStale && age > CACHE_TTL_MS) return null;
    return { ...parsed, fromCache: true };
  } catch {
    return null;
  }
}

function writeCache(bundle: GitHubRawBundle): void {
  const key = CACHE_PREFIX + bundle.username.toLowerCase();
  const payload = JSON.stringify({ ...bundle, fromCache: false });
  try {
    localStorage.setItem(key, payload);
  } catch {
    // Evict oldest cache entries if storage is tight
    try {
      const entries: Array<{ key: string; fetchedAt: number }> = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) {
          const raw = localStorage.getItem(k);
          const parsed = raw ? (JSON.parse(raw) as Partial<GitHubRawBundle>) : null;
          entries.push({ key: k, fetchedAt: parsed?.fetchedAt ?? 0 });
        }
      }
      entries.sort((a, b) => a.fetchedAt - b.fetchedAt);
      for (const old of entries.slice(0, Math.max(1, Math.ceil(entries.length / 2)))) {
        localStorage.removeItem(old.key);
      }
      localStorage.setItem(key, payload);
    } catch {
      // ignore if still unavailable
    }
  }
}

function parseRateLimit(headers: Headers): GitHubRateLimit {
  const limitRaw = headers.get('x-ratelimit-limit');
  const remainingRaw = headers.get('x-ratelimit-remaining');
  const resetRaw = headers.get('x-ratelimit-reset');
  return {
    limit: limitRaw ? parseInt(limitRaw, 10) : null,
    remaining: remainingRaw ? parseInt(remainingRaw, 10) : null,
    resetAt: resetRaw ? parseInt(resetRaw, 10) * 1000 : null,
  };
}

export interface TokenVerificationResult {
  valid: boolean;
  rateLimit: GitHubRateLimit;
  error?: string;
}

export async function verifyGitHubToken(
  rawToken: string,
  signal?: AbortSignal
): Promise<TokenVerificationResult> {
  const token = rawToken.trim();
  if (!token) {
    return {
      valid: false,
      rateLimit: { limit: null, remaining: null, resetAt: null },
      error: 'Enter a GitHub personal access token.',
    };
  }
  if (/\s/.test(token)) {
    return {
      valid: false,
      rateLimit: { limit: null, remaining: null, resetAt: null },
      error: 'Tokens cannot contain spaces or line breaks.',
    };
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/rate_limit`, {
      headers: buildGitHubHeaders(token),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return {
      valid: false,
      rateLimit: { limit: null, remaining: null, resetAt: null },
      error: 'Could not reach api.github.com to verify token.',
    };
  }

  const headerRate = parseRateLimit(res.headers);
  if (res.status === 401) {
    return {
      valid: false,
      rateLimit: headerRate,
      error: 'GitHub rejected this token (HTTP 401). Check that it is valid and not expired.',
    };
  }
  if (!res.ok) {
    return {
      valid: false,
      rateLimit: headerRate,
      error: `GitHub returned HTTP ${res.status} while checking the token.`,
    };
  }

  try {
    const json = (await res.json()) as {
      resources?: { core?: { limit?: number; remaining?: number; reset?: number } };
    };
    const core = json?.resources?.core;
    const rateLimit: GitHubRateLimit = {
      limit: typeof core?.limit === 'number' ? core.limit : headerRate.limit,
      remaining: typeof core?.remaining === 'number' ? core.remaining : headerRate.remaining,
      resetAt: typeof core?.reset === 'number' ? core.reset * 1000 : headerRate.resetAt,
    };
    return { valid: true, rateLimit };
  } catch {
    return { valid: true, rateLimit: headerRate };
  }
}

async function fetchJson<T>(
  url: string,
  token: string,
  signal?: AbortSignal
): Promise<{ data: T; rateLimit: GitHubRateLimit }> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: buildGitHubHeaders(token),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new GitHubApiError(
      'Unable to reach api.github.com. Check your internet connection and try again.',
      'NETWORK'
    );
  }

  const rateLimit = parseRateLimit(res.headers);

  if (res.status === 401) {
    throw new GitHubApiError(
      'GitHub rejected the personal access token (HTTP 401). Update or clear your token in the Control panel.',
      'UNAUTHORIZED',
      401,
      rateLimit.resetAt
    );
  }
  if (res.status === 404) {
    throw new GitHubApiError('GitHub user not found.', 'NOT_FOUND', 404, rateLimit.resetAt);
  }
  if (res.status === 403 && rateLimit.remaining === 0) {
    const resetStr = rateLimit.resetAt
      ? new Date(rateLimit.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'shortly';
    const limitLabel = rateLimit.limit
      ? `${rateLimit.limit.toLocaleString('en-GB')} requests/hour`
      : token
      ? 'authenticated quota'
      : '60 requests/hour';
    const hint = token
      ? ''
      : ' Add an optional personal access token in the Control panel for 5,000 requests/hour.';
    throw new GitHubApiError(
      `GitHub API rate limit reached (${limitLabel}). Resets around ${resetStr}.${hint}`,
      'RATE_LIMITED',
      403,
      rateLimit.resetAt
    );
  }
  if (!res.ok) {
    throw new GitHubApiError(`GitHub API returned HTTP ${res.status}.`, 'NETWORK', res.status, rateLimit.resetAt);
  }

  const data = (await res.json()) as T;
  return { data, rateLimit };
}

async function fetchSearchCount(query: string, token: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const res = await fetch(`${API_BASE}/search/issues?q=${encodeURIComponent(query)}&per_page=1`, {
      headers: buildGitHubHeaders(token),
      signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { total_count?: number; incomplete_results?: boolean };
    if (json.incomplete_results) return null;
    return typeof json.total_count === 'number' ? json.total_count : null;
  } catch {
    return null;
  }
}

export async function fetchGitHubProfileBundle(
  rawInput: string,
  options: { forceRefresh?: boolean; signal?: AbortSignal } = {}
): Promise<GitHubRawBundle> {
  const username = normalizeUsername(rawInput);
  if (!isValidGitHubUsername(username)) {
    throw new GitHubApiError(
      `"${rawInput.trim()}" is not a valid GitHub username. Usernames may contain letters, numbers, and single hyphens.`,
      'INVALID_USERNAME'
    );
  }

  const token = getGitHubToken();
  const isAuthenticated = token.length > 0;

  if (!options.forceRefresh) {
    const cached = readCache(username, false);
    if (cached) {
      // If user now has a PAT and the cached snapshot was truncated unauthenticated data, fetch deeper live
      const canExpandWithToken =
        isAuthenticated && !cached.authenticated && cached.user.public_repos > cached.repos.length;
      if (!canExpandWithToken) {
        recordRecentUsername(cached.user.login);
        return cached;
      }
    }
  }

  try {
    const encoded = encodeURIComponent(username);

    // Fetch user first to validate existence and avoid wasting rate budget on typos
    const userRes = await fetchJson<GitHubUser>(`${API_BASE}/users/${encoded}`, token, options.signal);
    const user = userRes.data;
    let latestRate = userRes.rateLimit;

    // Fetch page 1 of repos (+ up to 4 additional pages when authenticated on larger profiles)
    const repoPageCount = isAuthenticated
      ? Math.max(1, Math.min(MAX_AUTH_REPO_PAGES, Math.ceil((user.public_repos || 100) / 100)))
      : 1;

    const repoPageRequests = Array.from({ length: repoPageCount }, (_, idx) => {
      const page = idx + 1;
      const req = fetchJson<GitHubRepo[]>(
        `${API_BASE}/users/${encoded}/repos?per_page=100&page=${page}&sort=pushed&type=owner`,
        token,
        options.signal
      );
      return page === 1
        ? req
        : req.catch(() => ({ data: [] as GitHubRepo[], rateLimit: latestRate }));
    });

    // Fetch core collections + graceful Search API aggregates in parallel
    const [repoPages, eventsRes, orgsRes, prsTotal, prsMerged, issuesTotal] = await Promise.all([
      Promise.all(repoPageRequests),
      fetchJson<GitHubEvent[]>(
        `${API_BASE}/users/${encoded}/events/public?per_page=100`,
        token,
        options.signal
      ).catch(() => ({ data: null, rateLimit: latestRate })),
      fetchJson<GitHubOrg[]>(
        `${API_BASE}/users/${encoded}/orgs?per_page=30`,
        token,
        options.signal
      ).catch(() => ({ data: [] as GitHubOrg[], rateLimit: latestRate })),
      fetchSearchCount(`author:${user.login} type:pr`, token, options.signal),
      fetchSearchCount(`author:${user.login} type:pr is:merged`, token, options.signal),
      fetchSearchCount(`author:${user.login} type:issue`, token, options.signal),
    ]);

    const mergedRepos: GitHubRepo[] = [];
    const seenRepoIds = new Set<number>();
    for (const pageRes of repoPages) {
      if (
        pageRes.rateLimit.remaining !== null &&
        (latestRate.remaining === null || pageRes.rateLimit.remaining < latestRate.remaining)
      ) {
        latestRate = pageRes.rateLimit;
      }
      if (Array.isArray(pageRes.data)) {
        for (const repo of pageRes.data) {
          if (!seenRepoIds.has(repo.id)) {
            seenRepoIds.add(repo.id);
            mergedRepos.push(repo);
          }
        }
      }
    }

    if (
      eventsRes.rateLimit.remaining !== null &&
      (latestRate.remaining === null || eventsRes.rateLimit.remaining < latestRate.remaining)
    ) {
      latestRate = eventsRes.rateLimit;
    }

    const searchTotals: GitHubSearchTotals = {
      prsTotal,
      prsMerged,
      issuesTotal,
      searchAvailable: prsTotal !== null || issuesTotal !== null,
    };

    const bundle: GitHubRawBundle = {
      username: user.login,
      fetchedAt: Date.now(),
      fromCache: false,
      authenticated: isAuthenticated,
      rateLimit: latestRate,
      user,
      repos: mergedRepos,
      events: Array.isArray(eventsRes.data) ? eventsRes.data : [],
      eventsAvailable: Array.isArray(eventsRes.data),
      orgs: Array.isArray(orgsRes.data) ? orgsRes.data : [],
      searchTotals,
    };

    writeCache(bundle);
    recordRecentUsername(user.login);
    return bundle;
  } catch (err) {
    // If rate-limited or offline, seamlessly serve a stale cached snapshot if one exists
    if (err instanceof GitHubApiError && (err.code === 'RATE_LIMITED' || err.code === 'NETWORK')) {
      const stale = readCache(username, true);
      if (stale) {
        recordRecentUsername(stale.user.login);
        return stale;
      }
    }
    throw err;
  }
}

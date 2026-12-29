import { describe, expect, it } from 'vitest';
import { transformGitHubBundle } from './analytics';
import type { DashboardMetrics, GitHubEvent, GitHubRawBundle, GitHubRepo, GitHubSearchTotals } from './types';

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function repo(id: number, over: Partial<GitHubRepo> = {}): GitHubRepo {
  return {
    id,
    name: `repo${id}`,
    full_name: `dev/repo${id}`,
    html_url: `https://github.com/dev/repo${id}`,
    description: null,
    fork: false,
    archived: false,
    disabled: false,
    created_at: daysAgo(900),
    updated_at: daysAgo(10),
    pushed_at: daysAgo(10),
    homepage: null,
    size: 100,
    stargazers_count: 0,
    watchers_count: 0,
    language: 'TypeScript',
    has_issues: true,
    has_wiki: false,
    has_pages: false,
    forks_count: 0,
    open_issues_count: 0,
    license: null,
    topics: [],
    default_branch: 'main',
    ...over,
  };
}

function events(type: string, count: number, repoName = 'dev/repo1'): GitHubEvent[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${type}${i}`,
    type,
    repo: { id: 1, name: repoName },
    created_at: daysAgo(1),
    payload: {},
  }));
}

const NO_SEARCH: GitHubSearchTotals = { prsTotal: null, prsMerged: null, issuesTotal: null, searchAvailable: false };

function build(over: Partial<GitHubRawBundle> = {}): DashboardMetrics {
  return transformGitHubBundle({
    username: 'dev',
    fetchedAt: Date.now(),
    eventsAvailable: true,
    rateLimit: { limit: null, remaining: null, resetAt: null },
    user: {
      login: 'dev', id: 1, avatar_url: '', html_url: 'https://github.com/dev', name: null, company: null,
      blog: null, location: null, bio: null, twitter_username: null, public_repos: 1, public_gists: 0,
      followers: 0, following: 0, created_at: daysAgo(1500), updated_at: daysAgo(1),
    },
    repos: [repo(1)],
    events: [],
    orgs: [],
    searchTotals: NO_SEARCH,
    ...over,
  });
}

const search = (prsTotal: number | null, prsMerged: number | null, issuesTotal: number | null = 0) => ({
  searchTotals: { prsTotal, prsMerged, issuesTotal, searchAvailable: true },
});
const signal = (m: DashboardMetrics, id: number) => m.diverging.find((r) => r.id === id)!;

describe('pull request merge rate', () => {
  it('is calculated from matching lifetime totals', () => {
    const m = build(search(90, 30));
    expect(m.kpis.prMergeRate).toBe(33);
    expect(signal(m, 1).netPositive).toBe(33);
    expect(m.evidenceStrip[0].value).toBe('33 %');
  });

  it('is unavailable when search fails, even with recent PR events', () => {
    const m = build({ events: events('PullRequestEvent', 10) });
    expect(m.kpis).toMatchObject({ prsTotal: null, prsMerged: null, prMergeRate: null });
    expect(signal(m, 1).netPositive).toBeNull();
    expect(m.evidenceStrip[0].value).toBe('—');
  });

  it.each([
    ['authored count missing', null, 30],
    ['merged count missing', 30, null],
    ['merged exceeds authored', 2, 30],
  ])('is unavailable when %s', (_name, total, merged) => {
    const m = build({ ...search(total, merged), events: events('PullRequestEvent', 2) });
    expect(m.kpis.prMergeRate).toBeNull();
    expect(signal(m, 1).netPositive).toBeNull();
  });

  it('has no rate when the developer has authored no pull requests', () => {
    const m = build(search(0, 0));
    expect(m.kpis.prsTotal).toBe(0);
    expect(m.kpis.prMergeRate).toBeNull();
  });
});

describe('issue totals', () => {
  it('does not substitute open issues or recent events for a missing lifetime total', () => {
    const m = build({ repos: [repo(1, { open_issues_count: 50 })], events: events('IssuesEvent', 3) });
    expect(m.kpis.issuesTotal).toBeNull();
    expect(m.evidenceStrip[1].value).toBe('—');
  });
});

describe('recent activity', () => {
  it('reports zero when there are no recent events, ignoring lifetime totals', () => {
    const m = build(search(90, 30, 30));
    expect(m.velocityMix.counts).toEqual([0, 0, 0]);
    expect(m.velocityMix.values).toEqual([0, 0, 0]);
  });

  it('counts each push once, because the events API has no commit counts', () => {
    const m = build({ events: [...events('PushEvent', 3), ...events('PullRequestEvent', 1)] });
    expect(m.velocityMix.counts).toEqual([3, 1, 0]);
    expect(m.kpis.recentPushes).toBe(3);
  });

  it('distinguishes a failed events request from a quiet account', () => {
    expect(build({ eventsAvailable: false }).kpis.recentPushes).toBeNull();
    expect(build({ eventsAvailable: false }).velocityMix.available).toBe(false);
    expect(build().kpis.recentPushes).toBe(0);
    expect(build().velocityMix.available).toBe(true);
  });

  it('only draws sparklines for repositories with real events', () => {
    const m = build({
      repos: [repo(1), repo(2, { stargazers_count: 5000 })],
      events: events('PushEvent', 4),
    });
    expect(m.directory.repos[0].trend).toEqual([0, 0, 0, 0, 0, 4]);
    expect(m.directory.repos[1].trend).toBeNull();
  });
});

describe('engineering signals', () => {
  it('uses measured categories that sum to 100', () => {
    const m = build({
      ...search(10, 4),
      repos: [
        repo(1, { description: 'A described repository', license: { key: 'mit', name: 'MIT', spdx_id: 'MIT' } }),
        repo(2, { license: { key: 'other', name: 'Other', spdx_id: 'NOASSERTION' }, pushed_at: daysAgo(400) }),
        repo(3, { fork: true, pushed_at: daysAgo(1000) }),
        repo(4, { fork: true, archived: true }),
      ],
    });
    expect(signal(m, 1).vals).toEqual([60, 0, 0, 0, 40]);
    expect(signal(m, 2).vals).toEqual([50, 0, 0, 0, 50]);
    expect(signal(m, 3).vals).toEqual([50, 0, 25, 0, 25]);
    expect(signal(m, 4).vals).toEqual([75, 0, 0, 0, 25]);
    expect(signal(m, 5).vals).toEqual([50, 0, 0, 25, 25]);
  });

  it('does not describe a repository description as documentation', () => {
    expect(signal(build(), 4).text).not.toMatch(/document/i);
  });
});

describe('sparse accounts', () => {
  it('invents nothing for an account with no repositories', () => {
    const m = build({ repos: [], ...search(0, 0, 0) });
    expect(m.diverging.every((r) => r.netPositive === null)).toBe(true);
    expect(m.velocityMix.counts).toEqual([0, 0, 0]);
    expect(m.momentum.items).toEqual([]);
  });

  it('omits the momentum comparison when only one creation cohort exists', () => {
    expect(build().momentum.items).toEqual([]);
  });

  it('compares cohorts when both exist', () => {
    const m = build({ repos: [repo(1, { created_at: '2020-06-01T00:00:00Z' }), repo(2, { created_at: '2024-06-01T00:00:00Z' })] });
    expect(m.momentum.items.length).toBeGreaterThan(0);
  });
});

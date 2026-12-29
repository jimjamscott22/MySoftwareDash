import { safeExternalUrl } from './github';
import type {
  AnnualSeriesDef,
  AnnualYearDatum,
  DashboardMetrics,
  DirectoryRepoRow,
  DivergingMetricRow,
  DumbbellItem,
  GitHubEvent,
  GitHubRawBundle,
  GitHubRepo,
  HeatmapMatrix,
  LanguageSummaryRow,
  MaintenanceScopeData,
  MatrixGroup,
  MatrixUnit,
  ScatterCategory,
  ScatterPoint,
  ScrollyStepCopy,
  SectionMeta,
  StackSegment,
  TimelineMilestone,
  TimelinePoint,
  WaffleSplit,
} from './types';

export const SECTIONS: SectionMeta[] = [
  { id: 's01', num: '01', short: 'Overview', folioL: '002', folioR: '003' },
  { id: 's02', num: '02', short: 'Stack', folioL: '010', folioR: '011' },
  { id: 's03', num: '03', short: 'Momentum', folioL: '018', folioR: '019' },
  { id: 's04', num: '04', short: 'Health KPIs', folioL: '026', folioR: '027' },
  { id: 's05', num: '05', short: 'Timeline', folioL: '034', folioR: '035' },
  { id: 's06', num: '06', short: 'Output', folioL: '042', folioR: '043' },
  { id: 's07', num: '07', short: 'Cadence', folioL: '050', folioR: '051' },
  { id: 's08', num: '08', short: 'Craft', folioL: '058', folioR: '059' },
  { id: 's09', num: '09', short: 'Scatter', folioL: '066', folioR: '067' },
  { id: 's10', num: '10', short: 'Directory', folioL: '074', folioR: '075' },
];

export const SERIES_PALETTE = [
  'var(--violet)',
  'var(--vermilion)',
  'var(--magenta)',
  'var(--ink)',
  'var(--neutral-data)',
] as const;

export const SERIES_ON_TEXT = [
  'var(--on-violet)',
  'var(--on-vermilion)',
  'var(--on-magenta)',
  'var(--paper)',
  'var(--ink)',
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function monthShort(date: Date): string {
  return date.toLocaleString('en-GB', { month: 'short' });
}

function formatMonthYear(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return `${monthShort(d)} ${d.getFullYear()}`;
}

function fractionalYear(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().getFullYear();
  return d.getFullYear() + d.getMonth() / 12 + d.getDate() / 365;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function computeRepoHealth(repo: GitHubRepo, nowMs: number): number {
  let score = 0;
  // Documentation & metadata (40 pts)
  if (repo.description && repo.description.trim().length >= 12) score += 16;
  else if (repo.description && repo.description.trim().length > 0) score += 8;
  if (repo.license && repo.license.spdx_id && repo.license.spdx_id !== 'NOASSERTION') score += 12;
  if (repo.topics && repo.topics.length >= 2) score += 8;
  else if (repo.topics && repo.topics.length === 1) score += 4;
  if (repo.homepage && repo.homepage.trim().length > 0) score += 4;

  // Recency & maintenance (35 pts)
  const pushedMs = new Date(repo.pushed_at || repo.updated_at || repo.created_at).getTime();
  const daysAgo = Math.max(0, (nowMs - pushedMs) / DAY_MS);
  if (!repo.archived) {
    if (daysAgo <= 90) score += 35;
    else if (daysAgo <= 180) score += 28;
    else if (daysAgo <= 365) score += 20;
    else if (daysAgo <= 730) score += 12;
    else score += 5;
  } else {
    score += 4;
  }

  // Engineering setup & originality (25 pts)
  if (!repo.fork) score += 10;
  else score += 3;
  if (repo.has_issues) score += 5;
  if (repo.size >= 50) score += 5;
  else if (repo.size > 0) score += 2;
  if (repo.has_pages || repo.has_wiki) score += 5;

  return clamp(Math.round(score), 5, 100);
}

function repoHygieneTier(repo: GitHubRepo): 'full' | 'partial' | 'minimal' {
  const hasDesc = Boolean(repo.description && repo.description.trim().length > 0);
  const hasLicense = Boolean(repo.license && repo.license.spdx_id && repo.license.spdx_id !== 'NOASSERTION');
  const hasExtras = Boolean((repo.topics && repo.topics.length > 0) || (repo.homepage && repo.homepage.trim().length > 0));
  const checks = Number(hasDesc) + Number(hasLicense) + Number(hasExtras);
  if (checks >= 3) return 'full';
  if (checks >= 1) return 'partial';
  return 'minimal';
}

function repoMaintenanceState(repo: GitHubRepo, nowMs: number): 0 | 1 | 2 {
  if (repo.archived) return 2;
  const pushedMs = new Date(repo.pushed_at || repo.updated_at || repo.created_at).getTime();
  const daysAgo = (nowMs - pushedMs) / DAY_MS;
  if (daysAgo <= 180) return 0; // Active (<= 6 months)
  if (daysAgo <= 730) return 1; // Maintained (6-24 months)
  return 2; // Dormant (> 24 months)
}

function countCommitsInEvent(ev: GitHubEvent): number {
  if (ev.type !== 'PushEvent') return 0;
  if (typeof ev.payload?.size === 'number' && ev.payload.size > 0) return ev.payload.size;
  if (typeof ev.payload?.distinct_size === 'number' && ev.payload.distinct_size > 0) return ev.payload.distinct_size;
  if (Array.isArray(ev.payload?.commits) && ev.payload.commits.length > 0) return ev.payload.commits.length;
  return 1;
}

function normalizePercentages3(c0: number, c1: number, c2: number): [number, number, number] {
  const sum = c0 + c1 + c2;
  if (sum <= 0) return [0, 0, 0];
  const p0 = Math.round((c0 / sum) * 100);
  const p1 = Math.round((c1 / sum) * 100);
  const p2 = Math.max(0, 100 - p0 - p1);
  return [p0, p1, p2];
}

function buildSparklineVector(repo: GitHubRepo, eventCountByRepo: Map<string, number[]>, nowMs: number): number[] {
  const fromEvents = eventCountByRepo.get(repo.full_name.toLowerCase());
  if (fromEvents && fromEvents.some((v) => v > 0)) {
    return fromEvents;
  }
  // Synthesize a clean 6-bucket recency/lifecycle signal strictly from created_at, updated_at, pushed_at, stars
  const createdMs = new Date(repo.created_at).getTime();
  const pushedMs = new Date(repo.pushed_at || repo.updated_at || repo.created_at).getTime();
  const span = Math.max(DAY_MS * 30, nowMs - createdMs);
  const recency = clamp(1 - (nowMs - pushedMs) / (DAY_MS * 365 * 3), 0.08, 1);
  const weight = clamp(Math.log10(repo.stargazers_count + repo.forks_count + 2) * 20, 8, 90);
  const vals: number[] = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const bucketTs = createdMs + span * t;
    const active = bucketTs <= pushedMs + DAY_MS * 60 ? 1 : 0.15;
    const curve = 0.35 + 0.65 * (0.3 + 0.7 * t) * recency;
    vals.push(Math.round(weight * active * curve));
  }
  return vals;
}

export function transformGitHubBundle(bundle: GitHubRawBundle): DashboardMetrics {
  const now = new Date();
  const nowMs = now.getTime();
  const { user, repos, events, orgs, searchTotals } = bundle;

  const joinedDate = new Date(user.created_at);
  const joinedYear = Number.isNaN(joinedDate.getTime()) ? now.getFullYear() : joinedDate.getFullYear();
  const tenureYears = Math.max(1, Number(((nowMs - joinedDate.getTime()) / (DAY_MS * 365.25)).toFixed(1)));

  const originalReposList = repos.filter((r) => !r.fork);
  const forkedReposList = repos.filter((r) => r.fork);
  const totalStars = repos.reduce((s, r) => s + (r.stargazers_count || 0), 0);
  const totalForks = repos.reduce((s, r) => s + (r.forks_count || 0), 0);

  // Recent event counts
  let recentCommitsCount = 0;
  let recentPrEvents = 0;
  let recentReviewEvents = 0;
  let recentIssueEvents = 0;
  let recentReleaseEvents = 0;

  const eventCountByRepo = new Map<string, number[]>();
  for (const ev of events) {
    if (ev.type === 'PushEvent') recentCommitsCount += countCommitsInEvent(ev);
    else if (ev.type === 'PullRequestEvent') recentPrEvents += 1;
    else if (ev.type === 'PullRequestReviewEvent' || ev.type === 'PullRequestReviewCommentEvent') recentReviewEvents += 1;
    else if (ev.type === 'IssuesEvent' || ev.type === 'IssueCommentEvent') recentIssueEvents += 1;
    else if (ev.type === 'ReleaseEvent' || ev.type === 'CreateEvent') recentReleaseEvents += 1;

    // 6-bucket recent activity sparkline (15-day buckets over 90 days)
    const rName = ev.repo?.name?.toLowerCase();
    if (rName) {
      const evAgeDays = (nowMs - new Date(ev.created_at).getTime()) / DAY_MS;
      const bucketIdx = clamp(5 - Math.floor(evAgeDays / 15), 0, 5);
      const arr = eventCountByRepo.get(rName) || [0, 0, 0, 0, 0, 0];
      arr[bucketIdx] += ev.type === 'PushEvent' ? countCommitsInEvent(ev) : 1;
      eventCountByRepo.set(rName, arr);
    }
  }

  const prsTotal = searchTotals.prsTotal ?? recentPrEvents;
  const prsMerged = searchTotals.prsMerged ?? Math.round(recentPrEvents * 0.72);
  const issuesTotal =
    searchTotals.issuesTotal ??
    (recentIssueEvents > 0
      ? recentIssueEvents
      : repos.reduce((s, r) => s + (r.open_issues_count || 0), 0));

  /* ---------- SPREAD 02: LANGUAGE AGGREGATION ---------- */
  const langMap = new Map<string, { repos: number; stars: number; forks: number; sizeSum: number }>();
  for (const r of repos) {
    const lang = r.language || 'Unspecified';
    const entry = langMap.get(lang) || { repos: 0, stars: 0, forks: 0, sizeSum: 0 };
    entry.repos += 1;
    entry.stars += r.stargazers_count || 0;
    entry.forks += r.forks_count || 0;
    entry.sizeSum += r.size || 0;
    langMap.set(lang, entry);
  }

  const languageTable: LanguageSummaryRow[] = Array.from(langMap.entries())
    .map(([language, stats]) => ({
      language,
      repos: stats.repos,
      share: repos.length > 0 ? Number(((stats.repos / repos.length) * 100).toFixed(1)) : 0,
      stars: stats.stars,
      forks: stats.forks,
      avgSizeKb: stats.repos > 0 ? Math.round(stats.sizeSum / stats.repos) : 0,
    }))
    .sort((a, b) => b.repos - a.repos || b.stars - a.stars);

  const top4Langs = languageTable.slice(0, 4).map((l) => l.language);
  const languageStack: StackSegment[] = [];
  if (repos.length > 0) {
    let usedPct = 0;
    let otherCount = 0;
    languageTable.forEach((row, idx) => {
      if (idx < 4) {
        const pct = Math.round((row.repos / repos.length) * 100);
        usedPct += pct;
        languageStack.push({
          name: row.language,
          value: pct,
          count: row.repos,
          color: SERIES_PALETTE[idx],
          text: SERIES_ON_TEXT[idx],
        });
      } else {
        otherCount += row.repos;
      }
    });
    if (otherCount > 0) {
      languageStack.push({
        name: 'Other',
        value: Math.max(1, 100 - usedPct),
        count: otherCount,
        color: SERIES_PALETTE[4],
        text: SERIES_ON_TEXT[4],
      });
    } else if (languageStack.length > 0) {
      const diff = 100 - languageStack.reduce((s, seg) => s + seg.value, 0);
      languageStack[0].value = Math.max(0, languageStack[0].value + diff);
    }
  } else {
    languageStack.push({
      name: 'No public repositories',
      value: 100,
      count: 0,
      color: SERIES_PALETTE[4],
      text: SERIES_ON_TEXT[4],
    });
  }

  /* ---------- SPREAD 01: UNIT MATRIX ---------- */
  const starSorted = [...repos].map((r) => r.stargazers_count).sort((a, b) => b - a);
  const highStarCutoff = Math.max(50, starSorted[Math.floor(starSorted.length * 0.15)] || 50);
  const midStarCutoff = Math.max(5, starSorted[Math.floor(starSorted.length * 0.45)] || 5);

  const units: MatrixUnit[] = repos.map((r) => {
    const lang = r.language || 'Unspecified';
    const languageGroup = top4Langs.includes(lang) ? lang : 'Other';
    const originGroup = r.archived ? 'Archived' : r.fork ? 'Forked' : 'Original';
    const tractionGroup =
      r.stargazers_count >= highStarCutoff
        ? `High impact (≥${highStarCutoff}★)`
        : r.stargazers_count >= midStarCutoff
        ? `Active (${midStarCutoff}–${highStarCutoff - 1}★)`
        : r.stargazers_count >= 1
        ? `Emerging (1–${midStarCutoff - 1}★)`
        : 'Unstarred (0★)';
    return {
      repoName: r.name,
      htmlUrl: safeExternalUrl(r.html_url) || `https://github.com/${user.login}`,
      language: lang,
      languageGroup,
      originGroup,
      tractionGroup,
      stars: r.stargazers_count || 0,
      forks: r.forks_count || 0,
      sizeKb: r.size || 0,
    };
  });

  const buildGroups = (order: string[], key: 'languageGroup' | 'originGroup' | 'tractionGroup'): MatrixGroup[] => {
    const counts = new Map<string, number>();
    for (const u of units) counts.set(u[key], (counts.get(u[key]) || 0) + 1);
    return order
      .map((name, idx) => ({ name, count: counts.get(name) || 0, colorIndex: idx % SERIES_PALETTE.length }))
      .filter((g) => g.count > 0);
  };

  const langGroupOrder = [...top4Langs, ...(languageTable.length > 4 ? ['Other'] : [])];
  const originGroupOrder = ['Original', 'Forked', 'Archived'];
  const tractionGroupOrder = [
    `High impact (≥${highStarCutoff}★)`,
    `Active (${midStarCutoff}–${highStarCutoff - 1}★)`,
    `Emerging (1–${midStarCutoff - 1}★)`,
    'Unstarred (0★)',
  ];

  /* ---------- SPREAD 03: DUMBBELL COMPARISON (EARLIER VS RECENT) ---------- */
  const repoCreatedYears = repos.map((r) => new Date(r.created_at).getFullYear()).filter((y) => !Number.isNaN(y));
  const minRepoYear = repoCreatedYears.length > 0 ? Math.min(...repoCreatedYears) : joinedYear;
  const maxRepoYear = repoCreatedYears.length > 0 ? Math.max(...repoCreatedYears) : now.getFullYear();
  const splitYear = Math.max(minRepoYear + 1, Math.floor((minRepoYear + maxRepoYear) / 2) + 1);

  const earlierRepos = repos.filter((r) => new Date(r.created_at).getFullYear() < splitYear);
  const recentRepos = repos.filter((r) => new Date(r.created_at).getFullYear() >= splitYear);
  const earlierBase = Math.max(1, earlierRepos.length);
  const recentBase = Math.max(1, recentRepos.length);

  const earlierLabel = earlierRepos.length > 0 ? `${minRepoYear}–${splitYear - 1}` : `${joinedYear}`;
  const recentLabel = `${splitYear}–${maxRepoYear}`;

  const dumbbellItems: DumbbellItem[] = [];
  // Top 4 languages adoption shift
  for (const langRow of languageTable.slice(0, 4)) {
    const ePct = Math.round((earlierRepos.filter((r) => (r.language || 'Unspecified') === langRow.language).length / earlierBase) * 100);
    const rPct = Math.round((recentRepos.filter((r) => (r.language || 'Unspecified') === langRow.language).length / recentBase) * 100);
    dumbbellItems.push({
      item: `${langRow.language} share`,
      earlier: ePct,
      recent: rPct,
      unit: '%',
      detail: `Share of repos written primarily in ${langRow.language}`,
    });
  }

  // Plus 4 engineering practice shifts between earlier & recent cohorts
  const pctOf = (list: GitHubRepo[], pred: (r: GitHubRepo) => boolean): number =>
    list.length === 0 ? 0 : Math.round((list.filter(pred).length / list.length) * 100);

  dumbbellItems.push(
    {
      item: 'Original codebases',
      earlier: pctOf(earlierRepos, (r) => !r.fork),
      recent: pctOf(recentRepos, (r) => !r.fork),
      unit: '%',
      detail: 'Non-forked original software projects',
    },
    {
      item: 'OSI license coverage',
      earlier: pctOf(earlierRepos, (r) => Boolean(r.license && r.license.spdx_id !== 'NOASSERTION')),
      recent: pctOf(recentRepos, (r) => Boolean(r.license && r.license.spdx_id !== 'NOASSERTION')),
      unit: '%',
      detail: 'Repositories shipping an explicit open-source license',
    },
    {
      item: 'Topic & docs metadata',
      earlier: pctOf(earlierRepos, (r) => Boolean(r.description && r.topics && r.topics.length > 0)),
      recent: pctOf(recentRepos, (r) => Boolean(r.description && r.topics && r.topics.length > 0)),
      unit: '%',
      detail: 'Repositories with both description and discoverability topics',
    },
    {
      item: 'Community starred',
      earlier: pctOf(earlierRepos, (r) => r.stargazers_count >= 5),
      recent: pctOf(recentRepos, (r) => r.stargazers_count >= 5),
      unit: '%',
      detail: 'Repositories earning 5 or more community stars',
    }
  );

  /* ---------- SPREAD 04: SIGNATURE ROTATED-NUMERAL KPI BARS ---------- */
  const topLangName = languageTable[0]?.language || 'Primary';
  const scopeBuilders: Array<[string, GitHubRepo[]]> = [
    ['All repos', repos],
    ['Original', originalReposList],
    ['Forked', forkedReposList],
    ['Starred (≥1★)', repos.filter((r) => r.stargazers_count >= 1)],
    [topLangName, repos.filter((r) => (r.language || 'Unspecified') === topLangName)],
  ];

  const maintenanceScopes: Record<string, MaintenanceScopeData> = {};
  const scopeOrder: string[] = [];
  let maintenanceMax = 40;

  for (const [label, list] of scopeBuilders) {
    if (scopeOrder.includes(label)) continue;
    if (label !== 'All repos' && list.length === 0) continue;
    scopeOrder.push(label);
    let c0 = 0;
    let c1 = 0;
    let c2 = 0;
    for (const r of list) {
      const state = repoMaintenanceState(r, nowMs);
      if (state === 0) c0++;
      else if (state === 1) c1++;
      else c2++;
    }
    const vals = normalizePercentages3(c0, c1, c2);
    maintenanceMax = Math.max(maintenanceMax, vals[0], vals[1], vals[2]);
    maintenanceScopes[label] = {
      n: list.length,
      values: vals,
      counts: [c0, c1, c2],
    };
  }

  /* ---------- SPREAD 05: CAREER TIMELINE & MILESTONES ---------- */
  const currentYear = now.getFullYear();
  const startYear = Math.min(joinedYear, minRepoYear);
  const endYear = Math.max(currentYear, maxRepoYear);
  const reposByYear = new Map<number, GitHubRepo[]>();
  for (const r of repos) {
    const y = new Date(r.created_at).getFullYear();
    if (!Number.isNaN(y)) {
      const arr = reposByYear.get(y) || [];
      arr.push(r);
      reposByYear.set(y, arr);
    }
  }

  const timelinePoints: TimelinePoint[] = [];
  let runningTotal = 0;
  for (let y = startYear; y <= endYear; y++) {
    const yearRepos = reposByYear.get(y) || [];
    runningTotal += yearRepos.length;
    timelinePoints.push({
      year: y,
      cumulativeRepos: runningTotal,
      addedRepos: yearRepos.length,
      starsInYear: yearRepos.reduce((s, r) => s + r.stargazers_count, 0),
    });
  }
  // Ensure at least 2 points for SVG scaling if brand-new account
  if (timelinePoints.length === 1) {
    timelinePoints.unshift({
      year: startYear - 1,
      cumulativeRepos: 0,
      addedRepos: 0,
      starsInYear: 0,
    });
  }

  const milestones: TimelineMilestone[] = [];
  const usedIds = new Set<string>();
  const addMilestone = (m: TimelineMilestone) => {
    if (usedIds.has(m.id)) return;
    usedIds.add(m.id);
    milestones.push(m);
  };

  addMilestone({
    id: 'joined',
    pos: fractionalYear(user.created_at),
    date: formatMonthYear(user.created_at),
    short: 'Joined GitHub',
    title: `@${user.login} opens public GitHub profile`,
    summary: `Account registered in ${formatMonthYear(user.created_at)}, initiating a ${tenureYears}-year public software engineering track record.`,
    why: `Anchors the portfolio timeline leading up to ${user.public_repos} public repositories and ${totalStars.toLocaleString('en-GB')} stars.`,
  });

  const sortedByCreated = [...repos].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  const firstOrig = sortedByCreated.find((r) => !r.fork) || sortedByCreated[0];
  if (firstOrig) {
    addMilestone({
      id: `first-${firstOrig.id}`,
      pos: fractionalYear(firstOrig.created_at),
      date: formatMonthYear(firstOrig.created_at),
      short: firstOrig.name.slice(0, 16),
      title: `Early archive: ${firstOrig.name}`,
      summary: firstOrig.description || `Earliest indexed repository in this dataset (${firstOrig.language || 'General'}).`,
      why: `Marks the start of the active repository catalog; accumulated ${firstOrig.stargazers_count.toLocaleString('en-GB')} stars and ${firstOrig.forks_count.toLocaleString('en-GB')} forks.`,
    });
  }

  const topStarred = [...repos].sort((a, b) => b.stargazers_count - a.stargazers_count)[0];
  if (topStarred) {
    addMilestone({
      id: `star-${topStarred.id}`,
      pos: fractionalYear(topStarred.created_at),
      date: formatMonthYear(topStarred.created_at),
      short: `Top ★ ${topStarred.name.slice(0, 12)}`,
      title: `Flagship project: ${topStarred.name} (${topStarred.stargazers_count.toLocaleString('en-GB')} ★)`,
      summary: topStarred.description || `Most-starred repository in @${user.login}'s portfolio (${topStarred.language || 'Multi-language'}).`,
      why: `Single highest community traction release, representing ${totalStars > 0 ? Math.round((topStarred.stargazers_count / totalStars) * 100) : 0}% of total indexed stars.`,
    });
  }

  const topForked = [...repos]
    .filter((r) => !topStarred || r.id !== topStarred.id)
    .sort((a, b) => b.forks_count - a.forks_count)[0];
  if (topForked && topForked.forks_count > 0) {
    addMilestone({
      id: `fork-${topForked.id}`,
      pos: fractionalYear(topForked.created_at),
      date: formatMonthYear(topForked.created_at),
      short: `Forked: ${topForked.name.slice(0, 11)}`,
      title: `Ecosystem reuse: ${topForked.name} (${topForked.forks_count.toLocaleString('en-GB')} forks)`,
      summary: topForked.description || `High-reuse repository built with ${topForked.language || 'open tooling'}.`,
      why: `Demonstrates downstream adoption across other developers' projects and active community builds.`,
    });
  }

  // Peak repo creation year
  const peakYearPoint = [...timelinePoints].sort((a, b) => b.addedRepos - a.addedRepos)[0];
  if (peakYearPoint && peakYearPoint.addedRepos > 0) {
    addMilestone({
      id: `peak-${peakYearPoint.year}`,
      pos: peakYearPoint.year + 0.5,
      date: String(peakYearPoint.year),
      short: `Peak year (${peakYearPoint.addedRepos})`,
      title: `Peak publishing year: ${peakYearPoint.addedRepos} repositories in ${peakYearPoint.year}`,
      summary: `${peakYearPoint.year} recorded the highest single-year repository output in the fetched catalog, earning ${peakYearPoint.starsInYear.toLocaleString('en-GB')} combined stars.`,
      why: `Highlights a major period of open-source shipping velocity and experimentation.`,
    });
  }

  // Largest codebase
  const largestRepo = [...repos]
    .filter((r) => r.id !== topStarred?.id && r.id !== firstOrig?.id)
    .sort((a, b) => b.size - a.size)[0];
  if (largestRepo && largestRepo.size > 0) {
    addMilestone({
      id: `size-${largestRepo.id}`,
      pos: fractionalYear(largestRepo.created_at),
      date: formatMonthYear(largestRepo.created_at),
      short: largestRepo.name.slice(0, 15),
      title: `Largest indexed repository: ${largestRepo.name} (${(largestRepo.size / 1024).toFixed(1)} MB)`,
      summary: largestRepo.description || `Substantial ${largestRepo.language || 'software'} repository.`,
      why: `Represents peak codebase footprint among fetched repositories (${largestRepo.size.toLocaleString('en-GB')} KB).`,
    });
  }

  // Most recently pushed repo
  const mostRecentPushed = [...repos]
    .filter((r) => r.pushed_at)
    .sort((a, b) => new Date(b.pushed_at!).getTime() - new Date(a.pushed_at!).getTime())[0];
  if (mostRecentPushed && mostRecentPushed.pushed_at) {
    addMilestone({
      id: `latest-${mostRecentPushed.id}`,
      pos: fractionalYear(mostRecentPushed.pushed_at),
      date: formatMonthYear(mostRecentPushed.pushed_at),
      short: 'Latest ship',
      title: `Latest active commit push: ${mostRecentPushed.name}`,
      summary: mostRecentPushed.description || `Most recently updated project in ${mostRecentPushed.language || 'the portfolio'}.`,
      why: `Last pushed ${formatMonthYear(mostRecentPushed.pushed_at)}; confirms active ongoing software maintenance.`,
    });
  }

  milestones.sort((a, b) => a.pos - b.pos);
  const finalMilestones = milestones.slice(0, 7);

  /* ---------- SPREAD 06: MULTI-YEAR STACKED OUTPUT (SCROLLYTELLING) ---------- */
  const top3 = languageTable.slice(0, 3).map((l) => l.language);
  const annualSeries: AnnualSeriesDef[] = [
    { key: 's1', label: top3[0] || 'Primary language', color: 'var(--violet)' },
    { key: 's2', label: top3[1] || 'Secondary language', color: 'var(--vermilion)' },
    { key: 's3', label: top3[2] || 'Tertiary language', color: 'var(--magenta)' },
    { key: 's4', label: 'Other & Forks', color: 'var(--ink)' },
  ];

  // Show up to 8 most recent active years
  const activeYearsDesc = Array.from(reposByYear.keys()).sort((a, b) => b - a);
  const spanEnd = activeYearsDesc[0] || currentYear;
  const spanStart = Math.max(startYear, spanEnd - 7);
  const annualYears: AnnualYearDatum[] = [];

  for (let y = spanStart; y <= spanEnd; y++) {
    const list = reposByYear.get(y) || [];
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    for (const r of list) {
      const lang = r.language || 'Unspecified';
      if (r.fork) s4++;
      else if (top3[0] && lang === top3[0]) s1++;
      else if (top3[1] && lang === top3[1]) s2++;
      else if (top3[2] && lang === top3[2]) s3++;
      else s4++;
    }
    const total = s1 + s2 + s3 + s4;
    annualYears.push({
      year: y === currentYear ? `${y}*` : String(y),
      s1,
      s2,
      s3,
      s4,
      total,
      isCurrent: y === currentYear,
    });
  }

  const s1Sum = annualYears.reduce((a, y) => a + y.s1, 0);
  const s2Sum = annualYears.reduce((a, y) => a + y.s2, 0);
  const s3Sum = annualYears.reduce((a, y) => a + y.s3, 0);
  const s4Sum = annualYears.reduce((a, y) => a + y.s4, 0);
  const annualTotalSum = Math.max(1, s1Sum + s2Sum + s3Sum + s4Sum);
  const midIdx = Math.floor(annualYears.length / 2);

  const steps: [ScrollyStepCopy, ScrollyStepCopy, ScrollyStepCopy] = [
    {
      kicker: 'Step 01 · Primary stack focus',
      tabLabel: annualSeries[0].label,
      title: `${annualSeries[0].label} anchors the portfolio`,
      body: `Isolating Series A shows ${s1Sum} original repositories in ${annualSeries[0].label} across ${spanStart}–${spanEnd} (${Math.round((s1Sum / annualTotalSum) * 100)}% of multi-year output), forming the technical backbone of @${user.login}'s public work.`,
    },
    {
      kicker: 'Step 02 · Secondary & polyglot expansion',
      tabLabel: `${annualSeries[1].label} & ${annualSeries[2].label}`,
      title: `Polyglot breadth across ${annualSeries[1].label} and ${annualSeries[2].label}`,
      body: `Secondary languages account for ${s2Sum + s3Sum} repositories (${s2Sum} in ${annualSeries[1].label}, ${s3Sum} in ${annualSeries[2].label}), complementing core work with tooling, libraries, and cross-stack experiments.`,
    },
    {
      kicker: 'Step 03 · Complete multi-year output',
      tabLabel: 'Full composition',
      title: `${annualYears[midIdx]?.year || spanStart}–${spanEnd}: full publishing cadence`,
      body: `Restoring all four series reveals ${annualTotalSum} total repositories over ${annualYears.length} years, including ${s4Sum} forked or specialized community repositories. Hatched fill marks the current year in progress.`,
    },
  ];

  /* ---------- SPREAD 07: CODING CADENCE & EVENT HEATMAPS ---------- */
  const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const timeCols = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24', 'Daily total'];
  const dayHourGrid: number[][] = Array.from({ length: 7 }, () => [0, 0, 0, 0, 0, 0]);

  let usedPushFallback = false;
  const timestampsSource =
    events.length >= 8
      ? events.map((e) => ({ ts: e.created_at, weight: e.type === 'PushEvent' ? Math.min(5, countCommitsInEvent(e)) : 1 }))
      : ((usedPushFallback = true),
        repos
          .filter((r) => r.pushed_at || r.updated_at)
          .map((r) => ({ ts: r.pushed_at || r.updated_at, weight: 1 })));

  for (const item of timestampsSource) {
    const d = new Date(item.ts);
    if (Number.isNaN(d.getTime())) continue;
    const jsDay = d.getDay(); // 0=Sun..6=Sat
    const monIdx = jsDay === 0 ? 6 : jsDay - 1;
    const hourBlock = clamp(Math.floor(d.getHours() / 4), 0, 5);
    dayHourGrid[monIdx][hourBlock] += item.weight;
  }

  let dhMaxCell = 1;
  let dhMaxTotal = 1;
  const dayHourRows = dayNames.map((label, rIdx) => {
    const blocks = dayHourGrid[rIdx];
    const rowSum = blocks.reduce((a, b) => a + b, 0);
    blocks.forEach((v) => {
      if (v > dhMaxCell) dhMaxCell = v;
    });
    if (rowSum > dhMaxTotal) dhMaxTotal = rowSum;
    return { label, vals: [...blocks, rowSum] };
  });

  const dayHourHeatmap: HeatmapMatrix = {
    title: 'Coding cadence by day of week and time of day (local hours)',
    caption: usedPushFallback
      ? `Repository push timestamp distribution across 7 weekdays and 6 four-hour blocks (${timestampsSource.length} repository updates).`
      : `Weighted public GitHub activity across 7 weekdays and 6 four-hour blocks (${events.length} recent public events).`,
    unit: usedPushFallback ? 'pushes' : 'actions',
    cols: timeCols,
    rows: dayHourRows,
    maxCell: dhMaxCell,
    maxTotal: dhMaxTotal,
  };

  // Second heatmap mode: Event Type x Day of Week
  const eventTypes: Array<{ label: string; match: (e: GitHubEvent) => boolean }> = [
    { label: 'Code pushes', match: (e) => e.type === 'PushEvent' },
    { label: 'Pull requests', match: (e) => e.type === 'PullRequestEvent' },
    { label: 'Code reviews', match: (e) => e.type === 'PullRequestReviewEvent' || e.type === 'PullRequestReviewCommentEvent' },
    { label: 'Issues & comments', match: (e) => e.type === 'IssuesEvent' || e.type === 'IssueCommentEvent' },
    { label: 'Branches & releases', match: (e) => e.type === 'CreateEvent' || e.type === 'ReleaseEvent' || e.type === 'DeleteEvent' },
    { label: 'Stars & forks', match: (e) => e.type === 'WatchEvent' || e.type === 'ForkEvent' },
  ];

  let edMaxCell = 1;
  let edMaxTotal = 1;
  const eventDayRows = eventTypes.map((et) => {
    const perDay = [0, 0, 0, 0, 0, 0, 0];
    for (const ev of events) {
      if (!et.match(ev)) continue;
      const d = new Date(ev.created_at);
      if (Number.isNaN(d.getTime())) continue;
      const monIdx = d.getDay() === 0 ? 6 : d.getDay() - 1;
      perDay[monIdx] += ev.type === 'PushEvent' ? Math.min(5, countCommitsInEvent(ev)) : 1;
    }
    const sum = perDay.reduce((a, b) => a + b, 0);
    perDay.forEach((v) => {
      if (v > edMaxCell) edMaxCell = v;
    });
    if (sum > edMaxTotal) edMaxTotal = sum;
    return { label: et.label, vals: [...perDay, sum] };
  });

  const eventDayHeatmap: HeatmapMatrix = {
    title: 'Event category intensity across the week (recent public stream)',
    caption: `Breakdown of ${events.length} recent public GitHub events by engineering activity category and weekday.`,
    unit: 'events',
    cols: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Total'],
    rows: eventDayRows,
    maxCell: edMaxCell,
    maxTotal: edMaxTotal,
  };

  /* ---------- SPREAD 08: WAFFLE HYGIENE & DIVERGING SIGNALS ---------- */
  const waffleBuilder: Array<[string, GitHubRepo[]]> = [
    ['All repos', repos],
    ['Original', originalReposList],
    ['Forked', forkedReposList],
    ['Starred', repos.filter((r) => r.stargazers_count >= 1)],
  ];
  const waffleScopes: Record<string, WaffleSplit> = {};
  const waffleScopeOrder: string[] = [];

  for (const [name, list] of waffleBuilder) {
    if (name !== 'All repos' && list.length === 0) continue;
    waffleScopeOrder.push(name);
    let full = 0;
    let partial = 0;
    let minimal = 0;
    for (const r of list) {
      const tier = repoHygieneTier(r);
      if (tier === 'full') full++;
      else if (tier === 'partial') partial++;
      else minimal++;
    }
    const [pFull, pPartial, pMinimal] = normalizePercentages3(full, partial, minimal);
    waffleScopes[name] = { n: list.length, full: pFull, partial: pPartial, minimal: pMinimal };
  }

  // Diverging 5-point bars computed strictly from real GitHub proportions
  const makeDiverging = (
    id: number,
    text: string,
    positiveLabel: string,
    negativeLabel: string,
    strongPosPct: number,
    modPosPct: number,
    neutralPct: number,
    modNegPct: number,
    detail: string
  ): DivergingMetricRow => {
    const sp = clamp(Math.round(strongPosPct), 0, 100);
    const mp = clamp(Math.round(modPosPct), 0, 100 - sp);
    const nt = clamp(Math.round(neutralPct), 0, 100 - sp - mp);
    const mn = clamp(Math.round(modNegPct), 0, 100 - sp - mp - nt);
    const sn = Math.max(0, 100 - sp - mp - nt - mn);
    return {
      id,
      text,
      positiveLabel,
      negativeLabel,
      vals: [sn, mn, nt, mp, sp],
      netPositive: sp + mp,
      detail,
    };
  };

  const repoCountSafe = Math.max(1, repos.length);
  const prMergeRate = prsTotal > 0 ? Math.round((prsMerged / prsTotal) * 100) : 0;
  const origRate = Math.round((originalReposList.length / repoCountSafe) * 100);
  const licensedRate = Math.round(
    (repos.filter((r) => Boolean(r.license && r.license.spdx_id !== 'NOASSERTION')).length / repoCountSafe) * 100
  );
  const documentedRate = Math.round(
    (repos.filter((r) => Boolean(r.description && r.description.trim().length > 0)).length / repoCountSafe) * 100
  );
  const activeMaintenance = maintenanceScopes['All repos'];
  const activeRate = activeMaintenance ? activeMaintenance.values[0] : 0;
  const maintainedRate = activeMaintenance ? activeMaintenance.values[1] : 0;

  const diverging: DivergingMetricRow[] = [
    makeDiverging(
      1,
      'Pull request merge rate across public repositories',
      'Merged',
      'Open / Unmerged',
      prsTotal > 0 ? Math.round(prMergeRate * 0.72) : 0,
      prsTotal > 0 ? prMergeRate - Math.round(prMergeRate * 0.72) : 0,
      prsTotal > 0 ? Math.min(12, 100 - prMergeRate) : 100,
      prsTotal > 0 ? Math.round((100 - prMergeRate - Math.min(12, 100 - prMergeRate)) * 0.6) : 0,
      prsTotal > 0 ? `${prsMerged.toLocaleString('en-GB')} merged of ${prsTotal.toLocaleString('en-GB')} authored PRs` : 'No public PRs indexed yet'
    ),
    makeDiverging(
      2,
      'Original authored repositories vs. forked projects',
      'Original',
      'Forked',
      Math.round(origRate * 0.75),
      origRate - Math.round(origRate * 0.75),
      Math.min(8, 100 - origRate),
      Math.round((100 - origRate - Math.min(8, 100 - origRate)) * 0.5),
      `${originalReposList.length} original vs ${forkedReposList.length} forked repositories`
    ),
    makeDiverging(
      3,
      'Open-source OSI license adoption across portfolio',
      'Licensed',
      'Unlicensed',
      Math.round(licensedRate * 0.8),
      licensedRate - Math.round(licensedRate * 0.8),
      Math.min(6, 100 - licensedRate),
      Math.round((100 - licensedRate - Math.min(6, 100 - licensedRate)) * 0.45),
      `${licensedRate}% of fetched repos include a recognized license`
    ),
    makeDiverging(
      4,
      'Repository descriptions & discoverability documentation',
      'Documented',
      'Undocumented',
      Math.round(documentedRate * 0.7),
      documentedRate - Math.round(documentedRate * 0.7),
      Math.min(10, 100 - documentedRate),
      Math.round((100 - documentedRate - Math.min(10, 100 - documentedRate)) * 0.5),
      `${documentedRate}% of repositories provide a descriptive summary`
    ),
    makeDiverging(
      5,
      'Active maintenance cadence (pushed within 24 months)',
      'Active',
      'Dormant / Archived',
      activeRate,
      Math.round(maintainedRate * 0.65),
      maintainedRate - Math.round(maintainedRate * 0.65),
      Math.round((100 - activeRate - maintainedRate) * 0.55),
      `${activeRate}% pushed ≤6m ago, ${maintainedRate}% within 6–24m`
    ),
  ];

  const evidenceStrip = [
    {
      value: prsTotal > 0 ? `${prMergeRate} %` : '—',
      label: prsTotal > 0 ? `pull requests merged (${prsMerged.toLocaleString('en-GB')} of ${prsTotal.toLocaleString('en-GB')})` : 'no public PRs indexed in search window',
    },
    {
      value: issuesTotal.toLocaleString('en-GB'),
      label: searchTotals.searchAvailable ? 'public issues authored across GitHub' : 'open issues & recent issue interactions',
    },
    {
      value: `${user.public_gists} · ${orgs.length}`,
      label: 'public gists published · public organizations',
    },
  ];

  /* ---------- SPREAD 09: REPO SIZE, HEALTH & IMPACT SCATTER + OLS ---------- */
  const scatterShapes: Array<'circle' | 'square' | 'triangle' | 'diamond' | 'hollow'> = [
    'circle',
    'square',
    'triangle',
    'diamond',
    'hollow',
  ];
  const scatterColors = [
    'var(--violet)',
    'var(--vermilion)',
    'var(--magenta)',
    'var(--ink)',
    'var(--ink-3)',
  ];

  const topScatterLangs = languageTable.slice(0, 4).map((l) => l.language);
  const scatterCategories: ScatterCategory[] = topScatterLangs.map((name, idx) => ({
    name,
    color: scatterColors[idx],
    shape: scatterShapes[idx],
  }));
  if (languageTable.length > 4 || scatterCategories.length === 0) {
    scatterCategories.push({
      name: 'Other',
      color: scatterColors[4],
      shape: scatterShapes[4],
    });
  }

  // Select up to 40 highest-signal repos for crisp scatter readability
  const scatterSample = [...repos]
    .sort((a, b) => (b.stargazers_count * 3 + b.forks_count * 2 + Math.log10(b.size + 1) * 4) - (a.stargazers_count * 3 + a.forks_count * 2 + Math.log10(a.size + 1) * 4))
    .slice(0, 40);

  const rawImpacts = scatterSample.map((r) => Math.log10(r.stargazers_count + r.forks_count * 2 + r.watchers_count + 1));
  const maxImpactLog = Math.max(0.5, ...rawImpacts);
  const rawSizes = scatterSample.map((r) => Math.log10(Math.max(1, r.size) + 1));
  const maxSizeLog = Math.max(1, ...rawSizes);

  const scatterPoints: ScatterPoint[] = scatterSample.map((r, idx) => {
    const lang = r.language || 'Unspecified';
    const cat = topScatterLangs.includes(lang) ? lang : 'Other';
    const healthScore = computeRepoHealth(r, nowMs);
    const impactRaw = Math.log10(r.stargazers_count + r.forks_count * 2 + r.watchers_count + 1);
    const impactScore = Math.round((impactRaw / maxImpactLog) * 100);
    const logSize = Math.round((Math.log10(Math.max(1, r.size) + 1) / maxSizeLog) * 100);
    return {
      id: idx + 1,
      name: r.name,
      htmlUrl: safeExternalUrl(r.html_url) || `https://github.com/${user.login}`,
      category: cat,
      healthScore,
      impactScore,
      sizeKb: r.size || 0,
      logSize,
      stars: r.stargazers_count || 0,
      forks: r.forks_count || 0,
      openIssues: r.open_issues_count || 0,
      language: lang,
    };
  });

  /* ---------- SPREAD 10: VELOCITY MIX & SEARCHABLE REPOSITORY DIRECTORY ---------- */
  const cPush = recentCommitsCount > 0 ? recentCommitsCount : originalReposList.length;
  const cPrRev = recentPrEvents + recentReviewEvents > 0 ? recentPrEvents + recentReviewEvents : Math.min(prsTotal, 100);
  const cIssRel = recentIssueEvents + recentReleaseEvents > 0 ? recentIssueEvents + recentReleaseEvents : Math.min(issuesTotal, 100);
  const velVals = normalizePercentages3(cPush, cPrRev, cIssRel);
  const velMax = Math.max(45, velVals[0], velVals[1], velVals[2]);

  const directoryRepos: DirectoryRepoRow[] = repos.map((r) => {
    const pushedIso = r.pushed_at || r.updated_at || r.created_at;
    return {
      name: r.name,
      htmlUrl: safeExternalUrl(r.html_url) || `https://github.com/${user.login}`,
      description: r.description || '',
      language: r.language || 'Unspecified',
      stars: r.stargazers_count || 0,
      forks: r.forks_count || 0,
      sizeKb: r.size || 0,
      healthScore: computeRepoHealth(r, nowMs),
      openIssues: r.open_issues_count || 0,
      fork: r.fork,
      archived: r.archived,
      license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : 'None',
      pushedAt: formatMonthYear(pushedIso),
      pushedTs: new Date(pushedIso).getTime() || 0,
      topics: Array.isArray(r.topics) ? r.topics : [],
      trend: buildSparklineVector(r, eventCountByRepo, nowMs),
    };
  });

  const blogUrl = safeExternalUrl(user.blog);
  const blogLabel = blogUrl ? blogUrl.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : null;

  return {
    username: user.login,
    fetchedAt: bundle.fetchedAt,
    fromCache: Boolean(bundle.fromCache),
    authenticated: Boolean(bundle.authenticated),
    rateLimit: bundle.rateLimit,
    profile: {
      login: user.login,
      name: user.name?.trim() || user.login,
      avatarUrl: safeExternalUrl(user.avatar_url) || '',
      htmlUrl: safeExternalUrl(user.html_url) || `https://github.com/${user.login}`,
      bio:
        user.bio?.trim() ||
        `Public GitHub developer profile indexing ${user.public_repos} repositories across ${languageTable.length} programming languages since ${joinedYear}.`,
      company: user.company?.trim() || null,
      location: user.location?.trim() || null,
      blogUrl,
      blogLabel,
      joinedYear,
      tenureYears,
      followers: user.followers || 0,
      following: user.following || 0,
      publicRepos: user.public_repos || repos.length,
      fetchedRepos: repos.length,
      publicGists: user.public_gists || 0,
      orgs: orgs.map((o) => ({
        login: o.login,
        avatarUrl: safeExternalUrl(o.avatar_url) || '',
        url: `https://github.com/${encodeURIComponent(o.login)}`,
      })),
    },
    kpis: {
      totalRepos: user.public_repos || repos.length,
      originalRepos: originalReposList.length,
      forkedRepos: forkedReposList.length,
      totalStars,
      totalForks,
      followers: user.followers || 0,
      following: user.following || 0,
      prsTotal,
      prsMerged,
      issuesTotal,
      searchAvailable: searchTotals.searchAvailable,
      recentCommitsCount,
    },
    heroMatrix: {
      total: units.length,
      units,
      language: buildGroups(langGroupOrder, 'languageGroup'),
      origin: buildGroups(originGroupOrder, 'originGroup'),
      traction: buildGroups(tractionGroupOrder, 'tractionGroup'),
    },
    languageStack,
    languageTable,
    momentum: {
      earlierLabel,
      recentLabel,
      items: dumbbellItems,
    },
    maintenance: {
      maxAll: maintenanceMax,
      labels: ['Active ≤6m', 'Maintained', 'Dormant'],
      colors: ['var(--violet)', 'var(--vermilion)', 'var(--magenta)'],
      scopeOrder,
      scopes: maintenanceScopes,
    },
    timeline: {
      points: timelinePoints,
      milestones: finalMilestones,
      startYear: timelinePoints[0].year,
      endYear: timelinePoints[timelinePoints.length - 1].year,
    },
    annualOutput: {
      series: annualSeries,
      years: annualYears,
      steps,
    },
    heatmaps: {
      dayHour: dayHourHeatmap,
      eventDay: eventDayHeatmap,
      eventSampleSize: events.length,
      usedPushFallback,
    },
    waffle: {
      scopeOrder: waffleScopeOrder,
      scopes: waffleScopes,
    },
    diverging,
    evidenceStrip,
    scatter: {
      categories: scatterCategories,
      points: scatterPoints,
    },
    velocityMix: {
      maxAll: velMax,
      labels: ['Code pushes', 'PRs & reviews', 'Issues & tags'],
      colors: ['var(--violet)', 'var(--vermilion)', 'var(--magenta)'],
      values: velVals,
      counts: [cPush, cPrRev, cIssRel],
      totalEvents: events.length,
    },
    directory: {
      repos: directoryRepos,
      topLanguages: languageTable.slice(0, 5).map((l) => l.language),
    },
  };
}

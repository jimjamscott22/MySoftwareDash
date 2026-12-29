export interface GitHubUser {
  login: string;
  id: number;
  avatar_url: string;
  html_url: string;
  name: string | null;
  company: string | null;
  blog: string | null;
  location: string | null;
  bio: string | null;
  twitter_username: string | null;
  public_repos: number;
  public_gists: number;
  followers: number;
  following: number;
  created_at: string;
  updated_at: string;
}

export interface GitHubLicense {
  key: string;
  name: string;
  spdx_id: string | null;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  fork: boolean;
  archived: boolean;
  disabled: boolean;
  created_at: string;
  updated_at: string;
  pushed_at: string | null;
  homepage: string | null;
  size: number;
  stargazers_count: number;
  watchers_count: number;
  language: string | null;
  has_issues: boolean;
  has_wiki: boolean;
  has_pages: boolean;
  forks_count: number;
  open_issues_count: number;
  license: GitHubLicense | null;
  topics?: string[];
  default_branch: string;
}

export interface GitHubEvent {
  id: string;
  type: string;
  repo: {
    id: number;
    name: string;
  };
  created_at: string;
  payload?: {
    size?: number;
    distinct_size?: number;
    commits?: Array<{ sha?: string; message?: string }>;
    action?: string;
    pull_request?: { merged?: boolean };
  };
}

export interface GitHubOrg {
  login: string;
  id: number;
  avatar_url: string;
  description: string | null;
}

export interface GitHubSearchTotals {
  prsTotal: number | null;
  prsMerged: number | null;
  issuesTotal: number | null;
  searchAvailable: boolean;
}

export interface GitHubRateLimit {
  limit: number | null;
  remaining: number | null;
  resetAt: number | null; // epoch ms
}

export interface GitHubRawBundle {
  username: string;
  fetchedAt: number;
  fromCache?: boolean;
  authenticated?: boolean;
  rateLimit: GitHubRateLimit;
  user: GitHubUser;
  repos: GitHubRepo[];
  events: GitHubEvent[];
  /** False when the events request failed, so an empty list does not mean a quiet account. */
  eventsAvailable?: boolean;
  orgs: GitHubOrg[];
  searchTotals: GitHubSearchTotals;
}

/* Derived Analytics Model for all 10 Folio Editorial Spreads */

export interface SectionMeta {
  id: string;
  num: string;
  short: string;
  folioL: string;
  folioR: string;
}

export interface MatrixGroup {
  name: string;
  count: number;
  colorIndex: number;
}

export interface MatrixUnit {
  repoName: string;
  htmlUrl: string;
  language: string;
  languageGroup: string;
  originGroup: string;
  tractionGroup: string;
  stars: number;
  forks: number;
  sizeKb: number;
}

export interface StackSegment {
  name: string;
  value: number; // percentage 0-100
  count: number;
  color: string;
  text: string;
}

export interface LanguageSummaryRow {
  language: string;
  repos: number;
  share: number;
  stars: number;
  forks: number;
  avgSizeKb: number;
}

export interface DumbbellItem {
  item: string;
  earlier: number;
  recent: number;
  unit: string;
  detail: string;
}

export interface MaintenanceScopeData {
  n: number;
  values: [number, number, number]; // [active%, maintained%, dormant%]
  counts: [number, number, number];
}

export interface TimelinePoint {
  year: number;
  cumulativeRepos: number;
  addedRepos: number;
  starsInYear: number;
}

export interface TimelineMilestone {
  id: string;
  pos: number; // fractional year e.g. 2022.4
  date: string;
  short: string;
  title: string;
  summary: string;
  why: string;
}

export interface AnnualSeriesDef {
  key: 's1' | 's2' | 's3' | 's4';
  label: string;
  color: string;
}

export interface AnnualYearDatum {
  year: string;
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  total: number;
  isCurrent: boolean;
}

export interface ScrollyStepCopy {
  kicker: string;
  title: string;
  body: string;
  tabLabel: string;
}

export interface HeatmapMatrix {
  title: string;
  caption: string;
  unit: string;
  cols: string[];
  rows: Array<{ label: string; vals: number[] }>;
  maxCell: number;
  maxTotal: number;
}

export interface WaffleSplit {
  n: number;
  full: number;     // %
  partial: number;  // %
  minimal: number;  // %
}

export interface DivergingMetricRow {
  id: number;
  text: string;
  positiveLabel: string;
  negativeLabel: string;
  /** 5 buckets summing to 100: [strongNeg, neg, neutral, pos, strongPos] */
  vals: [number, number, number, number, number];
  /** Null when the underlying data is unavailable. */
  netPositive: number | null;
  detail: string;
}

export interface ScatterCategory {
  name: string;
  color: string;
  shape: 'circle' | 'square' | 'triangle' | 'diamond' | 'hollow';
}

export interface ScatterPoint {
  id: number;
  name: string;
  htmlUrl: string;
  category: string;
  healthScore: number; // 0-100
  impactScore: number; // 0-100 normalized log impact
  sizeKb: number;
  logSize: number;     // 0-100 normalized log10(size)
  stars: number;
  forks: number;
  openIssues: number;
  language: string;
}

export interface DirectoryRepoRow {
  name: string;
  htmlUrl: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  sizeKb: number;
  healthScore: number;
  openIssues: number;
  fork: boolean;
  archived: boolean;
  license: string;
  pushedAt: string;
  pushedTs: number;
  topics: string[];
  trend: number[] | null; // 15-day buckets of recent public events; null when there are none
}

export interface DashboardMetrics {
  username: string;
  fetchedAt: number;
  fromCache: boolean;
  authenticated: boolean;
  rateLimit: GitHubRateLimit;
  profile: {
    login: string;
    name: string;
    avatarUrl: string;
    htmlUrl: string;
    bio: string;
    company: string | null;
    location: string | null;
    blogUrl: string | null;
    blogLabel: string | null;
    joinedYear: number;
    tenureYears: number;
    followers: number;
    following: number;
    publicRepos: number;
    fetchedRepos: number;
    publicGists: number;
    orgs: Array<{ login: string; avatarUrl: string; url: string }>;
  };
  kpis: {
    totalRepos: number;
    originalRepos: number;
    forkedRepos: number;
    totalStars: number;
    totalForks: number;
    followers: number;
    following: number;
    /** Lifetime totals from the Search API; null when unavailable. */
    prsTotal: number | null;
    prsMerged: number | null;
    prMergeRate: number | null;
    issuesTotal: number | null;
    /** Push events in the recent public stream; null when the stream is unavailable. */
    recentPushes: number | null;
  };
  heroMatrix: {
    total: number;
    units: MatrixUnit[];
    language: MatrixGroup[];
    origin: MatrixGroup[];
    traction: MatrixGroup[];
  };
  languageStack: StackSegment[];
  languageTable: LanguageSummaryRow[];
  momentum: {
    earlierLabel: string;
    recentLabel: string;
    items: DumbbellItem[];
  };
  maintenance: {
    maxAll: number;
    labels: [string, string, string];
    colors: [string, string, string];
    scopeOrder: string[];
    scopes: Record<string, MaintenanceScopeData>;
  };
  timeline: {
    points: TimelinePoint[];
    milestones: TimelineMilestone[];
    startYear: number;
    endYear: number;
  };
  annualOutput: {
    series: AnnualSeriesDef[];
    years: AnnualYearDatum[];
    steps: [ScrollyStepCopy, ScrollyStepCopy, ScrollyStepCopy];
  };
  heatmaps: {
    dayHour: HeatmapMatrix;
    eventDay: HeatmapMatrix;
    eventSampleSize: number;
    eventsAvailable: boolean;
    usedPushFallback: boolean;
  };
  waffle: {
    scopeOrder: string[];
    scopes: Record<string, WaffleSplit>;
  };
  diverging: DivergingMetricRow[];
  evidenceStrip: Array<{ value: string; label: string }>;
  scatter: {
    categories: ScatterCategory[];
    points: ScatterPoint[];
  };
  velocityMix: {
    maxAll: number;
    labels: [string, string, string];
    colors: [string, string, string];
    values: [number, number, number];
    counts: [number, number, number];
    available: boolean;
  };
  directory: {
    repos: DirectoryRepoRow[];
    topLanguages: string[];
  };
}

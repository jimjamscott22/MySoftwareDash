# MySoftwareDash — App Review and Improvement Roadmap

**December 29, 2026**

MySoftwareDash has a strong foundation. The editorial design, custom SVG visualizations, interactive filtering, and GitHub integration give it a distinctive identity. I particularly like the separation between data fetching, analytics, and visualization rendering.

**The biggest opportunity for improvement is the accuracy and transparency of the analytics.** I found several places where the dashboard generates plausible-looking statistics when actual GitHub data is unavailable. These can materially misrepresent a developer's activity.

I would address those issues before adding more visualizations.

## Verification results

| Check | Result |
|---|---|
| TypeScript type checking | ✅ Passed |
| Production build | ✅ Passed |
| Local production preview | ✅ HTTP 200 |
| JavaScript and CSS loading | ✅ HTTP 200 |
| Analytics edge-case checks | ❌ Incorrect results reproduced |
| Automated test suite | ⚠️ No test suite configured |
| Live GitHub API integration | Not tested |
| Visual and browser accessibility testing | Not tested |

The production build and preview were verified using an isolated temporary copy of the application. No project source files were modified.

---

## 1. Correctness — Eliminate fabricated analytics

**Severity** 🔴 Critical · **Effort** M

**Files** [analytics.ts](../src/analytics.ts#L210), [github.ts](../src/github.ts#L413), [main.ts](../src/main.ts#L291)

> **Status: resolved December 29, 2026.** Unavailable metrics are now `null` and display as unavailable, and regression tests cover each case below. Line references describe the code as reviewed.

This is the most important issue I found.

When GitHub's Search API fails or returns incomplete results, the analytics engine estimates merged pull requests using a hardcoded 72% merge rate.

```typescript
const prsTotal = searchTotals.prsTotal ?? recentPrEvents;
const prsMerged =
  searchTotals.prsMerged ?? Math.round(recentPrEvents * 0.72);
```

The individual search requests can also fail independently, causing lifetime statistics to be combined with recent event counts.

I reproduced the following results by passing controlled data through the actual analytics engine.

| Available data | Dashboard result |
|---|---|
| 90 authored PRs, 30 merged | 33% merge rate ✅ |
| 10 recent PR events, search unavailable | 70% merge rate ❌ |
| 2 recent PR events, 30 lifetime merges, authored count unavailable | **1,500% merge rate** ❌ |

There are similar issues elsewhere.

| Location | Problem |
|---|---|
| [analytics.ts:148–167](../src/analytics.ts#L148-L167) | Generates artificial activity sparklines when repository events are unavailable |
| [analytics.ts:804–847](../src/analytics.ts#L804-L847) | Divides measured percentages into arbitrary strength categories |
| [analytics.ts:934–936](../src/analytics.ts#L934-L936) | Substitutes repository counts and lifetime statistics for missing recent activity |
| [analytics.ts:791–793](../src/analytics.ts#L791-L793) | Uses the presence of a repository description as a documentation indicator |

For example, I tested a profile with **zero recent events** and received a contribution velocity breakdown containing 1 code action, 90 PR actions, and 30 issue actions.

### Recommended improvement

- Represent unavailable metrics with `null`.
- Calculate merge rates only when both matching totals are available.
- Display an explicit unavailable state when data is missing.
- Distinguish lifetime statistics from recent activity.
- Replace synthetic sparklines with an empty state.
- Use directly measured categories in the engineering hygiene chart.

A small data-quality indicator would also make the dashboard considerably more trustworthy.

> **Data coverage**<br>
> 100 of 347 repositories indexed<br>
> 100 recent public events sampled<br>
> Lifetime pull request statistics unavailable<br>
> Last refreshed 12 minutes ago

This would be my first priority.

---

## 2. Security & deployment — Restrict production build contents

**Severity** 🟠 Recommended · **Effort** S

**File** [vite.config.ts:140–167](../vite.config.ts#L140-L167)

> **Status: resolved December 29, 2026.** The recursive copy is gone, and only `index.html` and files in `public/` are published. Line references describe the code as reviewed.

The custom Vite plugin recursively walks the project directory after building and copies most files into `dist`, excluding a specific list of filenames, directories, and extensions.

This means files unrelated to the application can become publicly accessible when the production build is deployed.

I verified this by introducing a harmless dummy log file into an isolated copy of the project.

The resulting production directory contained the following files.

```text
dist/
├── assets/
├── example.log       ← Unintended
├── favicon.svg
├── index.css
├── index.html
└── README.md         ← Unnecessary
```

The existing exclusions protect dotfiles such as `.env`, but other files could still be included, including debug logs, exported JSON, development notes, and local configuration files.

### Recommended improvement

- Remove the recursive `closeBundle()` copying behavior.
- Let Vite manage imported application assets.
- Place intentionally public static assets in `public/`.
- Retain the custom import-map handling only if it serves an existing requirement.

I'd also review whether `@google/genai` is still needed in [package.json](../package.json). The dashboard's primary functionality appears to rely entirely on GitHub and local analytics.

> **Status: resolved December 29, 2026.** `@google/genai` was unused and has been removed.

This is a relatively small cleanup with a meaningful deployment safety benefit.

---

## 3. Reliability & UX — Make data freshness and coverage visible

**Severity** 🟠 Recommended · **Effort** M

**Files** [github.ts:158–175](../src/github.ts#L158-L175), [github.ts:399–484](../src/github.ts#L399-L484), [main.ts:206–208](../src/main.ts#L206-L208)

The application already has a useful caching system, including a 20-minute TTL and stale-data fallback. However, the interface does not adequately communicate the difference between several important states.

- A freshly fetched profile.
- A cached profile within its normal lifetime.
- An expired profile served because GitHub is unavailable.
- A partially downloaded repository collection.
- A profile whose optional API requests failed.

For instance, when an authenticated profile requires five repository pages, failures on subsequent pages are silently converted into empty arrays. The resulting incomplete collection can then be cached normally.

Similarly, stale cached snapshots display a time without a date, potentially obscuring how old the information is.

### Recommended improvement

Add a compact **Data Status** component near the profile header.

| Indicator | Example |
|---|---|
| Connection | 🟢 Live GitHub API |
| Repository coverage | 300 / 427 indexed |
| Activity sample | 100 public events |
| Search statistics | ⚠️ Temporarily unavailable |
| Last updated | Dec 29, 2026 · 10:42 AM |
| API quota | 4,982 / 5,000 remaining |

Extend the existing bundle type in [types.ts](../src/types.ts) to carry information about failed requests, repository coverage, and cache freshness.

I'd also guard the completion of `loadProfile()` in [main.ts:411–483](../src/main.ts#L411-L483) so that an older cancelled request cannot clear the loading state of a newer request.

This would make profile switching and rate-limit recovery much easier to understand.

---

## 4. UX & accessibility — Improve navigation for large profiles

**Severity** 🟠 Recommended · **Effort** M

**Files** [chartsA.ts:64–106](../src/chartsA.ts#L64-L106), [chartsB.ts:905](../src/chartsB.ts#L905), [chrome.ts](../src/chrome.ts)

The application already includes several thoughtful accessibility features.

- Reduced-motion support.
- Keyboard shortcuts.
- Accessible data tables.
- Focus-triggered tooltips.
- Multiple visual encodings beyond colour.

However, the repository matrix assigns `tabindex="0"` to every repository square.

An authenticated profile containing 500 indexed repositories could therefore introduce **500 individual tab stops in the first visualization alone**.

The scatter plot and several other visualizations introduce additional tab stops.

There's also a smaller navigation issue when activating a repository square. The page scrolls to the repository directory and populates its search box, but keyboard focus remains on the original square.

### Recommended improvement

Implement roving keyboard focus for dense visualizations.

| Key | Behaviour |
|---|---|
| `Tab` | Enter or leave the visualization |
| `←` `→` | Move between adjacent repositories |
| `↑` `↓` | Move between rows |
| `Home` / `End` | Jump to the first or last repository |
| `Enter` | Open the matching directory entry |
| `Esc` | Dismiss the tooltip |

When navigating to the repository directory, move keyboard focus to the relevant result or search field.

This would make the dashboard substantially easier to navigate for keyboard users and power users alike.

The finding is based on source inspection. I haven't performed a live keyboard or screen-reader assessment.

---

## 5. Testing & maintainability — Protect the analytics engine

**Severity** 🟠 Recommended · **Effort** M

**Files** [analytics.ts](../src/analytics.ts), [github.ts](../src/github.ts), [package.json](../package.json)

The analytics engine contains over 1,000 lines of transformation logic, and the project currently has no configured automated test suite.

The good news is that the existing architecture makes testing relatively straightforward. `transformGitHubBundle()` already accepts a structured data bundle and produces dashboard metrics, making it a natural place to introduce fixture-based tests.

I'd recommend Vitest because it fits the existing TypeScript and Vite stack.

### Initial test coverage

| Test scenario | What it should verify |
|---|---|
| Empty GitHub account | No crashes, invalid percentages, or invented activity |
| Missing Search API results | Unavailable metrics remain unavailable |
| Partial Search API failure | Merge rates cannot exceed 100% |
| Large account | Repository pagination and coverage are accurate |
| Archived repositories | Correct maintenance classification |
| No recent events | No synthetic contribution counts |
| Expired cache | Stale data is clearly identified |
| Rapid profile changes | Only the latest request updates the dashboard |
| CSV export | Correct handling of quotes, commas, and line breaks |
| Regression calculations | Stable results for empty and identical data points |

As the test coverage grows, the analytics module could be divided into smaller, independently testable files.

```text
src/
├── analytics/
│   ├── index.ts
│   ├── languages.ts
│   ├── maintenance.ts
│   ├── activity.ts
│   ├── momentum.ts
│   ├── health.ts
│   └── regression.ts
├── github.ts
├── main.ts
└── types.ts
```

I wouldn't make that structural change immediately. Establishing reliable regression coverage first would make the eventual refactor safer.

---

## Feature opportunities

Once the underlying analytics are reliable, these are the features I think would add the most value.

| Feature | Description | Effort |
|---|---|---|
| **Repository attention dashboard** | Identify projects with stale activity, missing licenses, incomplete metadata, and outstanding issues | M |
| **Historical snapshots** | Save local snapshots and compare portfolio changes over time | M |
| **Profile comparison** | Compare two GitHub accounts side by side | L |
| **Global repository filters** | Apply language, ownership, archive status, and date filters across all ten sections | M |
| **Data methodology panel** | Explain how each metric is calculated, its source, and its limitations | S |
| **Exportable portfolio report** | Generate a printable, shareable report using the existing editorial design | M |

### My favourite feature — Repository attention dashboard

Given the **MySoftwareDash** name, I think the most valuable direction would be helping you manage your own software portfolio.

Imagine a section such as this, populated from actual repository data.

```text
PROJECTS NEEDING ATTENTION
─────────────────────────────────────────────────────
12   Repositories inactive for more than 12 months
 8   Repositories without a recognized license
 6   Repositories without descriptions
 4   Repositories with no assigned topics
 3   Archived repositories with open issues
─────────────────────────────────────────────────────

Repository          Last push     Attention needed
─────────────────────────────────────────────────────
Project Alpha       14 months     Missing license
Project Beta         9 months     Missing description
Project Gamma       23 months     Review for archival
```

*Illustrative example only.*

Most of the required information is already available through the existing repository API responses. You could add this without introducing a backend or significantly increasing API usage.

It would give the dashboard a practical purpose beyond exploring GitHub statistics.

---

## What I would keep

There are several architectural decisions here that I think are worth preserving.

- **Vanilla TypeScript and SVG.** The application doesn't currently need a React migration or a charting framework.
- **Client-side architecture.** It keeps deployment simple and avoids maintaining a backend.
- **Editorial visual identity.** The publication-style sections distinguish the application from conventional GitHub dashboards.
- **Centralized analytics transformation.** This provides a useful boundary between raw API responses and the interface.
- **Optional GitHub authentication.** Users can explore the dashboard without creating an account or configuring credentials.
- **CSS custom-property themes.** A maintainable foundation for the seven existing themes.

The production bundle is also reasonably compact.

| Asset | Size | Gzipped |
|---|---:|---:|
| HTML | 39.89 KB | 9.53 KB |
| CSS | 39.58 KB | 8.43 KB |
| JavaScript | 100.92 KB | 31.44 KB |
| **Total** | **180.39 KB** | **49.40 KB** |

Those figures exclude external fonts, images, and GitHub API responses.

## Start here

I'd tackle the improvements in this order.

| Priority | Task | Effort | Impact |
|---|---|---|---|
| 1 | Remove unintended production file copying | S | High |
| 2 | Eliminate fabricated statistics and invalid merge rates | M | Very high |
| 3 | Add analytics regression tests | M | Very high |
| 4 | Introduce data freshness and coverage indicators | M | High |
| 5 | Improve keyboard navigation across visualizations | M | High |
| 6 | Build the repository attention dashboard | M | High |

**My overall recommendation is to make the next development milestone focused on data integrity and reliability.** The application already has considerable visualization functionality. Making every number trustworthy, transparent, and actionable would be the most meaningful improvement.

No files were changed, dependencies installed, or commits created during the review.

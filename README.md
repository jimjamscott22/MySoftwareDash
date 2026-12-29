# My Dashboard of Software Projects — GitHub Editorial Analytics

An interactive, publication-grade data visualization dashboard that connects directly to the **public GitHub REST API** to analyze any developer's repositories, programming stack, coding cadence, pull requests, issues, career milestones, and repository health across **10 responsive SVG spreads** and **7 WCAG 2.2 AA colour themes**.

Built with modular TypeScript, semantic HTML, custom CSS property theming, and zero external charting libraries.

---

## Key Features

- **Live GitHub Profile Switcher**: Inspect any public GitHub account instantly via `@username` lookup, one-click quick-switch presets, recent profile history, or direct URL deep-linking (`?user=<github-username>`).
- **10 Synchronized Editorial Spreads**:
  1. **01 — Profile Overview & Unit Matrix**: Profile identity (avatar, bio, company, location, organizations, website, GitHub link), 4 headline KPI counters with tabular numerals, and an interactive unit matrix chart (one square per indexed repository, groupable by `All`, `Language`, `Origin`, or `Traction`; clicking any square jumps straight to that repository in Section 10).
  2. **02 — Language Stack & Share**: Horizontal 100% stacked bar chart paired with a sortable language breakdown table (repository count, share %, total stars, forks, and average size in KB). Hovering or focusing any language row cross-highlights matching squares in Section 01.
  3. **03 — Stack & Practice Momentum**: Animated dumbbell range chart comparing the earlier half of a developer's repository history against recent cohorts across top languages, originality, OSI licensing, topic metadata, and star traction—sortable by recent share, net shift (Δ), or baseline.
  4. **04 — Maintenance Cadence KPIs**: Signature vertical rotated-numeral KPI bars classifying repositories into `Active ≤6m`, `Maintained (6–24m)`, and `Dormant / Archived`, filterable across `All repos`, `Original`, `Forked`, `Starred`, and primary language with live ARIA announcements.
  5. **05 — Career Trajectory & Engineering Milestones**: Scroll-scrubbed SVG cumulative repository trajectory paired with up to 7 automatically extracted engineering milestones (GitHub join date, earliest archive, flagship most-starred project, most-forked reuse, peak publishing year, largest codebase, and latest ship).
  6. **06 — Multi-Year Output (Sticky Scrollytelling)**: Stacked multi-year column chart across top programming languages and community forks, featuring three scroll-linked narrative steps, interactive series visibility chips, hatched current-year fill, and `Absolute` vs. `Share of total` toggle.
  7. **07 — Coding Cadence Heatmap**: Full-width sortable matrix heatmap with two live dimensions—**Day of Week × Time of Day (4-hour blocks)** and **Event Type × Day of Week** (pushes, PRs, code reviews, issues, releases, stars/forks)—complete with column sorting, an intensity threshold slider, crosshair highlighting, and arrow-key cell navigation.
  8. **08 — Open-Source Craft & Hygiene**: Interactive 10×10 waffle lattice measuring documentation, license, and topic completeness (`Full`, `Partial`, `Minimal`) paired with diverging engineering signal bars (PR merge rate, originality, licensing, descriptions, and maintenance) and a 3-column summary strip.
  9. **09 — Size, Health & Impact OLS Regression**: Multi-shape SVG scatter plot across up to 40 top repositories with real-time client-side ordinary least-squares (OLS) slope and $R^2$ calculation. Switch between **Health vs. Impact** and **Size (KB) vs. Impact**, toggle language categories (each encoded with a distinct geometric shape), adjust the minimum X filter, or toggle the trend line.
  10. **10 — Velocity Mix & Searchable Repository Directory**: Compact 3-bar contribution velocity split (`Code pushes`, `PRs & reviews`, `Issues & tags`) paired with a full-width searchable, language-filterable, sortable repository index featuring inline bar meters, activity sparklines for repositories with recent public events, direct GitHub links, and one-click RFC-4180 **CSV export**.

---

## Seven WCAG 2.2 AA Colour Themes

Open the **Control panel** in the fixed editorial top band to switch live between 7 verified high-contrast themes (persisted in `localStorage` with View Transitions support):

| Theme | Palette Character |
| :--- | :--- |
| **Lavender Press** *(default)* | Violet masthead, lilac paper stock, vermilion signal |
| **Newsprint** | Warm uncoated paper, ink black masthead, cobalt and brick inks |
| **Night Edition** | Deep charcoal dark canvas with an amber masthead |
| **Gazette Mono** | Pure black on crisp white monochrome print aesthetic |
| **Swiss Poster** | International Style red and black with cobalt counterpoint |
| **Forest & Ochre** | Field-guide greens, warm ochre, and rust on oat paper |
| **Riso Pastel** | Two-drum risograph pink, blue, and teal on cream stock |

---

## GitHub REST API & Rate-Limit Strategy

This application calls GitHub's CORS-enabled REST API directly from the browser with zero backend required:

- `GET /users/{username}` — Profile metadata, bio, followers, following, public repos, gists, and account tenure
- `GET /users/{username}/repos?per_page=100&sort=pushed&type=owner` — Up to 100 public repositories unauthenticated, or up to **500 repositories** (5 pages) when an optional Personal Access Token (PAT) is configured
- `GET /users/{username}/events/public?per_page=100` — Recent public activity stream (pushes, pull requests, code reviews, issues, releases)
- `GET /users/{username}/orgs?per_page=30` — Public organization memberships
- `GET /search/issues` *(graceful enhancement)* — Lifetime authored PRs, merged PRs, and opened issues across GitHub (shown as unavailable if GitHub's Search API is throttled; never estimated)

### Optional Personal Access Token (PAT)
- Open the **Control panel** in the top navigation band to paste an optional GitHub Personal Access Token (fine-grained or classic; no special scopes are required for public profiles).
- Tokens are verified live against `GET /rate_limit`, sent exclusively as a `Bearer` header directly to `api.github.com`, and stored in **session-only `sessionStorage`** (cleared automatically when the browser tab closes, or anytime via the **Clear** button).
- Raises the GitHub REST API rate limit from **60 requests/hour** to **5,000 requests/hour** and expands repository indexing up to **500 repositories** for larger profiles.

### Client-Side Caching & Security
- **20-Minute Local Cache**: Profile bundles are cached in `localStorage` (`folio.gh.cache.v1.<username>`) for 20 minutes so repeated views and profile switches are instantaneous and conserve API quota. Click **Refresh live** anytime to bypass the cache.
- **Graceful Rate-Limit Fallback**: If GitHub returns HTTP `403` rate-limit exhaustion, the app displays the exact reset timestamp, offers a direct **Add PAT** shortcut to the Control panel, and seamlessly serves any previously cached profiles.
- **XSS-Safe Rendering**: All external GitHub strings (`bio`, `description`, `name`, topics) are rendered exclusively via `textContent`, and all external URLs (`blog`, `html_url`, `avatar_url`) are validated to allow strictly `http:`/`https:` schemes.

---

## Accessibility & Keyboard Navigation

- **Keyboard Shortcuts**:
  - `J` / `K` — Jump to next / previous spread
  - `1`–`9` and `0` — Jump directly to Sections `01`–`10`
  - `G` — Toggle the 12-column editorial grid overlay
  - `Esc` — Close active panels, dropdowns, or tooltips
  - `←` / `→` / `↑` / `↓` — Navigate heatmap cells, timeline milestones, KPI bars, and scatter plot points
- **Expandable Data Tables**: Every visualization includes a `"Show data table ↓"` button rendering a synchronized, screen-reader-friendly HTML table.
- **Reduced Motion**: Automatically respects `prefers-reduced-motion: reduce`.
- **No Hue-Only Encoding**: Scatter categories combine distinct geometric shapes (`circle`, `square`, `triangle`, `diamond`, `hollow`), waffle charts combine solid/hatched/outlined fills, and all metrics use tabular numerals (`tabular-nums`).

---

## Local Development

```bash
# Install dependencies
npm install

# Start development server on http://localhost:3000
npm run dev

# Type-check with TypeScript
npm run lint

# Run unit tests
npm test

# Build production bundle to dist/
npm run build
```

---

## Architecture Overview

- `index.html` — Semantic 10-spread document shell, synced metadata, favicon link, and theme boot script
- `index.css` — All 7 WCAG 2.2 AA theme token sets, fluid typography (`Plus Jakarta Sans`, `DM Sans`, `IBM Plex Mono`), editorial grid, and switcher styling
- `src/types.ts` — TypeScript definitions for GitHub REST responses and derived 10-spread analytics models
- `src/github.ts` — Public GitHub API client, TTL `localStorage` cache, recent profile history, and URL/username sanitization
- `src/analytics.ts` — Pure transformation engine computing language share, momentum cohorts, maintenance splits, milestones, heatmaps, hygiene scores, OLS scatter points, and sparklines
- `src/dom.ts` — Shared DOM/SVG builders, tooltips, expandable figure tables, number formatting, and RFC-4180 CSV escaping
- `src/chartsA.ts` & `src/chartsB.ts` — Responsive vanilla SVG chart renderers for Spreads 01–05 and Spreads 06–10
- `src/chrome.ts` — Fixed editorial band pager, 7-theme Control Panel `<dialog>`, and global keyboard shortcut controller
- `src/main.ts` — Application entrypoint managing profile switching, URL `?user=` synchronization, loading/error states, and chart lifecycles
- `public/favicon.svg` — Custom geometric SVG favicon

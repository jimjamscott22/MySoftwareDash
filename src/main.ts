import '../index.css';
import { transformGitHubBundle } from './analytics';
import { initMaintenanceBars, renderDumbbell, renderLanguageTable, renderMatrix, renderStackBar, renderTimeline } from './chartsA';
import { initVelocityBars, renderColumns, renderDiverging, renderHeatmap, renderRepoDirectory, renderScatter, renderWaffle } from './chartsB';
import { initPager, initShortcuts, initThemePanel } from './chrome';
import { countUp, el, fmt, fmtCompact, initTooltip, REDUCED_MOTION } from './dom';
import {
  DEFAULT_USERNAME,
  fetchGitHubProfileBundle,
  getCachedUsernames,
  getRecentUsernames,
  GitHubApiError,
  normalizeUsername,
  PRESET_USERNAMES,
} from './github';
import type { DashboardMetrics } from './types';

function boot() {
  const tt = initTooltip();
  const pager = initPager();
  const themePanel = initThemePanel(pager, tt, {
    onTokenChange: () => {
      void loadProfile(activeUsername, true);
    },
  });
  initShortcuts(pager, themePanel, tt);

  const form = document.getElementById('profileForm') as HTMLFormElement;
  const input = document.getElementById('githubUsernameInput') as HTMLInputElement;
  const submitBtn = document.getElementById('loadProfileBtn') as HTMLButtonElement;
  const refreshBtn = document.getElementById('refreshProfileBtn') as HTMLButtonElement;
  const presetsHost = document.getElementById('profilePresets') as HTMLElement;
  const statusBanner = document.getElementById('profileStatusBanner') as HTMLElement;
  const identityHost = document.getElementById('profileIdentity') as HTMLElement;
  const kpiStrip = document.getElementById('heroKpiStrip') as HTMLElement;
  const liveRegion = document.getElementById('liveRegion') as HTMLElement;

  let activeUsername = DEFAULT_USERNAME;
  let activeFetchCtrl: AbortController | null = null;
  let activeRenderCtrl: AbortController | null = null;
  let onTimelineScroll: ((sec: Element) => void) | null = null;
  let revealObserver: IntersectionObserver | null = null;

  // Single scroll rAF loop for top progress bar & spread 05 stroke draw
  const progressBar = document.getElementById('scrollProgress');
  const sec05 = document.getElementById('s05');
  let ticking = false;
  function scrollFrame() {
    ticking = false;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    if (progressBar) progressBar.style.transform = `scaleX(${p.toFixed(4)})`;
    if (onTimelineScroll && sec05) onTimelineScroll(sec05);
  }
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(scrollFrame);
      }
    },
    { passive: true }
  );

  function renderPresetStrip(currentLogin: string) {
    const recents = getRecentUsernames();
    const seen = new Set<string>();
    const combined: Array<{ login: string; recent: boolean }> = [];

    for (const u of recents) {
      const k = u.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        combined.push({ login: u, recent: true });
      }
    }
    for (const u of PRESET_USERNAMES) {
      const k = u.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        combined.push({ login: u, recent: false });
      }
    }

    presetsHost.innerHTML = '';
    presetsHost.appendChild(el('span', { class: 'switcher-presets-label', text: 'Quick switch' }));

    combined.slice(0, 7).forEach((item) => {
      const isCurrent = item.login.toLowerCase() === currentLogin.toLowerCase();
      const btn = el('button', {
        type: 'button',
        class: `switcher-preset-btn${isCurrent ? ' is-active' : ''}`,
        'aria-pressed': String(isCurrent),
        text: `@${item.login}`,
      });
      btn.addEventListener('click', () => {
        input.value = item.login;
        void loadProfile(item.login, false);
      });
      presetsHost.appendChild(btn);
    });
  }

  function setStatus(
    kind: 'hidden' | 'loading' | 'error' | 'info',
    message: string,
    recoveryLogins: string[] = [],
    action?: { label: string; onClick: () => void }
  ) {
    if (kind === 'hidden') {
      statusBanner.hidden = true;
      statusBanner.innerHTML = '';
      return;
    }
    statusBanner.hidden = false;
    statusBanner.className = `profile-banner profile-banner--${kind}`;
    statusBanner.innerHTML = '';
    statusBanner.appendChild(el('span', { class: 'profile-banner-msg', text: message }));

    if (recoveryLogins.length > 0 || action) {
      const actionChildren: Node[] = [];
      if (action) {
        const actionBtn = el('button', {
          type: 'button',
          class: 'secondary-action-btn pat-btn',
          text: action.label,
        });
        actionBtn.addEventListener('click', action.onClick);
        actionChildren.push(actionBtn);
      }
      if (recoveryLogins.length > 0) {
        actionChildren.push(el('span', { class: 'mono-meta', text: 'Try:' }));
        recoveryLogins.slice(0, 4).forEach((login) => {
          const b = el('button', { type: 'button', class: 'switcher-preset-btn', text: `@${login}` });
          b.addEventListener('click', () => {
            input.value = login;
            void loadProfile(login, false);
          });
          actionChildren.push(b);
        });
      }
      statusBanner.appendChild(el('div', { class: 'profile-banner-actions' }, actionChildren));
    }
  }

  function setLoadingState(loading: boolean) {
    submitBtn.disabled = loading;
    refreshBtn.disabled = loading;
    submitBtn.textContent = loading ? 'Loading…' : 'Load profile';
    document.body.classList.toggle('is-loading-profile', loading);
  }

  function renderProfileIdentity(metrics: DashboardMetrics) {
    const p = metrics.profile;
    const initials = (p.name || p.login)
      .split(/\s+/)
      .map((part) => part[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase();

    const avatarWrap = el('div', { class: 'profile-avatar-wrap' });
    const fallback = el('span', { class: 'profile-avatar-fallback', 'aria-hidden': 'true', text: initials || 'GH' });
    avatarWrap.appendChild(fallback);

    if (p.avatarUrl) {
      const img = el('img', {
        src: p.avatarUrl,
        alt: `${p.name} GitHub avatar`,
        class: 'profile-avatar-img',
        referrerpolicy: 'no-referrer',
        loading: 'eager',
      });
      img.addEventListener('error', () => img.remove());
      avatarWrap.appendChild(img);
    }

    const metaParts: Array<Node> = [];
    const addMeta = (node: Node | string) => {
      if (metaParts.length > 0) {
        metaParts.push(el('span', { class: 'meta-sep', 'aria-hidden': 'true', text: '·' }));
      }
      metaParts.push(typeof node === 'string' ? document.createTextNode(node) : node);
    };

    addMeta(`@${p.login}`);
    if (p.company) addMeta(p.company);
    if (p.location) addMeta(p.location);
    addMeta(`Joined ${p.joinedYear} (${p.tenureYears} yrs)`);
    if (p.blogUrl && p.blogLabel) {
      addMeta(
        el('a', {
          href: p.blogUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          class: 'inline-link',
          text: p.blogLabel,
        })
      );
    }
    if (p.orgs.length > 0) {
      addMeta(`Orgs: ${p.orgs.slice(0, 4).map((o) => o.login).join(', ')}${p.orgs.length > 4 ? ` +${p.orgs.length - 4}` : ''}`);
    }

    const fetchedTime = new Date(metrics.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const apiMode = metrics.authenticated ? 'Authenticated GitHub API' : 'Public GitHub API';
    const cacheNote = metrics.fromCache ? `Cached snapshot (${fetchedTime})` : `${apiMode} (${fetchedTime})`;

    identityHost.innerHTML = '';
    identityHost.appendChild(
      el('div', { class: 'profile-identity-inner' }, [
        avatarWrap,
        el('div', { class: 'profile-identity-body' }, [
          el('div', { class: 'profile-identity-top' }, [
            el('span', { class: 'profile-display-name', text: p.name }),
            el('a', {
              href: p.htmlUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              class: 'profile-github-link',
              text: 'View on GitHub ↗',
            }),
          ]),
          el('div', { class: 'profile-meta-line' }, metaParts),
          el('div', { class: 'profile-sync-line mono-meta', text: `${cacheNote} · Indexed ${p.fetchedRepos} of ${p.publicRepos} public repositories` }),
        ]),
      ])
    );
  }

  function renderHeroCopyAndKpis(metrics: DashboardMetrics) {
    const p = metrics.profile;
    const k = metrics.kpis;
    const topLang = metrics.languageTable[0]?.language || 'software';

    // Update page title & hero masthead
    document.title = `@${p.login} — My Dashboard of Software Projects`;

    const mastheadMeta = document.getElementById('mastheadSummary');
    if (mastheadMeta) {
      mastheadMeta.textContent = `@${p.login} · ${fmt(p.publicRepos)} Public Repos · ${metrics.languageTable.length} Languages · 10 Interactive Charts · 7 Themes`;
    }

    const heroTitle = document.getElementById('h01');
    if (heroTitle) {
      heroTitle.innerHTML = '';
      const lines = [
        `${p.name}'s`,
        'GitHub profile &',
        'engineering record.',
      ];
      lines.forEach((lineText) => {
        heroTitle.appendChild(el('span', { class: 'line' }, el('span', { class: 'line-inner', text: lineText })));
      });
    }

    const heroLede = document.getElementById('heroLede');
    if (heroLede) {
      heroLede.textContent = p.bio;
    }

    // Dynamic spread copy summaries
    const s02Summary = document.getElementById('s02BodyA');
    if (s02Summary) {
      const top3Text = metrics.languageStack
        .slice(0, 3)
        .map((s) => `${s.name} (${s.value}%)`)
        .join(', ');
      s02Summary.textContent = `Across ${p.fetchedRepos} indexed repositories, @${p.login}'s code spans ${metrics.languageTable.length} languages led by ${top3Text || topLang}. Hovering or focusing any row in the breakdown table highlights matching squares in Section 01.`;
    }

    const s03Summary = document.getElementById('s03BodyA');
    if (s03Summary) {
      s03Summary.textContent = metrics.momentum.items.length === 0
        ? 'This chart compares earlier and more recent repositories. It needs repositories created in at least two different years.'
        : `This dumbbell range chart compares repository creation cohorts between ${metrics.momentum.earlierLabel} (hollow baseline dot) and ${metrics.momentum.recentLabel} (filled dot) across top languages and open-source publishing practices.`;
    }

    const s05Summary = document.getElementById('s05BodyA');
    if (s05Summary) {
      s05Summary.textContent = `Tracking cumulative public repositories from ${metrics.timeline.startYear} to ${metrics.timeline.endYear}, this trajectory pairs scroll-scrubbed growth with ${metrics.timeline.milestones.length} automatically extracted engineering milestones.`;
    }

    const s07Summary = document.getElementById('s07BodyA');
    if (s07Summary) {
      s07Summary.textContent = metrics.heatmaps.usedPushFallback
        ? `${metrics.heatmaps.eventsAvailable ? 'There are too few recent public events to chart' : 'Recent public events are unavailable'}, so this matrix analyzes ${p.fetchedRepos} repository push timestamps across 7 weekdays and 6 four-hour blocks. Switch views to inspect event types or drag the threshold slider.`
        : `Analyzing ${metrics.heatmaps.eventSampleSize} recent public GitHub events across weekdays and time-of-day blocks reveals @${p.login}'s live coding cadence. Switch views to inspect pushes, PRs, code reviews, issues, and releases.`;
    }

    // 4-Column KPI Strip
    const prSub =
      [
        k.prsMerged !== null ? `${fmtCompact(k.prsMerged)} merged PRs` : null,
        k.issuesTotal !== null ? `${fmtCompact(k.issuesTotal)} issues` : null,
        k.prsMerged === null && k.recentPushes !== null ? `${fmtCompact(k.recentPushes)} recent pushes` : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'Totals unavailable';

    const kpiDefs = [
      {
        val: k.totalRepos,
        compact: k.totalRepos >= 10_000,
        cap: `public repositories (${fmt(k.originalRepos)} original, ${fmt(k.forkedRepos)} forked indexed)`,
        delta: `${metrics.languageTable.length} languages`,
      },
      {
        val: k.totalStars,
        compact: k.totalStars >= 10_000,
        cap: `total stars earned across indexed repositories`,
        delta: `${fmtCompact(k.totalForks)} community forks`,
      },
      {
        val: k.followers,
        compact: k.followers >= 10_000,
        cap: `GitHub followers (following ${fmtCompact(k.following)} · ${p.publicGists} public gists)`,
        delta: `Since ${p.joinedYear}`,
      },
      {
        val: k.prsTotal,
        compact: k.prsTotal !== null && k.prsTotal >= 10_000,
        cap: k.prsTotal !== null ? 'public pull requests authored across GitHub' : 'pull request total unavailable from GitHub search',
        delta: prSub,
      },
    ];

    kpiStrip.innerHTML = '';
    kpiDefs.forEach((item) => {
      const numEl = el('span', {
        class: 'kpi-num num',
        'data-countup': item.val === null ? null : String(item.val),
        'data-decimals': '0',
        'data-compact': String(item.compact),
        'aria-label': item.val === null ? 'Unavailable' : fmt(item.val),
        text: item.val === null ? '—' : item.compact ? fmtCompact(item.val) : fmt(item.val),
      });
      kpiStrip.appendChild(
        el('div', { class: 'kpi-cell' }, [
          numEl,
          el('span', { class: 'kpi-cap', text: item.cap }),
          el('span', { class: 'kpi-delta num', text: item.delta }),
        ])
      );
    });
  }

  function mountAllCharts(metrics: DashboardMetrics) {
    if (activeRenderCtrl) activeRenderCtrl.abort();
    if (revealObserver) revealObserver.disconnect();
    activeRenderCtrl = new AbortController();
    const sig = activeRenderCtrl.signal;

    renderProfileIdentity(metrics);
    renderHeroCopyAndKpis(metrics);

    const matrixApi = renderMatrix(metrics, tt, sig);
    const stackApi = renderStackBar(metrics, tt);
    renderLanguageTable(metrics, (lang) => matrixApi.highlightLanguage(lang));
    const dumbbellApi = renderDumbbell(metrics, tt, sig);
    const maintApi = initMaintenanceBars(metrics, tt, sig);
    const timelineApi = renderTimeline(metrics, tt, sig);
    const columnsApi = renderColumns(metrics, tt, sig);
    renderHeatmap(metrics, tt, sig);
    renderWaffle(metrics, tt, sig);
    const divergingApi = renderDiverging(metrics, tt, sig);
    renderScatter(metrics, tt, sig);
    const velocityApi = initVelocityBars(metrics, tt);
    renderRepoDirectory(metrics, sig);

    onTimelineScroll = timelineApi.onScroll;

    const callbacks: Record<string, () => void> = {
      s01: () => matrixApi.reveal(),
      s02: () => stackApi.reveal(),
      s03: () => dumbbellApi.reveal(),
      s04: () => maintApi.reveal(),
      s06: () => columnsApi.reveal(),
      s08: () => divergingApi.reveal(),
      s10: () => velocityApi.reveal(),
    };

    const revealEls = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const countEls = Array.from(document.querySelectorAll<HTMLElement>('[data-countup]'));

    if (REDUCED_MOTION || typeof IntersectionObserver === 'undefined') {
      revealEls.forEach((sec) => sec.classList.add('is-in'));
      Object.values(callbacks).forEach((fn) => fn());
      countEls.forEach(countUp);
    } else {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const sec = entry.target as HTMLElement;
            sec.classList.add('is-in');
            revealObserver?.unobserve(sec);
            callbacks[sec.id]?.();
            sec.querySelectorAll<HTMLElement>('[data-countup]').forEach(countUp);
          });
        },
        { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
      );
      revealEls.forEach((sec) => {
        if (sec.classList.contains('is-in')) {
          callbacks[sec.id]?.();
          sec.querySelectorAll<HTMLElement>('[data-countup]').forEach(countUp);
        } else {
          revealObserver?.observe(sec);
        }
      });
    }

    scrollFrame();
  }

  async function loadProfile(rawHandle: string, forceRefresh = false) {
    const clean = normalizeUsername(rawHandle);
    if (!clean) {
      setStatus('error', 'Enter a GitHub username to inspect a profile.', [...PRESET_USERNAMES]);
      input.focus();
      return;
    }

    if (activeFetchCtrl) activeFetchCtrl.abort();
    activeFetchCtrl = new AbortController();

    setLoadingState(true);
    setStatus('loading', `Fetching live GitHub profile, repositories, and recent events for @${clean}…`);

    try {
      const bundle = await fetchGitHubProfileBundle(clean, {
        forceRefresh,
        signal: activeFetchCtrl.signal,
      });
      activeUsername = bundle.user.login;
      input.value = activeUsername;

      // Sync URL ?user=
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('user', activeUsername);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore history errors inside sandboxed frames
      }

      const metrics = transformGitHubBundle(bundle);
      themePanel.syncRateLimit(metrics.rateLimit, metrics.authenticated);
      renderPresetStrip(activeUsername);
      mountAllCharts(metrics);

      if (!metrics.authenticated && metrics.rateLimit.remaining !== null && metrics.rateLimit.remaining <= 8) {
        setStatus(
          'info',
          `Loaded @${activeUsername}. Public GitHub API has ${metrics.rateLimit.remaining} requests remaining this hour; add an optional PAT in the Control panel for 5,000 req/hr.`,
          [],
          { label: 'Add token', onClick: () => themePanel.open({ focusPat: true }) }
        );
      } else if (metrics.authenticated && metrics.rateLimit.remaining !== null && metrics.rateLimit.remaining <= 25) {
        setStatus(
          'info',
          `Loaded @${activeUsername}. Authenticated GitHub API has ${metrics.rateLimit.remaining} requests remaining this hour.`
        );
      } else {
        setStatus('hidden', '');
      }

      liveRegion.textContent = `Loaded GitHub analytics dashboard for ${metrics.profile.name} (@${activeUsername}), ${metrics.profile.publicRepos} public repositories.`;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;

      const cached = getCachedUsernames();
      if (err instanceof GitHubApiError) {
        const suggestions = err.code === 'RATE_LIMITED' && cached.length > 0 ? cached : [...PRESET_USERNAMES];
        const patAction =
          err.code === 'RATE_LIMITED' || err.code === 'UNAUTHORIZED'
            ? {
                label: err.code === 'UNAUTHORIZED' ? 'Update token' : 'Add PAT',
                onClick: () => themePanel.open({ focusPat: true }),
              }
            : undefined;
        setStatus('error', err.message, suggestions, patAction);
      } else {
        setStatus('error', 'Something went wrong while loading GitHub data. Please try again.', [...PRESET_USERNAMES]);
      }
    } finally {
      setLoadingState(false);
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void loadProfile(input.value, false);
  });

  refreshBtn.addEventListener('click', () => {
    void loadProfile(activeUsername, true);
  });

  // Determine initial profile from ?user= query param or recent or default
  const params = new URLSearchParams(window.location.search);
  const queryUser = params.get('user');
  const initialUser = queryUser && normalizeUsername(queryUser) ? normalizeUsername(queryUser) : DEFAULT_USERNAME;

  input.value = initialUser;
  renderPresetStrip(initialUser);
  void loadProfile(initialUser, false);
}

boot();

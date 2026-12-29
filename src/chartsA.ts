import { SERIES_PALETTE } from './analytics';
import { el, fmt, fmtCompact, REDUCED_MOTION, renderFigureCaption, scaleLinear, svg, type TooltipController } from './dom';
import type { DashboardMetrics, MatrixGroup } from './types';

/* ============================================================================
   SPREAD 01 — HERO UNIT MATRIX (1 square = 1 fetched public repository)
   ============================================================================ */
export function renderMatrix(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart01');
  if (!host) return { reveal: () => {}, highlightLanguage: (_lang: string | null) => {} };

  const units = metrics.heroMatrix.units;
  const n = units.length;

  if (n === 0) {
    host.innerHTML = '';
    host.appendChild(
      el('div', { class: 'empty-state' }, [
        el('span', { text: `@${metrics.profile.login} currently has no public repositories to plot in the portfolio matrix.` }),
      ])
    );
    renderFigureCaption('cap01', {
      fig: 'Figure 01',
      caption: 'Portfolio unit matrix — no public repositories found.',
      source: `Source: GitHub REST API · @${metrics.profile.login}`,
      cols: [
        { label: 'Category' },
        { label: 'Repositories', num: true },
      ],
      rows: [['No public repositories', 0]],
    });
    return { reveal: () => {}, highlightLanguage: () => {} };
  }

  let mode: 'all' | 'language' | 'origin' | 'traction' = 'all';
  let revealed = false;

  const colsPerRow = n <= 24 ? 8 : n <= 48 ? 12 : n <= 72 ? 14 : n <= 120 ? 16 : n <= 250 ? 22 : 28;
  const cell = n <= 24 ? 28 : n <= 48 ? 22 : n <= 120 ? 19 : n <= 250 ? 13 : 10;
  const step = cell + (n > 120 ? 3 : 4);
  const padTop = 8;
  const padLeft = 4;

  const svgW = Math.max(360, padLeft * 2 + colsPerRow * step);
  const allRows = Math.ceil(n / colsPerRow);
  const allH = padTop + allRows * step + 18;

  const chartSvg = svg('svg', {
    class: 'matrix-svg',
    viewBox: `0 0 ${svgW} ${Math.max(220, allH)}`,
    role: 'img',
    'aria-label': `Unit matrix chart of ${n} public repositories for @${metrics.profile.login}`,
  });

  const labelLayer = svg('g', { class: 'matrix-labels' });
  const sqLayer = svg('g', { class: 'matrix-squares' });
  chartSvg.appendChild(labelLayer);
  chartSvg.appendChild(sqLayer);

  const squares = units.map((u, i) => {
    const r = svg('rect', {
      class: 'matrix-sq',
      x: 0,
      y: 0,
      width: cell,
      height: cell,
      fill: 'var(--violet)',
      tabindex: 0,
      role: 'button',
      'aria-label': `${u.repoName} (${u.language}, ${u.stars} stars)`,
    });
    r.style.cursor = 'pointer';
    const showTip = (e?: PointerEvent) => {
      const cat = `${u.language} · ${u.originGroup}`;
      const val = u.repoName;
      const sub = `${fmtCompact(u.stars)} ★ · ${fmtCompact(u.forks)} forks · ${fmt(u.sizeKb)} KB`;
      if (e) tt.show(cat, val, sub, e.clientX, e.clientY);
      else tt.showForEl(r, cat, val, sub);
    };
    r.addEventListener('pointerenter', (e) => showTip(e as PointerEvent));
    r.addEventListener('pointermove', (e) => tt.move((e as PointerEvent).clientX, (e as PointerEvent).clientY));
    r.addEventListener('pointerleave', () => tt.hide());
    r.addEventListener('focus', () => showTip());
    r.addEventListener('blur', () => tt.hide());
    r.addEventListener('click', () => {
      const target = document.getElementById('s10');
      const search = document.getElementById('repoSearch') as HTMLInputElement | null;
      if (search && target) {
        search.value = u.repoName;
        search.dispatchEvent(new Event('input', { bubbles: true }));
        target.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
      }
    });
    r.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        r.dispatchEvent(new Event('click'));
      }
    });
    sqLayer.appendChild(r);
    return { rect: r, unit: u, idx: i };
  });

  function getGroupKey(m: 'language' | 'origin' | 'traction'): 'languageGroup' | 'originGroup' | 'tractionGroup' {
    if (m === 'language') return 'languageGroup';
    if (m === 'origin') return 'originGroup';
    return 'tractionGroup';
  }

  function layout(nextMode: 'all' | 'language' | 'origin' | 'traction') {
    mode = nextMode;
    labelLayer.innerHTML = '';

    if (mode === 'all') {
      const totalH = Math.max(200, padTop + Math.ceil(n / colsPerRow) * step + 18);
      chartSvg.setAttribute('viewBox', `0 0 ${svgW} ${totalH}`);
      squares.forEach(({ rect }, i) => {
        const c = i % colsPerRow;
        const r = Math.floor(i / colsPerRow);
        rect.style.transform = `translate(${padLeft + c * step}px, ${padTop + r * step}px)`;
        rect.setAttribute('fill', 'var(--violet)');
        rect.style.opacity = '';
        rect.style.transitionDelay = revealed ? '0ms' : `${Math.min(320, i * 3)}ms`;
      });
      return;
    }

    const groups: MatrixGroup[] = metrics.heroMatrix[mode];
    const groupKey = getGroupKey(mode);
    const buckets = new Map<string, typeof squares>();
    for (const g of groups) buckets.set(g.name, []);
    for (const item of squares) {
      const k = item.unit[groupKey];
      const b = buckets.get(k);
      if (b) b.push(item);
      else if (groups[0]) buckets.get(groups[0].name)?.push(item);
    }

    let cursorY = padTop;
    groups.forEach((g, gIdx) => {
      const list = buckets.get(g.name) || [];
      const color = SERIES_PALETTE[gIdx % SERIES_PALETTE.length];
      const lbl = svg('text', {
        x: padLeft,
        y: cursorY + 12,
        class: 'svg-label',
        text: `${g.name} — ${list.length} (${Math.round((list.length / n) * 100)}%)`,
      });
      labelLayer.appendChild(lbl);
      cursorY += 20;

      list.forEach((item, localIdx) => {
        const c = localIdx % colsPerRow;
        const r = Math.floor(localIdx / colsPerRow);
        item.rect.style.transform = `translate(${padLeft + c * step}px, ${cursorY + r * step}px)`;
        item.rect.setAttribute('fill', color);
        item.rect.style.opacity = '';
        item.rect.style.transitionDelay = '0ms';
      });

      const rowsUsed = Math.max(1, Math.ceil(list.length / colsPerRow));
      cursorY += rowsUsed * step + 14;
    });

    chartSvg.setAttribute('viewBox', `0 0 ${svgW} ${Math.max(220, cursorY + 8)}`);
  }

  host.innerHTML = '';
  host.appendChild(chartSvg);

  // Wire segmented buttons
  const btns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-matrix-mode]'));
  btns.forEach((btn) => {
    const val = (btn.dataset.matrixMode || 'all') as 'all' | 'language' | 'origin' | 'traction';
    btn.setAttribute('aria-pressed', String(val === 'all'));
    btn.addEventListener(
      'click',
      () => {
        btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        layout(val);
        captionApi.refreshTable();
      },
      { signal }
    );
  });

  const captionApi = renderFigureCaption('cap01', {
    fig: 'Figure 01',
    caption: `Each square represents one of ${n} indexed public repositories (click any square to inspect it in Section 10).`,
    source: `Source: GitHub REST API · @${metrics.profile.login} (${metrics.profile.publicRepos} total public repos)`,
    cols: [
      { label: 'Group' },
      { label: 'Repositories', num: true },
      { label: 'Share (%)', num: true },
    ],
    getRows: () => {
      if (mode === 'all') {
        return [['All indexed repositories', n, '100.0']];
      }
      return metrics.heroMatrix[mode].map((g) => [g.name, g.count, fmt((g.count / n) * 100, 1)]);
    },
  });

  layout('all');

  function reveal() {
    revealed = true;
    chartSvg.classList.add('is-revealed');
  }

  function highlightLanguage(lang: string | null) {
    if (!lang) {
      squares.forEach(({ rect }) => {
        rect.style.opacity = '';
      });
      return;
    }
    squares.forEach(({ rect, unit }) => {
      rect.style.opacity = unit.language === lang ? '1' : '0.18';
    });
  }

  return { reveal, highlightLanguage };
}

/* ============================================================================
   SPREAD 02 — LANGUAGE SHARE STACKED BAR & SORTABLE LANGUAGE TABLE
   ============================================================================ */
export function renderStackBar(metrics: DashboardMetrics, tt: TooltipController) {
  const host = document.getElementById('chart02a');
  if (!host) return { reveal: () => {} };

  const segs = metrics.languageStack;
  const w = 580;
  const barY = 16;
  const barH = 44;
  const legendY = 82;

  const chartSvg = svg('svg', {
    viewBox: `0 0 ${w} 138`,
    style: 'width:100%;height:auto;display:block;',
    role: 'img',
    'aria-label': `100% stacked bar chart showing primary programming languages across @${metrics.profile.login}'s repositories`,
  });

  const barRects: Array<{ rect: SVGElement; targetW: number }> = [];
  let cursorX = 0;

  segs.forEach((seg) => {
    const segW = Math.max(0, (seg.value / 100) * w);
    const g = svg('g', { tabindex: 0, role: 'graphics-symbol', 'aria-label': `${seg.name}: ${seg.value}% (${seg.count} repos)` });
    const rect = svg('rect', {
      x: cursorX.toFixed(1),
      y: barY,
      width: REDUCED_MOTION ? segW.toFixed(1) : '0',
      height: barH,
      fill: seg.color,
      stroke: 'var(--paper)',
      'stroke-width': 1.5,
    });
    rect.style.transition = 'width 620ms var(--ease-in-out)';
    g.appendChild(rect);

    if (segW >= 46) {
      const t = svg('text', {
        x: (cursorX + segW / 2).toFixed(1),
        y: barY + barH / 2 + 5,
        'text-anchor': 'middle',
        style: `fill:${seg.text};font-size:13px;font-weight:600;pointer-events:none;`,
        text: `${seg.value}%`,
      });
      g.appendChild(t);
    }

    const showTip = (e?: PointerEvent) => {
      const sub = `${seg.count} ${seg.count === 1 ? 'repository' : 'repositories'}`;
      if (e) tt.show('Primary language', `${seg.name} · ${seg.value}%`, sub, e.clientX, e.clientY);
      else tt.showForEl(rect, 'Primary language', `${seg.name} · ${seg.value}%`, sub);
    };
    g.addEventListener('pointerenter', (e) => showTip(e as PointerEvent));
    g.addEventListener('pointermove', (e) => tt.move((e as PointerEvent).clientX, (e as PointerEvent).clientY));
    g.addEventListener('pointerleave', () => tt.hide());
    g.addEventListener('focus', () => showTip());
    g.addEventListener('blur', () => tt.hide());

    chartSvg.appendChild(g);
    barRects.push({ rect, targetW: segW });
    cursorX += segW;
  });

  // Compact two-row SVG legend
  segs.forEach((seg, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const lx = col * 194;
    const ly = legendY + row * 24;
    chartSvg.appendChild(svg('rect', { x: lx, y: ly - 9, width: 10, height: 10, fill: seg.color }));
    chartSvg.appendChild(
      svg('text', {
        x: lx + 16,
        y: ly,
        class: 'svg-label',
        style: 'font-size:12px;',
        text: `${seg.name} (${seg.value}%)`,
      })
    );
  });

  host.innerHTML = '';
  host.appendChild(chartSvg);

  renderFigureCaption('cap02a', {
    fig: 'Figure 02A',
    caption: `Primary language share across ${metrics.profile.fetchedRepos} indexed public repositories.`,
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Language' },
      { label: 'Repos', num: true },
      { label: 'Share (%)', num: true },
    ],
    rows: segs.map((s) => [s.name, s.count, `${s.value}%`]),
  });

  return {
    reveal: () => {
      barRects.forEach(({ rect, targetW }) => {
        rect.setAttribute('width', targetW.toFixed(1));
      });
    },
  };
}

export function renderLanguageTable(
  metrics: DashboardMetrics,
  onHoverLanguage: (lang: string | null) => void
) {
  const host = document.getElementById('chart02b');
  if (!host) return;

  const rows = metrics.languageTable;
  if (rows.length === 0) {
    host.innerHTML = '';
    host.appendChild(el('div', { class: 'empty-state', text: 'No language data detected across public repositories.' }));
    return;
  }

  type LangSortCol = 'language' | 'repos' | 'share' | 'stars' | 'forks' | 'avgSizeKb';
  let sortCol: LangSortCol = 'repos';
  let sortDir: 'asc' | 'desc' = 'desc';
  const maxShare = Math.max(10, ...rows.map((r) => r.share));

  const cols: Array<{ key: LangSortCol; label: string; num: boolean }> = [
    { key: 'language', label: 'Language', num: false },
    { key: 'repos', label: 'Repos', num: true },
    { key: 'share', label: 'Share (%)', num: true },
    { key: 'stars', label: 'Stars', num: true },
    { key: 'forks', label: 'Forks', num: true },
    { key: 'avgSizeKb', label: 'Avg KB', num: true },
  ];

  function draw() {
    const sorted = [...rows].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      const cmp = typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : Number(av) - Number(bv);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    const thead = el(
      'thead',
      {},
      el(
        'tr',
        {},
        cols.map((c) => {
          const active = sortCol === c.key;
          const btn = el('button', { type: 'button', class: 'sort-btn' }, [
            document.createTextNode(`${c.label} `),
            el('span', { 'aria-hidden': 'true', text: active ? (sortDir === 'asc' ? '↑' : '↓') : '↕' }),
          ]);
          btn.addEventListener('click', () => {
            if (sortCol === c.key) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
            else {
              sortCol = c.key;
              sortDir = c.key === 'language' ? 'asc' : 'desc';
            }
            draw();
          });
          return el(
            'th',
            {
              class: c.num ? 'is-num' : '',
              scope: 'col',
              'aria-sort': active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none',
            },
            btn
          );
        })
      )
    );

    const tbody = el(
      'tbody',
      {},
      sorted.slice(0, 12).map((row) => {
        const tr = el('tr', { tabindex: 0 }, [
          el('td', { style: 'font-weight:500;', text: row.language }),
          el('td', { class: 'is-num', text: fmt(row.repos) }),
          el(
            'td',
            { class: 'is-num' },
            el('span', { class: 'inline-bar-cell' }, [
              el(
                'span',
                { class: 'inline-bar-track', 'aria-hidden': 'true' },
                el('span', { class: 'inline-bar-fill', style: `width:${(row.share / maxShare) * 100}%` })
              ),
              el('span', { text: fmt(row.share, 1) }),
            ])
          ),
          el('td', { class: 'is-num', text: fmtCompact(row.stars) }),
          el('td', { class: 'is-num', text: fmtCompact(row.forks) }),
          el('td', { class: 'is-num', text: fmtCompact(row.avgSizeKb) }),
        ]);
        tr.addEventListener('pointerenter', () => onHoverLanguage(row.language));
        tr.addEventListener('pointerleave', () => onHoverLanguage(null));
        tr.addEventListener('focus', () => onHoverLanguage(row.language));
        tr.addEventListener('blur', () => onHoverLanguage(null));
        return tr;
      })
    );

    const tfoot = el(
      'tfoot',
      {},
      el('tr', {}, [
        el('td', { text: `All ${rows.length} languages` }),
        el('td', { class: 'is-num', text: fmt(metrics.profile.fetchedRepos) }),
        el('td', { class: 'is-num', text: '100.0' }),
        el('td', { class: 'is-num', text: fmtCompact(metrics.kpis.totalStars) }),
        el('td', { class: 'is-num', text: fmtCompact(metrics.kpis.totalForks) }),
        el('td', { class: 'is-num', text: '—' }),
      ])
    );

    host.innerHTML = '';
    host.appendChild(el('div', { class: 'table-scroll' }, el('table', { class: 'data-table' }, [thead, tbody, tfoot])));
  }

  renderFigureCaption('cap02b', {
    fig: 'Figure 02B',
    caption: 'Hover or focus any language row to cross-highlight matching repository squares in Section 01.',
    source: `Source: GitHub REST API · top ${Math.min(12, rows.length)} of ${rows.length} languages`,
    cols: [
      { label: 'Language' },
      { label: 'Repos', num: true },
      { label: 'Share (%)', num: true },
      { label: 'Stars', num: true },
      { label: 'Forks', num: true },
    ],
    rows: rows.map((r) => [r.language, r.repos, fmt(r.share, 1), r.stars, r.forks]),
  });

  draw();
}

/* ============================================================================
   SPREAD 03 — ANIMATED DUMBBELL COMPARISON (EARLIER VS RECENT)
   ============================================================================ */
export function renderDumbbell(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart03');
  if (!host) return { reveal: () => {} };

  const items = metrics.momentum.items;
  let sortMode: 'recent' | 'delta' | 'earlier' = 'recent';

  const w = 620;
  const leftMargin = 186;
  const rightMargin = 62;
  const topMargin = 38;
  const rowH = 44;
  const h = topMargin + items.length * rowH + 26;
  const xScale = scaleLinear(0, 100, leftMargin, w - rightMargin);

  function getSorted() {
    return [...items].sort((a, b) => {
      if (sortMode === 'delta') return (b.recent - b.earlier) - (a.recent - a.earlier);
      if (sortMode === 'earlier') return b.earlier - a.earlier;
      return b.recent - a.recent;
    });
  }

  function draw() {
    if (items.length === 0) {
      host!.replaceChildren(
        el('div', { class: 'empty-state', text: 'Not enough repository history to compare two periods.' })
      );
      return;
    }
    const sorted = getSorted();
    const chartSvg = svg('svg', {
      viewBox: `0 0 ${w} ${h}`,
      style: 'width:100%;height:auto;display:block;',
      role: 'img',
      'aria-label': `Dumbbell comparison comparing ${metrics.momentum.earlierLabel} and ${metrics.momentum.recentLabel}`,
    });

    // Legend header
    const legY = 14;
    chartSvg.appendChild(svg('circle', { cx: leftMargin + 6, cy: legY, r: 5, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2 }));
    chartSvg.appendChild(svg('text', { x: leftMargin + 16, y: legY + 4, class: 'svg-micro', text: `Earlier (${metrics.momentum.earlierLabel})` }));
    chartSvg.appendChild(svg('circle', { cx: leftMargin + 168, cy: legY, r: 5, fill: 'var(--violet)' }));
    chartSvg.appendChild(svg('text', { x: leftMargin + 178, y: legY + 4, class: 'svg-micro', text: `Recent (${metrics.momentum.recentLabel})` }));

    // Gridlines 0..100
    [0, 25, 50, 75, 100].forEach((tick) => {
      const tx = xScale(tick);
      chartSvg.appendChild(
        svg('line', {
          x1: tx,
          y1: topMargin - 6,
          x2: tx,
          y2: h - 20,
          stroke: 'var(--rule)',
          'stroke-dasharray': tick === 0 ? undefined : '2 3',
        })
      );
      chartSvg.appendChild(
        svg('text', {
          x: tx,
          y: h - 4,
          'text-anchor': 'middle',
          class: 'svg-micro',
          text: `${tick}%`,
        })
      );
    });

    sorted.forEach((d, idx) => {
      const cy = topMargin + idx * rowH + rowH / 2;
      const x1 = xScale(d.earlier);
      const x2 = xScale(d.recent);
      const delta = d.recent - d.earlier;
      const up = delta >= 0;
      const strokeColor = up ? 'var(--violet)' : 'var(--vermilion)';
      const deltaColor = up ? 'var(--violet-ink)' : 'var(--vermilion-ink)';

      const g = svg('g', {
        tabindex: 0,
        role: 'graphics-symbol',
        'aria-label': `${d.item}: ${d.earlier}% in ${metrics.momentum.earlierLabel} to ${d.recent}% in ${metrics.momentum.recentLabel} (${delta >= 0 ? '+' : ''}${delta} pp)`,
      });

      g.appendChild(svg('text', { x: leftMargin - 12, y: cy + 4, 'text-anchor': 'end', class: 'svg-label', text: d.item }));
      g.appendChild(svg('line', { x1, y1: cy, x2, y2: cy, stroke: strokeColor, 'stroke-width': 2.5 }));
      g.appendChild(svg('circle', { cx: x1, cy, r: 5.5, fill: 'var(--paper)', stroke: 'var(--ink)', 'stroke-width': 2 }));
      g.appendChild(svg('circle', { cx: x2, cy, r: 6, fill: strokeColor }));
      g.appendChild(
        svg('text', {
          x: w - rightMargin + 10,
          y: cy + 4,
          style: `font-size:12px;font-weight:600;fill:${deltaColor};`,
          text: `${delta > 0 ? '+' : ''}${delta} pp`,
        })
      );

      const showTip = (e?: PointerEvent) => {
        const val = `${d.earlier}% → ${d.recent}% (${delta > 0 ? '+' : ''}${delta} pp)`;
        if (e) tt.show(d.item, val, d.detail, e.clientX, e.clientY);
        else tt.showForEl(g, d.item, val, d.detail);
      };
      g.addEventListener('pointerenter', (e) => showTip(e as PointerEvent));
      g.addEventListener('pointermove', (e) => tt.move((e as PointerEvent).clientX, (e as PointerEvent).clientY));
      g.addEventListener('pointerleave', () => tt.hide());
      g.addEventListener('focus', () => showTip());
      g.addEventListener('blur', () => tt.hide());

      chartSvg.appendChild(g);
    });

    host.innerHTML = '';
    host.appendChild(chartSvg);
  }

  const btns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-dumb-sort]'));
  btns.forEach((btn) => {
    const val = (btn.dataset.dumbSort || 'recent') as 'recent' | 'delta' | 'earlier';
    btn.setAttribute('aria-pressed', String(val === 'recent'));
    btn.addEventListener(
      'click',
      () => {
        sortMode = val;
        btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
        capApi.refreshTable();
      },
      { signal }
    );
  });

  const capApi = renderFigureCaption('cap03', {
    fig: 'Figure 03',
    caption:
      items.length === 0
        ? 'Shift in language share and repository practices over time.'
        : `Shift in language share and repository practices between ${metrics.momentum.earlierLabel} and ${metrics.momentum.recentLabel}.`,
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Dimension' },
      { label: `${metrics.momentum.earlierLabel} (%)`, num: true },
      { label: `${metrics.momentum.recentLabel} (%)`, num: true },
      { label: 'Delta (pp)', num: true },
    ],
    getRows: () =>
      getSorted().map((d) => [d.item, d.earlier, d.recent, `${d.recent - d.earlier > 0 ? '+' : ''}${d.recent - d.earlier}`]),
  });

  draw();
  return { reveal: () => {} };
}

/* ============================================================================
   SPREAD 04 — SIGNATURE ROTATED-NUMERAL VERTICAL KPI BARS
   ============================================================================ */
export function initMaintenanceBars(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart04');
  const filterHost = document.getElementById('maintFilterGroup');
  const leadKicker = document.getElementById('limitsLeadKicker');
  const leadNum = document.getElementById('limitsLeadNum');
  const leadCap = document.getElementById('limitsLeadCap');
  const liveEl = document.getElementById('limitsLive');

  if (!host || !filterHost) return { reveal: () => {} };

  const { maxAll, labels, colors, scopeOrder, scopes } = metrics.maintenance;
  let activeScope = scopeOrder[0] || 'All repos';
  let revealed = false;

  // Build scope filter buttons dynamically
  filterHost.innerHTML = '';
  const scopeBtns = scopeOrder.map((scopeName) => {
    const b = el('button', {
      type: 'button',
      class: 'seg-btn',
      'aria-pressed': String(scopeName === activeScope),
      text: scopeName,
    });
    filterHost.appendChild(b);
    return { name: scopeName, btn: b };
  });

  const stage = el('div', { class: 'rot-bars-stage', role: 'group', 'aria-label': 'Repository maintenance status percentages' });
  const labelRow = el('div', { class: 'rot-bars-labels' });

  const bars = labels.map((lbl, idx) => {
    const fill = el('div', { class: 'rot-bar-fill', style: `background:${colors[idx]};` });
    const numBg = el('span', { class: 'rot-num-text is-active', text: '0%' });
    const anchorBg = el('div', { class: 'rot-num-anchor' }, numBg);

    const numFg = el('span', { class: 'rot-num-text is-active', text: '0%', style: 'color:var(--on-violet);' });
    if (idx === 1) numFg.style.color = 'var(--on-vermilion)';
    if (idx === 2) numFg.style.color = 'var(--on-magenta)';
    const anchorFg = el('div', { class: 'rot-num-anchor' }, numFg);
    const clip = el('div', { class: 'rot-bar-clip', 'aria-hidden': 'true' }, anchorFg);

    const btn = el('button', { type: 'button', class: 'rot-bar-btn', 'aria-label': `${lbl}: 0%` }, [fill, anchorBg, clip]);
    stage.appendChild(btn);
    labelRow.appendChild(el('span', { class: 'rot-bar-label', text: lbl }));

    btn.addEventListener(
      'pointerenter',
      (e) => {
        const sc = scopes[activeScope];
        if (!sc) return;
        tt.show(activeScope, `${sc.values[idx]}% ${lbl}`, `${sc.counts[idx]} of ${sc.n} repositories`, e.clientX, e.clientY);
      },
      { signal }
    );
    btn.addEventListener('pointermove', (e) => tt.move(e.clientX, e.clientY), { signal });
    btn.addEventListener('pointerleave', () => tt.hide(), { signal });
    btn.addEventListener(
      'focus',
      () => {
        const sc = scopes[activeScope];
        if (!sc) return;
        tt.showForEl(btn, activeScope, `${sc.values[idx]}% ${lbl}`, `${sc.counts[idx]} of ${sc.n} repositories`);
      },
      { signal }
    );
    btn.addEventListener('blur', () => tt.hide(), { signal });
    btn.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          bars[(idx + 1) % bars.length].btn.focus();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          bars[(idx + bars.length - 1) % bars.length].btn.focus();
        }
      },
      { signal }
    );

    return { btn, fill, clip, numBg, numFg };
  });

  host.innerHTML = '';
  host.appendChild(el('div', { class: 'rot-bars-wrap' }, [stage, labelRow]));

  function applyScope(scopeName: string) {
    activeScope = scopeName;
    const sc = scopes[scopeName] || { n: 0, values: [0, 0, 0], counts: [0, 0, 0] };

    scopeBtns.forEach(({ name, btn }) => btn.setAttribute('aria-pressed', String(name === scopeName)));

    bars.forEach((b, idx) => {
      const val = sc.values[idx];
      const ratio = revealed ? Math.min(1, val / Math.max(10, maxAll)) : 0;
      b.fill.style.transform = `scaleY(${ratio.toFixed(4)})`;
      b.clip.style.setProperty('--bar-ratio', ratio.toFixed(4));
      b.numBg.textContent = `${val}%`;
      b.numFg.textContent = `${val}%`;
      b.btn.setAttribute('aria-label', `${labels[idx]}: ${val}% (${sc.counts[idx]} of ${sc.n} repos)`);
    });

    if (leadKicker) leadKicker.textContent = `Maintenance split · ${scopeName} (n = ${sc.n})`;
    if (leadNum) leadNum.textContent = `${sc.values[0]} %`;
    if (leadCap) {
      leadCap.textContent = `received code pushes within the past 6 months, while ${sc.values[1]}% were maintained within 6–24 months and ${sc.values[2]}% are dormant or archived.`;
    }
    if (liveEl) {
      liveEl.textContent = `${scopeName}: ${sc.values[0]}% active within 6 months, ${sc.values[1]}% maintained, ${sc.values[2]}% dormant or archived.`;
    }
    capApi.refreshTable();
  }

  scopeBtns.forEach(({ name, btn }) => {
    btn.addEventListener('click', () => applyScope(name), { signal });
  });

  const capApi = renderFigureCaption('cap04', {
    fig: 'Figure 04',
    caption: 'Share of repositories by latest push recency across selectable portfolio slices.',
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Maintenance tier' },
      { label: 'Share (%)', num: true },
      { label: 'Repositories', num: true },
    ],
    getRows: () => {
      const sc = scopes[activeScope];
      if (!sc) return [];
      return labels.map((l, i) => [l, sc.values[i], sc.counts[i]]);
    },
  });

  applyScope(activeScope);

  return {
    reveal: () => {
      revealed = true;
      applyScope(activeScope);
    },
  };
}

/* ============================================================================
   SPREAD 05 — SCROLL-DRAWN CAREER TRAJECTORY & MILESTONE EXPLORER
   ============================================================================ */
export function renderTimeline(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const hostLine = document.getElementById('chart05a');
  const hostAxis = document.getElementById('chart05b');
  const detailHost = document.getElementById('timelineDetail');
  if (!hostLine || !hostAxis || !detailHost) return { onScroll: (_sec: Element) => {} };

  const pts = metrics.timeline.points;
  const milestones = metrics.timeline.milestones;
  const minYear = metrics.timeline.startYear;
  const maxYear = Math.max(minYear + 1, metrics.timeline.endYear);
  const maxRepos = Math.max(4, ...pts.map((p) => p.cumulativeRepos));

  const w = 620;
  const h = 230;
  const padL = 44;
  const padR = 26;
  const padT = 22;
  const padB = 30;
  const xS = scaleLinear(minYear, maxYear, padL, w - padR);
  const yS = scaleLinear(0, maxRepos, h - padB, padT);

  const lineSvg = svg('svg', {
    viewBox: `0 0 ${w} ${h}`,
    style: 'width:100%;height:auto;display:block;',
    role: 'img',
    'aria-label': `Cumulative repository trajectory from ${minYear} to ${maxYear}`,
  });

  // Horizontal gridlines
  const yTicks = [0, Math.round(maxRepos / 2), maxRepos];
  yTicks.forEach((tv) => {
    const ty = yS(tv);
    lineSvg.appendChild(svg('line', { x1: padL, y1: ty, x2: w - padR, y2: ty, stroke: 'var(--rule)' }));
    lineSvg.appendChild(svg('text', { x: padL - 8, y: ty + 4, 'text-anchor': 'end', class: 'svg-micro', text: fmt(tv) }));
  });

  // X ticks (at most 7 evenly spaced years)
  const stepYr = Math.max(1, Math.ceil((maxYear - minYear) / 6));
  for (let y = minYear; y <= maxYear; y += stepYr) {
    lineSvg.appendChild(svg('text', { x: xS(y), y: h - 6, 'text-anchor': 'middle', class: 'svg-micro', text: String(y) }));
  }

  // Area & path
  const dLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xS(p.year).toFixed(1)} ${yS(p.cumulativeRepos).toFixed(1)}`).join(' ');
  const dArea = `${dLine} L ${xS(pts[pts.length - 1].year).toFixed(1)} ${yS(0).toFixed(1)} L ${xS(pts[0].year).toFixed(1)} ${yS(0).toFixed(1)} Z`;

  lineSvg.appendChild(svg('path', { d: dArea, fill: 'var(--violet-tint)', opacity: '0.28' }));
  const strokePath = svg('path', {
    d: dLine,
    fill: 'none',
    stroke: 'var(--violet)',
    'stroke-width': 2.5,
  }) as SVGPathElement;
  lineSvg.appendChild(strokePath);

  // Interactive dots per year
  pts.forEach((p) => {
    const cx = xS(p.year);
    const cy = yS(p.cumulativeRepos);
    const dot = svg('circle', {
      cx,
      cy,
      r: 4,
      fill: 'var(--paper)',
      stroke: 'var(--violet-ink)',
      'stroke-width': 2,
      tabindex: 0,
      role: 'graphics-symbol',
      'aria-label': `${p.year}: ${p.cumulativeRepos} cumulative repos (+${p.addedRepos} created)`,
    });
    const showTip = (e?: PointerEvent) => {
      const sub = `+${p.addedRepos} repos created · ${fmtCompact(p.starsInYear)} ★ from ${p.year} launches`;
      if (e) tt.show(String(p.year), `${p.cumulativeRepos} cumulative repos`, sub, e.clientX, e.clientY);
      else tt.showForEl(dot, String(p.year), `${p.cumulativeRepos} cumulative repos`, sub);
    };
    dot.addEventListener('pointerenter', (e) => showTip(e as PointerEvent));
    dot.addEventListener('pointermove', (e) => tt.move((e as PointerEvent).clientX, (e as PointerEvent).clientY));
    dot.addEventListener('pointerleave', () => tt.hide());
    dot.addEventListener('focus', () => showTip());
    dot.addEventListener('blur', () => tt.hide());
    lineSvg.appendChild(dot);
  });

  hostLine.innerHTML = '';
  hostLine.appendChild(lineSvg);

  // Scroll-scrub stroke length
  let pathLen = 0;
  try {
    pathLen = strokePath.getTotalLength();
    if (!REDUCED_MOTION && pathLen > 0) {
      strokePath.style.strokeDasharray = `${pathLen}`;
      strokePath.style.strokeDashoffset = `${pathLen}`;
    }
  } catch {
    pathLen = 0;
  }

  // Milestone Axis + Detail Card
  let activeIdx = Math.max(0, milestones.length - 1);
  const axisH = 128;
  const axisSvg = svg('svg', {
    viewBox: `0 0 ${w} ${axisH}`,
    style: 'width:100%;height:auto;display:block;',
    role: 'group',
    'aria-label': 'Interactive engineering milestones timeline',
  });
  axisSvg.appendChild(svg('line', { x1: padL, y1: 24, x2: w - padR, y2: 24, stroke: 'var(--ink)', 'stroke-width': 1.5 }));

  const markerNodes: Array<{ rect: SVGElement; text: SVGElement }> = [];
  const mobileList = el('div', { class: 'tl-mobile-list' });
  const mobileBtns: HTMLButtonElement[] = [];

  milestones.forEach((m, idx) => {
    const mx = Math.max(padL, Math.min(w - padR, xS(m.pos)));
    const tierY = 48 + (idx % 3) * 26;
    const anchor = mx > w - 130 ? 'end' : mx < padL + 80 ? 'start' : 'middle';

    axisSvg.appendChild(svg('line', { x1: mx, y1: 24, x2: mx, y2: tierY - 12, stroke: 'var(--rule)' }));
    const rect = svg('rect', {
      x: mx - 6,
      y: 18,
      width: 12,
      height: 12,
      fill: 'var(--ink)',
      tabindex: 0,
      role: 'button',
      'aria-label': `${m.date}: ${m.title}`,
    });
    rect.style.cursor = 'pointer';

    const label = svg('text', {
      x: mx,
      y: tierY,
      'text-anchor': anchor,
      class: 'svg-micro',
      text: `${m.date} · ${m.short}`,
    });
    label.style.cursor = 'pointer';

    const selectMe = () => setActive(idx);
    rect.addEventListener('click', selectMe, { signal });
    label.addEventListener('click', selectMe, { signal });
    rect.addEventListener(
      'keydown',
      (e) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'ArrowRight') {
          ke.preventDefault();
          const nxt = (idx + 1) % milestones.length;
          setActive(nxt);
          (markerNodes[nxt].rect as unknown as HTMLElement).focus();
        } else if (ke.key === 'ArrowLeft') {
          ke.preventDefault();
          const prev = (idx + milestones.length - 1) % milestones.length;
          setActive(prev);
          (markerNodes[prev].rect as unknown as HTMLElement).focus();
        } else if (ke.key === 'Enter' || ke.key === ' ') {
          ke.preventDefault();
          selectMe();
        }
      },
      { signal }
    );

    axisSvg.appendChild(rect);
    axisSvg.appendChild(label);
    markerNodes.push({ rect, text: label });

    const mBtn = el('button', { type: 'button', class: 'tl-mobile-btn', 'aria-pressed': 'false' }, [
      el('span', { class: 'tl-mobile-sq', 'aria-hidden': 'true' }),
      el('span', { class: 'tl-mobile-date', text: m.date }),
      el('span', { class: 'tl-mobile-title', text: m.title }),
    ]);
    mBtn.addEventListener('click', selectMe, { signal });
    mobileList.appendChild(mBtn);
    mobileBtns.push(mBtn);
  });

  hostAxis.innerHTML = '';
  hostAxis.appendChild(axisSvg);
  hostAxis.appendChild(mobileList);

  function setActive(idx: number) {
    activeIdx = idx;
    const m = milestones[idx];
    if (!m) return;

    markerNodes.forEach((n, i) => {
      const on = i === idx;
      n.rect.setAttribute('fill', on ? 'var(--vermilion)' : 'var(--ink)');
      n.text.style.fill = on ? 'var(--ink)' : 'var(--ink-3)';
      n.text.style.fontWeight = on ? '600' : '500';
    });
    mobileBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));

    detailHost.innerHTML = '';
    detailHost.appendChild(el('p', { class: 'timeline-detail-date', text: `${m.date} · Milestone ${idx + 1} of ${milestones.length}` }));
    detailHost.appendChild(el('h3', { class: 'timeline-detail-title', text: m.title }));
    detailHost.appendChild(el('p', { class: 'timeline-detail-body', text: m.summary }));
    detailHost.appendChild(el('p', { class: 'timeline-detail-why', text: m.why }));
  }

  setActive(activeIdx);

  renderFigureCaption('cap05', {
    fig: 'Figure 05',
    caption: `Cumulative repository growth (${minYear}–${maxYear}) synchronized with ${milestones.length} extracted engineering milestones.`,
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Year', num: true },
      { label: 'Created', num: true },
      { label: 'Cumulative Repos', num: true },
      { label: 'Stars Earned', num: true },
    ],
    rows: pts.map((p) => [p.year, p.addedRepos, p.cumulativeRepos, p.starsInYear]),
  });

  function onScroll(secEl: Element) {
    if (REDUCED_MOTION || pathLen <= 0) return;
    const rect = secEl.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const prog = Math.max(0, Math.min(1, (vh * 0.85 - rect.top) / (vh * 0.72)));
    strokePath.style.strokeDashoffset = `${(pathLen * (1 - prog)).toFixed(1)}`;
  }

  return { onScroll };
}

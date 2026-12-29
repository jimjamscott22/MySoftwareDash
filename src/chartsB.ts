import { csvEscape, el, fmt, fmtCompact, REDUCED_MOTION, renderFigureCaption, scaleLinear, svg, type TooltipController } from './dom';
import type { DashboardMetrics, DirectoryRepoRow, HeatmapMatrix } from './types';

/* ============================================================================
   SPREAD 06 — STICKY SCROLLYTELLING STACKED COLUMNS
   ============================================================================ */
export function renderColumns(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart06');
  const legendHost = document.getElementById('volumeLegend');
  const stepsHost = document.getElementById('scrollySteps');
  const mobileTabsHost = document.getElementById('scrollyMobileTabs');
  if (!host || !legendHost || !stepsHost || !mobileTabsHost) return { reveal: () => {} };

  const { series, years, steps } = metrics.annualOutput;
  let displayMode: 'abs' | 'share' = 'abs';
  let activeStep = 0;
  const visibleSeries = new Set<string>(series.map((s) => s.key));

  // Populate dynamic narrative steps
  stepsHost.innerHTML = '';
  mobileTabsHost.innerHTML = '';
  const stepBtns: HTMLButtonElement[] = [];
  const tabBtns: HTMLButtonElement[] = [];

  steps.forEach((st, idx) => {
    const sBtn = el('button', { type: 'button', class: `scrolly-step${idx === 0 ? ' is-active' : ''}`, 'aria-pressed': String(idx === 0) }, [
      el('span', { class: 'micro-upper', text: st.kicker }),
      el('span', { class: 'scrolly-step-title', text: st.title }),
      el('span', { class: 'scrolly-step-body', text: st.body }),
    ]);
    sBtn.addEventListener('click', () => activateStep(idx), { signal });
    stepsHost.appendChild(sBtn);
    stepBtns.push(sBtn);

    const tBtn = el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(idx === 0), text: st.tabLabel });
    tBtn.addEventListener('click', () => activateStep(idx), { signal });
    mobileTabsHost.appendChild(tBtn);
    tabBtns.push(tBtn);
  });

  // Series toggle chips
  legendHost.innerHTML = '';
  series.forEach((s) => {
    const chip = el('button', { type: 'button', class: 'legend-chip', 'aria-pressed': 'true' }, [
      el('span', { class: 'legend-swatch', style: `background:${s.color};` }),
      document.createTextNode(s.label),
    ]);
    chip.addEventListener(
      'click',
      () => {
        if (visibleSeries.has(s.key) && visibleSeries.size > 1) visibleSeries.delete(s.key);
        else visibleSeries.add(s.key);
        chip.setAttribute('aria-pressed', String(visibleSeries.has(s.key)));
        draw();
      },
      { signal }
    );
    legendHost.appendChild(chip);
  });

  const modeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-vol-mode]'));
  modeBtns.forEach((btn) => {
    const m = (btn.dataset.volMode || 'abs') as 'abs' | 'share';
    btn.setAttribute('aria-pressed', String(m === 'abs'));
    btn.addEventListener(
      'click',
      () => {
        displayMode = m;
        modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      },
      { signal }
    );
  });

  function isFocusedSeries(key: string): boolean {
    if (activeStep === 0) return key === 's1';
    if (activeStep === 1) return key === 's2' || key === 's3';
    return true;
  }

  function activateStep(idx: number) {
    activeStep = idx;
    stepBtns.forEach((b, i) => {
      b.classList.toggle('is-active', i === idx);
      b.setAttribute('aria-pressed', String(i === idx));
    });
    tabBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));
    draw();
  }

  // Observe desktop scrolly steps
  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = stepBtns.indexOf(entry.target as HTMLButtonElement);
            if (idx >= 0) activateStep(idx);
          }
        });
      },
      { threshold: 0.55 }
    );
    stepBtns.forEach((b) => io.observe(b));
    signal.addEventListener('abort', () => io.disconnect());
  }

  function draw() {
    const w = 620;
    const h = 340;
    const padL = 42;
    const padR = 16;
    const padT = 28;
    const padB = 34;

    const totals = years.map((y) =>
      series.reduce((sum, s) => (visibleSeries.has(s.key) ? sum + y[s.key] : sum), 0)
    );
    const maxY = displayMode === 'share' ? 100 : Math.max(4, ...totals);
    const yS = scaleLinear(0, maxY, h - padB, padT);

    const plotW = w - padL - padR;
    const colGap = 14;
    const colW = Math.max(18, (plotW - colGap * (years.length - 1)) / Math.max(1, years.length));

    const chartSvg = svg('svg', {
      viewBox: `0 0 ${w} ${h}`,
      style: 'width:100%;height:auto;display:block;',
      role: 'img',
      'aria-label': 'Stacked column chart of multi-year repository output by programming stack',
    });

    // Diagonal hatch pattern for current year in progress
    const defs = svg('defs');
    const pat = svg('pattern', { id: 'ghHatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.appendChild(svg('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'var(--paper)', 'stroke-width': 2.2, opacity: '0.55' }));
    defs.appendChild(pat);
    chartSvg.appendChild(defs);

    // Y ticks
    const ticks = displayMode === 'share' ? [0, 25, 50, 75, 100] : [0, Math.round(maxY / 2), maxY];
    ticks.forEach((t) => {
      const ty = yS(t);
      chartSvg.appendChild(svg('line', { x1: padL, y1: ty, x2: w - padR, y2: ty, stroke: 'var(--rule)' }));
      chartSvg.appendChild(
        svg('text', {
          x: padL - 8,
          y: ty + 4,
          'text-anchor': 'end',
          class: 'svg-micro',
          text: displayMode === 'share' ? `${t}%` : fmt(t),
        })
      );
    });

    years.forEach((yr, yIdx) => {
      const x = padL + yIdx * (colW + colGap);
      const yrTotal = totals[yIdx];
      let acc = 0;

      series.forEach((s) => {
        if (!visibleSeries.has(s.key)) return;
        const rawVal = yr[s.key];
        if (rawVal <= 0) return;
        const val = displayMode === 'share' ? (yrTotal > 0 ? (rawVal / yrTotal) * 100 : 0) : rawVal;
        const y0 = yS(acc);
        const y1 = yS(acc + val);
        const barH = Math.max(1, y0 - y1);
        acc += val;

        const focused = isFocusedSeries(s.key);
        const rect = svg('rect', {
          x: x.toFixed(1),
          y: y1.toFixed(1),
          width: colW.toFixed(1),
          height: barH.toFixed(1),
          fill: s.color,
          opacity: focused ? '1' : '0.22',
          tabindex: 0,
          role: 'graphics-symbol',
          'aria-label': `${yr.year} ${s.label}: ${rawVal} repos`,
        });

        const showTip = (e?: PointerEvent) => {
          const pct = yrTotal > 0 ? Math.round((rawVal / yrTotal) * 100) : 0;
          const sub = `${pct}% of ${yr.year} output (${yrTotal} total)`;
          if (e) tt.show(`${yr.year} · ${s.label}`, `${rawVal} repos`, sub, e.clientX, e.clientY);
          else tt.showForEl(rect, `${yr.year} · ${s.label}`, `${rawVal} repos`, sub);
        };
        rect.addEventListener('pointerenter', (e) => showTip(e as PointerEvent));
        rect.addEventListener('pointermove', (e) => tt.move((e as PointerEvent).clientX, (e as PointerEvent).clientY));
        rect.addEventListener('pointerleave', () => tt.hide());
        rect.addEventListener('focus', () => showTip());
        rect.addEventListener('blur', () => tt.hide());
        chartSvg.appendChild(rect);

        if (yr.isCurrent) {
          chartSvg.appendChild(
            svg('rect', {
              x: x.toFixed(1),
              y: y1.toFixed(1),
              width: colW.toFixed(1),
              height: barH.toFixed(1),
              fill: 'url(#ghHatch)',
              style: 'pointer-events:none;',
            })
          );
        }
      });

      // Top total label
      if (yrTotal > 0 && displayMode === 'abs') {
        chartSvg.appendChild(
          svg('text', {
            x: (x + colW / 2).toFixed(1),
            y: (yS(yrTotal) - 6).toFixed(1),
            'text-anchor': 'middle',
            class: 'svg-micro',
            text: String(yrTotal),
          })
        );
      }

      chartSvg.appendChild(
        svg('text', {
          x: (x + colW / 2).toFixed(1),
          y: h - 10,
          'text-anchor': 'middle',
          class: 'svg-micro',
          text: yr.year,
        })
      );
    });

    host.innerHTML = '';
    host.appendChild(chartSvg);
  }

  renderFigureCaption('cap06', {
    fig: 'Figure 06',
    caption: 'Annual repository creation output stacked by primary programming languages and community forks (* indicates current year).',
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Year' },
      ...series.map((s) => ({ label: s.label, num: true })),
      { label: 'Total', num: true },
    ],
    rows: years.map((y) => [y.year, y.s1, y.s2, y.s3, y.s4, y.total]),
  });

  draw();
  return { reveal: () => {} };
}

/* ============================================================================
   SPREAD 07 — FULL-WIDTH DUAL-MODE CODING CADENCE MATRIX HEATMAP
   ============================================================================ */
export function renderHeatmap(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart07');
  const slider = document.getElementById('hmThreshold') as HTMLInputElement | null;
  const sliderVal = document.getElementById('hmThresholdVal');
  const liveCount = document.getElementById('hmLiveCount');
  const modeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-hm-mode]'));
  if (!host || !slider || !sliderVal || !liveCount) return;

  let hmMode: 'dayHour' | 'eventDay' = 'dayHour';
  let sortCol = -1; // -1 preserves natural weekday / event order
  let sortDir: 'asc' | 'desc' = 'desc';
  let threshold = 0;

  function activeMatrix(): HeatmapMatrix {
    return hmMode === 'dayHour' ? metrics.heatmaps.dayHour : metrics.heatmaps.eventDay;
  }

  function cellScaleColors(val: number, maxRef: number): { bg: string; fg: string } {
    const ratio = maxRef > 0 ? val / maxRef : 0;
    if (val === 0) return { bg: 'var(--violet-100)', fg: 'var(--ink)' };
    if (ratio < 0.2) return { bg: 'var(--violet-200)', fg: 'var(--ink)' };
    if (ratio < 0.4) return { bg: 'var(--violet-300)', fg: 'var(--ink)' };
    if (ratio < 0.65) return { bg: 'var(--violet-400)', fg: 'var(--on-violet)' };
    if (ratio < 0.85) return { bg: 'var(--violet-500)', fg: 'var(--white)' };
    return { bg: 'var(--violet-600)', fg: 'var(--white)' };
  }

  function syncSliderMax() {
    const mat = activeMatrix();
    const maxS = Math.max(5, mat.maxCell);
    slider!.max = String(maxS);
    if (threshold > maxS) threshold = 0;
    slider!.value = String(threshold);
    sliderVal!.textContent = String(threshold);
  }

  function draw() {
    const mat = activeMatrix();
    const lastColIdx = mat.cols.length - 1;
    const rows = [...mat.rows];
    if (sortCol >= 0) {
      rows.sort((a, b) => (sortDir === 'desc' ? b.vals[sortCol] - a.vals[sortCol] : a.vals[sortCol] - b.vals[sortCol]));
    }

    const thead = el(
      'thead',
      {},
      el('tr', {}, [
        el('th', { class: 'hm-sector-col', scope: 'col', text: hmMode === 'dayHour' ? 'Weekday' : 'Activity type' }),
        ...mat.cols.map((colName, cIdx) => {
          const isSorted = sortCol === cIdx;
          const btn = el('button', { type: 'button', class: 'sort-btn' }, [
            document.createTextNode(`${colName} `),
            el('span', { 'aria-hidden': 'true', text: isSorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕' }),
          ]);
          btn.addEventListener('click', () => {
            if (sortCol === cIdx) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
            else {
              sortCol = cIdx;
              sortDir = 'desc';
            }
            draw();
          });
          return el(
            'th',
            {
              scope: 'col',
              class: cIdx === lastColIdx ? 'hm-global-col' : '',
              'aria-sort': isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none',
            },
            btn
          );
        }),
      ])
    );

    const gridButtons: HTMLButtonElement[][] = [];
    let aboveCount = 0;
    const totalCells = rows.length * mat.cols.length;

    const tbody = el(
      'tbody',
      {},
      rows.map((row, rIdx) => {
        const rowBtns: HTMLButtonElement[] = [];
        gridButtons.push(rowBtns);

        const cells = row.vals.map((val, cIdx) => {
          const isTotal = cIdx === lastColIdx;
          const { bg, fg } = cellScaleColors(val, isTotal ? mat.maxTotal : mat.maxCell);
          const below = !isTotal && val < threshold;
          if (!below) aboveCount++;

          const btn = el('button', {
            type: 'button',
            class: `hm-cell-btn${below ? ' is-below' : ''}`,
            style: `background:${bg};color:${fg};`,
            'aria-label': `${row.label}, ${mat.cols[cIdx]}: ${val} ${mat.unit}`,
            text: String(val),
          });
          rowBtns.push(btn);

          const highlightCross = (on: boolean) => {
            gridButtons.forEach((rb, rr) => {
              rb.forEach((b, cc) => {
                b.classList.toggle('is-dim', on && rr !== rIdx && cc !== cIdx);
              });
            });
          };

          btn.addEventListener('pointerenter', (e) => {
            highlightCross(true);
            tt.show(`${row.label} · ${mat.cols[cIdx]}`, `${val} ${mat.unit}`, mat.title, e.clientX, e.clientY);
          });
          btn.addEventListener('pointermove', (e) => tt.move(e.clientX, e.clientY));
          btn.addEventListener('pointerleave', () => {
            highlightCross(false);
            tt.hide();
          });
          btn.addEventListener('focus', () => {
            highlightCross(true);
            tt.showForEl(btn, `${row.label} · ${mat.cols[cIdx]}`, `${val} ${mat.unit}`, mat.title);
          });
          btn.addEventListener('blur', () => {
            highlightCross(false);
            tt.hide();
          });
          btn.addEventListener('keydown', (e) => {
            let nr = rIdx;
            let nc = cIdx;
            if (e.key === 'ArrowRight') nc = Math.min(mat.cols.length - 1, cIdx + 1);
            else if (e.key === 'ArrowLeft') nc = Math.max(0, cIdx - 1);
            else if (e.key === 'ArrowDown') nr = Math.min(rows.length - 1, rIdx + 1);
            else if (e.key === 'ArrowUp') nr = Math.max(0, rIdx - 1);
            else return;
            e.preventDefault();
            gridButtons[nr]?.[nc]?.focus();
          });

          return el('td', { class: isTotal ? 'hm-global-col' : '' }, btn);
        });

        return el('tr', {}, [el('th', { scope: 'row', class: 'hm-row-label', text: row.label }), ...cells]);
      })
    );

    liveCount!.textContent = `${aboveCount} of ${totalCells} cells`;
    host!.innerHTML = '';
    host!.appendChild(
      el('div', { class: 'heatmap-scroll', role: 'region', 'aria-label': mat.title }, el('table', { class: 'heatmap-table' }, [thead, tbody]))
    );
    host!.appendChild(el('p', { class: 'mono-meta hm-mobile-cue', text: 'Swipe horizontally to inspect all columns →' }));
  }

  modeBtns.forEach((btn) => {
    const val = (btn.dataset.hmMode || 'dayHour') as 'dayHour' | 'eventDay';
    btn.setAttribute('aria-pressed', String(val === 'dayHour'));
    btn.addEventListener(
      'click',
      () => {
        hmMode = val;
        sortCol = -1;
        threshold = 0;
        modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        syncSliderMax();
        draw();
        capApi.refreshTable();
      },
      { signal }
    );
  });

  slider.addEventListener(
    'input',
    () => {
      threshold = parseInt(slider.value, 10) || 0;
      sliderVal.textContent = String(threshold);
      draw();
    },
    { signal }
  );

  const capApi = renderFigureCaption('cap07', {
    fig: 'Figure 07',
    caption: metrics.heatmaps.dayHour.caption,
    source: `Source: GitHub REST API · @${metrics.profile.login} (${metrics.heatmaps.usedPushFallback ? 'repository push timestamps' : `${metrics.heatmaps.eventSampleSize} recent public events`})`,
    cols: [
      { label: 'Row' },
      ...metrics.heatmaps.dayHour.cols.map((c) => ({ label: c, num: true })),
    ],
    getRows: () => activeMatrix().rows.map((r) => [r.label, ...r.vals]),
  });

  syncSliderMax();
  draw();
}

/* ============================================================================
   SPREAD 08 — 10×10 OPEN-SOURCE HYGIENE WAFFLE & DIVERGING SIGNAL BARS
   ============================================================================ */
export function renderWaffle(metrics: DashboardMetrics, tt: TooltipController, signal: AbortSignal) {
  const host = document.getElementById('chart08a');
  const filterHost = document.getElementById('waffleFilterGroup');
  const rotHost = document.getElementById('waffleRotStat');
  const stripHost = document.getElementById('evidenceStrip');
  if (!host || !filterHost || !rotHost) return;

  const { scopeOrder, scopes } = metrics.waffle;
  let activeScope = scopeOrder[0] || 'All repos';

  // Populate 3-column summary strip
  if (stripHost) {
    stripHost.innerHTML = '';
    metrics.evidenceStrip.forEach((item) => {
      stripHost.appendChild(
        el('div', {}, [
          el('span', { class: 'h3-sub num', style: 'font-size:34px;font-weight:400;display:block;margin-bottom:4px;', text: item.value }),
          el('span', { class: 'fig-text', text: item.label }),
        ])
      );
    });
  }

  filterHost.innerHTML = '';
  const btns = scopeOrder.map((name) => {
    const b = el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(name === activeScope), text: name });
    filterHost.appendChild(b);
    return { name, btn: b };
  });

  const cell = 24;
  const gap = 4;
  const size = 10 * cell + 9 * gap + 4;
  const wSvg = svg('svg', {
    viewBox: `0 0 ${size} ${size + 34}`,
    style: 'width:100%;max-width:300px;height:auto;display:block;',
    role: 'img',
    'aria-label': '10 by 10 waffle chart of repository open-source metadata hygiene',
  });

  const defs = svg('defs');
  const pat = svg('pattern', { id: 'waffleHatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
  pat.appendChild(svg('rect', { width: 6, height: 6, fill: 'var(--violet-tint)' }));
  pat.appendChild(svg('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'var(--violet-ink)', 'stroke-width': 1.5 }));
  defs.appendChild(pat);
  wSvg.appendChild(defs);

  const rects: SVGElement[] = [];
  for (let i = 0; i < 100; i++) {
    const col = i % 10;
    const row = 9 - Math.floor(i / 10);
    const r = svg('rect', {
      x: 2 + col * (cell + gap),
      y: 2 + row * (cell + gap),
      width: cell,
      height: cell,
      fill: 'var(--paper-raised)',
      stroke: 'var(--rule)',
      'stroke-width': 1,
    });
    r.style.transition = 'fill 260ms var(--ease-std)';
    wSvg.appendChild(r);
    rects.push(r);
  }

  // Legend below waffle
  const legY = size + 20;
  [
    { x: 2, fill: 'var(--violet)', label: 'Full' },
    { x: 84, fill: 'url(#waffleHatch)', label: 'Partial' },
    { x: 184, fill: 'var(--paper-raised)', label: 'Minimal' },
  ].forEach((l) => {
    wSvg.appendChild(svg('rect', { x: l.x, y: legY - 9, width: 10, height: 10, fill: l.fill, stroke: 'var(--ink)', 'stroke-width': 1 }));
    wSvg.appendChild(svg('text', { x: l.x + 15, y: legY, class: 'svg-micro', text: l.label }));
  });

  host.innerHTML = '';
  host.appendChild(wSvg);

  const rotNum = el('span', { class: 'rot-num-text is-active', text: '0' });
  rotHost.innerHTML = '';
  rotHost.appendChild(el('div', { class: 'rot-num-anchor' }, rotNum));

  function update(scopeName: string) {
    activeScope = scopeName;
    const data = scopes[scopeName] || { n: 0, full: 0, partial: 0, minimal: 100 };
    btns.forEach(({ name, btn }) => btn.setAttribute('aria-pressed', String(name === scopeName)));

    rects.forEach((r, idx) => {
      let tier: 'Full metadata' | 'Partial metadata' | 'Minimal metadata';
      if (idx < data.full) {
        r.setAttribute('fill', 'var(--violet)');
        r.setAttribute('stroke', 'var(--violet)');
        tier = 'Full metadata';
      } else if (idx < data.full + data.partial) {
        r.setAttribute('fill', 'url(#waffleHatch)');
        r.setAttribute('stroke', 'var(--violet-ink)');
        tier = 'Partial metadata';
      } else {
        r.setAttribute('fill', 'var(--paper-raised)');
        r.setAttribute('stroke', 'var(--rule)');
        tier = 'Minimal metadata';
      }
      r.onpointerenter = (e) => {
        const pct = tier === 'Full metadata' ? data.full : tier === 'Partial metadata' ? data.partial : data.minimal;
        tt.show(`${scopeName} (n=${data.n})`, `${pct}% ${tier}`, 'Description + License + Topics/Homepage', e.clientX, e.clientY);
      };
      r.onpointermove = (e) => tt.move(e.clientX, e.clientY);
      r.onpointerleave = () => tt.hide();
    });

    rotNum.textContent = `${data.full}%`;
    capApi.refreshTable();
  }

  btns.forEach(({ name, btn }) => btn.addEventListener('click', () => update(name), { signal }));

  const capApi = renderFigureCaption('cap08a', {
    fig: 'Figure 08A',
    caption: '10×10 waffle lattice measuring repository documentation, license, and topic completeness.',
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Hygiene level' },
      { label: 'Share (%)', num: true },
    ],
    getRows: () => {
      const d = scopes[activeScope];
      if (!d) return [];
      return [
        ['Full (Description + License + Topics/Homepage)', d.full],
        ['Partial (1–2 metadata attributes)', d.partial],
        ['Minimal (No description/license/topics)', d.minimal],
      ];
    },
  });

  update(activeScope);
}

export function renderDiverging(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart08b');
  if (!host) return { reveal: () => {} };

  let sortMode: 'original' | 'score' = 'original';
  const bucketColors = [
    'var(--vermilion)',
    'var(--vermilion-tint)',
    'var(--neutral-data)',
    'var(--violet-tint)',
    'var(--violet)',
  ];

  function getRows() {
    const list = [...metrics.diverging];
    if (sortMode === 'score') list.sort((a, b) => (b.netPositive ?? -1) - (a.netPositive ?? -1));
    return list;
  }

  function draw() {
    const rows = getRows();
    const w = 580;
    const rowH = 56;
    const topPad = 24;
    const h = topPad + rows.length * rowH + 10;
    const midX = w * 0.5;
    const halfSpan = w * 0.43;

    const chartSvg = svg('svg', {
      viewBox: `0 0 ${w} ${h}`,
      style: 'width:100%;height:auto;display:block;',
      role: 'img',
      'aria-label': 'Diverging bars of engineering craft and open-source signals',
    });

    // Midline
    chartSvg.appendChild(svg('line', { x1: midX, y1: topPad - 6, x2: midX, y2: h - 4, stroke: 'var(--ink)', 'stroke-width': 1 }));
    chartSvg.appendChild(svg('text', { x: midX - 10, y: 12, 'text-anchor': 'end', class: 'svg-micro', text: '← Gap / Unmet' }));
    chartSvg.appendChild(svg('text', { x: midX + 10, y: 12, 'text-anchor': 'start', class: 'svg-micro', text: 'Strong / Covered →' }));

    rows.forEach((row, idx) => {
      const yBase = topPad + idx * rowH;
      chartSvg.appendChild(svg('text', { x: 2, y: yBase + 14, class: 'svg-label', style: 'font-size:12.5px;', text: row.text }));
      chartSvg.appendChild(
        svg('text', {
          x: w - 2,
          y: yBase + 14,
          'text-anchor': 'end',
          style: 'font-size:12px;font-weight:600;fill:var(--violet-ink);',
          text: row.netPositive === null ? '—' : `${row.netPositive}%`,
        })
      );
      if (row.netPositive === null) {
        chartSvg.appendChild(svg('text', { x: midX + 10, y: yBase + 36, class: 'svg-micro', text: row.detail }));
        return;
      }

      const barY = yBase + 22;
      const barH = 18;
      const [sn, mn, nt, mp, sp] = row.vals;
      const negTotal = sn + mn + nt / 2;
      let cursor = midX - (negTotal / 100) * halfSpan;

      row.vals.forEach((v, bIdx) => {
        if (v <= 0) return;
        const bw = (v / 100) * halfSpan;
        const r = svg('rect', {
          x: cursor.toFixed(1),
          y: barY,
          width: bw.toFixed(1),
          height: barH,
          fill: bucketColors[bIdx],
        });
        r.addEventListener('pointerenter', (e) => {
          tt.show(row.text, `${row.netPositive}% ${row.positiveLabel}`, row.detail, e.clientX, e.clientY);
        });
        r.addEventListener('pointermove', (e) => tt.move(e.clientX, e.clientY));
        r.addEventListener('pointerleave', () => tt.hide());
        chartSvg.appendChild(r);
        cursor += bw;
      });
    });

    host.innerHTML = '';
    host.appendChild(chartSvg);
  }

  const btns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-likert-sort]'));
  btns.forEach((btn) => {
    const val = (btn.dataset.likertSort || 'original') as 'original' | 'score';
    btn.setAttribute('aria-pressed', String(val === 'original'));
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

  const capApi = renderFigureCaption('cap08b', {
    fig: 'Figure 08B',
    caption: 'Diverging breakdown of pull-request merge rate, originality, licensing, descriptions, and active maintenance.',
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Signal' },
      { label: 'Positive (%)', num: true },
      { label: 'Detail' },
    ],
    getRows: () => getRows().map((r) => [r.text, r.netPositive ?? '—', r.detail]),
  });

  draw();
  return { reveal: () => {} };
}

/* ============================================================================
   SPREAD 09 — DUAL-MODE MULTI-SHAPE SCATTER PLOT + LIVE OLS REGRESSION
   ============================================================================ */
export function renderScatter(
  metrics: DashboardMetrics,
  tt: TooltipController,
  signal: AbortSignal
) {
  const host = document.getElementById('chart09');
  const catHost = document.getElementById('scatterSectors');
  const slider = document.getElementById('scatterMinScore') as HTMLInputElement | null;
  const sliderVal = document.getElementById('scatterMinVal');
  const trendToggle = document.getElementById('scatterTrendToggle') as HTMLInputElement | null;
  const slopeReadout = document.getElementById('scatterSlopeReadout');
  const r2Readout = document.getElementById('scatterR2Readout');
  const slopeInline = document.querySelector('[data-slope]');
  const axisBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-scatter-axis]'));
  const chartTitleEl = document.getElementById('scatterChartTitle');

  if (!host || !catHost || !slider || !sliderVal || !trendToggle) return;

  const { categories, points } = metrics.scatter;
  if (points.length === 0) {
    host.innerHTML = '';
    host.appendChild(el('div', { class: 'empty-state', text: 'Not enough public repositories to compute scatter regression.' }));
    return;
  }

  let axisMode: 'health' | 'size' = 'health';
  let minX = 0;
  let showTrend = true;
  const activeCats = new Set<string>(categories.map((c) => c.name));

  slider.value = '0';
  sliderVal.textContent = '0';
  trendToggle.checked = true;

  // Category toggles
  catHost.innerHTML = '';
  categories.forEach((cat) => {
    const swatchCls = cat.shape === 'hollow' ? 'legend-swatch legend-swatch--hollow' : 'legend-swatch';
    const swStyle =
      cat.shape === 'hollow'
        ? `border:2px solid ${cat.color};background:transparent;`
        : `background:${cat.color};`;
    const btn = el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': 'true' }, [
      el('span', { class: swatchCls, style: swStyle }),
      document.createTextNode(cat.name),
    ]);
    btn.addEventListener(
      'click',
      () => {
        if (activeCats.has(cat.name) && activeCats.size > 1) activeCats.delete(cat.name);
        else activeCats.add(cat.name);
        btn.setAttribute('aria-pressed', String(activeCats.has(cat.name)));
        draw();
      },
      { signal }
    );
    catHost.appendChild(btn);
  });

  function computeOLS(pts: Array<{ x: number; y: number }>) {
    if (pts.length < 2) return null;
    const n = pts.length;
    const meanX = pts.reduce((s, p) => s + p.x, 0) / n;
    const meanY = pts.reduce((s, p) => s + p.y, 0) / n;
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (const p of pts) {
      const dx = p.x - meanX;
      const dy = p.y - meanY;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }
    if (denX === 0) return null;
    const slope = num / denX;
    const intercept = meanY - slope * meanX;
    const r2 = denY > 0 ? Math.min(1, Math.max(0, (num * num) / (denX * denY))) : 0;
    return { slope, intercept, r2 };
  }

  function drawMarker(shape: string, cx: number, cy: number, color: string, active: boolean): SVGElement {
    const common = {
      opacity: active ? '0.92' : '0.16',
      stroke: shape === 'hollow' ? color : 'var(--paper)',
      'stroke-width': shape === 'hollow' ? 2 : 1.2,
    };
    if (shape === 'square') {
      return svg('rect', { x: cx - 5.5, y: cy - 5.5, width: 11, height: 11, fill: color, ...common });
    }
    if (shape === 'triangle') {
      return svg('polygon', { points: `${cx},${cy - 7} ${cx + 6.5},${cy + 5.5} ${cx - 6.5},${cy + 5.5}`, fill: color, ...common });
    }
    if (shape === 'diamond') {
      return svg('polygon', { points: `${cx},${cy - 7} ${cx + 6.5},${cy} ${cx},${cy + 7} ${cx - 6.5},${cy}`, fill: color, ...common });
    }
    if (shape === 'hollow') {
      return svg('circle', { cx, cy, r: 5.5, fill: 'var(--paper)', ...common });
    }
    return svg('circle', { cx, cy, r: 5.5, fill: color, ...common });
  }

  function draw() {
    const w = 620;
    const h = 380;
    const padL = 52;
    const padR = 24;
    const padT = 20;
    const padB = 42;

    const getX = (p: (typeof points)[number]) => (axisMode === 'health' ? p.healthScore : p.logSize);
    const getY = (p: (typeof points)[number]) => (axisMode === 'health' ? p.impactScore : p.impactScore);

    if (chartTitleEl) {
      chartTitleEl.textContent =
        axisMode === 'health'
          ? `Community impact index (y) vs repository health score (x), top ${points.length} repos`
          : `Community impact index (y) vs log codebase size index (x), top ${points.length} repos`;
    }

    const xS = scaleLinear(0, 100, padL, w - padR);
    const yS = scaleLinear(0, 100, h - padB, padT);

    const chartSvg = svg('svg', {
      viewBox: `0 0 ${w} ${h}`,
      style: 'width:100%;height:auto;display:block;',
      role: 'img',
      'aria-label': `Scatter plot with OLS regression across ${points.length} repositories`,
    });

    // Gridlines
    [0, 25, 50, 75, 100].forEach((t) => {
      const gx = xS(t);
      const gy = yS(t);
      chartSvg.appendChild(svg('line', { x1: gx, y1: padT, x2: gx, y2: h - padB, stroke: 'var(--rule)', 'stroke-dasharray': t === 0 ? undefined : '2 3' }));
      chartSvg.appendChild(svg('line', { x1: padL, y1: gy, x2: w - padR, y2: gy, stroke: 'var(--rule)', 'stroke-dasharray': t === 0 ? undefined : '2 3' }));
      chartSvg.appendChild(svg('text', { x: gx, y: h - padB + 16, 'text-anchor': 'middle', class: 'svg-micro', text: String(t) }));
      chartSvg.appendChild(svg('text', { x: padL - 8, y: gy + 4, 'text-anchor': 'end', class: 'svg-micro', text: String(t) }));
    });

    // Axis labels
    chartSvg.appendChild(
      svg('text', {
        x: (padL + w - padR) / 2,
        y: h - 6,
        'text-anchor': 'middle',
        class: 'svg-micro',
        text: axisMode === 'health' ? 'Repository Health & Hygiene Score (0–100) →' : 'Relative Codebase Size Index (log KB, 0–100) →',
      })
    );
    chartSvg.appendChild(
      svg('text', {
        x: 14,
        y: (padT + h - padB) / 2,
        transform: `rotate(-90 14 ${(padT + h - padB) / 2})`,
        'text-anchor': 'middle',
        class: 'svg-micro',
        text: 'Community Impact Index (log ★ + forks) →',
      })
    );

    const activeCoords: Array<{ x: number; y: number }> = [];
    const catLookup = new Map(categories.map((c) => [c.name, c]));

    const activeFocusEls: SVGElement[] = [];

    points.forEach((p) => {
      const xv = getX(p);
      const yv = getY(p);
      const isAct = activeCats.has(p.category) && xv >= minX;
      if (isAct) activeCoords.push({ x: xv, y: yv });

      const catMeta = catLookup.get(p.category) || categories[0];
      const cx = xS(xv);
      const cy = yS(yv);
      const marker = drawMarker(catMeta.shape, cx, cy, catMeta.color, isAct);
      if (isAct) {
        marker.setAttribute('tabindex', '0');
        marker.setAttribute('role', 'graphics-symbol');
        marker.setAttribute('aria-label', `${p.name} (${p.language}): health ${p.healthScore}, impact ${p.impactScore}, ${p.stars} stars`);
        activeFocusEls.push(marker);
      }

      const showTip = (e?: PointerEvent) => {
        const sub = `${fmtCompact(p.stars)} ★ · ${fmtCompact(p.forks)} forks · ${fmt(p.sizeKb)} KB · Health ${p.healthScore}/100`;
        if (e) tt.show(`${p.language} · ${p.name}`, `Impact ${p.impactScore} / 100`, sub, e.clientX, e.clientY);
        else tt.showForEl(marker, `${p.language} · ${p.name}`, `Impact ${p.impactScore} / 100`, sub);
      };
      marker.addEventListener('pointerenter', (e) => showTip(e as PointerEvent));
      marker.addEventListener('pointermove', (e) => tt.move((e as PointerEvent).clientX, (e as PointerEvent).clientY));
      marker.addEventListener('pointerleave', () => tt.hide());
      marker.addEventListener('focus', () => showTip());
      marker.addEventListener('blur', () => tt.hide());
      chartSvg.appendChild(marker);
    });

    // Spatial keyboard nav across active points
    activeFocusEls.forEach((node, idx) => {
      node.addEventListener('keydown', (e) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'ArrowRight' || ke.key === 'ArrowUp') {
          ke.preventDefault();
          (activeFocusEls[(idx + 1) % activeFocusEls.length] as unknown as HTMLElement).focus();
        } else if (ke.key === 'ArrowLeft' || ke.key === 'ArrowDown') {
          ke.preventDefault();
          (activeFocusEls[(idx + activeFocusEls.length - 1) % activeFocusEls.length] as unknown as HTMLElement).focus();
        }
      });
    });

    // OLS trend line
    const ols = computeOLS(activeCoords);
    if (ols) {
      const sign = ols.slope >= 0 ? '+' : '−';
      const absSlope = Math.abs(ols.slope).toFixed(2);
      if (slopeReadout) slopeReadout.textContent = `${sign}${absSlope} pts per x-unit`;
      if (r2Readout) r2Readout.textContent = `R² ${ols.r2.toFixed(2)} (n = ${activeCoords.length})`;
      if (slopeInline) slopeInline.textContent = `${sign}${absSlope} impact pts`;

      if (showTrend) {
        const xMinLine = Math.max(0, minX);
        const xMaxLine = 100;
        const y0 = Math.max(0, Math.min(100, ols.intercept + ols.slope * xMinLine));
        const y1 = Math.max(0, Math.min(100, ols.intercept + ols.slope * xMaxLine));
        chartSvg.appendChild(
          svg('line', {
            x1: xS(xMinLine),
            y1: yS(y0),
            x2: xS(xMaxLine),
            y2: yS(y1),
            stroke: 'var(--ink)',
            'stroke-width': 2,
            'stroke-dasharray': '6 4',
          })
        );
      }
    } else {
      if (slopeReadout) slopeReadout.textContent = 'Insufficient points';
      if (r2Readout) r2Readout.textContent = `n = ${activeCoords.length}`;
    }

    host.innerHTML = '';
    host.appendChild(chartSvg);
    capApi.refreshTable();
  }

  axisBtns.forEach((btn) => {
    const val = (btn.dataset.scatterAxis || 'health') as 'health' | 'size';
    btn.setAttribute('aria-pressed', String(val === 'health'));
    btn.addEventListener(
      'click',
      () => {
        axisMode = val;
        axisBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      },
      { signal }
    );
  });

  slider.addEventListener(
    'input',
    () => {
      minX = parseInt(slider.value, 10) || 0;
      sliderVal.textContent = String(minX);
      draw();
    },
    { signal }
  );

  trendToggle.addEventListener(
    'change',
    () => {
      showTrend = trendToggle.checked;
      draw();
    },
    { signal }
  );

  const capApi = renderFigureCaption('cap09', {
    fig: 'Figure 09',
    caption: 'Interactive repository scatter plot with live client-side OLS linear regression across active points.',
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Repository' },
      { label: 'Language' },
      { label: 'Health', num: true },
      { label: 'Impact', num: true },
      { label: 'Size (KB)', num: true },
      { label: 'Stars', num: true },
    ],
    getRows: () =>
      points
        .filter((p) => activeCats.has(p.category) && (axisMode === 'health' ? p.healthScore : p.logSize) >= minX)
        .map((p) => [p.name, p.language, p.healthScore, p.impactScore, p.sizeKb, p.stars]),
  });

  draw();
}

/* ============================================================================
   SPREAD 10 — CONTRIBUTION VELOCITY MIX & SEARCHABLE REPOSITORY DIRECTORY
   ============================================================================ */
export function initVelocityBars(metrics: DashboardMetrics, tt: TooltipController) {
  const host = document.getElementById('chart10a');
  if (!host) return { reveal: () => {} };

  const { maxAll, labels, colors, values, counts, available } = metrics.velocityMix;
  if (counts.every((c) => c === 0)) {
    host.innerHTML = '';
    host.appendChild(
      el('div', {
        class: 'empty-state',
        text: available ? 'No recent public activity in these channels.' : 'Recent activity is unavailable from GitHub.',
      })
    );
    document.getElementById('cap10a')?.replaceChildren();
    return { reveal: () => {} };
  }
  const stage = el('div', { class: 'rot-bars-stage rot-bars-stage--outlook', role: 'group', 'aria-label': 'Contribution velocity mix' });
  const labelRow = el('div', { class: 'rot-bars-labels' });

  const bars = labels.map((lbl, idx) => {
    const fill = el('div', { class: 'rot-bar-fill', style: `background:${colors[idx]};` });
    const numBg = el('span', { class: 'rot-num-text is-active', text: `${values[idx]}%` });
    const anchorBg = el('div', { class: 'rot-num-anchor' }, numBg);

    const numFg = el('span', {
      class: 'rot-num-text is-active',
      text: `${values[idx]}%`,
      style: `color:${idx === 0 ? 'var(--on-violet)' : idx === 1 ? 'var(--on-vermilion)' : 'var(--on-magenta)'};`,
    });
    const anchorFg = el('div', { class: 'rot-num-anchor' }, numFg);
    const clip = el('div', { class: 'rot-bar-clip', 'aria-hidden': 'true' }, anchorFg);

    const btn = el('button', { type: 'button', class: 'rot-bar-btn', 'aria-label': `${lbl}: ${values[idx]}% (${counts[idx]})` }, [
      fill,
      anchorBg,
      clip,
    ]);
    btn.addEventListener('pointerenter', (e) => tt.show('Activity mix', `${values[idx]}% ${lbl}`, `${fmt(counts[idx])} tracked actions`, e.clientX, e.clientY));
    btn.addEventListener('pointermove', (e) => tt.move(e.clientX, e.clientY));
    btn.addEventListener('pointerleave', () => tt.hide());
    btn.addEventListener('focus', () => tt.showForEl(btn, 'Activity mix', `${values[idx]}% ${lbl}`, `${fmt(counts[idx])} tracked actions`));
    btn.addEventListener('blur', () => tt.hide());

    stage.appendChild(btn);
    labelRow.appendChild(el('span', { class: 'rot-bar-label', text: lbl }));
    return { fill, clip, ratio: Math.min(1, values[idx] / Math.max(10, maxAll)) };
  });

  host.innerHTML = '';
  host.appendChild(el('div', { class: 'rot-bars-wrap' }, [stage, labelRow]));

  renderFigureCaption('cap10a', {
    fig: 'Figure 10A',
    caption: 'Share of recent engineering contributions across code pushes, PRs/reviews, and issues/releases.',
    source: `Source: GitHub REST API · @${metrics.profile.login}`,
    cols: [
      { label: 'Activity channel' },
      { label: 'Share (%)', num: true },
      { label: 'Count', num: true },
    ],
    rows: labels.map((l, i) => [l, values[i], counts[i]]),
  });

  return {
    reveal: () => {
      bars.forEach((b) => {
        b.fill.style.transform = `scaleY(${b.ratio.toFixed(4)})`;
        b.clip.style.setProperty('--bar-ratio', b.ratio.toFixed(4));
      });
    },
  };
}

export function renderRepoDirectory(metrics: DashboardMetrics, signal: AbortSignal) {
  const host = document.getElementById('chart10b');
  const countEl = document.getElementById('repoCount');
  const searchInput = document.getElementById('repoSearch') as HTMLInputElement | null;
  const langFilterHost = document.getElementById('repoLangFilters');
  const csvBtn = document.getElementById('downloadCsvBtn');
  if (!host || !countEl || !searchInput || !langFilterHost || !csvBtn) return;

  const allRepos = metrics.directory.repos;
  const maxSize = Math.max(100, ...allRepos.map((r) => r.sizeKb));

  type RepoSortCol = 'name' | 'language' | 'stars' | 'forks' | 'sizeKb' | 'healthScore' | 'openIssues' | 'pushedTs';
  let searchQuery = '';
  let langFilter = 'All';
  let sortCol: RepoSortCol = 'stars';
  let sortDir: 'asc' | 'desc' = 'desc';
  let debounceTimer: number | null = null;

  searchInput.value = '';

  // Dynamic language filter buttons
  langFilterHost.innerHTML = '';
  const langOpts = ['All', ...metrics.directory.topLanguages];
  const langBtns = langOpts.map((lang) => {
    const b = el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(lang === 'All'), text: lang });
    b.addEventListener(
      'click',
      () => {
        langFilter = lang;
        langBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        draw();
      },
      { signal }
    );
    langFilterHost.appendChild(b);
    return b;
  });

  const cols: Array<{ key: RepoSortCol | 'trend'; label: string; num: boolean; nosort?: boolean }> = [
    { key: 'name', label: 'Repository', num: false },
    { key: 'language', label: 'Language', num: false },
    { key: 'stars', label: 'Stars', num: true },
    { key: 'forks', label: 'Forks', num: true },
    { key: 'sizeKb', label: 'Size (KB)', num: true },
    { key: 'healthScore', label: 'Health (%)', num: true },
    { key: 'openIssues', label: 'Issues', num: true },
    { key: 'pushedTs', label: 'Last Push', num: true },
    { key: 'trend', label: 'Activity', num: false, nosort: true },
  ];

  function getFilteredSorted(): DirectoryRepoRow[] {
    const q = searchQuery.trim().toLowerCase();
    return allRepos
      .filter((r) => langFilter === 'All' || r.language === langFilter)
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.language.toLowerCase().includes(q) ||
          r.topics.some((t) => t.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        const cmp = typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : Number(av) - Number(bv);
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }

  function makeSparkline(vals: number[]): SVGElement {
    const w = 92;
    const h = 24;
    const pad = 3;
    const maxV = Math.max(...vals, 5);
    const xS = scaleLinear(0, Math.max(1, vals.length - 1), pad, w - pad - 3);
    const yS = scaleLinear(0, maxV, h - pad, pad);
    const pts = vals.map((v, i) => `${xS(i).toFixed(1)},${yS(v).toFixed(1)}`).join(' ');
    const lx = xS(vals.length - 1);
    const ly = yS(vals[vals.length - 1]);
    return svg('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true', style: 'display:block;' }, [
      svg('polyline', { fill: 'none', stroke: 'var(--violet)', 'stroke-width': 1.5, points: pts }),
      svg('circle', { cx: lx, cy: ly, r: 2.5, fill: 'var(--violet)' }),
    ]);
  }

  function draw() {
    const rows = getFilteredSorted();
    countEl!.textContent = `Showing ${rows.length} of ${allRepos.length} repositories for @${metrics.profile.login}`;

    if (rows.length === 0) {
      const clearBtn = el('button', { type: 'button', class: 'fig-table-btn', text: 'Clear filters' });
      clearBtn.addEventListener('click', () => {
        searchQuery = '';
        searchInput!.value = '';
        langFilter = 'All';
        langBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0)));
        draw();
      });
      host!.innerHTML = '';
      host!.appendChild(
        el('div', { class: 'empty-state' }, [
          el('span', { text: `No repositories match "${searchQuery.trim() || langFilter}".` }),
          clearBtn,
        ])
      );
      return;
    }

    const scrollRegion = el('div', {
      class: 'market-table-scroll',
      tabindex: 0,
      role: 'region',
      'aria-label': 'Interactive Repository Directory table',
    });

    const thead = el(
      'thead',
      {},
      el(
        'tr',
        {},
        cols.map((c) => {
          if (c.nosort) return el('th', { scope: 'col', text: c.label });
          const sorted = sortCol === c.key;
          const btn = el('button', { type: 'button', class: 'sort-btn' }, [
            document.createTextNode(`${c.label} `),
            el('span', { 'aria-hidden': 'true', text: sorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕' }),
          ]);
          btn.addEventListener('click', () => {
            if (sortCol === c.key) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
            else {
              sortCol = c.key as RepoSortCol;
              sortDir = c.key === 'name' || c.key === 'language' ? 'asc' : 'desc';
            }
            draw();
          });
          return el(
            'th',
            {
              class: c.num ? 'is-num' : '',
              scope: 'col',
              'aria-sort': sorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none',
            },
            btn
          );
        })
      )
    );

    const tbody = el(
      'tbody',
      {},
      rows.map((r) => {
        const repoCell = el('td', {}, [
          el('a', {
            href: r.htmlUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'repo-link',
            text: r.name,
          }),
          r.fork || r.archived
            ? el('span', { class: 'repo-meta-inline', text: ` · ${r.archived ? 'Archived' : 'Fork'}` })
            : null,
          r.description
            ? el('span', {
                class: 'repo-desc-sub',
                text: r.description.length > 88 ? `${r.description.slice(0, 88)}…` : r.description,
              })
            : null,
        ]);

        return el('tr', {}, [
          repoCell,
          el('td', { style: 'color:var(--ink-2);', text: r.language }),
          el('td', { class: 'is-num', style: 'font-weight:500;', text: fmtCompact(r.stars) }),
          el('td', { class: 'is-num', text: fmtCompact(r.forks) }),
          el(
            'td',
            { class: 'is-num' },
            el('span', { class: 'inline-bar-cell' }, [
              el(
                'span',
                { class: 'inline-bar-track', 'aria-hidden': 'true' },
                el('span', { class: 'inline-bar-fill', style: `width:${Math.min(100, (r.sizeKb / maxSize) * 100)}%` })
              ),
              el('span', { text: fmtCompact(r.sizeKb) }),
            ])
          ),
          el(
            'td',
            { class: 'is-num' },
            el('span', { class: 'inline-bar-cell' }, [
              el(
                'span',
                { class: 'inline-bar-track', 'aria-hidden': 'true' },
                el('span', { class: 'inline-bar-fill', style: `width:${r.healthScore}%` })
              ),
              el('span', { text: String(r.healthScore) }),
            ])
          ),
          el('td', { class: 'is-num', text: fmt(r.openIssues) }),
          el('td', { class: 'is-num', style: 'color:var(--ink-2);', text: r.pushedAt }),
          el('td', {}, r.trend ? makeSparkline(r.trend) : el('span', { 'aria-label': 'No recent public events', text: '—' })),
        ]);
      })
    );

    scrollRegion.appendChild(el('table', { class: 'data-table' }, [thead, tbody]));
    host!.innerHTML = '';
    host!.appendChild(scrollRegion);
  }

  searchInput.addEventListener(
    'input',
    () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        searchQuery = searchInput.value;
        draw();
      }, 120);
    },
    { signal }
  );

  csvBtn.addEventListener(
    'click',
    () => {
      const rows = getFilteredSorted();
      const header = ['Repository', 'Language', 'Stars', 'Forks', 'Size_KB', 'Health_Score', 'Open_Issues', 'License', 'Type', 'Last_Push', 'URL'];
      const lines = [header.join(',')].concat(
        rows.map((r) =>
          [
            csvEscape(r.name),
            csvEscape(r.language),
            r.stars,
            r.forks,
            r.sizeKb,
            r.healthScore,
            r.openIssues,
            csvEscape(r.license),
            r.archived ? 'Archived' : r.fork ? 'Fork' : 'Original',
            csvEscape(r.pushedAt),
            csvEscape(r.htmlUrl),
          ].join(',')
        )
      );
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${metrics.profile.login}-github-analytics.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    { signal }
  );

  draw();
}

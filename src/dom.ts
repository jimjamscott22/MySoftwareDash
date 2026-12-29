export const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function fmt(val: number, dec = 0): string {
  return new Intl.NumberFormat('en-GB', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  }).format(val);
}

export function fmtCompact(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `${fmt(val / 1_000_000, 1)}M`;
  if (Math.abs(val) >= 10_000) return `${fmt(val / 1_000, 1)}k`;
  return fmt(val, 0);
}

export function scaleLinear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0 || 1;
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0);
}

type ChildNodeLike = Node | string | null | undefined | Array<Node | string | null | undefined>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | null | undefined> = {},
  children: ChildNodeLike = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') node.textContent = String(v);
    else if (k === 'class') node.className = String(v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  const flat = Array.isArray(children) ? children : [children];
  for (const child of flat) {
    if (child !== null && child !== undefined) {
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

export function svg(
  tag: string,
  attrs: Record<string, string | number | null | undefined> = {},
  children: Array<SVGElement | null | undefined> | SVGElement | null = []
): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (k === 'text') node.textContent = String(v);
    else node.setAttribute(k, String(v));
  }
  const flat = Array.isArray(children) ? children : children ? [children] : [];
  for (const child of flat) {
    if (child) node.appendChild(child);
  }
  return node;
}

export interface FigureCaptionOptions {
  fig: string;
  caption: string;
  source: string;
  cols: Array<{ label: string; num?: boolean }>;
  rows?: Array<Array<string | number>>;
  getRows?: () => Array<Array<string | number>>;
}

export function renderFigureCaption(targetId: string, opts: FigureCaptionOptions) {
  const host = document.getElementById(targetId);
  if (!host) return { refreshTable: () => {} };

  const tblId = `${targetId}-tbl`;
  const btn = el('button', {
    type: 'button',
    class: 'fig-table-btn',
    'aria-expanded': 'false',
    'aria-controls': tblId,
    text: 'Show data table ↓',
  });
  const wrap = el('div', { class: 'fig-table-wrap', id: tblId, hidden: true });

  function buildTable() {
    wrap.innerHTML = '';
    const rows = typeof opts.getRows === 'function' ? opts.getRows() : opts.rows || [];
    const thead = el(
      'thead',
      {},
      el(
        'tr',
        {},
        opts.cols.map((c) => el('th', { class: c.num ? 'is-num' : '', scope: 'col', text: c.label }))
      )
    );
    const tbody = el(
      'tbody',
      {},
      rows.map((r) =>
        el(
          'tr',
          {},
          r.map((cell, idx) =>
            el('td', { class: opts.cols[idx]?.num ? 'is-num' : '', text: String(cell) })
          )
        )
      )
    );
    wrap.appendChild(el('table', { class: 'data-table' }, [thead, tbody]));
  }

  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    if (!open) buildTable();
    btn.setAttribute('aria-expanded', String(!open));
    btn.textContent = open ? 'Show data table ↓' : 'Hide data table ↑';
    wrap.hidden = open;
  });

  const cap = el('div', { class: 'fig-caption' }, [
    el('div', { class: 'fig-meta' }, [
      el('span', { class: 'micro-upper', text: opts.fig }),
      el('span', { class: 'fig-text', text: opts.caption }),
      el('span', { class: 'mono-meta', text: opts.source }),
    ]),
    btn,
  ]);

  host.innerHTML = '';
  host.appendChild(cap);
  host.appendChild(wrap);

  return {
    refreshTable: () => {
      if (btn.getAttribute('aria-expanded') === 'true') buildTable();
    },
  };
}

export interface TooltipController {
  show: (cat: string, val: string, sub: string, x: number, y: number) => void;
  showForEl: (node: Element, cat: string, val: string, sub: string) => void;
  move: (x: number, y: number) => void;
  hide: () => void;
}

export function initTooltip(): TooltipController {
  const tt = document.getElementById('tt') as HTMLElement;
  const ttCat = document.getElementById('ttCat') as HTMLElement;
  const ttVal = document.getElementById('ttVal') as HTMLElement;
  const ttSub = document.getElementById('ttSub') as HTMLElement;
  let visible = false;

  function place(x: number, y: number) {
    const pad = 12;
    const rect = tt.getBoundingClientRect();
    let left = x + 14;
    let top = y - rect.height - 14;
    if (left + rect.width > window.innerWidth - pad) left = x - rect.width - 14;
    if (left < pad) left = pad;
    if (top < 48) top = y + 16;
    if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
    tt.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }

  function show(cat: string, val: string, sub: string, x: number, y: number) {
    ttCat.textContent = cat;
    ttVal.textContent = val;
    ttSub.textContent = sub;
    tt.hidden = false;
    tt.classList.add('is-visible');
    visible = true;
    place(x, y);
  }

  function showForEl(node: Element, cat: string, val: string, sub: string) {
    const r = node.getBoundingClientRect();
    show(cat, val, sub, r.left + r.width / 2, r.top);
  }

  function move(x: number, y: number) {
    if (visible) place(x, y);
  }

  function hide() {
    if (!visible) return;
    visible = false;
    tt.classList.remove('is-visible');
    tt.hidden = true;
  }

  return { show, showForEl, move, hide };
}

export function countUp(node: HTMLElement): void {
  const target = parseFloat(node.dataset.countup || '0');
  const decimals = parseInt(node.dataset.decimals || '0', 10);
  const compact = node.dataset.compact === 'true';

  const formatNum = (v: number) => (compact ? fmtCompact(Math.round(v)) : fmt(v, decimals));

  if (REDUCED_MOTION || Number.isNaN(target)) {
    node.textContent = formatNum(target);
    return;
  }
  const dur = 680;
  const start = performance.now();
  function tick(now: number) {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = formatNum(target * eased);
    if (t < 1) requestAnimationFrame(tick);
    else node.textContent = formatNum(target);
  }
  requestAnimationFrame(tick);
}

export function csvEscape(value: string | number): string {
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

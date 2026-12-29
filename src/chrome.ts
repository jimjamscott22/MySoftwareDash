import { SECTIONS } from './analytics';
import { el, fmt, REDUCED_MOTION, type TooltipController } from './dom';
import { getGitHubToken, hasGitHubToken, setGitHubToken, verifyGitHubToken } from './github';
import type { GitHubRateLimit } from './types';

export interface PagerController {
  getActive: () => number;
  jumpTo: (idx: number) => void;
  isDropdownOpen: () => boolean;
  closeDropdown: (returnFocus: boolean) => void;
}

export function initPager(): PagerController {
  const folioL = document.getElementById('bandFolioLeft');
  const folioR = document.getElementById('bandFolioRight');
  const bandTitle = document.getElementById('bandTitle');
  const pagerCircle = document.getElementById('pagerCircle');
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.pager-link'));
  const mobileNum = document.getElementById('pagerMobileNum');
  const prevBtn = document.getElementById('pagerPrev');
  const nextBtn = document.getElementById('pagerNext');
  const toggleBtn = document.getElementById('pagerToggle');
  const dropdown = document.getElementById('pagerMenu');
  const dropdownList = document.getElementById('pagerDropdownList');
  const spreadEls = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];

  let activeIdx = 0;
  let titleTimer: number | null = null;

  // Populate mobile dropdown
  if (dropdownList) {
    dropdownList.innerHTML = '';
    SECTIONS.forEach((s, i) => {
      const a = el('a', {
        href: `#${s.id}`,
        'data-dd-sec': i,
        'aria-current': i === 0 ? 'true' : null,
      }, [
        el('span', { class: 'num', text: s.num }),
        document.createTextNode(s.short),
      ]);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        closeDropdown(false);
        jumpTo(i);
      });
      dropdownList.appendChild(el('li', {}, a));
    });
  }

  function setActive(idx: number) {
    const clamped = Math.max(0, Math.min(SECTIONS.length - 1, idx));
    if (clamped === activeIdx && bandTitle?.textContent === SECTIONS[clamped].short) return;
    activeIdx = clamped;
    const sec = SECTIONS[clamped];

    if (folioL) folioL.textContent = sec.folioL;
    if (folioR) folioR.textContent = sec.folioR;
    if (mobileNum) mobileNum.textContent = sec.num;

    if (bandTitle) {
      if (REDUCED_MOTION) {
        bandTitle.textContent = sec.short;
      } else {
        bandTitle.classList.add('is-fading');
        if (titleTimer) window.clearTimeout(titleTimer);
        titleTimer = window.setTimeout(() => {
          bandTitle.textContent = sec.short;
          bandTitle.classList.remove('is-fading');
        }, 120);
      }
    }

    links.forEach((a, i) => {
      if (i === clamped) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });

    if (pagerCircle) {
      pagerCircle.style.transform = `translateX(${clamped * 24 + 2}px)`;
    }

    dropdownList?.querySelectorAll('a').forEach((a, i) => {
      if (i === clamped) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }

  function jumpTo(idx: number) {
    const clamped = Math.max(0, Math.min(SECTIONS.length - 1, idx));
    const target = spreadEls[clamped];
    if (!target) return;
    setActive(clamped);
    target.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'start' });
    const heading = target.querySelector<HTMLElement>('h1, h2');
    if (heading) {
      window.setTimeout(() => heading.focus({ preventScroll: true }), REDUCED_MOTION ? 0 : 280);
    }
  }

  function isDropdownOpen(): boolean {
    return Boolean(dropdown && !dropdown.hidden);
  }

  function closeDropdown(returnFocus: boolean) {
    if (!dropdown || !toggleBtn) return;
    dropdown.hidden = true;
    toggleBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) toggleBtn.focus();
  }

  links.forEach((a, idx) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      jumpTo(idx);
    });
  });

  prevBtn?.addEventListener('click', () => jumpTo(activeIdx - 1));
  nextBtn?.addEventListener('click', () => jumpTo(activeIdx + 1));
  toggleBtn?.addEventListener('click', () => {
    if (!dropdown) return;
    const open = !dropdown.hidden;
    dropdown.hidden = open;
    toggleBtn.setAttribute('aria-expanded', String(!open));
  });

  // Track visible section on scroll
  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        entries.forEach((e) => {
          if (e.isIntersecting && e.intersectionRatio > bestRatio) {
            bestRatio = e.intersectionRatio;
            bestIdx = parseInt((e.target as HTMLElement).dataset.secIndex || '-1', 10);
          }
        });
        if (bestIdx >= 0) setActive(bestIdx);
      },
      { threshold: [0.2, 0.45, 0.7] }
    );
    spreadEls.forEach((s) => io.observe(s));
  }

  setActive(0);

  return {
    getActive: () => activeIdx,
    jumpTo,
    isDropdownOpen,
    closeDropdown,
  };
}

export const THEMES = [
  { id: 'lavender-press', name: 'Lavender Press', desc: 'The house edition: violet masthead, lilac stock, vermilion signal.' },
  { id: 'newsprint', name: 'Newsprint', desc: 'Warm uncoated stock, black masthead, cobalt and brick inks.' },
  { id: 'night-edition', name: 'Night Edition', desc: 'Charcoal pages and an amber masthead for after-hours reading.' },
  { id: 'gazette-mono', name: 'Gazette Mono', desc: 'Black on white; greys carry the data, labels carry the meaning.' },
  { id: 'swiss-poster', name: 'Swiss Poster', desc: 'International Style red and black with one cobalt counterpoint.' },
  { id: 'forest-ochre', name: 'Forest & Ochre', desc: 'Field-guide greens, ochre and rust on oat-coloured paper.' },
  { id: 'riso-pastel', name: 'Riso Pastel', desc: 'Two-drum risograph: fluoro pink and medium blue on cream.' },
] as const;

export interface ThemePanelController {
  isOpen: () => boolean;
  open: (opts?: { focusPat?: boolean }) => void;
  close: () => void;
  syncRateLimit: (rateLimit: GitHubRateLimit | null, authenticated: boolean) => void;
}

export function initThemePanel(
  pager: PagerController,
  tt: TooltipController,
  options: { onTokenChange?: (authenticated: boolean) => void } = {}
): ThemePanelController {
  const STORAGE_KEY = 'folio.theme.v1';
  const DEFAULT_THEME = 'lavender-press';
  const panel = document.getElementById('themePanel') as HTMLDialogElement;
  const inner = document.getElementById('themePanelInner') as HTMLElement;
  const panelBody = panel.querySelector<HTMLElement>('.theme-panel-body');
  const btn = document.getElementById('themePanelBtn') as HTMLButtonElement;
  const closeBtn = document.getElementById('themePanelClose') as HTMLButtonElement;
  const list = document.getElementById('themeList') as HTMLElement;
  const resetBtn = document.getElementById('themeReset') as HTMLButtonElement;
  const storageNote = document.getElementById('themeStorageNote');
  const statusEl = document.getElementById('themeStatus');
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  // Optional GitHub PAT controls
  const patForm = document.getElementById('githubPatForm') as HTMLFormElement | null;
  const patInput = document.getElementById('githubPatInput') as HTMLInputElement | null;
  const patToggle = document.getElementById('githubPatToggle') as HTMLButtonElement | null;
  const patSave = document.getElementById('githubPatSave') as HTMLButtonElement | null;
  const patClear = document.getElementById('githubPatClear') as HTMLButtonElement | null;
  const patQuota = document.getElementById('githubPatQuota');
  const patFeedback = document.getElementById('githubPatFeedback');

  let verifyCtrl: AbortController | null = null;

  function setPatFeedback(text: string, tone: 'neutral' | 'active' | 'error' = 'neutral') {
    if (!patFeedback) return;
    patFeedback.textContent = text;
    patFeedback.classList.remove('is-active', 'is-error');
    if (tone === 'active') patFeedback.classList.add('is-active');
    else if (tone === 'error') patFeedback.classList.add('is-error');
  }

  function setPatVisibility(visible: boolean) {
    if (!patInput || !patToggle) return;
    patInput.type = visible ? 'text' : 'password';
    patToggle.textContent = visible ? 'Hide' : 'Show';
    patToggle.setAttribute('aria-pressed', String(visible));
    patToggle.setAttribute(
      'aria-label',
      visible ? 'Hide personal access token' : 'Show personal access token'
    );
  }

  function syncRateLimit(rateLimit: GitHubRateLimit | null, authenticated: boolean) {
    if (!patQuota) return;
    const tokenPresent = authenticated || hasGitHubToken();
    if (rateLimit && rateLimit.remaining !== null && rateLimit.limit !== null) {
      patQuota.textContent = `${fmt(rateLimit.remaining)} / ${fmt(rateLimit.limit)} req/hr`;
    } else if (tokenPresent) {
      patQuota.textContent = '5,000 req/hr · PAT';
    } else {
      patQuota.textContent = '60 req/hr · Public';
    }
  }

  // Hydrate initial PAT state if present in sessionStorage
  const initialToken = getGitHubToken();
  if (patInput) {
    patInput.value = initialToken;
  }
  if (patClear) {
    patClear.disabled = !initialToken;
  }
  if (initialToken) {
    syncRateLimit(null, true);
    setPatFeedback('Token active for this session · Sent directly to api.github.com', 'active');
  } else {
    syncRateLimit(null, false);
  }

  patToggle?.addEventListener('click', () => {
    if (!patInput) return;
    setPatVisibility(patInput.type === 'password');
  });

  patForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!patInput || !patSave || !patClear) return;

    const candidate = patInput.value.trim();
    if (!candidate) {
      if (hasGitHubToken()) {
        patClear.click();
      } else {
        setPatFeedback('Paste a GitHub personal access token before applying.', 'error');
        patInput.focus();
      }
      return;
    }

    if (verifyCtrl) verifyCtrl.abort();
    verifyCtrl = new AbortController();

    patSave.disabled = true;
    patClear.disabled = true;
    patSave.textContent = 'Verifying…';
    setPatFeedback('Checking token with api.github.com…', 'neutral');

    try {
      const result = await verifyGitHubToken(candidate, verifyCtrl.signal);
      if (!result.valid) {
        setPatFeedback(result.error || 'GitHub rejected this token.', 'error');
        patClear.disabled = !hasGitHubToken();
        patInput.focus();
        return;
      }

      const { persisted } = setGitHubToken(candidate);
      patInput.value = candidate;
      patClear.disabled = false;
      setPatVisibility(false);
      syncRateLimit(result.rateLimit, true);

      const quotaText =
        result.rateLimit.remaining !== null && result.rateLimit.limit !== null
          ? `${fmt(result.rateLimit.remaining)} / ${fmt(result.rateLimit.limit)} req/hr · `
          : '';
      setPatFeedback(
        `Token verified · ${quotaText}${persisted ? 'Session-only storage' : 'In-memory for this tab'}`,
        'active'
      );
      if (statusEl) statusEl.textContent = 'GitHub personal access token applied';
      options.onTokenChange?.(true);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setPatFeedback('Could not verify token with api.github.com.', 'error');
        patClear.disabled = !hasGitHubToken();
      }
    } finally {
      patSave.disabled = false;
      patSave.textContent = 'Apply & reload';
    }
  });

  patClear?.addEventListener('click', () => {
    if (verifyCtrl) verifyCtrl.abort();
    const hadToken = hasGitHubToken();
    setGitHubToken('');
    if (patInput) patInput.value = '';
    setPatVisibility(false);
    patClear.disabled = true;
    syncRateLimit(null, false);
    setPatFeedback('Token cleared · Using public GitHub API (60 req/hr)', 'neutral');
    if (statusEl) statusEl.textContent = 'GitHub personal access token cleared';
    if (hadToken) {
      options.onTokenChange?.(false);
    }
  });

  let storageOk = true;
  try {
    localStorage.setItem('folio.theme.test', '1');
    localStorage.removeItem('folio.theme.test');
  } catch {
    storageOk = false;
  }
  if (!storageOk && storageNote) {
    storageNote.textContent = 'Not saved: storage unavailable';
  }

  THEMES.forEach((t) => {
    const radio = el('input', { type: 'radio', name: 'theme', value: t.id, class: 'theme-radio' });
    const swatch = el('span', { class: 'theme-swatch', 'data-swatch': t.id, 'aria-hidden': 'true' }, [
      el('span', { class: 'sw-band' }),
      el('span', { class: 'sw-mid' }, [
        el('span', { class: 'sw-line' }),
        el('span', { class: 'sw-bars' }, [el('i'), el('i'), el('i')]),
      ]),
      el('span', { class: 'sw-ramp' }, [el('i'), el('i'), el('i'), el('i'), el('i'), el('i')]),
    ]);
    const body = el('span', { class: 'theme-opt-body' }, [
      swatch,
      el('span', { class: 'theme-opt-text' }, [
        el('span', { class: 'theme-opt-name', text: t.name }),
        el('span', { class: 'theme-opt-desc', text: t.desc }),
      ]),
      el('span', { class: 'theme-opt-mark', 'aria-hidden': 'true' }),
    ]);
    list.appendChild(el('label', { class: 'theme-opt' }, [radio, body]));
  });

  const radios = Array.from(list.querySelectorAll<HTMLInputElement>('.theme-radio'));
  let persistTimer: number | null = null;
  let fadeTimer: number | null = null;
  let lastFocus: HTMLElement | null = null;
  let closing = false;

  function syncThemeColorMeta() {
    if (!themeMeta) return;
    const bandColor = getComputedStyle(document.documentElement).getPropertyValue('--band').trim();
    if (bandColor) themeMeta.setAttribute('content', bandColor);
  }

  function applyTheme(id: string, opts: { persist?: boolean; remove?: boolean; immediate?: boolean; announce?: boolean } = {}) {
    const themeObj = THEMES.find((t) => t.id === id) || THEMES[0];
    const safeId = themeObj.id;
    document.documentElement.dataset.theme = safeId;
    radios.forEach((r) => {
      r.checked = r.value === safeId;
    });
    const isDefault = safeId === DEFAULT_THEME;
    resetBtn.disabled = isDefault;
    resetBtn.setAttribute('aria-disabled', String(isDefault));
    syncThemeColorMeta();

    if (opts.announce !== false && statusEl) {
      statusEl.textContent = `Theme: ${themeObj.name}`;
    }

    if (opts.persist !== false && storageOk) {
      if (persistTimer) window.clearTimeout(persistTimer);
      persistTimer = window.setTimeout(() => {
        try {
          if (opts.remove) localStorage.removeItem(STORAGE_KEY);
          else localStorage.setItem(STORAGE_KEY, safeId);
        } catch {
          storageOk = false;
          if (storageNote) storageNote.textContent = 'Not saved: storage unavailable';
        }
      }, opts.immediate ? 0 : 150);
    }
  }

  function switchTheme(id: string, opts: { persist?: boolean; remove?: boolean; immediate?: boolean; announce?: boolean } = {}) {
    const current = document.documentElement.dataset.theme || DEFAULT_THEME;
    if (current === id) return;
    if (REDUCED_MOTION) {
      applyTheme(id, opts);
      return;
    }
    const docWithVt = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (typeof docWithVt.startViewTransition === 'function') {
      try {
        docWithVt.startViewTransition(() => applyTheme(id, opts));
        return;
      } catch {
        // fallback below
      }
    }
    if (fadeTimer) window.clearTimeout(fadeTimer);
    document.documentElement.classList.add('theme-fading');
    applyTheme(id, opts);
    fadeTimer = window.setTimeout(() => {
      document.documentElement.classList.remove('theme-fading');
    }, 450);
  }

  radios.forEach((r) => {
    r.addEventListener('change', () => {
      if (r.checked) switchTheme(r.value, { persist: true, announce: true });
    });
  });

  resetBtn.addEventListener('click', () => {
    switchTheme(DEFAULT_THEME, { persist: true, remove: true, immediate: true, announce: true });
  });

  function openPanel(opts: { focusPat?: boolean } = {}) {
    if (panel.open) {
      if (opts.focusPat && patInput) {
        if (panelBody) panelBody.scrollTop = 0;
        patInput.focus({ preventScroll: true });
        patInput.select();
      }
      return;
    }
    closing = false;
    if (pager.isDropdownOpen()) pager.closeDropdown(false);
    tt.hide();
    const ae = document.activeElement;
    lastFocus = ae && ae !== document.body && ae instanceof HTMLElement ? ae : btn;
    document.documentElement.classList.add('panel-open');
    panel.showModal();
    btn.setAttribute('aria-expanded', 'true');
    if (panelBody) panelBody.scrollTop = 0;
    requestAnimationFrame(() => {
      panel.classList.add('is-open');
      if (opts.focusPat && patInput) {
        patInput.focus({ preventScroll: true });
        patInput.select();
      } else {
        const checked = panel.querySelector<HTMLInputElement>('.theme-radio:checked') || radios[0];
        checked?.focus({ preventScroll: true });
      }
    });
  }

  function finishClose() {
    if (!panel.open) return;
    setPatVisibility(false);
    panel.close();
    btn.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('panel-open');
    closing = false;
    const target = lastFocus && document.contains(lastFocus) ? lastFocus : btn;
    target?.focus();
  }

  function closePanel() {
    if (!panel.open || closing) return;
    closing = true;
    panel.classList.remove('is-open');
    let done = false;
    const onDone = (e: Event) => {
      if (e.target !== panel || done) return;
      done = true;
      panel.removeEventListener('transitionend', onDone);
      finishClose();
    };
    panel.addEventListener('transitionend', onDone);
    window.setTimeout(() => {
      if (!done) {
        done = true;
        panel.removeEventListener('transitionend', onDone);
        finishClose();
      }
    }, REDUCED_MOTION ? 140 : 300);
  }

  btn.addEventListener('click', () => (panel.open ? closePanel() : openPanel()));
  closeBtn.addEventListener('click', closePanel);
  panel.addEventListener('cancel', (e) => {
    e.preventDefault();
    closePanel();
  });
  panel.addEventListener('click', (e) => {
    if (e.target !== panel) return;
    const rect = inner.getBoundingClientRect();
    const outside = e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
    if (outside) closePanel();
  });

  // Band overflow protection 768-1023px
  const bandEl = document.querySelector('.band');
  const bandInner = document.querySelector('.band-inner');
  function fitBand() {
    if (!bandEl || !bandInner) return;
    bandEl.classList.remove('band--hide-label', 'band--hide-folio');
    const vw = window.innerWidth;
    if (vw >= 768 && vw <= 1023) {
      if (bandInner.scrollWidth > bandInner.clientWidth) bandEl.classList.add('band--hide-label');
      if (bandInner.scrollWidth > bandInner.clientWidth) bandEl.classList.add('band--hide-folio');
    }
  }
  if (bandInner) {
    new ResizeObserver(() => requestAnimationFrame(fitBand)).observe(bandInner);
    window.addEventListener('resize', () => requestAnimationFrame(fitBand), { passive: true });
    fitBand();
  }

  const initial = document.documentElement.getAttribute('data-theme') || DEFAULT_THEME;
  applyTheme(initial, { persist: false, announce: false });

  return {
    isOpen: () => panel.open,
    open: openPanel,
    close: closePanel,
    syncRateLimit,
  };
}

export function initShortcuts(pager: PagerController, themePanel: ThemePanelController, tt: TooltipController) {
  const gridOverlay = document.getElementById('gridOverlay');

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      tt.hide();
      if (pager.isDropdownOpen()) pager.closeDropdown(true);
      return;
    }
    if (themePanel.isOpen()) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const key = e.key.toLowerCase();
    if (key === 'j') {
      e.preventDefault();
      pager.jumpTo(Math.min(SECTIONS.length - 1, pager.getActive() + 1));
    } else if (key === 'k') {
      e.preventDefault();
      pager.jumpTo(Math.max(0, pager.getActive() - 1));
    } else if (key === 'g') {
      e.preventDefault();
      gridOverlay?.classList.toggle('is-on');
    } else if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      const idx = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
      pager.jumpTo(idx);
    }
  });
}

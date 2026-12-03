/* ==========================================================================
   RBN's Library Workspace — Core Application Shell, API Client & Components
   ========================================================================== */
'use strict';

window.App = (function createApp() {
  const NAV_ITEMS = [
    { id: 'dashboard', label: 'Overview', href: '/index.html', icon: 'layout-grid' },
    { id: 'books', label: 'Books', href: '/books.html', icon: 'book-open' },
    { id: 'categories', label: 'Categories', href: '/categories.html', icon: 'folder-kanban' },
    { id: 'authors', label: 'Authors', href: '/authors.html', icon: 'pen-tool' },
    { id: 'members', label: 'Members', href: '/members.html', icon: 'users' },
    { id: 'issue', label: 'Issue Books', href: '/issue-books.html', icon: 'book-up' },
    { id: 'returns', label: 'Return Books', href: '/return-books.html', icon: 'book-down', badgeId: 'nav-issued-badge' },
    { id: 'history', label: 'Borrowing History', href: '/history.html', icon: 'history' },
    { id: 'reports', label: 'Reports & Analytics', href: '/reports.html', icon: 'bar-chart-3' },
    { id: 'settings', label: 'Settings', href: '/settings.html', icon: 'settings' },
  ];

  const SHELL_CACHE_KEY = 'rbn_shell_cache';
  const SHELL_CACHE_TTL_MS = 15 * 60 * 1000;
  const SPA_ROUTES = new Set([
    '/',
    '/index.html',
    '/books.html',
    '/book-details.html',
    '/categories.html',
    '/authors.html',
    '/members.html',
    '/member-details.html',
    '/issue-books.html',
    '/return-books.html',
    '/history.html',
    '/reports.html',
    '/settings.html',
  ]);

  const pageRegistry = new Map();
  const pageHtmlCache = new Map();
  const pageFetchPromises = new Map();
  const loadedScripts = new Set();

  let shellMounted = false;
  let spaBound = false;
  let navSeq = 0;
  let activeNavAbort = null;
  let currentAdmin = null;
  let currentSettings = null;
  let confirmResolver = null;
  let modalSubmitHandler = null;

  function normalizeRoutePath(pathname = '/') {
    const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
    return clean === '/' ? '/index.html' : clean;
  }

  function normalizeScriptKey(src) {
    try {
      const u = new URL(src, window.location.origin);
      return u.origin === window.location.origin ? u.pathname : u.href;
    } catch {
      return src;
    }
  }

  // Record scripts already present in the initial HTML document
  document.querySelectorAll('script[src]').forEach((el) => {
    const src = el.getAttribute('src');
    if (src) loadedScripts.add(normalizeScriptKey(src));
  });

  function readShellCache() {
    try {
      const raw = window.sessionStorage.getItem(SHELL_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.admin || Date.now() - (parsed.cachedAt || 0) > SHELL_CACHE_TTL_MS) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function writeShellCache(partial) {
    try {
      const prev = readShellCache() || {};
      window.sessionStorage.setItem(
        SHELL_CACHE_KEY,
        JSON.stringify({
          ...prev,
          ...partial,
          cachedAt: Date.now(),
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  function clearShellCache() {
    try {
      window.sessionStorage.removeItem(SHELL_CACHE_KEY);
    } catch {
      // ignore
    }
  }

  function parsePageHtml(htmlText) {
    const doc = new DOMParser().parseFromString(htmlText, 'text/html');
    const contentEl = doc.getElementById('page-content');
    if (!contentEl) return null;

    const scripts = [];
    doc.querySelectorAll('script[src]').forEach((el) => {
      const src = el.getAttribute('src');
      if (!src) return;
      const key = normalizeScriptKey(src);
      if (key === '/js/app.js' || key === '/js/lucide.min.js') return;
      scripts.push(src);
    });

    return { html: contentEl.innerHTML, scripts };
  }

  function fetchPagePayload(pathname, signal = null) {
    const routeKey = normalizeRoutePath(pathname);
    if (pageHtmlCache.has(routeKey)) {
      return Promise.resolve(pageHtmlCache.get(routeKey));
    }
    if (!signal && pageFetchPromises.has(routeKey)) {
      return pageFetchPromises.get(routeKey);
    }

    const reqPromise = fetch(routeKey, {
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'spa-nav' },
      ...(signal ? { signal } : {}),
    })
      .then(async (res) => {
        if (res.status === 401 || (res.redirected && res.url.includes('/login'))) {
          const err = new Error('AUTH_REDIRECT');
          err.code = 'AUTH_REDIRECT';
          throw err;
        }
        if (!res.ok) throw new Error(`Failed to load page (${res.status})`);
        const text = await res.text();
        const parsed = parsePageHtml(text);
        if (!parsed) throw new Error('Invalid page markup');
        pageHtmlCache.set(routeKey, parsed);
        return parsed;
      })
      .finally(() => {
        pageFetchPromises.delete(routeKey);
      });

    if (!signal) {
      pageFetchPromises.set(routeKey, reqPromise);
    }
    return reqPromise;
  }

  function loadScriptOnce(src) {
    const key = normalizeScriptKey(src);
    if (loadedScripts.has(key)) return Promise.resolve();

    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => {
        loadedScripts.add(key);
        resolve();
      };
      s.onerror = () => reject(new Error(`Failed to load script: ${src}`));
      document.head.appendChild(s);
    });
  }

  function prefetchPage(href) {
    if (!href) return;
    const routeKey = normalizeRoutePath(href);
    if (!SPA_ROUTES.has(routeKey) || pageHtmlCache.has(routeKey)) return;
    fetchPagePayload(routeKey).catch(() => {});
  }

  function registerPage(routePath, initFn) {
    const key = normalizeRoutePath(routePath);
    pageRegistry.set(key, initFn);

    // Run automatically on initial full-page load when matching current URL
    if (!shellMounted && normalizeRoutePath(window.location.pathname) === key) {
      const run = () => initFn();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
      } else {
        run();
      }
    }
  }

  /* ---------------------------- Helper Utils ----------------------------- */

  function escapeHTML(value = '') {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function initials(name = 'RBN') {
    const parts = String(name || 'RBN').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'RBN';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatDate(dateVal) {
    if (!dateVal) return '—';
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateInput(dateVal = new Date()) {
    const d = new Date(dateVal);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addDaysToDate(dateStr, days) {
    const d = new Date(`${dateStr}T12:00:00`);
    d.setDate(d.getDate() + Number(days || 14));
    return formatDateInput(d);
  }

  function timeAgo(dateVal) {
    if (!dateVal) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateVal).getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
    return formatDate(dateVal);
  }

  function formatMoney(amount, symbol) {
    const cur = symbol || currentSettings?.currencySymbol || '৳';
    return `${cur}${Number(amount || 0).toFixed(2)}`;
  }

  function badge(label, variant = label) {
    return `<span class="badge ${escapeHTML(String(variant).toLowerCase())}">${escapeHTML(label)}</span>`;
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  let revealObserver = null;
  function observeReveals(rootEl = document.getElementById('page-content')) {
    if (!rootEl) return;
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const targets = rootEl.querySelectorAll(
      '.hero, .stat-card, .card, .entity-card, .book-card'
    );
    if (!targets.length) return;

    if (reduced || typeof window.IntersectionObserver !== 'function') {
      targets.forEach((el) => {
        el.classList.remove('reveal-item');
        el.classList.add('reveal-visible');
      });
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('reveal-visible');
            revealObserver.unobserve(entry.target);
          });
        },
        { rootMargin: '0px 0px -24px 0px', threshold: 0.04 }
      );
    }

    const viewportH = window.innerHeight || 900;
    let visibleIdx = 0;

    targets.forEach((el) => {
      if (el.dataset.revealBound === '1') return;
      el.dataset.revealBound = '1';

      const rect = el.getBoundingClientRect();
      // Above-the-fold items animate in immediately on the next frame with subtle stagger
      if (rect.top < viewportH * 0.96) {
        const delayMs = Math.min(visibleIdx * 32, 160);
        visibleIdx += 1;
        el.classList.add('reveal-item');
        el.style.transitionDelay = `${delayMs}ms`;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            el.classList.add('reveal-visible');
            setTimeout(() => {
              el.style.transitionDelay = '';
            }, 380 + delayMs);
          });
        });
      } else {
        el.classList.add('reveal-item');
        revealObserver.observe(el);
      }
    });
  }

  function debounce(fn, delay = 250) {
    let timer;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  /* ------------------------------ API Client ----------------------------- */

  async function api(url, options = {}) {
    const config = {
      credentials: 'same-origin',
      headers: {},
      ...options,
    };

    if (config.body && !(config.body instanceof FormData) && typeof config.body === 'object') {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(config.body);
    }

    const res = await fetch(url, config);

    if (res.status === 401 && !window.location.pathname.includes('login')) {
      clearShellCache();
      window.location.href = '/login.html';
      throw new Error('Session expired. Redirecting to login...');
    }

    const contentType = res.headers.get('content-type') || '';
    const payload = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const msg = (payload && payload.message) || `Request failed (${res.status})`;
      throw new Error(msg);
    }

    return payload;
  }

  /* ------------------------------- Toasts -------------------------------- */

  function toast(message, type = 'default') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      container.setAttribute('aria-live', 'polite');
      document.body.appendChild(container);
    }

    const item = document.createElement('div');
    item.className = `toast-item ${type}`;
    item.setAttribute('role', type === 'error' ? 'alert' : 'status');
    item.textContent = message;
    container.appendChild(item);

    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transform = 'translateY(8px)';
      item.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => item.remove(), 220);
    }, 3600);
  }

  /* -------------------------- Modal & Confirm ---------------------------- */

  function openModal({ title, eyebrow, body, wide = false, onSubmit = null }) {
    const dialog = document.getElementById('app-modal');
    dialog.classList.toggle('wide', wide);
    const defaultEyebrow = (currentSettings?.libraryName || "RBN's Library Workspace").toUpperCase();
    document.getElementById('app-modal-eyebrow').textContent = eyebrow || defaultEyebrow;
    document.getElementById('app-modal-title').textContent = title;
    const bodyEl = document.getElementById('app-modal-body');

    if (onSubmit) {
      bodyEl.innerHTML = `<form id="app-modal-form">${body}</form>`;
      modalSubmitHandler = onSubmit;
    } else {
      bodyEl.innerHTML = body;
      modalSubmitHandler = null;
    }

    refreshIcons();
    dialog.showModal();
  }

  function closeModal() {
    const dialog = document.getElementById('app-modal');
    if (dialog && dialog.open) dialog.close();
    modalSubmitHandler = null;
  }

  function confirmAction({
    title = 'Confirm action',
    message = 'Are you sure you want to continue?',
    summary = [],
    confirmLabel = 'Confirm',
    danger = false,
  }) {
    const dialog = document.getElementById('confirm-modal');
    document.getElementById('confirm-title').textContent = title;

    const summaryHTML = summary.length
      ? `<div class="confirm-summary">${summary
          .map(([k, v]) => `<div><span>${escapeHTML(k)}</span><strong>${escapeHTML(v)}</strong></div>`)
          .join('')}</div>`
      : '';

    document.getElementById('confirm-message').innerHTML =
      `<p>${escapeHTML(message)}</p>${summaryHTML}`;

    const okBtn = document.getElementById('confirm-ok');
    okBtn.textContent = confirmLabel;
    okBtn.className = `btn ${danger ? 'btn-danger' : ''}`;

    return new Promise((resolve) => {
      confirmResolver = resolve;
      dialog.showModal();
    });
  }

  function resolveConfirm(val) {
    const dialog = document.getElementById('confirm-modal');
    if (dialog && dialog.open) dialog.close();
    if (confirmResolver) {
      const fn = confirmResolver;
      confirmResolver = null;
      fn(val);
    }
  }

  /* ----------------------------- Pagination ------------------------------ */

  function renderPagination(container, pagination, onPageChange) {
    if (!container) return;
    if (!pagination || pagination.total <= pagination.limit) {
      container.innerHTML = pagination
        ? `<div class="pagination"><span class="pagination-info">Showing ${pagination.total} record${pagination.total === 1 ? '' : 's'}</span></div>`
        : '';
      return;
    }

    const { page, limit, total, totalPages } = pagination;
    const start = (page - 1) * limit + 1;
    const end = Math.min(total, page * limit);

    let pages = [];
    for (let p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) {
      pages.push(p);
    }

    container.innerHTML = `
      <div class="pagination">
        <span class="pagination-info">Showing ${start}–${end} of ${total} records</span>
        <div class="pagination-buttons">
          <button type="button" class="page-btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Prev</button>
          ${pages
            .map(
              (p) =>
                `<button type="button" class="page-btn ${p === page ? 'active' : ''}" data-page="${p}">${p}</button>`
            )
            .join('')}
          <button type="button" class="page-btn" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Next</button>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPage = Number(btn.dataset.page);
        if (nextPage >= 1 && nextPage <= totalPages && nextPage !== page) {
          onPageChange(nextPage);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });
  }

  /* ---------------------------- Notifications ---------------------------- */

  async function loadNotifications() {
    try {
      const res = await api('/api/notifications?limit=15');
      const { items, unreadCount } = res.data;
      const dot = document.getElementById('notif-count');
      const list = document.getElementById('notif-list');

      if (dot) {
        dot.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
        dot.hidden = unreadCount === 0;
      }

      if (list) {
        if (!items.length) {
          list.innerHTML = '<div class="empty-state" style="padding:26px 16px"><p>No notifications yet.</p></div>';
        } else {
          list.innerHTML = items
            .map(
              (n) => `
                <a class="notif-item ${n.isRead ? 'read' : 'unread'}" href="${escapeHTML(n.link || '/')}" data-notif-id="${escapeHTML(n._id)}">
                  <span class="notif-badge-dot"></span>
                  <div>
                    <strong>${escapeHTML(n.title)}</strong>
                    <p>${escapeHTML(n.message)}</p>
                    <time>${escapeHTML(timeAgo(n.createdAt))}</time>
                  </div>
                </a>
              `
            )
            .join('');

          list.querySelectorAll('[data-notif-id]').forEach((el) => {
            el.addEventListener('click', () => {
              const id = el.dataset.notifId;
              if (id && el.classList.contains('unread')) {
                api(`/api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
              }
            });
          });
        }
      }
    } catch {
      // Ignore silent notification polling failures
    }
  }

  /* ------------------------------ Logout --------------------------------- */

  async function handleLogout() {
    const libName = currentSettings?.libraryName || "RBN's Library Workspace";
    const ok = await confirmAction({
      title: 'Sign out',
      message: `Are you sure you want to sign out of ${libName}?`,
      confirmLabel: 'Sign out',
    });
    if (!ok) return;

    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // Always redirect
    }
    clearShellCache();
    window.location.href = '/login.html';
  }

  /* -------------------------- Dashboard Shell ---------------------------- */

  function updateShellForRoute({ page, title, breadcrumb }) {
    document.querySelectorAll('.sidebar-nav a[data-nav-id]').forEach((link) => {
      const isActive = link.dataset.navId === page;
      link.classList.toggle('active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    const bcEl = document.getElementById('breadcrumb-label');
    if (bcEl) bcEl.textContent = breadcrumb || title;

    applyIdentityToChrome(title);
    refreshIcons();
    observeReveals(document.getElementById('page-content'));
  }

  function getProgressBar() {
    let bar = document.getElementById('spa-progress-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'spa-progress-bar';
      bar.className = 'spa-progress-bar';
      document.body.appendChild(bar);
    }
    return bar;
  }

  async function navigate(targetUrl, { replace = false, fromPopstate = false } = {}) {
    let url;
    try {
      url = new URL(targetUrl, window.location.origin);
    } catch {
      window.location.href = targetUrl;
      return;
    }

    const routeKey = normalizeRoutePath(url.pathname);
    if (url.origin !== window.location.origin || !SPA_ROUTES.has(routeKey)) {
      window.location.href = url.href;
      return;
    }

    // Same route & query: smooth-scroll to hash (or top) without re-fetching
    const currentKey = normalizeRoutePath(window.location.pathname);
    if (!fromPopstate && routeKey === currentKey && url.search === window.location.search) {
      setMobileDrawer(false);
      document.getElementById('notif-menu')?.classList.remove('open');
      document.getElementById('profile-menu')?.classList.remove('open');
      if (url.hash) {
        const targetEl = document.querySelector(url.hash);
        if (targetEl) {
          history.replaceState({ spa: true }, '', url.pathname + url.search + url.hash);
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const mySeq = ++navSeq;
    if (activeNavAbort) {
      activeNavAbort.abort();
      activeNavAbort = null;
    }

    // Close transient overlays cleanly before swapping content
    setMobileDrawer(false);
    document.getElementById('notif-menu')?.classList.remove('open');
    document.getElementById('profile-menu')?.classList.remove('open');
    document.getElementById('notif-trigger')?.setAttribute('aria-expanded', 'false');
    document.getElementById('profile-trigger')?.setAttribute('aria-expanded', 'false');
    closeModal();

    const bar = getProgressBar();
    let progressTimer = setTimeout(() => {
      bar.classList.add('active');
      bar.style.transform = 'scaleX(0.65)';
    }, 60);

    try {
      const controller = new AbortController();
      activeNavAbort = controller;

      const payload = await fetchPagePayload(routeKey, pageHtmlCache.has(routeKey) ? null : controller.signal);
      if (mySeq !== navSeq) return;

      for (const scriptSrc of payload.scripts) {
        await loadScriptOnce(scriptSrc);
        if (mySeq !== navSeq) return;
      }

      const initFn = pageRegistry.get(routeKey);
      if (typeof initFn !== 'function') {
        window.location.href = url.href;
        return;
      }

      if (!fromPopstate) {
        const nextHref = url.pathname + url.search + url.hash;
        if (replace) {
          history.replaceState({ spa: true }, '', nextHref);
        } else {
          history.pushState({ spa: true }, '', nextHref);
        }
      }

      const contentEl = document.getElementById('page-content');
      if (!contentEl) {
        window.location.href = url.href;
        return;
      }

      // Swap ONLY #page-content innerHTML — Sidebar & Topbar never reload!
      contentEl.classList.remove('page-enter');
      contentEl.innerHTML = payload.html;
      // Force single lightweight reflow to replay smooth fade+slide entrance
      void contentEl.offsetWidth;
      contentEl.classList.add('page-enter');

      if (url.hash) {
        const hashTarget = document.querySelector(url.hash);
        if (hashTarget) {
          hashTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }

      await initFn();
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (err && err.code === 'AUTH_REDIRECT') {
        clearShellCache();
        window.location.href = '/login.html';
        return;
      }
      // Graceful fallback to full navigation on unexpected error
      window.location.href = url.href;
    } finally {
      clearTimeout(progressTimer);
      if (mySeq === navSeq) {
        activeNavAbort = null;
        if (bar.classList.contains('active')) {
          bar.style.transform = 'scaleX(1)';
          setTimeout(() => {
            bar.classList.remove('active');
            bar.style.transform = 'scaleX(0)';
          }, 180);
        }
      }
    }
  }

  function bindSpaRouter() {
    if (spaBound) return;
    spaBound = true;

    // Intercept internal dashboard <a> clicks for zero-reload soft navigation
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const anchor = e.target.closest('a[href]');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download') || anchor.dataset.noSpa === '1') return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) {
        return;
      }

      let url;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }

      if (url.origin !== window.location.origin) return;
      const routeKey = normalizeRoutePath(url.pathname);
      if (!SPA_ROUTES.has(routeKey)) return;

      e.preventDefault();
      navigate(url.href);
    });

    // Browser Back / Forward buttons switch smoothly without reloading
    window.addEventListener('popstate', () => {
      navigate(window.location.href, { fromPopstate: true });
    });
  }

  async function initShell({ page, title, breadcrumb }) {
    // Fast path: persistent shell is already mounted — update active tab & breadcrumb in 0 ms
    if (shellMounted) {
      updateShellForRoute({ page, title, breadcrumb });
      return { admin: currentAdmin, settings: currentSettings };
    }

    const root = document.getElementById('app-shell');
    if (!root) return null;

    const existingMainHTML = document.getElementById('page-content')?.innerHTML || '';
    const initialRouteKey = normalizeRoutePath(window.location.pathname);
    if (!pageHtmlCache.has(initialRouteKey)) {
      pageHtmlCache.set(initialRouteKey, { html: existingMainHTML, scripts: [] });
    }

    root.innerHTML = `
      <div class="sidebar-backdrop" id="sidebar-backdrop" hidden></div>

      <aside class="sidebar" id="sidebar" aria-label="Primary navigation">
        <div class="sidebar-top">
          <a class="brand" id="sidebar-brand-link" href="/index.html" aria-label="RBN's Library Workspace">
            <span class="brand-mark" id="brand-mark">
              <i data-lucide="book-open"></i>
            </span>
            <span class="brand-text">
              <span class="brand-name" id="sidebar-brand-name">RBN's</span>
              <small id="sidebar-brand-subtitle">LIBRARY WORKSPACE</small>
            </span>
          </a>
          <button type="button" class="collapse-btn" id="collapse-sidebar" aria-label="Toggle sidebar width" title="Collapse sidebar">
            <i data-lucide="panel-left-close"></i>
          </button>
        </div>

        <div class="side-label">WORKSPACE</div>

        <nav class="sidebar-nav" aria-label="Main navigation">
          ${NAV_ITEMS.map(
            (item) => `
              <a href="${item.href}" data-nav-id="${item.id}" class="${item.id === page ? 'active' : ''}" ${item.id === page ? 'aria-current="page"' : ''}>
                <i data-lucide="${item.icon}"></i>
                <span>${escapeHTML(item.label)}</span>
                ${item.badgeId ? `<span class="nav-badge" id="${item.badgeId}" hidden>0</span>` : ''}
              </a>
            `
          ).join('')}
          <div class="nav-divider"></div>
          <button type="button" class="nav-logout" id="sidebar-logout">
            <i data-lucide="log-out"></i>
            <span>Logout</span>
          </button>
        </nav>

        <div class="sidebar-bottom">
          <div class="side-tip">
            <div class="tip-icon" aria-hidden="true">✦</div>
            <strong>A little more organized.</strong>
            <p>Everything your library needs, connected live to MongoDB.</p>
            <a href="/settings.html">Workspace settings <span aria-hidden="true">↗</span></a>
          </div>

          <a class="sidebar-profile" href="/settings.html">
            <span class="avatar" id="sidebar-avatar">RBN</span>
            <span class="sidebar-profile-meta">
              <strong id="sidebar-owner-name">Library Admin</strong>
              <small id="sidebar-owner-role">Owner Workspace</small>
            </span>
          </a>
        </div>
      </aside>

      <main class="main">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Open navigation" aria-expanded="false">
              <i data-lucide="menu"></i>
            </button>
            <div class="breadcrumb">
              <a href="/index.html">Workspace</a>
              <span class="slash">/</span>
              <strong id="breadcrumb-label">${escapeHTML(breadcrumb || title)}</strong>
            </div>
          </div>

          <div class="topbar-right">
            <span class="top-date" id="top-date"></span>
            <span class="topbar-divider" aria-hidden="true"></span>
            <span class="workspace-pill">
              <span class="online-dot" aria-hidden="true"></span>
              <span id="top-library-name">RBN's Library Workspace</span>
            </span>

            <div class="dropdown-wrap">
              <button type="button" class="icon-trigger" id="notif-trigger" aria-label="Notifications" aria-expanded="false">
                <i data-lucide="bell"></i>
                <span class="notif-dot" id="notif-count" hidden>0</span>
              </button>
              <div class="dropdown-menu notif-panel" id="notif-menu">
                <div class="dropdown-head">
                  <strong>Notifications</strong>
                  <button type="button" class="action-btn" id="mark-all-read">Mark all read</button>
                </div>
                <div class="dropdown-list" id="notif-list">
                  <div class="empty-state" style="padding:24px"><p>Loading...</p></div>
                </div>
              </div>
            </div>

            <div class="dropdown-wrap">
              <button type="button" class="profile-trigger" id="profile-trigger" aria-label="Owner menu" aria-expanded="false">
                <span class="avatar" id="top-avatar">RBN</span>
                <i data-lucide="chevron-down"></i>
              </button>
              <div class="dropdown-menu" id="profile-menu">
                <div class="dropdown-head">
                  <div>
                    <strong id="profile-menu-name">Library Admin</strong>
                    <div class="cell-sub" id="profile-menu-email">Owner</div>
                  </div>
                </div>
                <a class="profile-menu-item" href="/settings.html">
                  <i data-lucide="settings"></i> Workspace Settings
                </a>
                <a class="profile-menu-item" href="/reports.html">
                  <i data-lucide="bar-chart-3"></i> Reports & Analytics
                </a>
                <button type="button" class="profile-menu-item danger" id="profile-logout">
                  <i data-lucide="log-out"></i> Sign Out
                </button>
              </div>
            </div>
          </div>
        </header>

        <div class="content page-enter" id="page-content">${existingMainHTML}</div>

        <footer class="app-footer">
          <div>Made for the love of books <span class="star">✳</span> <span id="footer-brand">RBN's Library Workspace</span></div>
          <div>Owner Management Console · MongoDB Powered</div>
        </footer>
      </main>

      <!-- Reusable Form / Detail Modal -->
      <dialog id="app-modal" class="app-dialog" aria-labelledby="app-modal-title">
        <div class="modal-inner">
          <div class="modal-head">
            <div>
              <span class="eyebrow" id="app-modal-eyebrow">RBN'S WORKSPACE</span>
              <h2 id="app-modal-title"></h2>
            </div>
            <button type="button" class="icon-close" data-close-modal aria-label="Close dialog">✕</button>
          </div>
          <div id="app-modal-body"></div>
        </div>
      </dialog>

      <!-- Reusable Confirmation Modal -->
      <dialog id="confirm-modal" class="app-dialog sm" aria-labelledby="confirm-title">
        <div class="modal-inner">
          <div class="modal-head">
            <div>
              <span class="eyebrow">PLEASE CONFIRM</span>
              <h2 id="confirm-title"></h2>
            </div>
            <button type="button" class="icon-close" data-close-confirm aria-label="Close confirmation">✕</button>
          </div>
          <div id="confirm-message"></div>
          <div class="form-actions">
            <button type="button" class="btn btn-secondary" data-close-confirm>Cancel</button>
            <button type="button" class="btn" id="confirm-ok">Confirm</button>
          </div>
        </div>
      </dialog>
    `;

    // Set current date
    document.getElementById('top-date').textContent = new Date().toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    // Restore sidebar collapsed state (UI preference only, not app data)
    if (window.sessionStorage.getItem('rbn_sidebar_collapsed') === '1') {
      document.body.classList.add('sidebar-collapsed');
    }

    shellMounted = true;
    bindShellEvents();
    bindSpaRouter();
    refreshIcons();
    observeReveals(document.getElementById('page-content'));

    // Hydrate UI chrome synchronously from sessionStorage so the page script starts
    // fetching its live MongoDB data immediately at t = 0 ms instead of waiting on /api/auth/me.
    const cached = readShellCache();
    if (cached) {
      currentAdmin = cached.admin;
      currentSettings = cached.settings;
      applyIdentityToChrome(title);
      applyShellBadges(cached.booksOnLoan, cached.unreadNotifications);

      // Silently refresh session & badges in parallel without blocking page data load
      api('/api/auth/me')
        .then((meRes) => {
          currentAdmin = meRes.data.admin;
          currentSettings = meRes.data.settings;
          applyIdentityToChrome(document.getElementById('breadcrumb-label')?.textContent || title);
          applyShellBadges(meRes.data.booksOnLoan, meRes.data.unreadNotifications);
          writeShellCache({
            admin: currentAdmin,
            settings: currentSettings,
            booksOnLoan: meRes.data.booksOnLoan || 0,
            unreadNotifications: meRes.data.unreadNotifications || 0,
          });
        })
        .catch(() => {});

      return { admin: currentAdmin, settings: currentSettings };
    }

    // First page load without cached UI chrome: verify owner session & fetch lightweight metadata
    try {
      const meRes = await api('/api/auth/me');
      currentAdmin = meRes.data.admin;
      currentSettings = meRes.data.settings;
      applyIdentityToChrome(title);
      applyShellBadges(meRes.data.booksOnLoan, meRes.data.unreadNotifications);
      writeShellCache({
        admin: currentAdmin,
        settings: currentSettings,
        booksOnLoan: meRes.data.booksOnLoan || 0,
        unreadNotifications: meRes.data.unreadNotifications || 0,
      });
      return { admin: currentAdmin, settings: currentSettings };
    } catch {
      return null;
    }
  }

  function applyShellBadges(booksOnLoan = 0, unreadNotifications = 0) {
    const badgeEl = document.getElementById('nav-issued-badge');
    if (badgeEl) {
      const count = Number(booksOnLoan || 0);
      badgeEl.textContent = String(count);
      badgeEl.hidden = count === 0;
    }
    const dot = document.getElementById('notif-count');
    if (dot) {
      const unread = Number(unreadNotifications || 0);
      dot.textContent = unread > 9 ? '9+' : String(unread);
      dot.hidden = unread === 0;
    }
  }

  function applyIdentityToChrome(pageTitle) {
    if (currentSettings) {
      const libName = String(currentSettings.libraryName || "RBN's Library Workspace").trim();
      document.title = `${pageTitle} — ${libName}`;
      document.getElementById('top-library-name').textContent = libName;
      document.getElementById('footer-brand').textContent = `${libName} · Your library, beautifully organized.`;

      const sidebarNameEl = document.getElementById('sidebar-brand-name');
      if (sidebarNameEl) {
        sidebarNameEl.textContent = libName;
        sidebarNameEl.title = libName;
        sidebarNameEl.style.fontSize = libName.length > 16 ? '15px' : libName.length > 11 ? '17px' : '';
      }

      const libSubtitle =
        currentSettings.librarySubtitle !== undefined
          ? String(currentSettings.librarySubtitle).trim()
          : 'LIBRARY WORKSPACE';
      const sidebarSubEl = document.getElementById('sidebar-brand-subtitle');
      if (sidebarSubEl) {
        sidebarSubEl.textContent = libSubtitle;
      }

      const brandLink = document.getElementById('sidebar-brand-link');
      if (brandLink) brandLink.setAttribute('aria-label', libName);

      try {
        window.sessionStorage.setItem('rbn_brand_name', libName);
        window.sessionStorage.setItem(
          'rbn_brand_meta',
          JSON.stringify({
            libraryName: libName,
            librarySubtitle: libSubtitle,
            libraryLogo: currentSettings.libraryLogo || '',
          })
        );
      } catch {
        // ignore
      }

      const brandMarkEl = document.getElementById('brand-mark');
      if (brandMarkEl) {
        if (currentSettings.libraryLogo) {
          brandMarkEl.innerHTML = `<img src="${escapeHTML(currentSettings.libraryLogo)}" alt="${escapeHTML(libName)} logo">`;
        } else if (!brandMarkEl.querySelector('svg')) {
          brandMarkEl.innerHTML = '<i data-lucide="book-open"></i>';
          refreshIcons();
        }
      }
    }

    if (currentAdmin) {
      const avatarContent = currentAdmin.avatar
        ? `<img src="${escapeHTML(currentAdmin.avatar)}" alt="${escapeHTML(currentAdmin.name)}">`
        : escapeHTML(initials(currentAdmin.name));

      document.getElementById('sidebar-avatar').innerHTML = avatarContent;
      document.getElementById('top-avatar').innerHTML = avatarContent;
      document.getElementById('sidebar-owner-name').textContent = currentAdmin.name;
      document.getElementById('sidebar-owner-role').textContent = currentAdmin.email;
      document.getElementById('profile-menu-name').textContent = currentAdmin.name;
      document.getElementById('profile-menu-email').textContent = currentAdmin.email;
    }
  }

  async function loadIssuedNavBadge() {
    try {
      const res = await api('/api/auth/me');
      const count = res.data?.booksOnLoan || 0;
      const unread = res.data?.unreadNotifications || 0;
      applyShellBadges(count, unread);
      writeShellCache({ booksOnLoan: count, unreadNotifications: unread });
    } catch {
      // ignore
    }
  }

  function setMobileDrawer(open) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const btn = document.getElementById('mobile-menu-btn');
    sidebar.classList.toggle('open', open);
    backdrop.hidden = !open;
    document.body.classList.toggle('nav-open', open);
    btn.setAttribute('aria-expanded', String(open));
  }

  function bindShellEvents() {
    document.getElementById('collapse-sidebar').addEventListener('click', () => {
      document.body.classList.toggle('sidebar-collapsed');
      const collapsed = document.body.classList.contains('sidebar-collapsed');
      window.sessionStorage.setItem('rbn_sidebar_collapsed', collapsed ? '1' : '0');
    });

    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      const isOpen = document.getElementById('sidebar').classList.contains('open');
      if (!isOpen) {
        document.getElementById('notif-menu')?.classList.remove('open');
        document.getElementById('profile-menu')?.classList.remove('open');
      }
      setMobileDrawer(!isOpen);
    });

    document.getElementById('sidebar-backdrop').addEventListener('click', () => setMobileDrawer(false));

    // Dropdown toggles
    const notifTrigger = document.getElementById('notif-trigger');
    const notifMenu = document.getElementById('notif-menu');
    const profileTrigger = document.getElementById('profile-trigger');
    const profileMenu = document.getElementById('profile-menu');

    const closeDropdowns = () => {
      notifMenu.classList.remove('open');
      profileMenu.classList.remove('open');
      notifTrigger.setAttribute('aria-expanded', 'false');
      profileTrigger.setAttribute('aria-expanded', 'false');
    };

    notifTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !notifMenu.classList.contains('open');
      closeDropdowns();
      if (willOpen) {
        notifMenu.classList.add('open');
        notifTrigger.setAttribute('aria-expanded', 'true');
        loadNotifications();
      }
    });

    profileTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !profileMenu.classList.contains('open');
      closeDropdowns();
      if (willOpen) {
        profileMenu.classList.add('open');
        profileTrigger.setAttribute('aria-expanded', 'true');
      }
    });

    document.getElementById('mark-all-read').addEventListener('click', async () => {
      try {
        await api('/api/notifications/read-all', { method: 'PATCH' });
        await loadNotifications();
        toast('All notifications marked as read.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('sidebar-logout').addEventListener('click', handleLogout);
    document.getElementById('profile-logout').addEventListener('click', handleLogout);

    // Dialog listeners
    const modal = document.getElementById('app-modal');
    const confirmModal = document.getElementById('confirm-modal');

    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close-modal]')) closeModal();
    });

    confirmModal.addEventListener('click', (e) => {
      if (e.target === confirmModal || e.target.closest('[data-close-confirm]')) resolveConfirm(false);
    });

    confirmModal.addEventListener('cancel', (e) => {
      e.preventDefault();
      resolveConfirm(false);
    });

    document.getElementById('confirm-ok').addEventListener('click', () => resolveConfirm(true));

    document.addEventListener('submit', async (e) => {
      if (e.target && e.target.id === 'app-modal-form' && typeof modalSubmitHandler === 'function') {
        e.preventDefault();
        const submitBtn = e.target.querySelector('[type="submit"]');
        const originalHTML = submitBtn ? submitBtn.innerHTML : '';
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<span class="spinner"></span> Saving...';
        }
        try {
          await modalSubmitHandler(e.target);
        } catch (err) {
          toast(err.message || 'Operation failed.', 'error');
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalHTML;
          }
        }
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.dropdown-wrap')) closeDropdowns();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDropdowns();
        setMobileDrawer(false);
      }
    });

    // Prefetch target pages on hover/touch so sidebar switches feel near-instantaneous
    document.querySelectorAll('.sidebar-nav a[href^="/"]').forEach((link) => {
      const triggerPrefetch = () => prefetchPage(link.getAttribute('href'));
      link.addEventListener('mouseenter', triggerPrefetch, { passive: true });
      link.addEventListener('touchstart', triggerPrefetch, { passive: true });
      link.addEventListener('focus', triggerPrefetch, { passive: true });
    });
  }

  return {
    initShell,
    registerPage,
    navigate,
    api,
    toast,
    openModal,
    closeModal,
    confirmAction,
    renderPagination,
    refreshIcons,
    observeReveals,
    loadNotifications,
    loadIssuedNavBadge,
    escapeHTML,
    initials,
    formatDate,
    formatDateInput,
    addDaysToDate,
    timeAgo,
    formatMoney,
    badge,
    debounce,
    getAdmin: () => currentAdmin,
    getSettings: () => currentSettings,
    setSettings: (s) => {
      currentSettings = s;
      writeShellCache({ settings: s });
      applyIdentityToChrome(document.getElementById('breadcrumb-label')?.textContent || 'Workspace');
    },
    setAdmin: (a) => {
      currentAdmin = a;
      writeShellCache({ admin: a });
      applyIdentityToChrome(document.getElementById('breadcrumb-label')?.textContent || 'Workspace');
    },
  };
})();

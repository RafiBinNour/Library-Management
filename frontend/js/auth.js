/* ==========================================================================
   RBN's Library Workspace — Owner Login Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) window.lucide.createIcons();

  function applyLoginBranding(libraryName) {
    const name = String(libraryName || '').trim();
    if (!name) return;
    document.title = `Owner Sign In — ${name}`;
    const brandEl = document.getElementById('login-brand-name');
    if (brandEl) {
      brandEl.textContent = name;
      brandEl.title = name;
    }
    const footerEl = document.getElementById('login-footer-brand');
    if (footerEl) footerEl.textContent = `${name} · Owner Administration Portal`;
    const subEl = document.getElementById('login-card-subtitle');
    if (subEl) subEl.textContent = `Sign in with your owner account to manage ${name}.`;
  }

  // Paint cached library name immediately if known, then sync live from MongoDB
  try {
    const cachedBrand = window.sessionStorage.getItem('rbn_brand_name');
    if (cachedBrand) applyLoginBranding(cachedBrand);
  } catch {
    // ignore
  }

  // Fetch public library branding (also warms up serverless function + MongoDB connection pool while typing)
  fetch('/api/settings/public', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((res) => {
      const name = res?.data?.libraryName;
      if (name) {
        applyLoginBranding(name);
        try {
          window.sessionStorage.setItem('rbn_brand_name', name);
        } catch {
          // ignore
        }
      }
    })
    .catch(() => {});

  // Prefetch core dashboard assets so post-login navigation is instantaneous
  ['/css/dashboard.css?v=20261203c', '/js/app.js?v=20261203c', '/js/dashboard.js?v=20261203c'].forEach((href) => {
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    document.head.appendChild(link);
  });

  const form = document.getElementById('login-form');
  const identifierInput = document.getElementById('identifier');
  const passwordInput = document.getElementById('password');
  const rememberInput = document.getElementById('rememberMe');
  const toggleBtn = document.getElementById('toggle-password');
  const errorBox = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.hidden = true;
  }

  toggleBtn.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    toggleBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    toggleBtn.innerHTML = isPassword
      ? '<i data-lucide="eye-off"></i>'
      : '<i data-lucide="eye"></i>';
    if (window.lucide) window.lucide.createIcons();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    const identifier = identifierInput.value.trim();
    const password = passwordInput.value;

    if (!identifier || !password) {
      showError('Please enter both your username/email and password.');
      return;
    }

    const originalLabel = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> Signing in...';

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          rememberMe: rememberInput.checked,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Sign in failed. Check your credentials.');
      }

      // Cache lightweight UI chrome (name, library title, badges) for zero-wait dashboard shell paint
      if (data.data) {
        try {
          window.sessionStorage.setItem(
            'rbn_shell_cache',
            JSON.stringify({
              admin: data.data.admin || null,
              settings: data.data.settings || null,
              booksOnLoan: data.data.booksOnLoan || 0,
              unreadNotifications: data.data.unreadNotifications || 0,
              cachedAt: Date.now(),
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      }

      window.location.href = '/index.html';
    } catch (err) {
      showError(err.message || 'Unable to connect to the server.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalLabel;
      if (window.lucide) window.lucide.createIcons();
    }
  });
});

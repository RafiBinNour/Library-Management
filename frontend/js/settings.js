/* ==========================================================================
   Settings & Owner Profile Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'settings', title: 'Settings', breadcrumb: 'Settings' });
  if (!ctx) return;

  const { admin, settings } = ctx;

  function hydrateSettings(s) {
    document.getElementById('set-libraryName').value = s.libraryName || '';
    document.getElementById('set-contactNumber').value = s.contactNumber || '';
    document.getElementById('set-email').value = s.email || '';
    document.getElementById('set-address').value = s.address || '';
    document.getElementById('set-description').value = s.description || '';
    document.getElementById('set-defaultBorrowDays').value = s.defaultBorrowDays ?? 14;
    document.getElementById('set-maxBooksPerMember').value = s.maxBooksPerMember ?? 5;
    document.getElementById('set-dailyFineRate').value = s.dailyFineRate ?? 10;
    document.getElementById('set-currencySymbol').value = s.currencySymbol || '৳';
    document.getElementById('set-defaultAvailability').value = s.defaultBookAvailability || 'available';
    document.getElementById('set-allowOverdue').checked = Boolean(s.allowOverdueBorrowing);

    if (s.libraryLogo) {
      document.getElementById('logo-preview').innerHTML = `<img src="${App.escapeHTML(s.libraryLogo)}" alt="Library logo">`;
    }
  }

  function hydrateProfile(a) {
    document.getElementById('owner-name').value = a.name || '';
    document.getElementById('owner-email').value = a.email || '';
    const preview = document.getElementById('owner-avatar-preview');
    preview.innerHTML = a.avatar
      ? `<img src="${App.escapeHTML(a.avatar)}" alt="${App.escapeHTML(a.name)}">`
      : App.escapeHTML(App.initials(a.name));
  }

  hydrateSettings(settings);
  hydrateProfile(admin);

  // Ensure the settings form reflects the freshest MongoDB document even when shell hydrated from cache
  App.api('/api/settings')
    .then((res) => {
      if (res?.data) {
        App.setSettings(res.data);
        hydrateSettings(res.data);
      }
    })
    .catch(() => {});

  // Live visual preview of Library Name in sidebar, header & tab title while typing (persisted on Save)
  document.getElementById('set-libraryName').addEventListener('input', (e) => {
    const draft = e.target.value.trim();
    if (!draft) return;
    document.title = `Settings — ${draft}`;
    const topEl = document.getElementById('top-library-name');
    if (topEl) topEl.textContent = draft;
    const footerEl = document.getElementById('footer-brand');
    if (footerEl) footerEl.textContent = `${draft} · Your library, beautifully organized.`;
    const sideEl = document.getElementById('sidebar-brand-name');
    if (sideEl) {
      sideEl.textContent = draft;
      sideEl.title = draft;
      sideEl.style.fontSize = draft.length > 16 ? '15px' : draft.length > 11 ? '17px' : '';
    }
  });

  document.getElementById('set-libraryLogo').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) document.getElementById('logo-preview').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Logo preview">`;
  });

  document.getElementById('owner-avatar-input').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) document.getElementById('owner-avatar-preview').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Avatar preview">`;
  });

  // Save Library Settings
  document.getElementById('library-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const originalHTML = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner"></span> Saving...';
    }

    const fd = new FormData(form);
    fd.set('allowOverdueBorrowing', String(document.getElementById('set-allowOverdue').checked));
    if (!fd.get('libraryLogo')?.size) fd.delete('libraryLogo');

    try {
      const res = await App.api('/api/settings', { method: 'PUT', body: fd });
      App.setSettings(res.data);
      hydrateSettings(res.data);
      App.toast(res.message, 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;
        App.refreshIcons();
      }
    }
  });

  // Update Owner Profile
  document.getElementById('owner-profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (!fd.get('avatar')?.size) fd.delete('avatar');

    try {
      const res = await App.api('/api/auth/profile', { method: 'PUT', body: fd });
      App.setAdmin(res.data.admin);
      hydrateProfile(res.data.admin);
      App.toast(res.message, 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  // Change Owner Password
  document.getElementById('change-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-new-password').value;

    if (newPassword !== confirmPassword) {
      App.toast('New passwords do not match.', 'error');
      return;
    }

    try {
      const res = await App.api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      e.target.reset();
      App.toast(res.message, 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });
});

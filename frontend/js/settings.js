/* ==========================================================================
   Settings & Owner Profile Controller
   ========================================================================== */
'use strict';

App.registerPage('/settings.html', async () => {
  const ctx = await App.initShell({ page: 'settings', title: 'Settings', breadcrumb: 'Settings' });
  if (!ctx) return;

  const { admin, settings } = ctx;

  const fineRateInput = document.getElementById('set-dailyFineRate');
  const currencyInput = document.getElementById('set-currencySymbol');
  const graceDaysInput = document.getElementById('set-fineGraceDays');
  const maxFineInput = document.getElementById('set-maxFineAmount');
  const fineCurrencyLabel = document.getElementById('fine-rate-currency-label');
  const finePreviewText = document.getElementById('fine-preview-text');

  function updateFinePreview() {
    const rate = Math.max(0, Number(fineRateInput.value) || 0);
    const cur = (currencyInput.value || '৳').trim() || '৳';
    const grace = Math.max(0, parseInt(graceDaysInput.value, 10) || 0);
    const cap = Math.max(0, Number(maxFineInput.value) || 0);

    if (fineCurrencyLabel) fineCurrencyLabel.textContent = cur;

    // Update active state & currency symbol on preset chips
    document.querySelectorAll('[data-fine-preset]').forEach((btn) => {
      const val = Number(btn.dataset.finePreset);
      btn.textContent = val === 0 ? `${cur}0 (Free)` : `${cur}${val}/day`;
      btn.classList.toggle('active', rate === val);
    });
    document.querySelectorAll('[data-currency-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.currencyPreset.trim() === cur);
    });

    if (rate === 0) {
      finePreviewText.innerHTML = '<strong>No overdue fine</strong> — books returned late will be charged <strong>' + App.escapeHTML(App.formatMoney(0, cur)) + '</strong>.';
      return;
    }

    const sampleDays = 5;
    const chargeable = Math.max(0, sampleDays - grace);
    let sampleFine = Math.round(chargeable * rate * 100) / 100;
    let capNote = '';
    if (cap > 0 && sampleFine > cap) {
      sampleFine = cap;
      capNote = ` (capped at ${App.formatMoney(cap, cur)})`;
    } else if (cap > 0) {
      capNote = ` · Max cap ${App.formatMoney(cap, cur)}`;
    }
    const graceNote = grace > 0 ? ` after ${grace} free grace day${grace === 1 ? '' : 's'}` : '';

    finePreviewText.innerHTML = `Active rate: <strong>${App.escapeHTML(App.formatMoney(rate, cur))}/day</strong>${App.escapeHTML(graceNote)}. Example: <strong>${sampleDays} days overdue</strong> = <strong>${App.escapeHTML(App.formatMoney(sampleFine, cur))}</strong>${App.escapeHTML(capNote)}.`;
  }

  function hydrateSettings(s) {
    document.getElementById('set-libraryName').value = s.libraryName || '';
    document.getElementById('set-librarySubtitle').value =
      s.librarySubtitle !== undefined ? s.librarySubtitle : 'LIBRARY WORKSPACE';
    document.getElementById('set-contactNumber').value = s.contactNumber || '';
    document.getElementById('set-email').value = s.email || '';
    document.getElementById('set-address').value = s.address || '';
    document.getElementById('set-description').value = s.description || '';
    document.getElementById('set-defaultBorrowDays').value = s.defaultBorrowDays ?? 14;
    document.getElementById('set-maxBooksPerMember').value = s.maxBooksPerMember ?? 5;
    fineRateInput.value = s.dailyFineRate ?? 10;
    currencyInput.value = s.currencySymbol || '৳';
    graceDaysInput.value = s.fineGraceDays ?? 0;
    maxFineInput.value = s.maxFineAmount ?? 0;
    document.getElementById('set-defaultAvailability').value = s.defaultBookAvailability || 'available';
    document.getElementById('set-allowOverdue').checked = Boolean(s.allowOverdueBorrowing);

    if (s.libraryLogo) {
      document.getElementById('logo-preview').innerHTML = `<img src="${App.escapeHTML(s.libraryLogo)}" alt="Library logo">`;
    }
    updateFinePreview();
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

  // Live visual preview of Brand Subtitle in sidebar while typing (persisted on Save)
  document.getElementById('set-librarySubtitle').addEventListener('input', (e) => {
    const tagEl = document.getElementById('sidebar-brand-subtitle');
    if (tagEl) tagEl.textContent = e.target.value.trim();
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

  // Quick Fine Rate & Currency Preset Buttons + Live Preview
  [fineRateInput, currencyInput, graceDaysInput, maxFineInput].forEach((el) => {
    el.addEventListener('input', updateFinePreview);
  });

  document.querySelectorAll('[data-fine-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      fineRateInput.value = btn.dataset.finePreset;
      updateFinePreview();
    });
  });

  document.querySelectorAll('[data-currency-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currencyInput.value = btn.dataset.currencyPreset.trim();
      updateFinePreview();
    });
  });

  // Save Overdue Fine & Penalty Settings
  document.getElementById('fine-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const originalHTML = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner"></span> Saving...';
    }

    try {
      const res = await App.api('/api/settings', {
        method: 'PUT',
        body: {
          dailyFineRate: Number(fineRateInput.value),
          currencySymbol: (currencyInput.value || '৳').trim(),
          fineGraceDays: parseInt(graceDaysInput.value, 10) || 0,
          maxFineAmount: Number(maxFineInput.value) || 0,
        },
      });
      App.setSettings(res.data);
      hydrateSettings(res.data);
      App.toast(
        `Fine settings saved (${App.formatMoney(res.data.dailyFineRate, res.data.currencySymbol)}/day).`,
        'success'
      );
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
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const originalHTML = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner"></span> Updating...';
    }
    const fd = new FormData(form);
    if (!fd.get('avatar')?.size) fd.delete('avatar');

    try {
      const res = await App.api('/api/auth/profile', { method: 'PUT', body: fd });
      App.setAdmin(res.data.admin);
      hydrateProfile(res.data.admin);
      App.toast(res.message, 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;
      }
    }
  });

  // Change Owner Password
  document.getElementById('change-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-new-password').value;

    if (newPassword !== confirmPassword) {
      App.toast('New passwords do not match.', 'error');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    const originalHTML = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner"></span> Updating...';
    }

    try {
      const res = await App.api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      form.reset();
      App.toast(res.message, 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;
      }
    }
  });
});

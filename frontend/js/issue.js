/* ==========================================================================
   Book Issue Controller (Live Settings Rules, Grace Period & Atomic Stock)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'issue', title: 'Issue Books', breadcrumb: 'Issue Books' });
  if (!ctx) return;

  let settings = {
    defaultBorrowDays: 14,
    maxBooksPerMember: 5,
    dailyFineRate: 10,
    fineGraceDays: 0,
    maxFineAmount: 0,
    currencySymbol: '৳',
    allowOverdueBorrowing: false,
    defaultBookAvailability: 'available',
    ...(ctx.settings || {}),
  };

  const memberSearchInput = document.getElementById('member-picker-search');
  const memberSelect = document.getElementById('issue-member-select');
  const bookSearchInput = document.getElementById('book-picker-search');
  const bookResultsEl = document.getElementById('book-picker-results');
  const selectedListEl = document.getElementById('selected-books-list');
  const issueDateInput = document.getElementById('issue-date');
  const dueDateInput = document.getElementById('due-date');
  const notesInput = document.getElementById('issue-notes');
  const confirmBtn = document.getElementById('confirm-issue-btn');
  const ruleAlertEl = document.getElementById('issue-rule-alert');
  const ruleAlertText = document.getElementById('issue-rule-alert-text');

  const todayStr = App.formatDateInput(new Date());
  issueDateInput.value = todayStr;
  dueDateInput.value = App.addDaysToDate(todayStr, settings.defaultBorrowDays);

  let membersCache = [];
  let booksCache = [];
  const selectedBooks = new Map();
  let dueManuallyChanged = false;

  function renderLendingRules() {
    const cur = settings.currencySymbol || '৳';
    const grace = Math.max(0, parseInt(settings.fineGraceDays, 10) || 0);
    const rate = Math.max(0, Number(settings.dailyFineRate || 0));
    const cap = Math.max(0, Number(settings.maxFineAmount || 0));

    document.getElementById('rule-max-books').textContent = `${settings.maxBooksPerMember} book${settings.maxBooksPerMember === 1 ? '' : 's'}`;
    document.getElementById('rule-borrow-days').textContent = `${settings.defaultBorrowDays} day${settings.defaultBorrowDays === 1 ? '' : 's'}`;
    document.getElementById('rule-grace-days').textContent =
      grace > 0 ? `${grace} free day${grace === 1 ? '' : 's'}` : 'None (0 days)';
    document.getElementById('rule-fine-rate').textContent =
      rate > 0
        ? `${App.formatMoney(rate, cur)}/day${cap > 0 ? ` (max ${App.formatMoney(cap, cur)})` : ''}`
        : 'No fine (Free)';
    document.getElementById('rule-overdue-policy').textContent = settings.allowOverdueBorrowing
      ? 'Allowed'
      : 'Blocked until returned';
    document.getElementById('rule-availability-policy').textContent =
      settings.defaultBookAvailability === 'reference-only'
        ? 'Reference Only (Default)'
        : 'Available for Borrowing';

    updateSchedulePreview();
    validateSelectionRules();
  }

  function updateSchedulePreview() {
    const dueStr = dueDateInput.value;
    const issueStr = issueDateInput.value;
    const cur = settings.currencySymbol || '৳';
    const grace = Math.max(0, parseInt(settings.fineGraceDays, 10) || 0);
    const rate = Math.max(0, Number(settings.dailyFineRate || 0));
    const cap = Math.max(0, Number(settings.maxFineAmount || 0));

    const schedDueEl = document.getElementById('sched-due-date');
    const schedDaysEl = document.getElementById('sched-borrow-days');
    const schedGraceEndEl = document.getElementById('sched-grace-end');
    const schedGraceNoteEl = document.getElementById('sched-grace-note');
    const schedFineRateEl = document.getElementById('sched-fine-rate');
    const schedFineCapEl = document.getElementById('sched-fine-cap');

    if (dueStr) {
      schedDueEl.textContent = App.formatDate(`${dueStr}T12:00:00`);
      if (issueStr) {
        const diffDays = Math.round(
          (new Date(`${dueStr}T12:00:00`) - new Date(`${issueStr}T12:00:00`)) / 86400000
        );
        schedDaysEl.textContent =
          diffDays > 0 ? `${diffDays}-day loan period` : 'Due date must be after issue date';
      }

      if (grace > 0) {
        const graceEndStr = App.addDaysToDate(dueStr, grace);
        schedGraceEndEl.textContent = App.formatDate(`${graceEndStr}T12:00:00`);
        schedGraceNoteEl.textContent = `+${grace} free day${grace === 1 ? '' : 's'} · ${App.formatMoney(0, cur)} fine`;
      } else {
        schedGraceEndEl.textContent = 'No grace days';
        schedGraceNoteEl.textContent = 'Fine starts the day after due date';
      }
    } else {
      schedDueEl.textContent = '—';
      schedGraceEndEl.textContent = '—';
    }

    if (rate > 0) {
      schedFineRateEl.textContent = `${App.formatMoney(rate, cur)} / day`;
      schedFineCapEl.textContent =
        cap > 0
          ? `Capped at ${App.formatMoney(cap, cur)} max per book`
          : grace > 0
            ? `Starts after ${grace}-day grace period`
            : 'Charged per overdue day';
    } else {
      schedFineRateEl.textContent = `${App.formatMoney(0, cur)} (Free)`;
      schedFineCapEl.textContent = 'No late fines configured';
    }
  }

  function validateSelectionRules() {
    const member = membersCache.find((x) => x._id === memberSelect.value);
    let blockReason = '';

    if (member) {
      const activeCount = Number(member.activeBorrows || 0);
      const overdueCount = Number(member.overdueBorrows || 0);
      if (!settings.allowOverdueBorrowing && overdueCount > 0) {
        blockReason = `${member.fullName} has ${overdueCount} overdue book${overdueCount === 1 ? '' : 's'} past grace period. Return them first or allow overdue borrowing in Settings.`;
      } else if (activeCount + selectedBooks.size > settings.maxBooksPerMember) {
        const remaining = Math.max(0, settings.maxBooksPerMember - activeCount);
        blockReason = `Borrowing limit exceeded: ${member.fullName} holds ${activeCount}/${settings.maxBooksPerMember} books (can borrow at most ${remaining} more).`;
      }
    }

    if (blockReason) {
      ruleAlertText.textContent = blockReason;
      ruleAlertEl.hidden = false;
      confirmBtn.disabled = true;
    } else {
      ruleAlertEl.hidden = true;
      ruleAlertText.textContent = '';
      confirmBtn.disabled = false;
    }
  }

  async function loadLatestSettings() {
    try {
      const res = await App.api('/api/settings');
      if (res?.data) {
        settings = { ...settings, ...res.data };
        App.setSettings(res.data);
        if (!dueManuallyChanged && issueDateInput.value) {
          dueDateInput.value = App.addDaysToDate(issueDateInput.value, settings.defaultBorrowDays);
        }
        renderLendingRules();
        updateMemberSummary();
      }
    } catch {
      // Keep shell settings fallback
    }
  }

  async function loadMembers(query = '') {
    try {
      const params = new URLSearchParams({ status: 'active', limit: '100', search: query });
      const res = await App.api(`/api/members?${params.toString()}`);
      membersCache = res.data.items || [];
      const currentVal = memberSelect.value;

      memberSelect.innerHTML =
        '<option value="">Select an active member...</option>' +
        membersCache
          .map(
            (m) =>
              `<option value="${App.escapeHTML(m._id)}" ${m._id === currentVal ? 'selected' : ''}>${App.escapeHTML(m.fullName)} (${App.escapeHTML(m.memberId)}) · ${m.activeBorrows || 0}/${settings.maxBooksPerMember} active</option>`
          )
          .join('');
      updateMemberSummary();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  async function loadBooks(query = '') {
    try {
      const params = new URLSearchParams({ availability: 'available', limit: '40', search: query });
      const res = await App.api(`/api/books?${params.toString()}`);
      booksCache = res.data.items || [];
      renderBookPicker();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  function renderBookPicker() {
    if (!booksCache.length) {
      bookResultsEl.innerHTML =
        '<div style="padding:14px;font-size:13px;color:var(--text-secondary)">No available borrowable books match your search.</div>';
      return;
    }

    bookResultsEl.innerHTML = booksCache
      .map((b) => {
        const isPicked = selectedBooks.has(b._id);
        const outOfStock = Number(b.availableCopies || 0) < 1;
        const disabled = isPicked || outOfStock;
        return `
          <button type="button" class="picker-item" data-pick-book="${App.escapeHTML(b._id)}" ${disabled ? 'disabled' : ''}>
            <div>
              <strong style="display:block;font-size:13.5px">${App.escapeHTML(b.title)}</strong>
              <small style="color:var(--text-secondary)">${App.escapeHTML(b.author?.fullName || 'Unknown')} · ISBN ${App.escapeHTML(b.isbn)}</small>
            </div>
            <span class="badge ${isPicked ? 'info' : outOfStock ? 'unavailable' : ''}">${isPicked ? 'Selected' : outOfStock ? 'Out of stock' : `${b.availableCopies} avail`}</span>
          </button>
        `;
      })
      .join('');

    bookResultsEl.querySelectorAll('[data-pick-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = booksCache.find((x) => x._id === btn.dataset.pickBook);
        if (!b || Number(b.availableCopies || 0) < 1) return;
        selectedBooks.set(b._id, b);
        renderSelectedBooks();
        renderBookPicker();
        validateSelectionRules();
      });
    });
  }

  function renderSelectedBooks() {
    if (!selectedBooks.size) {
      selectedListEl.innerHTML =
        '<div class="form-help">Click one or more available books above to add them to this lending transaction.</div>';
      return;
    }

    selectedListEl.innerHTML = [...selectedBooks.values()]
      .map(
        (b) => `
          <div class="selected-book-chip">
            <div>
              <strong>${App.escapeHTML(b.title)}</strong>
              <small>${App.escapeHTML(b.author?.fullName || '')} · ${b.availableCopies} cop${b.availableCopies === 1 ? 'y' : 'ies'} available</small>
            </div>
            <button type="button" class="action-btn danger" data-remove-book="${App.escapeHTML(b._id)}">Remove</button>
          </div>
        `
      )
      .join('');

    selectedListEl.querySelectorAll('[data-remove-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedBooks.delete(btn.dataset.removeBook);
        renderSelectedBooks();
        renderBookPicker();
        validateSelectionRules();
      });
    });
  }

  function updateMemberSummary() {
    const card = document.getElementById('selected-member-card');
    const m = membersCache.find((x) => x._id === memberSelect.value);
    if (!m) {
      card.hidden = true;
      validateSelectionRules();
      return;
    }
    card.hidden = false;
    document.getElementById('sel-member-id').textContent = `${m.fullName} · ${m.memberId}`;
    document.getElementById('sel-member-details').innerHTML = `
      <div class="meta-list">
        <div class="meta-item"><span>Active Loans</span><strong>${m.activeBorrows || 0} / ${settings.maxBooksPerMember}</strong></div>
        <div class="meta-item"><span>Overdue Books</span><strong style="color:${m.overdueBorrows ? 'var(--danger-text)' : 'var(--success-text)'}">${m.overdueBorrows || 0}</strong></div>
        <div class="meta-item"><span>Phone</span><strong>${App.escapeHTML(m.phone)}</strong></div>
        <div class="meta-item"><span>Status</span><strong>${App.escapeHTML(m.status)}</strong></div>
      </div>
    `;
    validateSelectionRules();
  }

  issueDateInput.addEventListener('change', () => {
    if (!dueManuallyChanged && issueDateInput.value) {
      dueDateInput.value = App.addDaysToDate(issueDateInput.value, settings.defaultBorrowDays);
    }
    updateSchedulePreview();
  });
  dueDateInput.addEventListener('input', () => {
    dueManuallyChanged = true;
    updateSchedulePreview();
  });

  memberSelect.addEventListener('change', updateMemberSummary);
  memberSearchInput.addEventListener('input', App.debounce(() => loadMembers(memberSearchInput.value.trim()), 220));
  bookSearchInput.addEventListener('input', App.debounce(() => loadBooks(bookSearchInput.value.trim()), 220));

  document.getElementById('clear-issue-btn').addEventListener('click', () => {
    selectedBooks.clear();
    notesInput.value = '';
    dueManuallyChanged = false;
    issueDateInput.value = App.formatDateInput(new Date());
    dueDateInput.value = App.addDaysToDate(issueDateInput.value, settings.defaultBorrowDays);
    renderSelectedBooks();
    renderBookPicker();
    updateSchedulePreview();
    validateSelectionRules();
  });

  document.getElementById('issue-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const memberId = memberSelect.value;
    if (!memberId) {
      App.toast('Please select an active member.', 'error');
      return;
    }
    if (!selectedBooks.size) {
      App.toast('Please select at least one available book to issue.', 'error');
      return;
    }
    if (dueDateInput.value <= issueDateInput.value) {
      App.toast('Due date must be after the issue date.', 'error');
      return;
    }

    const orig = confirmBtn.innerHTML;
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<span class="spinner"></span> Issuing...';

    try {
      const res = await App.api('/api/transactions/issue', {
        method: 'POST',
        body: {
          memberId,
          bookIds: [...selectedBooks.keys()],
          issueDate: issueDateInput.value,
          dueDate: dueDateInput.value,
          notes: notesInput.value.trim(),
        },
      });
      App.toast(res.message, 'success');
      selectedBooks.clear();
      notesInput.value = '';
      renderSelectedBooks();
      await Promise.all([loadMembers(memberSearchInput.value.trim()), loadBooks(bookSearchInput.value.trim())]);
      App.loadIssuedNavBadge();
      App.loadNotifications();
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = orig;
      validateSelectionRules();
      App.refreshIcons();
    }
  });

  renderLendingRules();

  // Load latest saved settings, active members, and borrowable books in parallel
  await Promise.all([loadLatestSettings(), loadMembers(), loadBooks()]);
  renderSelectedBooks();

  // Pre-select member or book from query string
  const qs = new URLSearchParams(window.location.search);
  if (qs.get('memberId')) {
    memberSelect.value = qs.get('memberId');
    updateMemberSummary();
  }
  if (qs.get('bookId')) {
    const found = booksCache.find((b) => b._id === qs.get('bookId'));
    if (found) {
      selectedBooks.set(found._id, found);
      renderSelectedBooks();
      renderBookPicker();
      validateSelectionRules();
    }
  }
});

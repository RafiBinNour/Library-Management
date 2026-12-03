/* ==========================================================================
   Book Issue Controller (Multi-Book Lending + Atomic MongoDB Updates)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'issue', title: 'Issue Books', breadcrumb: 'Issue Books' });
  if (!ctx) return;

  const settings = ctx.settings || { defaultBorrowDays: 14, maxBooksPerMember: 5 };
  document.getElementById('rule-max-books').textContent = settings.maxBooksPerMember;
  document.getElementById('rule-borrow-days').textContent = settings.defaultBorrowDays;

  const memberSearchInput = document.getElementById('member-picker-search');
  const memberSelect = document.getElementById('issue-member-select');
  const bookSearchInput = document.getElementById('book-picker-search');
  const bookResultsEl = document.getElementById('book-picker-results');
  const selectedListEl = document.getElementById('selected-books-list');
  const issueDateInput = document.getElementById('issue-date');
  const dueDateInput = document.getElementById('due-date');
  const notesInput = document.getElementById('issue-notes');

  const todayStr = App.formatDateInput(new Date());
  issueDateInput.value = todayStr;
  dueDateInput.value = App.addDaysToDate(todayStr, settings.defaultBorrowDays);

  let membersCache = [];
  let booksCache = [];
  const selectedBooks = new Map();
  let dueManuallyChanged = false;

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
              `<option value="${App.escapeHTML(m._id)}" ${m._id === currentVal ? 'selected' : ''}>${App.escapeHTML(m.fullName)} (${App.escapeHTML(m.memberId)}) · ${m.activeBorrows || 0} active</option>`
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
        '<div style="padding:14px;font-size:13px;color:var(--text-secondary)">No available books match your search.</div>';
      return;
    }

    bookResultsEl.innerHTML = booksCache
      .map((b) => {
        const isPicked = selectedBooks.has(b._id);
        return `
          <button type="button" class="picker-item" data-pick-book="${App.escapeHTML(b._id)}" ${isPicked ? 'disabled' : ''}>
            <div>
              <strong style="display:block;font-size:13.5px">${App.escapeHTML(b.title)}</strong>
              <small style="color:var(--text-secondary)">${App.escapeHTML(b.author?.fullName || 'Unknown')} · ISBN ${App.escapeHTML(b.isbn)}</small>
            </div>
            <span class="badge ${isPicked ? 'info' : ''}">${isPicked ? 'Selected' : `${b.availableCopies} avail`}</span>
          </button>
        `;
      })
      .join('');

    bookResultsEl.querySelectorAll('[data-pick-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = booksCache.find((x) => x._id === btn.dataset.pickBook);
        if (!b) return;
        selectedBooks.set(b._id, b);
        renderSelectedBooks();
        renderBookPicker();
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
      });
    });
  }

  function updateMemberSummary() {
    const card = document.getElementById('selected-member-card');
    const m = membersCache.find((x) => x._id === memberSelect.value);
    if (!m) {
      card.hidden = true;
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
  }

  issueDateInput.addEventListener('change', () => {
    if (!dueManuallyChanged && issueDateInput.value) {
      dueDateInput.value = App.addDaysToDate(issueDateInput.value, settings.defaultBorrowDays);
    }
  });
  dueDateInput.addEventListener('input', () => {
    dueManuallyChanged = true;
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

    const btn = document.getElementById('confirm-issue-btn');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Issuing...';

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
      btn.disabled = false;
      btn.innerHTML = orig;
      App.refreshIcons();
    }
  });

  await Promise.all([loadMembers(), loadBooks()]);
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
    }
  }
});

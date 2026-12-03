/* ==========================================================================
   Borrowing History Controller (Filters, Sorting, Pagination, CSV Export)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'history', title: 'Borrowing History', breadcrumb: 'Borrowing History' });
  if (!ctx) return;

  const searchInput = document.getElementById('history-search');
  const statusSelect = document.getElementById('history-status');
  const memberSelect = document.getElementById('history-member');
  const bookSelect = document.getElementById('history-book');
  const fromInput = document.getElementById('history-from');
  const toInput = document.getElementById('history-to');
  const sortSelect = document.getElementById('history-sort');
  const tbody = document.getElementById('history-tbody');

  function buildParams(page = 1) {
    return new URLSearchParams({
      page: String(page),
      limit: '15',
      search: searchInput.value.trim(),
      status: statusSelect.value,
      member: memberSelect.value,
      book: bookSelect.value,
      dateFrom: fromInput.value,
      dateTo: toInput.value,
      sort: sortSelect.value,
    });
  }

  async function loadFilterOptions() {
    try {
      const [memRes, bookRes] = await Promise.all([
        App.api('/api/members?limit=100'),
        App.api('/api/books?limit=100'),
      ]);

      memberSelect.innerHTML =
        '<option value="all">All members</option>' +
        (memRes.data.items || [])
          .map((m) => `<option value="${App.escapeHTML(m._id)}">${App.escapeHTML(m.fullName)} (${App.escapeHTML(m.memberId)})</option>`)
          .join('');

      bookSelect.innerHTML =
        '<option value="all">All books</option>' +
        (bookRes.data.items || [])
          .map((b) => `<option value="${App.escapeHTML(b._id)}">${App.escapeHTML(b.title)}</option>`)
          .join('');
    } catch {
      // Non-blocking
    }
  }

  async function loadHistory(page = 1) {
    try {
      const res = await App.api(`/api/transactions/history?${buildParams(page).toString()}`);
      const { items, pagination, currencySymbol } = res.data;

      document.getElementById('history-count-label').textContent =
        `${pagination.total} transaction${pagination.total === 1 ? '' : 's'} found`;

      if (!items.length) {
        tbody.innerHTML = `
          <tr>
            <td colspan="8">
              <div class="empty-state">
                <div class="empty-state-icon"><i data-lucide="history"></i></div>
                <h3>No borrowing history found</h3>
                <p>Transactions will appear here automatically as books are issued and returned.</p>
              </div>
            </td>
          </tr>
        `;
      } else {
        tbody.innerHTML = items
          .map(
            (tx) => `
              <tr>
                <td class="mono">${App.escapeHTML(tx.transactionId)}</td>
                <td>
                  <div class="cell-title">${App.escapeHTML(tx.member?.fullName || tx.memberSnapshot?.fullName || '—')}</div>
                  <div class="cell-sub mono">${App.escapeHTML(tx.member?.memberId || tx.memberSnapshot?.memberId || '')}</div>
                </td>
                <td>
                  <div class="cell-title">${App.escapeHTML(tx.book?.title || tx.bookSnapshot?.title || '—')}</div>
                  <div class="cell-sub mono">${App.escapeHTML(tx.book?.isbn || tx.bookSnapshot?.isbn || '')}</div>
                </td>
                <td>${App.escapeHTML(App.formatDate(tx.issueDate))}</td>
                <td>${App.escapeHTML(App.formatDate(tx.dueDate))}</td>
                <td>${App.escapeHTML(App.formatDate(tx.returnDate))}</td>
                <td>${tx.fineAmount > 0 ? App.escapeHTML(App.formatMoney(tx.fineAmount, currencySymbol)) : '—'}</td>
                <td>${App.badge(tx.status)}</td>
              </tr>
            `
          )
          .join('');
      }

      App.renderPagination(document.getElementById('history-pagination'), pagination, loadHistory);
      App.refreshIcons();
    } catch (err) {
      App.toast(err.message || 'Failed to load borrowing history.', 'error');
    }
  }

  document.getElementById('export-history-btn').addEventListener('click', () => {
    const qs = buildParams(1);
    qs.delete('page');
    qs.delete('limit');
    window.location.href = `/api/transactions/history/export?${qs.toString()}`;
  });

  searchInput.addEventListener('input', App.debounce(() => loadHistory(1), 220));
  [statusSelect, memberSelect, bookSelect, fromInput, toInput, sortSelect].forEach((el) => {
    el.addEventListener('change', () => loadHistory(1));
  });

  await Promise.all([loadFilterOptions(), loadHistory(1)]);
});

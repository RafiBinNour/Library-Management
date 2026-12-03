/* ==========================================================================
   Book Return Controller (Search, Overdue Detection, Atomic Return)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'returns', title: 'Return Books', breadcrumb: 'Return Books' });
  if (!ctx) return;

  const searchInput = document.getElementById('return-search');
  const statusSelect = document.getElementById('return-status-filter');
  const tbody = document.getElementById('returns-tbody');
  let currencySymbol = ctx.settings?.currencySymbol || '৳';

  async function loadActiveLoans() {
    const params = new URLSearchParams({
      search: searchInput.value.trim(),
      status: statusSelect.value,
    });

    try {
      const res = await App.api(`/api/transactions/issued?${params.toString()}`);
      const { items, fineRate, fineGraceDays, maxFineAmount, currencySymbol: cur } = res.data;
      currencySymbol = cur || currencySymbol;

      const extras = [];
      if (fineGraceDays > 0) extras.push(`${fineGraceDays}d grace period`);
      if (maxFineAmount > 0) extras.push(`max ${App.formatMoney(maxFineAmount, currencySymbol)}`);
      const extraText = extras.length ? ` (${extras.join(' · ')})` : '';

      document.getElementById('fine-rate-banner').innerHTML = `
        <i data-lucide="info"></i>
        <span>
          Daily overdue fine rate is <strong>${App.escapeHTML(App.formatMoney(fineRate, currencySymbol))}</strong> per day${App.escapeHTML(extraText)}.
          <a href="/settings.html#fine-settings" style="color:var(--primary-teal);font-weight:700;text-decoration:underline;margin-left:6px">Change Fine Rate</a>
        </span>
      `;
      document.getElementById('returns-count-label').textContent =
        `${items.length} active loan${items.length === 1 ? '' : 's'} currently checked out`;

      renderRows(items);
      App.refreshIcons();
    } catch (err) {
      App.toast(err.message || 'Failed to load issued books.', 'error');
    }
  }

  function renderRows(items) {
    if (!items.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <div class="empty-state-icon"><i data-lucide="check-circle-2"></i></div>
              <h3>No active loans found</h3>
              <p>All issued books have been returned or no active loans match your search.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items
      .map((tx) => {
        const memberName = tx.member?.fullName || tx.memberSnapshot?.fullName || 'Unknown';
        const memberId = tx.member?.memberId || tx.memberSnapshot?.memberId || '';
        const bookTitle = tx.book?.title || tx.bookSnapshot?.title || 'Unknown Book';

        const statusHtml = tx.inGracePeriod
          ? `
              ${App.badge('Grace Period', 'grace')}
              <div class="cell-sub" style="color:var(--warn-text);font-weight:600">
                ${tx.lateDays}d past due · ${tx.graceDaysRemaining}d grace left · ${App.escapeHTML(App.formatMoney(0, currencySymbol))} fine
              </div>
            `
          : `
              ${App.badge(tx.status)}
              ${
                tx.chargeableDays > 0
                  ? `<div class="cell-sub" style="color:var(--danger-text);font-weight:650">${tx.chargeableDays}d chargeable${tx.graceDays > 0 ? ` (${tx.graceDays}d grace)` : ''} · ${App.escapeHTML(App.formatMoney(tx.estimatedFine, currencySymbol))}</div>`
                  : ''
              }
            `;

        return `
          <tr>
            <td class="mono">${App.escapeHTML(tx.transactionId)}</td>
            <td>
              <div class="cell-title">${App.escapeHTML(memberName)}</div>
              <div class="cell-sub mono">${App.escapeHTML(memberId)}</div>
            </td>
            <td>
              <div class="cell-title">${App.escapeHTML(bookTitle)}</div>
              <div class="cell-sub mono">${App.escapeHTML(tx.book?.isbn || tx.bookSnapshot?.isbn || '')}</div>
            </td>
            <td>${App.escapeHTML(App.formatDate(tx.issueDate))}</td>
            <td>
              <div>${App.escapeHTML(App.formatDate(tx.dueDate))}</div>
              ${tx.graceDays > 0 ? `<div class="cell-sub">Grace ends ${App.escapeHTML(App.formatDate(tx.graceEndDate))}</div>` : ''}
            </td>
            <td>${statusHtml}</td>
            <td>
              <button type="button" class="btn btn-sm" data-return-id="${App.escapeHTML(tx._id)}">
                Return Book
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('[data-return-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tx = items.find((x) => x._id === btn.dataset.returnId);
        if (tx) handleReturn(tx);
      });
    });
  }

  async function handleReturn(tx) {
    const bookTitle = tx.book?.title || tx.bookSnapshot?.title || 'Book';
    const memberName = tx.member?.fullName || tx.memberSnapshot?.fullName || 'Member';
    const memberCode = tx.member?.memberId || tx.memberSnapshot?.memberId || '';

    const summaryRows = [
      ['Transaction ID', tx.transactionId],
      ['Member', `${memberName} (${memberCode})`],
      ['Due Date', App.formatDate(tx.dueDate)],
    ];
    if (tx.graceDays > 0) {
      summaryRows.push(['Grace Period Ends', `${App.formatDate(tx.graceEndDate)} (${tx.graceDays} free days)`]);
    }
    summaryRows.push([
      'Chargeable Overdue Days',
      tx.inGracePeriod ? '0 (Within Grace Period)' : String(tx.chargeableDays || 0),
    ]);
    summaryRows.push([
      'Estimated Fine',
      tx.inGracePeriod
        ? `${App.formatMoney(0, currencySymbol)} (Grace Period)`
        : App.formatMoney(tx.estimatedFine || 0, currencySymbol),
    ]);

    const ok = await App.confirmAction({
      title: 'Confirm Book Return',
      message: `Mark “${bookTitle}” as returned today and restore 1 copy to available inventory?`,
      summary: summaryRows,
      confirmLabel: 'Confirm Return',
    });
    if (!ok) return;

    try {
      const res = await App.api('/api/transactions/return', {
        method: 'POST',
        body: { transactionId: tx._id },
      });
      App.toast(res.message, 'success');
      App.loadIssuedNavBadge();
      App.loadNotifications();
      await loadActiveLoans();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  searchInput.addEventListener('input', App.debounce(loadActiveLoans, 220));
  statusSelect.addEventListener('change', loadActiveLoans);

  await loadActiveLoans();
});

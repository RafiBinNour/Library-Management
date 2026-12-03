/* ==========================================================================
   Member Details Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'members', title: 'Member Profile', breadcrumb: 'Members / Profile' });
  if (!ctx) return;

  const id = new URLSearchParams(window.location.search).get('id');
  const root = document.getElementById('member-detail-root');

  if (!id) {
    root.innerHTML = '<div class="card"><div class="empty-state"><h3>Member ID missing</h3><p>Please choose a member from the directory.</p><a class="btn btn-sm" href="/members.html">Back to Members</a></div></div>';
    return;
  }

  async function loadMemberProfile() {
    try {
      const res = await App.api(`/api/members/${encodeURIComponent(id)}`);
      const { member, stats, currentBorrowed, previousHistory } = res.data;

      document.getElementById('member-heading').textContent = member.fullName;
      document.getElementById('member-subheading').textContent =
        `Member ID: ${member.memberId} · Joined ${App.formatDate(member.membershipDate)}`;
      document.getElementById('issue-to-member-btn').href = `/issue-books.html?memberId=${encodeURIComponent(member._id)}`;

      root.innerHTML = `
        <div class="detail-grid">
          <aside class="card">
            <div class="card-body" style="padding-top:24px;text-align:center">
              <div class="avatar" style="width:88px;height:88px;font-size:28px;margin:0 auto 14px">
                ${member.profileImage ? `<img src="${App.escapeHTML(member.profileImage)}" alt="">` : App.escapeHTML(App.initials(member.fullName))}
              </div>
              <h2 style="font-family:var(--font-serif);font-size:22px">${App.escapeHTML(member.fullName)}</h2>
              <div class="cell-sub mono" style="margin:6px 0 12px">${App.escapeHTML(member.memberId)}</div>
              <div style="margin-bottom:18px">${App.badge(member.status)}</div>

              <div class="meta-list" style="grid-template-columns:1fr;text-align:left">
                <div class="meta-item"><span>Phone</span><strong>${App.escapeHTML(member.phone)}</strong></div>
                <div class="meta-item"><span>Email</span><strong>${App.escapeHTML(member.email || '—')}</strong></div>
                <div class="meta-item"><span>Address</span><strong>${App.escapeHTML(member.address || '—')}</strong></div>
                <div class="meta-item"><span>Membership Date</span><strong>${App.escapeHTML(App.formatDate(member.membershipDate))}</strong></div>
              </div>
            </div>
          </aside>

          <div style="display:grid;gap:20px">
            <section class="stats-grid">
              <div class="stat-card">
                <div class="stat-top"><span>Total Books Borrowed</span><span class="stat-icon"><i data-lucide="history"></i></span></div>
                <div class="stat-value">${stats.totalBorrowed}</div>
              </div>
              <div class="stat-card">
                <div class="stat-top"><span>Currently Borrowed</span><span class="stat-icon indigo"><i data-lucide="book-up"></i></span></div>
                <div class="stat-value">${stats.currentlyBorrowed}</div>
              </div>
              <div class="stat-card">
                <div class="stat-top"><span>Overdue Books</span><span class="stat-icon rose"><i data-lucide="alert-circle"></i></span></div>
                <div class="stat-value">${stats.overdueCount}</div>
              </div>
            </section>

            <section class="card">
              <div class="card-header">
                <div>
                  <h2>Currently Borrowed Books</h2>
                  <p>${currentBorrowed.length} active loan${currentBorrowed.length === 1 ? '' : 's'}</p>
                </div>
              </div>
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr><th>Transaction</th><th>Book Title</th><th>Issue Date</th><th>Due Date</th><th>Status</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    ${
                      currentBorrowed.length
                        ? currentBorrowed
                            .map(
                              (tx) => `
                                <tr>
                                  <td class="mono">${App.escapeHTML(tx.transactionId)}</td>
                                  <td><strong>${App.escapeHTML(tx.book?.title || tx.bookSnapshot?.title || '—')}</strong></td>
                                  <td>${App.escapeHTML(App.formatDate(tx.issueDate))}</td>
                                  <td>${App.escapeHTML(App.formatDate(tx.dueDate))}</td>
                                  <td>${App.badge(tx.status)}</td>
                                  <td>
                                    <button type="button" class="action-btn" data-return-tx="${App.escapeHTML(tx._id)}" data-book-title="${App.escapeHTML(tx.book?.title || tx.bookSnapshot?.title || '')}">
                                      Return Book →
                                    </button>
                                  </td>
                                </tr>
                              `
                            )
                            .join('')
                        : '<tr><td colspan="6"><div class="empty-state"><p>No books currently checked out.</p></div></td></tr>'
                    }
                  </tbody>
                </table>
              </div>
            </section>

            <section class="card">
              <div class="card-header">
                <div>
                  <h2>Previous Borrowing History</h2>
                  <p>${previousHistory.length} returned book${previousHistory.length === 1 ? '' : 's'}</p>
                </div>
              </div>
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr><th>Transaction</th><th>Book Title</th><th>Issue Date</th><th>Return Date</th><th>Fine</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    ${
                      previousHistory.length
                        ? previousHistory
                            .map(
                              (tx) => `
                                <tr>
                                  <td class="mono">${App.escapeHTML(tx.transactionId)}</td>
                                  <td><strong>${App.escapeHTML(tx.book?.title || tx.bookSnapshot?.title || '—')}</strong></td>
                                  <td>${App.escapeHTML(App.formatDate(tx.issueDate))}</td>
                                  <td>${App.escapeHTML(App.formatDate(tx.returnDate))}</td>
                                  <td>${App.escapeHTML(App.formatMoney(tx.fineAmount))}</td>
                                  <td>${App.badge(tx.status)}</td>
                                </tr>
                              `
                            )
                            .join('')
                        : '<tr><td colspan="6"><div class="empty-state"><p>No returned books recorded yet.</p></div></td></tr>'
                    }
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      `;

      root.querySelectorAll('[data-return-tx]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await App.confirmAction({
            title: 'Return book',
            message: `Confirm return of “${btn.dataset.bookTitle}” for ${member.fullName}?`,
            confirmLabel: 'Confirm Return',
          });
          if (!ok) return;
          try {
            const ret = await App.api('/api/transactions/return', {
              method: 'POST',
              body: { transactionId: btn.dataset.returnTx },
            });
            App.toast(ret.message, 'success');
            App.loadIssuedNavBadge();
            await loadMemberProfile();
          } catch (err) {
            App.toast(err.message, 'error');
          }
        });
      });

      App.refreshIcons();
    } catch (err) {
      root.innerHTML = `<div class="card"><div class="empty-state"><h3>Unable to load member</h3><p>${App.escapeHTML(err.message)}</p><a class="btn btn-sm" href="/members.html">Back to Members</a></div></div>`;
    }
  }

  await loadMemberProfile();
});

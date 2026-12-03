/* ==========================================================================
   Overview Dashboard Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'dashboard', title: 'Overview', breadcrumb: 'Overview' });
  if (!ctx) return;

  document.getElementById('hero-date-text').textContent = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const ACTIVITY_ICONS = {
    book_added: 'book-plus',
    book_updated: 'book-open',
    book_deleted: 'trash-2',
    category_added: 'folder-plus',
    category_updated: 'folder-kanban',
    category_deleted: 'folder-x',
    author_added: 'pen-tool',
    author_updated: 'pen-tool',
    author_deleted: 'trash-2',
    member_added: 'user-plus',
    member_updated: 'user-check',
    member_deleted: 'user-minus',
    book_issued: 'book-up',
    book_returned: 'book-down',
    settings_updated: 'settings',
  };

  async function loadDashboard() {
    try {
      const [statsRes, activityRes] = await Promise.all([
        App.api('/api/dashboard/stats'),
        App.api('/api/dashboard/recent-activity?limit=8'),
      ]);

      const s = statsRes.data;
      renderStats(s);
      renderRecentLoans(s.recentLoans || []);
      renderCollectionOverview(s);
      renderActivities(activityRes.data || []);
      App.refreshIcons();
    } catch (err) {
      App.toast(err.message || 'Failed to load dashboard statistics.', 'error');
    }
  }

  function renderStats(s) {
    const cards = [
      {
        label: 'Total Books',
        value: s.totalBooks,
        note: `<b>${s.totalCategories} categories</b> · ${s.totalAuthors} authors`,
        icon: 'book-open',
        tone: '',
      },
      {
        label: 'Total Copies',
        value: s.totalCopies,
        note: `<b>${s.availableBooks} available</b> on shelves`,
        icon: 'library',
        tone: 'sage',
      },
      {
        label: 'Total Members',
        value: s.totalMembers,
        note: `<b>${s.activeMembers} active</b> members`,
        icon: 'users',
        tone: 'beige',
      },
      {
        label: 'Books on Loan',
        value: s.booksOnLoan,
        note: 'Currently borrowed by members',
        icon: 'book-up',
        tone: 'indigo',
      },
      {
        label: 'Available Books',
        value: s.availableBooks,
        note: 'Copies ready to be issued',
        icon: 'check-circle-2',
        tone: 'sage',
      },
      {
        label: 'Overdue Books',
        value: s.overdueBooks,
        note: s.overdueBooks > 0 ? 'Requires immediate follow-up' : 'All loans are on time',
        icon: 'calendar-clock',
        tone: 'rose',
      },
    ];

    document.getElementById('dashboard-stats').innerHTML = cards
      .map(
        (c) => `
          <article class="stat-card">
            <div class="stat-top">
              <span>${App.escapeHTML(c.label)}</span>
              <span class="stat-icon ${c.tone}"><i data-lucide="${c.icon}"></i></span>
            </div>
            <div class="stat-value">${App.escapeHTML(c.value)}</div>
            <div class="stat-note">${c.note}</div>
          </article>
        `
      )
      .join('');
  }

  function renderRecentLoans(loans) {
    const tbody = document.getElementById('recent-loans-body');
    if (!loans.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">
            <div class="empty-state">
              <div class="empty-state-icon"><i data-lucide="book-open"></i></div>
              <h3>No borrowing activity yet</h3>
              <p>Add books and members, then issue your first book to see live activity here.</p>
              <a href="/issue-books.html" class="btn btn-sm">Issue a Book</a>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = loans
      .map((tx) => {
        const title = tx.book?.title || tx.bookSnapshot?.title || 'Unknown Book';
        const author = tx.bookSnapshot?.authorName || '';
        const cover = tx.book?.coverImage;
        const memberName = tx.member?.fullName || tx.memberSnapshot?.fullName || 'Unknown Member';
        const memberCode = tx.member?.memberId || tx.memberSnapshot?.memberId || '';

        return `
          <tr>
            <td>
              <div class="book-cell">
                <div class="book-thumb">
                  ${cover ? `<img src="${App.escapeHTML(cover)}" alt="">` : App.escapeHTML(title[0] || 'B')}
                </div>
                <div>
                  <div class="cell-title">${App.escapeHTML(title)}</div>
                  <div class="cell-sub">${App.escapeHTML(author)}</div>
                </div>
              </div>
            </td>
            <td>
              <div class="cell-title">${App.escapeHTML(memberName)}</div>
              <div class="cell-sub mono">${App.escapeHTML(memberCode)}</div>
            </td>
            <td>${App.escapeHTML(App.formatDate(tx.issueDate))}</td>
            <td>${App.escapeHTML(App.formatDate(tx.dueDate))}</td>
            <td>${App.badge(tx.status)}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderCollectionOverview(s) {
    const total = s.totalCopies || 0;
    const avail = s.availableBooks || 0;
    const issued = s.issuedCopies || 0;
    const availPct = total ? Math.round((avail / total) * 100) : 0;
    const loanPct = total ? Math.round((issued / total) * 100) : 0;

    document.getElementById('inv-avail').textContent = `${avail} / ${total}`;
    document.getElementById('inv-avail-bar').style.width = `${availPct}%`;
    document.getElementById('inv-loan').textContent = `${issued} / ${total}`;
    document.getElementById('inv-loan-bar').style.width = `${loanPct}%`;
  }

  function renderActivities(items) {
    const container = document.getElementById('activity-feed');
    if (!items.length) {
      container.innerHTML =
        '<div class="empty-state" style="padding:26px"><p>No recent workspace activity yet.</p></div>';
      return;
    }

    container.innerHTML = items
      .map(
        (act) => `
          <div class="activity-item">
            <span class="activity-dot"><i data-lucide="${ACTIVITY_ICONS[act.type] || 'activity'}"></i></span>
            <div class="activity-body">
              <strong>${App.escapeHTML(act.title)}</strong>
              <p>${App.escapeHTML(act.description || '')}</p>
            </div>
            <span class="activity-time">${App.escapeHTML(App.timeAgo(act.createdAt))}</span>
          </div>
        `
      )
      .join('');
  }

  document.getElementById('view-all-activity-btn').addEventListener('click', async () => {
    try {
      const res = await App.api('/api/dashboard/recent-activity?limit=50');
      const items = res.data || [];
      App.openModal({
        title: 'All Recent Activity',
        eyebrow: 'WORKSPACE LOG',
        wide: true,
        body: `
          <div class="activity-list" style="padding:0">
            ${
              items.length
                ? items
                    .map(
                      (act) => `
                        <div class="activity-item">
                          <span class="activity-dot"><i data-lucide="${ACTIVITY_ICONS[act.type] || 'activity'}"></i></span>
                          <div class="activity-body">
                            <strong>${App.escapeHTML(act.title)}</strong>
                            <p>${App.escapeHTML(act.description || '')}</p>
                          </div>
                          <span class="activity-time">${App.escapeHTML(App.formatDate(act.createdAt))} · ${App.escapeHTML(App.timeAgo(act.createdAt))}</span>
                        </div>
                      `
                    )
                    .join('')
                : '<div class="empty-state"><p>No activity recorded yet.</p></div>'
            }
          </div>
          <div class="form-actions">
            <button type="button" class="btn btn-secondary" data-close-modal>Close</button>
          </div>
        `,
      });
    } catch (err) {
      App.toast(err.message, 'error');
    }
  });

  await loadDashboard();
});

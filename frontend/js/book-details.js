/* ==========================================================================
   Book Details Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'books', title: 'Book Details', breadcrumb: 'Books / Details' });
  if (!ctx) return;

  const id = new URLSearchParams(window.location.search).get('id');
  const root = document.getElementById('book-detail-root');

  if (!id) {
    root.innerHTML = '<div class="card"><div class="empty-state"><h3>Book ID missing</h3><p>Please select a book from the catalogue.</p><a class="btn btn-sm" href="/books.html">Back to Books</a></div></div>';
    return;
  }

  try {
    const res = await App.api(`/api/books/${encodeURIComponent(id)}`);
    const { book, stats, recentTransactions } = res.data;

    document.getElementById('book-heading').textContent = book.title;
    document.getElementById('book-subheading').textContent =
      `By ${book.author?.fullName || 'Unknown Author'} · ${book.category?.name || 'Uncategorized'}`;
    document.getElementById('issue-this-book-btn').href = `/issue-books.html?bookId=${encodeURIComponent(book._id)}`;

    if (book.availableCopies < 1) {
      document.getElementById('issue-this-book-btn').classList.add('btn-secondary');
    }

    const availPct = book.totalCopies ? Math.round((book.availableCopies / book.totalCopies) * 100) : 0;

    root.innerHTML = `
      <div class="detail-grid">
        <aside class="card">
          <div class="card-body" style="padding-top:22px">
            <div class="detail-cover">
              ${
                book.coverImage
                  ? `<img src="${App.escapeHTML(book.coverImage)}" alt="${App.escapeHTML(book.title)}">`
                  : `<span style="font-family:var(--font-serif);font-size:64px;color:var(--deep-teal);opacity:.7">${App.escapeHTML((book.title || 'B')[0])}</span>`
              }
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
              ${book.category?.isPriorityTech ? '<span class="badge tech">Programming & Tech</span>' : ''}
              ${App.badge(book.availableCopies > 0 ? 'Available' : 'Out of Stock', book.availableCopies > 0 ? 'available' : 'unavailable')}
            </div>

            <div class="inventory-line">
              <span>Available Copies</span>
              <strong>${book.availableCopies} / ${book.totalCopies}</strong>
            </div>
            <div class="progress"><span style="width:${availPct}%"></span></div>

            <div class="inventory-line">
              <span>Currently Issued</span>
              <strong>${book.issuedCopies}</strong>
            </div>
          </div>
        </aside>

        <div style="display:grid;gap:20px">
          <section class="stats-grid">
            <div class="stat-card">
              <div class="stat-top"><span>All-Time Borrows</span><span class="stat-icon"><i data-lucide="history"></i></span></div>
              <div class="stat-value">${stats.totalBorrows}</div>
            </div>
            <div class="stat-card">
              <div class="stat-top"><span>Active Loans</span><span class="stat-icon indigo"><i data-lucide="book-up"></i></span></div>
              <div class="stat-value">${stats.activeBorrows}</div>
            </div>
            <div class="stat-card">
              <div class="stat-top"><span>Overdue Copies</span><span class="stat-icon rose"><i data-lucide="alert-circle"></i></span></div>
              <div class="stat-value">${stats.overdueBorrows}</div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2>Book Information</h2>
                <p>Complete bibliographic and shelf details</p>
              </div>
            </div>
            <div class="card-body">
              <div class="meta-list">
                <div class="meta-item"><span>ISBN</span><strong class="mono">${App.escapeHTML(book.isbn)}</strong></div>
                <div class="meta-item"><span>Author</span><strong>${App.escapeHTML(book.author?.fullName || '—')}</strong></div>
                <div class="meta-item"><span>Category</span><strong>${App.escapeHTML(book.category?.name || '—')} (${App.escapeHTML(book.category?.group || '')})</strong></div>
                <div class="meta-item"><span>Publisher</span><strong>${App.escapeHTML(book.publisher || '—')}</strong></div>
                <div class="meta-item"><span>Publication Year</span><strong>${book.publicationYear || '—'}</strong></div>
                <div class="meta-item"><span>Language</span><strong>${App.escapeHTML(book.language || 'English')}</strong></div>
                <div class="meta-item"><span>Shelf Number</span><strong>${App.escapeHTML(book.shelfNumber || '—')}</strong></div>
                <div class="meta-item"><span>Price</span><strong>${App.escapeHTML(App.formatMoney(book.price))}</strong></div>
                <div class="meta-item"><span>Date Added</span><strong>${App.escapeHTML(App.formatDate(book.dateAdded || book.createdAt))}</strong></div>
                <div class="meta-item"><span>Copy Inventory</span><strong>${book.availableCopies} avail · ${book.issuedCopies} issued · ${book.totalCopies} total</strong></div>
              </div>

              ${
                book.description
                  ? `<div style="margin-top:18px">
                      <div class="eyebrow" style="margin-bottom:6px">DESCRIPTION</div>
                      <p style="color:var(--text-secondary);line-height:1.7">${App.escapeHTML(book.description)}</p>
                    </div>`
                  : ''
              }
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2>Borrowing History for This Title</h2>
                <p>Most recent 20 transactions</p>
              </div>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Transaction ID</th>
                    <th>Member</th>
                    <th>Issue Date</th>
                    <th>Due Date</th>
                    <th>Return Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    recentTransactions.length
                      ? recentTransactions
                          .map(
                            (tx) => `
                              <tr>
                                <td class="mono">${App.escapeHTML(tx.transactionId)}</td>
                                <td>
                                  <div class="cell-title">${App.escapeHTML(tx.member?.fullName || tx.memberSnapshot?.fullName || '—')}</div>
                                  <div class="cell-sub mono">${App.escapeHTML(tx.member?.memberId || tx.memberSnapshot?.memberId || '')}</div>
                                </td>
                                <td>${App.escapeHTML(App.formatDate(tx.issueDate))}</td>
                                <td>${App.escapeHTML(App.formatDate(tx.dueDate))}</td>
                                <td>${App.escapeHTML(App.formatDate(tx.returnDate))}</td>
                                <td>${App.badge(tx.status)}</td>
                              </tr>
                            `
                          )
                          .join('')
                      : '<tr><td colspan="6"><div class="empty-state"><p>This book has not been borrowed yet.</p></div></td></tr>'
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    `;

    App.refreshIcons();
  } catch (err) {
    root.innerHTML = `<div class="card"><div class="empty-state"><h3>Unable to load book</h3><p>${App.escapeHTML(err.message)}</p><a class="btn btn-sm" href="/books.html">Back to Books</a></div></div>`;
  }
});

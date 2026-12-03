/* ==========================================================================
   Book Management Controller (CRUD, Search, Filters, Sorting, Uploads, Paging)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'books', title: 'Books', breadcrumb: 'Books' });
  if (!ctx) return;

  let currentPage = 1;
  let viewMode = 'table'; // 'table' | 'cards'
  let categoriesCache = [];
  let authorsCache = [];
  let lastData = null;

  const searchInput = document.getElementById('book-search');
  const categorySelect = document.getElementById('filter-category');
  const authorSelect = document.getElementById('filter-author');
  const availSelect = document.getElementById('filter-availability');
  const sortSelect = document.getElementById('sort-books');
  const toggleViewBtn = document.getElementById('toggle-view-btn');

  async function loadFilters() {
    try {
      const [catRes, authRes] = await Promise.all([
        App.api('/api/categories'),
        App.api('/api/authors'),
      ]);
      categoriesCache = catRes.data.items || [];
      authorsCache = authRes.data || [];

      const grouped = new Map();
      for (const c of categoriesCache) {
        const grp = c.group || 'Other Categories';
        if (!grouped.has(grp)) grouped.set(grp, []);
        grouped.get(grp).push(c);
      }

      categorySelect.innerHTML =
        '<option value="all">All categories</option>' +
        [...grouped.entries()]
          .map(
            ([grp, list]) =>
              `<optgroup label="${App.escapeHTML(grp)}">${list
                .map((c) => `<option value="${App.escapeHTML(c._id)}">${App.escapeHTML(c.name)} (${c.bookCount})</option>`)
                .join('')}</optgroup>`
          )
          .join('');

      authorSelect.innerHTML =
        '<option value="all">All authors</option>' +
        authorsCache
          .map((a) => `<option value="${App.escapeHTML(a._id)}">${App.escapeHTML(a.fullName)}</option>`)
          .join('');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  async function loadBooks(page = 1, overrides = {}) {
    currentPage = page;
    const params = new URLSearchParams({
      page: String(page),
      limit: '12',
      search: searchInput.value.trim(),
      category: overrides.category || categorySelect.value,
      author: overrides.author || authorSelect.value,
      availability: availSelect.value,
      sort: sortSelect.value,
    });

    try {
      const res = await App.api(`/api/books?${params.toString()}`);
      lastData = res.data;
      renderSummary(res.data.summary);
      renderBooks(res.data.items);
      App.renderPagination(
        document.getElementById('books-pagination'),
        res.data.pagination,
        (nextPage) => loadBooks(nextPage)
      );
      App.refreshIcons();
    } catch (err) {
      App.toast(err.message || 'Failed to load books.', 'error');
    }
  }

  function renderSummary(summary) {
    document.getElementById('sum-titles').textContent = summary.totalTitles;
    document.getElementById('sum-copies').textContent = summary.totalCopies;
    document.getElementById('sum-available').textContent = summary.availableCopies;
    document.getElementById('sum-issued').textContent = summary.issuedCopies;
    document.getElementById('books-count-label').textContent =
      `${summary.totalTitles} book${summary.totalTitles === 1 ? '' : 's'} · ${summary.totalCopies} total cop${summary.totalCopies === 1 ? 'y' : 'ies'}`;
  }

  function renderBooks(items) {
    const container = document.getElementById('books-container');

    if (!items.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><i data-lucide="book-open"></i></div>
          <h3>No books found</h3>
          <p>Start building your programming &amp; technical book collection by adding your first title.</p>
          <button type="button" class="btn btn-sm" data-empty-add-book>
            <i data-lucide="plus"></i> Add New Book
          </button>
        </div>
      `;
      container.querySelector('[data-empty-add-book]')?.addEventListener('click', () => openBookModal());
      return;
    }

    if (viewMode === 'cards') {
      container.innerHTML = `
        <div class="book-cards-grid">
          ${items
            .map((b) => {
              const isRef = b.availabilityPolicy === 'reference-only';
              const avail = !isRef && b.availableCopies > 0;
              return `
                <article class="book-card">
                  <a class="book-card-cover" href="/book-details.html?id=${encodeURIComponent(b._id)}">
                    ${
                      b.coverImage
                        ? `<img src="${App.escapeHTML(b.coverImage)}" alt="${App.escapeHTML(b.title)}">`
                        : `<span class="cover-placeholder">${App.escapeHTML((b.title || 'B')[0])}</span>`
                    }
                  </a>
                  <div class="book-card-body">
                    <div>
                      ${b.category?.isPriorityTech ? '<span class="badge tech">Tech</span> ' : ''}
                      ${
                        isRef
                          ? '<span class="badge reference-only">Reference Only</span>'
                          : `<span class="badge ${avail ? '' : 'unavailable'}">${avail ? `${b.availableCopies}/${b.totalCopies} available` : 'Out of stock'}</span>`
                      }
                    </div>
                    <a class="book-card-title" href="/book-details.html?id=${encodeURIComponent(b._id)}">${App.escapeHTML(b.title)}</a>
                    <div class="book-card-meta">${App.escapeHTML(b.author?.fullName || 'Unknown Author')}</div>
                    <div class="book-card-meta">${App.escapeHTML(b.category?.name || 'Uncategorized')} · Shelf ${App.escapeHTML(b.shelfNumber || '—')}</div>
                    <div class="book-card-foot">
                      <a class="action-btn" href="/book-details.html?id=${encodeURIComponent(b._id)}">Details</a>
                      <div class="table-actions">
                        <button type="button" class="action-btn" data-edit-book="${App.escapeHTML(b._id)}">Edit</button>
                        <button type="button" class="action-btn danger" data-delete-book="${App.escapeHTML(b._id)}">Delete</button>
                      </div>
                    </div>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
    } else {
      container.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Book Title</th>
                <th>Category</th>
                <th>ISBN</th>
                <th>Shelf</th>
                <th>Copies (Avail / Total)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map((b) => {
                  const isRef = b.availabilityPolicy === 'reference-only';
                  const avail = !isRef && b.availableCopies > 0;
                  const statusBadge = isRef
                    ? App.badge('Reference Only', 'reference-only')
                    : App.badge(avail ? 'Available' : 'Unavailable', avail ? 'available' : 'unavailable');
                  return `
                    <tr>
                      <td>
                        <a class="book-cell" href="/book-details.html?id=${encodeURIComponent(b._id)}">
                          <div class="book-thumb">
                            ${b.coverImage ? `<img src="${App.escapeHTML(b.coverImage)}" alt="">` : App.escapeHTML((b.title || 'B')[0])}
                          </div>
                          <div>
                            <div class="cell-title">${App.escapeHTML(b.title)}</div>
                            <div class="cell-sub">${App.escapeHTML(b.author?.fullName || 'Unknown')}${b.publicationYear ? ` · ${b.publicationYear}` : ''}</div>
                          </div>
                        </a>
                      </td>
                      <td>
                        <div class="cell-title">${App.escapeHTML(b.category?.name || '—')}</div>
                        <div class="cell-sub">${App.escapeHTML(b.category?.group || '')}</div>
                      </td>
                      <td class="mono">${App.escapeHTML(b.isbn)}</td>
                      <td>${App.escapeHTML(b.shelfNumber || '—')}</td>
                      <td><strong>${b.availableCopies}</strong> / ${b.totalCopies} <span class="cell-sub">(${b.issuedCopies} issued)</span></td>
                      <td>${statusBadge}</td>
                      <td>
                        <div class="table-actions">
                          <a class="action-btn" href="/book-details.html?id=${encodeURIComponent(b._id)}">View</a>
                          <button type="button" class="action-btn" data-edit-book="${App.escapeHTML(b._id)}">Edit</button>
                          <button type="button" class="action-btn danger" data-delete-book="${App.escapeHTML(b._id)}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    container.querySelectorAll('[data-edit-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const book = items.find((x) => x._id === btn.dataset.editBook);
        if (book) openBookModal(book);
      });
    });

    container.querySelectorAll('[data-delete-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const book = items.find((x) => x._id === btn.dataset.deleteBook);
        if (book) handleDeleteBook(book);
      });
    });
  }

  function buildCategoryOptions(selectedId = '') {
    const grouped = new Map();
    for (const c of categoriesCache) {
      const grp = c.group || 'Other Categories';
      if (!grouped.has(grp)) grouped.set(grp, []);
      grouped.get(grp).push(c);
    }

    return [...grouped.entries()]
      .map(
        ([grp, list]) =>
          `<optgroup label="${App.escapeHTML(grp)}">${list
            .map(
              (c) =>
                `<option value="${App.escapeHTML(c._id)}" ${String(c._id) === String(selectedId) ? 'selected' : ''}>${App.escapeHTML(c.name)}</option>`
            )
            .join('')}</optgroup>`
      )
      .join('');
  }

  function openBookModal(book = null) {
    if (!categoriesCache.length || !authorsCache.length) {
      App.openModal({
        title: 'Setup Required First',
        eyebrow: 'CATALOGUE PREREQUISITE',
        body: `
          <p style="color:var(--text-secondary);margin-bottom:18px">
            Before adding a book, please make sure you have at least one <strong>Category</strong> and one <strong>Author</strong> created in MongoDB.
          </p>
          <div class="form-actions">
            ${!categoriesCache.length ? '<a href="/categories.html" class="btn btn-secondary">Go to Categories</a>' : ''}
            ${!authorsCache.length ? '<a href="/authors.html" class="btn">Add First Author</a>' : ''}
            <button type="button" class="btn btn-secondary" data-close-modal>Close</button>
          </div>
        `,
      });
      return;
    }

    const b = book || {};
    const selectedAuthor = b.author?._id || b.author || '';
    const selectedCategory = b.category?._id || b.category || '';

    App.openModal({
      title: book ? 'Edit Book' : 'Add New Book',
      eyebrow: book ? 'UPDATE CATALOGUE' : 'NEW BOOK ENTRY',
      wide: true,
      body: `
        <div class="form-grid">
          <div class="form-group full">
            <label for="bk-title">Book Title *</label>
            <input id="bk-title" name="title" class="input" maxlength="220" value="${App.escapeHTML(b.title || '')}" required>
          </div>

          <div class="form-group">
            <label for="bk-isbn">ISBN (10 or 13 digits) *</label>
            <input id="bk-isbn" name="isbn" class="input mono" maxlength="20" value="${App.escapeHTML(b.isbn || '')}" placeholder="e.g. 9780132350884" required>
          </div>

          <div class="form-group">
            <label for="bk-author">Author *</label>
            <select id="bk-author" name="author" class="select" required>
              <option value="">Select author...</option>
              ${authorsCache
                .map(
                  (a) =>
                    `<option value="${App.escapeHTML(a._id)}" ${String(a._id) === String(selectedAuthor) ? 'selected' : ''}>${App.escapeHTML(a.fullName)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="bk-category">Category *</label>
            <select id="bk-category" name="category" class="select" required>
              <option value="">Select category...</option>
              ${buildCategoryOptions(selectedCategory)}
            </select>
          </div>

          <div class="form-group">
            <label for="bk-publisher">Publisher</label>
            <input id="bk-publisher" name="publisher" class="input" maxlength="150" value="${App.escapeHTML(b.publisher || '')}">
          </div>

          <div class="form-group">
            <label for="bk-year">Publication Year</label>
            <input id="bk-year" name="publicationYear" type="number" min="1450" max="2100" class="input" value="${b.publicationYear || ''}">
          </div>

          <div class="form-group">
            <label for="bk-language">Language</label>
            <input id="bk-language" name="language" class="input" maxlength="60" value="${App.escapeHTML(b.language || 'English')}">
          </div>

          <div class="form-group">
            <label for="bk-shelf">Shelf Number</label>
            <input id="bk-shelf" name="shelfNumber" class="input" maxlength="50" value="${App.escapeHTML(b.shelfNumber || '')}" placeholder="e.g. CS-A01">
          </div>

          <div class="form-group">
            <label for="bk-copies">Total Copies *</label>
            <input id="bk-copies" name="totalCopies" type="number" min="${b.issuedCopies || 0}" max="10000" step="1" class="input" value="${b.totalCopies ?? 1}" required>
            ${book ? `<span class="form-help">Currently issued: ${b.issuedCopies} · Available updates automatically.</span>` : ''}
          </div>

          <div class="form-group">
            <label for="bk-price">Price</label>
            <input id="bk-price" name="price" type="number" min="0" step="0.01" class="input" value="${b.price ?? 0}">
          </div>

          <div class="form-group">
            <label for="bk-policy">Borrowing Policy</label>
            <select id="bk-policy" name="availabilityPolicy" class="select">
              <option value="available" ${(b.availabilityPolicy || App.getSettings()?.defaultBookAvailability || 'available') === 'available' ? 'selected' : ''}>Available for Borrowing</option>
              <option value="reference-only" ${(b.availabilityPolicy || App.getSettings()?.defaultBookAvailability || 'available') === 'reference-only' ? 'selected' : ''}>Reference Only (Cannot Issue)</option>
            </select>
          </div>

          <div class="form-group full">
            <label for="bk-cover">Book Cover Image</label>
            <div class="upload-box">
              <div class="upload-preview" id="bk-cover-preview">
                ${b.coverImage ? `<img src="${App.escapeHTML(b.coverImage)}" alt="">` : '<i data-lucide="image"></i>'}
              </div>
              <div class="upload-controls">
                <input id="bk-cover" name="coverImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
                <span class="form-help">JPEG, PNG, WebP or GIF up to 3 MB.</span>
              </div>
            </div>
          </div>

          <div class="form-group full">
            <label for="bk-desc">Description</label>
            <textarea id="bk-desc" name="description" class="textarea" maxlength="3000">${App.escapeHTML(b.description || '')}</textarea>
          </div>
        </div>

        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="submit" class="btn">${book ? 'Save Changes' : 'Add Book'}</button>
        </div>
      `,
      async onSubmit(formEl) {
        const fd = new FormData(formEl);
        if (!fd.get('coverImage')?.size) fd.delete('coverImage');

        const url = book ? `/api/books/${book._id}` : '/api/books';
        const method = book ? 'PUT' : 'POST';
        await App.api(url, { method, body: fd });
        App.closeModal();
        App.toast(book ? 'Book updated successfully.' : 'Book added successfully.', 'success');
        await loadFilters();
        await loadBooks(book ? currentPage : 1);
      },
    });

    const coverInput = document.getElementById('bk-cover');
    coverInput?.addEventListener('change', () => {
      const file = coverInput.files?.[0];
      if (!file) return;
      const preview = document.getElementById('bk-cover-preview');
      preview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="Preview">`;
    });
  }

  async function handleDeleteBook(book) {
    const ok = await App.confirmAction({
      title: 'Delete book',
      message: `Are you sure you want to permanently delete “${book.title}”?`,
      summary: [
        ['ISBN', book.isbn],
        ['Total Copies', String(book.totalCopies)],
      ],
      confirmLabel: 'Delete Book',
      danger: true,
    });
    if (!ok) return;

    try {
      await App.api(`/api/books/${book._id}`, { method: 'DELETE' });
      App.toast('Book deleted.', 'success');
      await loadFilters();
      await loadBooks(currentPage);
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  document.getElementById('add-book-btn').addEventListener('click', () => openBookModal());

  toggleViewBtn.addEventListener('click', () => {
    viewMode = viewMode === 'table' ? 'cards' : 'table';
    toggleViewBtn.innerHTML =
      viewMode === 'table'
        ? '<i data-lucide="layout-grid"></i> Card View'
        : '<i data-lucide="list"></i> Table View';
    if (lastData) renderBooks(lastData.items);
    App.refreshIcons();
  });

  const debouncedSearch = App.debounce(() => loadBooks(1), 250);
  searchInput.addEventListener('input', debouncedSearch);
  categorySelect.addEventListener('change', () => loadBooks(1));
  authorSelect.addEventListener('change', () => loadBooks(1));
  availSelect.addEventListener('change', () => loadBooks(1));
  sortSelect.addEventListener('change', () => loadBooks(1));

  const qs = new URLSearchParams(window.location.search);
  const initialCategory = qs.get('category') || '';
  const initialAuthor = qs.get('author') || '';

  // Fetch filter dropdowns and book records simultaneously (no sequential waterfall)
  await Promise.all([
    loadFilters().then(() => {
      if (initialCategory) categorySelect.value = initialCategory;
      if (initialAuthor) authorSelect.value = initialAuthor;
    }),
    loadBooks(1, { category: initialCategory, author: initialAuthor }),
  ]);

  if (qs.get('new') === '1') openBookModal();
});

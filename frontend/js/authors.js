/* ==========================================================================
   Author Management Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'authors', title: 'Authors', breadcrumb: 'Authors' });
  if (!ctx) return;

  let authorsList = [];
  const searchInput = document.getElementById('author-search');
  const grid = document.getElementById('authors-grid');

  async function loadAuthors() {
    const params = new URLSearchParams({ search: searchInput.value.trim() });
    try {
      const res = await App.api(`/api/authors?${params.toString()}`);
      authorsList = res.data || [];
      renderAuthors();
      App.refreshIcons();
      App.observeReveals(grid);
    } catch (err) {
      App.toast(err.message || 'Failed to load authors.', 'error');
    }
  }

  function renderAuthors() {
    if (!authorsList.length) {
      grid.innerHTML = `
        <div class="card" style="grid-column:1/-1">
          <div class="empty-state">
            <div class="empty-state-icon"><i data-lucide="pen-tool"></i></div>
            <h3>No authors found</h3>
            <p>Add authors to link them to your books and browse their published titles.</p>
            <button type="button" class="btn btn-sm" id="empty-add-author">Add First Author</button>
          </div>
        </div>
      `;
      document.getElementById('empty-add-author')?.addEventListener('click', () => openAuthorModal());
      return;
    }

    grid.innerHTML = authorsList
      .map(
        (a) => `
          <article class="entity-card">
            <div class="entity-card-top">
              <div style="display:flex;align-items:center;gap:12px;min-width:0">
                <span class="avatar" style="width:44px;height:44px;font-size:14px">
                  ${a.profileImage ? `<img src="${App.escapeHTML(a.profileImage)}" alt="">` : App.escapeHTML(App.initials(a.fullName))}
                </span>
                <div style="min-width:0">
                  <h3 style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${App.escapeHTML(a.fullName)}</h3>
                  <div class="cell-sub">${App.escapeHTML(a.country || 'Country not specified')}</div>
                </div>
              </div>
            </div>
            <p>${App.escapeHTML(a.biography || 'No biography added yet.')}</p>
            <div class="entity-card-foot">
              <span style="font-size:12.5px;font-weight:650;color:var(--primary-teal)">
                ${a.bookCount} published book${a.bookCount === 1 ? '' : 's'}
              </span>
              <div class="table-actions">
                <button type="button" class="action-btn" data-view-author="${App.escapeHTML(a._id)}">Books</button>
                <button type="button" class="action-btn" data-edit-author="${App.escapeHTML(a._id)}">Edit</button>
                <button type="button" class="action-btn danger" data-del-author="${App.escapeHTML(a._id)}">Delete</button>
              </div>
            </div>
          </article>
        `
      )
      .join('');

    grid.querySelectorAll('[data-view-author]').forEach((btn) => {
      btn.addEventListener('click', () => viewAuthorDetails(btn.dataset.viewAuthor));
    });
    grid.querySelectorAll('[data-edit-author]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = authorsList.find((x) => x._id === btn.dataset.editAuthor);
        if (a) openAuthorModal(a);
      });
    });
    grid.querySelectorAll('[data-del-author]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = authorsList.find((x) => x._id === btn.dataset.delAuthor);
        if (a) handleDeleteAuthor(a);
      });
    });
  }

  async function viewAuthorDetails(authorId) {
    try {
      const res = await App.api(`/api/authors/${encodeURIComponent(authorId)}`);
      const { author, books } = res.data;

      App.openModal({
        title: author.fullName,
        eyebrow: author.country ? `AUTHOR · ${author.country.toUpperCase()}` : 'AUTHOR PROFILE',
        wide: true,
        body: `
          <p style="color:var(--text-secondary);margin-bottom:18px">${App.escapeHTML(author.biography || 'No biography available.')}</p>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Title</th><th>Category</th><th>Year</th><th>Available / Total</th></tr></thead>
              <tbody>
                ${
                  books.length
                    ? books
                        .map(
                          (b) => `
                            <tr>
                              <td><a class="cell-title" href="/book-details.html?id=${encodeURIComponent(b._id)}">${App.escapeHTML(b.title)}</a></td>
                              <td>${App.escapeHTML(b.category?.name || '—')}</td>
                              <td>${b.publicationYear || '—'}</td>
                              <td>${b.availableCopies} / ${b.totalCopies}</td>
                            </tr>
                          `
                        )
                        .join('')
                    : '<tr><td colspan="4"><div class="empty-state"><p>No books by this author yet.</p></div></td></tr>'
                }
              </tbody>
            </table>
          </div>
          <div class="form-actions">
            <a class="btn btn-secondary" href="/books.html?author=${encodeURIComponent(author._id)}">Filter in Books</a>
            <button type="button" class="btn" data-close-modal>Close</button>
          </div>
        `,
      });
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  function openAuthorModal(author = null) {
    const a = author || {};
    App.openModal({
      title: author ? 'Edit Author' : 'Add Author',
      eyebrow: 'AUTHOR DIRECTORY',
      body: `
        <div class="form-grid">
          <div class="form-group full">
            <label for="auth-name">Full Name *</label>
            <input id="auth-name" name="fullName" class="input" maxlength="150" value="${App.escapeHTML(a.fullName || '')}" required>
          </div>
          <div class="form-group full">
            <label for="auth-country">Country (Optional)</label>
            <input id="auth-country" name="country" class="input" maxlength="100" value="${App.escapeHTML(a.country || '')}" placeholder="e.g. United States, Bangladesh">
          </div>
          <div class="form-group full">
            <label for="auth-img">Profile Image (Optional)</label>
            <div class="upload-box">
              <div class="upload-preview square" id="auth-img-preview">
                ${a.profileImage ? `<img src="${App.escapeHTML(a.profileImage)}" alt="">` : App.escapeHTML(App.initials(a.fullName || 'AU'))}
              </div>
              <div class="upload-controls">
                <input id="auth-img" name="profileImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
                <span class="form-help">Max 3 MB image file.</span>
              </div>
            </div>
          </div>
          <div class="form-group full">
            <label for="auth-bio">Biography</label>
            <textarea id="auth-bio" name="biography" class="textarea" maxlength="2000">${App.escapeHTML(a.biography || '')}</textarea>
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="submit" class="btn">${author ? 'Save Changes' : 'Add Author'}</button>
        </div>
      `,
      async onSubmit(formEl) {
        const fd = new FormData(formEl);
        if (!fd.get('profileImage')?.size) fd.delete('profileImage');
        const url = author ? `/api/authors/${author._id}` : '/api/authors';
        const method = author ? 'PUT' : 'POST';
        await App.api(url, { method, body: fd });
        App.closeModal();
        App.toast(author ? 'Author updated.' : 'Author added.', 'success');
        await loadAuthors();
      },
    });

    const imgInput = document.getElementById('auth-img');
    imgInput?.addEventListener('change', () => {
      const f = imgInput.files?.[0];
      if (!f) return;
      document.getElementById('auth-img-preview').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Preview">`;
    });
  }

  async function handleDeleteAuthor(author) {
    const ok = await App.confirmAction({
      title: 'Delete author',
      message: `Delete “${author.fullName}” from the author directory?`,
      confirmLabel: 'Delete Author',
      danger: true,
    });
    if (!ok) return;

    try {
      await App.api(`/api/authors/${author._id}`, { method: 'DELETE' });
      App.toast('Author deleted.', 'success');
      await loadAuthors();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  searchInput.addEventListener('input', App.debounce(loadAuthors, 220));
  document.getElementById('add-author-btn').addEventListener('click', () => openAuthorModal());

  await loadAuthors();
});

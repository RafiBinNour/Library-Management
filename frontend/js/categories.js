/* ==========================================================================
   Category Management Controller
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'categories', title: 'Categories', breadcrumb: 'Categories' });
  if (!ctx) return;

  let activeGroup = 'all';
  let categoriesList = [];

  const searchInput = document.getElementById('category-search');
  const grid = document.getElementById('categories-grid');
  const tabs = document.getElementById('category-group-tabs');

  const GROUPS = [
    'Programming Languages',
    'Software Development',
    'Advanced Technology',
    'Other Categories',
  ];

  async function loadCategories() {
    const params = new URLSearchParams({
      group: activeGroup,
      search: searchInput.value.trim(),
    });

    try {
      const res = await App.api(`/api/categories?${params.toString()}`);
      categoriesList = res.data.items || [];
      renderCategories();
      App.refreshIcons();
      App.observeReveals(grid);
    } catch (err) {
      App.toast(err.message || 'Failed to load categories.', 'error');
    }
  }

  function renderCategories() {
    if (!categoriesList.length) {
      grid.innerHTML = `
        <div class="card" style="grid-column:1/-1">
          <div class="empty-state">
            <div class="empty-state-icon"><i data-lucide="folder-kanban"></i></div>
            <h3>No categories found</h3>
            <p>Load our curated Programming Languages, Software Development, Advanced Technology, and General categories or create your own.</p>
            <button type="button" class="btn btn-sm" id="empty-seed-btn">Load Standard Categories</button>
          </div>
        </div>
      `;
      document.getElementById('empty-seed-btn')?.addEventListener('click', handleSeedCategories);
      return;
    }

    grid.innerHTML = categoriesList
      .map(
        (cat) => `
          <article class="entity-card">
            <div class="entity-card-top">
              <div style="display:flex;align-items:center;gap:12px;min-width:0">
                <span class="entity-icon"><i data-lucide="${App.escapeHTML(cat.icon || 'book-open')}"></i></span>
                <div style="min-width:0">
                  <h3 style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${App.escapeHTML(cat.name)}</h3>
                  <div class="cell-sub">${App.escapeHTML(cat.group)}</div>
                </div>
              </div>
              ${cat.isPriorityTech ? '<span class="badge tech">Tech</span>' : ''}
            </div>
            <p>${App.escapeHTML(cat.description || 'No description provided.')}</p>
            <div class="entity-card-foot">
              <span style="font-size:12.5px;font-weight:650;color:var(--primary-teal)">
                ${cat.bookCount} book${cat.bookCount === 1 ? '' : 's'} · ${cat.copyCount} cop${cat.copyCount === 1 ? 'y' : 'ies'}
              </span>
              <div class="table-actions">
                <button type="button" class="action-btn" data-view-cat="${App.escapeHTML(cat._id)}">View</button>
                <button type="button" class="action-btn" data-edit-cat="${App.escapeHTML(cat._id)}">Edit</button>
                <button type="button" class="action-btn danger" data-del-cat="${App.escapeHTML(cat._id)}">Delete</button>
              </div>
            </div>
          </article>
        `
      )
      .join('');

    grid.querySelectorAll('[data-view-cat]').forEach((btn) => {
      btn.addEventListener('click', () => viewCategoryDetails(btn.dataset.viewCat));
    });
    grid.querySelectorAll('[data-edit-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = categoriesList.find((c) => c._id === btn.dataset.editCat);
        if (cat) openCategoryModal(cat);
      });
    });
    grid.querySelectorAll('[data-del-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = categoriesList.find((c) => c._id === btn.dataset.delCat);
        if (cat) handleDeleteCategory(cat);
      });
    });
  }

  async function viewCategoryDetails(catId) {
    try {
      const res = await App.api(`/api/categories/${encodeURIComponent(catId)}`);
      const { category, books } = res.data;

      App.openModal({
        title: category.name,
        eyebrow: category.group.toUpperCase(),
        wide: true,
        body: `
          <p style="color:var(--text-secondary);margin-bottom:18px">${App.escapeHTML(category.description || 'No description.')}</p>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Book Title</th><th>Author</th><th>ISBN</th><th>Available / Total</th></tr></thead>
              <tbody>
                ${
                  books.length
                    ? books
                        .map(
                          (b) => `
                            <tr>
                              <td><a class="cell-title" href="/book-details.html?id=${encodeURIComponent(b._id)}">${App.escapeHTML(b.title)}</a></td>
                              <td>${App.escapeHTML(b.author?.fullName || '—')}</td>
                              <td class="mono">${App.escapeHTML(b.isbn)}</td>
                              <td>${b.availableCopies} / ${b.totalCopies}</td>
                            </tr>
                          `
                        )
                        .join('')
                    : '<tr><td colspan="4"><div class="empty-state"><p>No books assigned to this category yet.</p></div></td></tr>'
                }
              </tbody>
            </table>
          </div>
          <div class="form-actions">
            <a class="btn btn-secondary" href="/books.html?category=${encodeURIComponent(category._id)}">Filter in Books</a>
            <button type="button" class="btn" data-close-modal>Close</button>
          </div>
        `,
      });
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  function openCategoryModal(cat = null) {
    const c = cat || {};
    App.openModal({
      title: cat ? 'Edit Category' : 'New Category',
      eyebrow: 'CATEGORY MANAGEMENT',
      body: `
        <div class="form-grid">
          <div class="form-group full">
            <label for="cat-name">Category Name *</label>
            <input id="cat-name" name="name" class="input" maxlength="100" value="${App.escapeHTML(c.name || '')}" required>
          </div>

          <div class="form-group">
            <label for="cat-group">Category Group *</label>
            <select id="cat-group" name="group" class="select" required>
              ${GROUPS.map(
                (g) => `<option value="${App.escapeHTML(g)}" ${c.group === g ? 'selected' : ''}>${App.escapeHTML(g)}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="cat-icon">Lucide Icon Name</label>
            <input id="cat-icon" name="icon" class="input" maxlength="40" value="${App.escapeHTML(c.icon || 'code-2')}" placeholder="e.g. code-2, cpu, book-open">
          </div>

          <div class="form-group full">
            <label for="cat-desc">Description</label>
            <textarea id="cat-desc" name="description" class="textarea" maxlength="500">${App.escapeHTML(c.description || '')}</textarea>
          </div>
        </div>

        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="submit" class="btn">${cat ? 'Save Changes' : 'Create Category'}</button>
        </div>
      `,
      async onSubmit(formEl) {
        const payload = Object.fromEntries(new FormData(formEl));
        const url = cat ? `/api/categories/${cat._id}` : '/api/categories';
        const method = cat ? 'PUT' : 'POST';
        await App.api(url, { method, body: payload });
        App.closeModal();
        App.toast(cat ? 'Category updated.' : 'Category created.', 'success');
        await loadCategories();
      },
    });
  }

  async function handleDeleteCategory(cat) {
    const ok = await App.confirmAction({
      title: 'Delete category',
      message: `Delete “${cat.name}”? Deletion is blocked if any books are still assigned to it.`,
      confirmLabel: 'Delete Category',
      danger: true,
    });
    if (!ok) return;

    try {
      await App.api(`/api/categories/${cat._id}`, { method: 'DELETE' });
      App.toast('Category deleted.', 'success');
      await loadCategories();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  async function handleSeedCategories() {
    try {
      const res = await App.api('/api/categories/seed', { method: 'POST' });
      App.toast(res.message, 'success');
      await loadCategories();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  tabs.querySelectorAll('[data-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tabs.querySelectorAll('[data-group]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeGroup = btn.dataset.group;
      loadCategories();
    });
  });

  searchInput.addEventListener('input', App.debounce(loadCategories, 220));
  document.getElementById('add-category-btn').addEventListener('click', () => openCategoryModal());
  document.getElementById('seed-categories-btn').addEventListener('click', handleSeedCategories);

  await loadCategories();
});

/* ==========================================================================
   Member Management Controller (Owner-Managed Records — No Member Logins)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'members', title: 'Members', breadcrumb: 'Members' });
  if (!ctx) return;

  let currentPage = 1;
  const searchInput = document.getElementById('member-search');
  const statusSelect = document.getElementById('member-status-filter');
  const tbody = document.getElementById('members-tbody');

  async function loadMembers(page = 1) {
    currentPage = page;
    const params = new URLSearchParams({
      page: String(page),
      limit: '15',
      search: searchInput.value.trim(),
      status: statusSelect.value,
    });

    try {
      const res = await App.api(`/api/members?${params.toString()}`);
      const { items, pagination } = res.data;
      document.getElementById('members-count-label').textContent =
        `${pagination.total} member${pagination.total === 1 ? '' : 's'} registered`;
      renderRows(items);
      App.renderPagination(document.getElementById('members-pagination'), pagination, loadMembers);
      App.refreshIcons();
    } catch (err) {
      App.toast(err.message || 'Failed to load members.', 'error');
    }
  }

  function renderRows(items) {
    if (!items.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6">
            <div class="empty-state">
              <div class="empty-state-icon"><i data-lucide="users"></i></div>
              <h3>No members found</h3>
              <p>Register your first library member to start issuing books.</p>
              <button type="button" class="btn btn-sm" id="empty-add-member">Add Member</button>
            </div>
          </td>
        </tr>
      `;
      document.getElementById('empty-add-member')?.addEventListener('click', () => openMemberModal());
      return;
    }

    tbody.innerHTML = items
      .map(
        (m) => `
          <tr>
            <td>
              <a class="book-cell" href="/member-details.html?id=${encodeURIComponent(m._id)}">
                <span class="avatar">
                  ${m.profileImage ? `<img src="${App.escapeHTML(m.profileImage)}" alt="">` : App.escapeHTML(App.initials(m.fullName))}
                </span>
                <div>
                  <div class="cell-title">${App.escapeHTML(m.fullName)}</div>
                  <div class="cell-sub">${App.escapeHTML(m.email || 'No email')}</div>
                </div>
              </a>
            </td>
            <td class="mono">${App.escapeHTML(m.memberId)}</td>
            <td>${App.escapeHTML(m.phone)}</td>
            <td>
              <strong>${m.activeBorrows || 0}</strong> active
              ${m.overdueBorrows > 0 ? ` · <span style="color:var(--danger-text);font-weight:700">${m.overdueBorrows} overdue</span>` : ''}
            </td>
            <td>${App.badge(m.status)}</td>
            <td>
              <div class="table-actions">
                <a class="action-btn" href="/member-details.html?id=${encodeURIComponent(m._id)}">Profile</a>
                <button type="button" class="action-btn" data-edit-member="${App.escapeHTML(m._id)}">Edit</button>
                <button type="button" class="action-btn danger" data-del-member="${App.escapeHTML(m._id)}">Delete</button>
              </div>
            </td>
          </tr>
        `
      )
      .join('');

    tbody.querySelectorAll('[data-edit-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = items.find((x) => x._id === btn.dataset.editMember);
        if (m) openMemberModal(m);
      });
    });

    tbody.querySelectorAll('[data-del-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = items.find((x) => x._id === btn.dataset.delMember);
        if (m) handleDeleteMember(m);
      });
    });
  }

  function openMemberModal(member = null) {
    const m = member || {};
    App.openModal({
      title: member ? 'Edit Member' : 'Register New Member',
      eyebrow: member ? `MEMBER ID · ${member.memberId}` : 'AUTO-GENERATED MEMBER ID',
      body: `
        <div class="form-grid">
          <div class="form-group full">
            <label for="mem-name">Full Name *</label>
            <input id="mem-name" name="fullName" class="input" maxlength="150" value="${App.escapeHTML(m.fullName || '')}" required>
          </div>
          <div class="form-group">
            <label for="mem-phone">Phone Number *</label>
            <input id="mem-phone" name="phone" class="input" maxlength="30" value="${App.escapeHTML(m.phone || '')}" required>
          </div>
          <div class="form-group">
            <label for="mem-email">Email (Optional)</label>
            <input id="mem-email" name="email" type="email" class="input" maxlength="160" value="${App.escapeHTML(m.email || '')}">
          </div>
          <div class="form-group">
            <label for="mem-status">Membership Status</label>
            <select id="mem-status" name="status" class="select">
              <option value="active" ${m.status === 'active' || !m.status ? 'selected' : ''}>Active</option>
              <option value="inactive" ${m.status === 'inactive' ? 'selected' : ''}>Inactive</option>
              <option value="suspended" ${m.status === 'suspended' ? 'selected' : ''}>Suspended</option>
            </select>
          </div>
          <div class="form-group">
            <label for="mem-date">Membership Date</label>
            <input id="mem-date" name="membershipDate" type="date" class="input" value="${App.formatDateInput(m.membershipDate || new Date())}">
          </div>
          <div class="form-group full">
            <label for="mem-address">Address</label>
            <input id="mem-address" name="address" class="input" maxlength="300" value="${App.escapeHTML(m.address || '')}">
          </div>
          <div class="form-group full">
            <label for="mem-img">Profile Photo (Optional)</label>
            <div class="upload-box">
              <div class="upload-preview square" id="mem-img-preview">
                ${m.profileImage ? `<img src="${App.escapeHTML(m.profileImage)}" alt="">` : App.escapeHTML(App.initials(m.fullName || 'MB'))}
              </div>
              <div class="upload-controls">
                <input id="mem-img" name="profileImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
                <span class="form-help">Members do not have login accounts; records are owner-managed.</span>
              </div>
            </div>
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="submit" class="btn">${member ? 'Save Changes' : 'Register Member'}</button>
        </div>
      `,
      async onSubmit(formEl) {
        const fd = new FormData(formEl);
        if (!fd.get('profileImage')?.size) fd.delete('profileImage');
        const url = member ? `/api/members/${member._id}` : '/api/members';
        const method = member ? 'PUT' : 'POST';
        await App.api(url, { method, body: fd });
        App.closeModal();
        App.toast(member ? 'Member updated.' : 'Member registered.', 'success');
        await loadMembers(member ? currentPage : 1);
      },
    });

    const imgInput = document.getElementById('mem-img');
    imgInput?.addEventListener('change', () => {
      const f = imgInput.files?.[0];
      if (!f) return;
      document.getElementById('mem-img-preview').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Preview">`;
    });
  }

  async function handleDeleteMember(member) {
    const ok = await App.confirmAction({
      title: 'Delete member',
      message: `Delete “${member.fullName}” (${member.memberId})? Members with borrowing history cannot be deleted.`,
      confirmLabel: 'Delete Member',
      danger: true,
    });
    if (!ok) return;

    try {
      await App.api(`/api/members/${member._id}`, { method: 'DELETE' });
      App.toast('Member deleted.', 'success');
      await loadMembers(currentPage);
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  document.getElementById('add-member-btn').addEventListener('click', () => openMemberModal());
  searchInput.addEventListener('input', App.debounce(() => loadMembers(1), 220));
  statusSelect.addEventListener('change', () => loadMembers(1));

  await loadMembers(1);

  if (new URLSearchParams(window.location.search).get('new') === '1') {
    openMemberModal();
  }
});

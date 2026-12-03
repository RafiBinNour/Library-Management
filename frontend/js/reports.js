/* ==========================================================================
   Reports & Analytics Controller (Chart.js + Live MongoDB Aggregations)
   ========================================================================== */
'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const ctx = await App.initShell({ page: 'reports', title: 'Reports & Analytics', breadcrumb: 'Reports & Analytics' });
  if (!ctx) return;

  const periodSelect = document.getElementById('report-period');
  const categorySelect = document.getElementById('report-category');
  const fromInput = document.getElementById('report-from');
  const toInput = document.getElementById('report-to');

  const charts = {};

  function destroyChart(key) {
    if (charts[key]) {
      charts[key].destroy();
      charts[key] = null;
    }
  }

  async function loadCategoryFilter() {
    try {
      const res = await App.api('/api/categories');
      categorySelect.innerHTML =
        '<option value="">All Categories</option>' +
        (res.data.items || [])
          .map((c) => `<option value="${App.escapeHTML(c._id)}">${App.escapeHTML(c.name)}</option>`)
          .join('');
    } catch {
      // ignore
    }
  }

  async function loadReports() {
    const params = new URLSearchParams({
      period: periodSelect.value,
      category: categorySelect.value,
      dateFrom: fromInput.value,
      dateTo: toInput.value,
    });

    try {
      const [overviewRes, catRes, trendRes, popRes] = await Promise.all([
        App.api(`/api/reports/overview?${params.toString()}`),
        App.api(`/api/reports/categories?${params.toString()}`),
        App.api(`/api/reports/borrowing?${params.toString()}`),
        App.api(`/api/reports/popular-books?${params.toString()}`),
      ]);

      renderKPIs(overviewRes.data);
      renderCharts(catRes.data, trendRes.data, popRes.data || []);
      renderTables(popRes.data || [], trendRes.data.memberActivity || []);
      App.refreshIcons();
    } catch (err) {
      App.toast(err.message || 'Failed to load analytics.', 'error');
    }
  }

  function renderKPIs(d) {
    document.getElementById('kpi-books').textContent = d.totalBooks;
    document.getElementById('kpi-copies').textContent = `${d.totalCopies} total physical copies`;
    document.getElementById('kpi-members').textContent = d.totalMembers;
    document.getElementById('kpi-active-members').textContent = `${d.activeMembers} active members`;
    document.getElementById('kpi-loan').textContent = d.booksOnLoan;
    document.getElementById('kpi-available').textContent = `${d.availableBooks} copies available`;
    document.getElementById('kpi-overdue').textContent = d.overdueBooks;
    document.getElementById('kpi-tx-total').textContent =
      `${d.totalTransactions} transactions · ${App.formatMoney(d.collectedFines, d.currencySymbol)} fines`;
  }

  function renderCharts(catData, trendData, popularBooks = []) {
    if (!window.Chart) return;

    const palette = ['#286D61', '#205B59', '#5A9A78', '#A5C98B', '#D7E99B', '#C9A462', '#5C5999', '#B5433D'];

    // 1. Monthly Borrowing & Returns
    destroyChart('monthly');
    const monthly = trendData.monthly || [];
    charts.monthly = new window.Chart(document.getElementById('chart-monthly'), {
      type: 'bar',
      data: {
        labels: monthly.map((m) => m.label),
        datasets: [
          {
            label: 'Issued',
            data: monthly.map((m) => m.issued),
            backgroundColor: '#286D61',
            borderRadius: 6,
          },
          {
            label: 'Returned',
            data: monthly.map((m) => m.returned),
            backgroundColor: '#B8D49E',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });

    // 2. Books by Category
    destroyChart('categories');
    const topCats = (catData.booksByCategory || []).slice(0, 8);
    charts.categories = new window.Chart(document.getElementById('chart-categories'), {
      type: 'bar',
      data: {
        labels: topCats.length ? topCats.map((c) => c.name) : ['No Books Yet'],
        datasets: [
          {
            label: 'Titles',
            data: topCats.length ? topCats.map((c) => c.bookCount) : [0],
            backgroundColor: '#205B59',
            borderRadius: 6,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });

    // 3. Most Popular Categories
    destroyChart('popularCategories');
    const popCats = (catData.popularCategories || []).slice(0, 7);
    charts.popularCategories = new window.Chart(document.getElementById('chart-popular-categories'), {
      type: 'doughnut',
      data: {
        labels: popCats.length ? popCats.map((c) => c.name) : ['No Borrowing Data'],
        datasets: [
          {
            data: popCats.length ? popCats.map((c) => c.borrowCount) : [1],
            backgroundColor: popCats.length ? palette : ['#E8EDE7'],
            borderWidth: 2,
            borderColor: '#FFFFFF',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'right' } },
      },
    });

    // 4. Loan Status & Overdue Breakdown
    destroyChart('status');
    const st = trendData.statusBreakdown || { issued: 0, returned: 0, overdue: 0 };
    const totalSt = st.issued + st.returned + st.overdue;
    charts.status = new window.Chart(document.getElementById('chart-status'), {
      type: 'doughnut',
      data: {
        labels: ['Issued (On Time)', 'Returned', 'Overdue'],
        datasets: [
          {
            data: totalSt ? [st.issued, st.returned, st.overdue] : [0, 1, 0],
            backgroundColor: totalSt ? ['#D4A048', '#286D61', '#B5433D'] : ['#E8EDE7', '#E8EDE7', '#E8EDE7'],
            borderWidth: 2,
            borderColor: '#FFFFFF',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
      },
    });

    // 5. Most Borrowed Books
    destroyChart('popularBooks');
    const topBooks = popularBooks.slice(0, 7);
    charts.popularBooks = new window.Chart(document.getElementById('chart-popular-books'), {
      type: 'bar',
      data: {
        labels: topBooks.length
          ? topBooks.map((b) => (b.title.length > 26 ? `${b.title.slice(0, 26)}…` : b.title))
          : ['No Borrowing Data'],
        datasets: [
          {
            label: 'Borrows',
            data: topBooks.length ? topBooks.map((b) => b.borrowCount) : [0],
            backgroundColor: '#286D61',
            borderRadius: 6,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });

    // 6. Member Activity
    destroyChart('memberActivity');
    const topMembers = (trendData.memberActivity || []).slice(0, 7);
    charts.memberActivity = new window.Chart(document.getElementById('chart-member-activity'), {
      type: 'bar',
      data: {
        labels: topMembers.length ? topMembers.map((m) => m.fullName) : ['No Member Activity'],
        datasets: [
          {
            label: 'Total Borrows',
            data: topMembers.length ? topMembers.map((m) => m.borrowCount) : [0],
            backgroundColor: '#5A9A78',
            borderRadius: 6,
          },
          {
            label: 'Overdue',
            data: topMembers.length ? topMembers.map((m) => m.overdueCount) : [0],
            backgroundColor: '#B5433D',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }

  function renderTables(popularBooks, memberActivity) {
    const booksTbody = document.getElementById('popular-books-tbody');
    booksTbody.innerHTML = popularBooks.length
      ? popularBooks
          .map(
            (b) => `
              <tr>
                <td>
                  <a class="cell-title" href="/book-details.html?id=${encodeURIComponent(b.bookId)}">${App.escapeHTML(b.title)}</a>
                  <div class="cell-sub">${App.escapeHTML(b.authorName)}</div>
                </td>
                <td>${App.escapeHTML(b.categoryName)}</td>
                <td>${b.availableCopies} / ${b.totalCopies}</td>
                <td><strong>${b.borrowCount}</strong></td>
              </tr>
            `
          )
          .join('')
      : '<tr><td colspan="4"><div class="empty-state"><p>No borrowing data yet.</p></div></td></tr>';

    const membersTbody = document.getElementById('member-activity-tbody');
    membersTbody.innerHTML = memberActivity.length
      ? memberActivity
          .map(
            (m) => `
              <tr>
                <td><strong>${App.escapeHTML(m.fullName)}</strong></td>
                <td class="mono">${App.escapeHTML(m.memberId)}</td>
                <td><strong>${m.borrowCount}</strong></td>
                <td>${m.overdueCount > 0 ? `<span class="badge overdue">${m.overdueCount}</span>` : '0'}</td>
              </tr>
            `
          )
          .join('')
      : '<tr><td colspan="4"><div class="empty-state"><p>No member borrowing activity yet.</p></div></td></tr>';
  }

  document.getElementById('apply-report-filters').addEventListener('click', loadReports);
  periodSelect.addEventListener('change', () => {
    fromInput.value = '';
    toInput.value = '';
    loadReports();
  });
  categorySelect.addEventListener('change', loadReports);

  document.getElementById('export-report-csv').addEventListener('click', () => {
    window.location.href = '/api/reports/export/csv';
  });

  document.getElementById('export-report-pdf').addEventListener('click', () => {
    window.print();
  });

  await Promise.all([loadCategoryFilter(), loadReports()]);
});

const state = {
  view: "dashboard",
  search: "",
  sortBy: "",
  sortDir: "ASC",
  filters: {},
  lookups: {
    authors: [],
    categories: [],
    publishers: [],
    books: [],
    members: [],
    librarians: [],
  },
  rowsMap: {},
};

function cacheRows(rows, idKey) {
  state.rowsMap = {};
  rows.forEach((r) => { state.rowsMap[r[idKey]] = r; });
}

const PAGE_META = {
  dashboard:    { title: "Dashboard", subtitle: "Overview of books, members, and daily operations", addLabel: null },
  books:        { title: "Books", subtitle: "Manage books, stock quantities, prices, and ratings", addLabel: "+ Add Book" },
  authors:      { title: "Authors", subtitle: "Manage library authors", addLabel: "+ Add Author" },
  categories:   { title: "Categories", subtitle: "Manage book categories", addLabel: "+ Add Category" },
  publishers:   { title: "Publishers", subtitle: "Manage book publishers", addLabel: "+ Add Publisher" },
  members:      { title: "Members", subtitle: "Registered library members", addLabel: "+ Add Member" },
  librarians:   { title: "Librarians", subtitle: "Library staff and shifts", addLabel: "+ Add Librarian" },
  borrowings:   { title: "Borrowing", subtitle: "Record book borrowings and returns", addLabel: "+ Issue Book" },
  reservations: { title: "Reservations", subtitle: "Track and process member book reservations", addLabel: "+ New Reservation" },
  sql:          { title: "SQL Console", subtitle: "Run SQL queries directly on library.db", addLabel: null },
  diagrams:     { title: "ER & Schema", subtitle: "Database ER Diagram and Relational Schema", addLabel: null },
};

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error((data && data.detail) || `Request failed (${res.status})`);
  }
  return data;
}

function esc(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(msg, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById("toast-container").appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

async function refreshLookups() {
  const [authors, categories, publishers, books, members, librarians] = await Promise.all([
    api("/api/authors"),
    api("/api/categories"),
    api("/api/publishers"),
    api("/api/books"),
    api("/api/members"),
    api("/api/librarians"),
  ]);
  state.lookups = { authors, categories, publishers, books, members, librarians };
}

function switchView(viewName) {
  state.view = viewName;
  state.search = "";
  state.sortBy = "";
  state.sortDir = viewName === "borrowings" || viewName === "reservations" ? "DESC" : "ASC";
  state.filters = {};

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });

  const meta = PAGE_META[viewName];
  document.getElementById("page-title").textContent = meta.title;
  document.getElementById("page-subtitle").textContent = meta.subtitle;

  const primaryBtn = document.getElementById("btn-primary-action");
  if (meta.addLabel) {
    primaryBtn.style.display = "inline-flex";
    primaryBtn.textContent = meta.addLabel;
  } else {
    primaryBtn.style.display = "none";
  }

  renderCurrentView();
}

async function renderCurrentView() {
  const container = document.getElementById("content-area");
  try {
    switch (state.view) {
      case "dashboard":    await renderDashboard(container); break;
      case "books":        await renderBooks(container); break;
      case "authors":      await renderAuthors(container); break;
      case "categories":   await renderCategories(container); break;
      case "publishers":   await renderPublishers(container); break;
      case "members":      await renderMembers(container); break;
      case "librarians":   await renderLibrarians(container); break;
      case "borrowings":   await renderBorrowings(container); break;
      case "reservations": await renderReservations(container); break;
      case "sql":          renderSqlConsole(container); break;
      case "diagrams":     renderDiagrams(container); break;
    }
  } catch (err) {
    toast(err.message, "error");
  }
}

// ============================================================================
// Dashboard
// ============================================================================
async function renderDashboard(container) {
  const data = await api("/api/dashboard");
  const s = data.stats;
  const maxBooks = Math.max(1, ...data.category_breakdown.map((c) => c.book_count));

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card" onclick="switchView('books')">
        <span class="kpi-label">Total Books</span>
        <span class="kpi-value">${s.total_books}</span>
        <span class="kpi-meta">${s.total_copies} copies in stock</span>
      </div>
      <div class="kpi-card" onclick="switchView('borrowings')">
        <span class="kpi-label">Active Borrowings</span>
        <span class="kpi-value">${s.active_borrowings}</span>
        <span class="kpi-meta">${s.returned_borrowings} returned</span>
      </div>
      <div class="kpi-card" onclick="switchView('reservations')">
        <span class="kpi-label">Open Reservations</span>
        <span class="kpi-value">${s.pending_reservations}</span>
        <span class="kpi-meta">Pending &amp; Confirmed</span>
      </div>
      <div class="kpi-card" onclick="switchView('members')">
        <span class="kpi-label">Members</span>
        <span class="kpi-value">${s.total_members}</span>
        <span class="kpi-meta">${s.total_librarians} librarians</span>
      </div>
      <div class="kpi-card" onclick="switchView('authors')">
        <span class="kpi-label">Authors / Publishers</span>
        <span class="kpi-value">${s.total_authors} / ${s.total_publishers}</span>
        <span class="kpi-meta">${s.total_categories} categories</span>
      </div>
    </div>

    <div class="dashboard-grid">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Active Borrowings</span>
          <button class="btn btn-secondary btn-sm" onclick="switchView('borrowings')">View All</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Book</th><th>Member</th><th>Librarian</th><th>Date</th><th></th></tr>
            </thead>
            <tbody>
              ${data.active_borrowings.length ? data.active_borrowings.map((b) => `
                <tr>
                  <td><strong>${esc(b.book_title)}</strong></td>
                  <td>${esc(b.member_name)}</td>
                  <td>${esc(b.librarian_name)}</td>
                  <td>${esc(b.borrowing_date)}</td>
                  <td><button class="btn btn-success btn-sm" onclick="returnBook(${b.borrowing_id})">Return</button></td>
                </tr>
              `).join("") : `<tr><td colspan="5" class="empty-state">No active borrowings.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Top Rated Books</span>
          <button class="btn btn-secondary btn-sm" onclick="switchView('books')">View All</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Title</th><th>Author</th><th>Rating</th><th>Stock</th></tr>
            </thead>
            <tbody>
              ${data.top_books.map((b) => `
                <tr>
                  <td><strong>${esc(b.title)}</strong></td>
                  <td>${esc(b.author_name)}</td>
                  <td><span class="rating-val">${Number(b.rating).toFixed(2)} / 5</span></td>
                  <td>${stockBadge(b.quantity)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Books by Category</span>
        </div>
        <div class="card-body">
          ${data.category_breakdown.map((c) => `
            <div class="cat-bar-row">
              <div class="cat-bar-meta">
                <strong>${esc(c.category_name)}</strong>
                <span style="color:#64748b">${c.book_count} books (${c.total_copies} copies)</span>
              </div>
              <div class="cat-bar-track">
                <div class="cat-bar-fill" style="width:${Math.max(4, (c.book_count / maxBooks) * 100)}%"></div>
              </div>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Low Stock Books</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Book Title</th><th>Author</th><th>Quantity</th></tr>
            </thead>
            <tbody>
              ${data.low_stock.length ? data.low_stock.map((b) => `
                <tr>
                  <td><strong>${esc(b.title)}</strong></td>
                  <td>${esc(b.author_name)}</td>
                  <td>${stockBadge(b.quantity)}</td>
                </tr>
              `).join("") : `<tr><td colspan="3" class="empty-state">No low stock items.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function stockBadge(qty) {
  if (qty <= 0) return `<span class="badge badge-danger">Out of Stock (0)</span>`;
  if (qty <= 2) return `<span class="badge badge-warning">Low (${qty})</span>`;
  return `<span class="badge badge-success">${qty}</span>`;
}

function resStatusBadge(status) {
  const map = {
    Pending: "badge-warning",
    Confirmed: "badge-info",
    Completed: "badge-success",
    Cancelled: "badge-danger",
  };
  return `<span class="badge ${map[status] || "badge-neutral"}">${esc(status)}</span>`;
}

// ============================================================================
// Books
// ============================================================================
async function renderBooks(container) {
  await refreshLookups();
  const params = new URLSearchParams();
  if (state.search) params.set("search", state.search);
  if (state.filters.category_id) params.set("category_id", state.filters.category_id);
  if (state.filters.author_id) params.set("author_id", state.filters.author_id);
  if (state.sortBy) params.set("sort_by", state.sortBy);
  params.set("sort_dir", state.sortDir);

  const rows = await api(`/api/books?${params.toString()}`);
  cacheRows(rows, "book_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search by title, author, category, or publisher..." value="${esc(state.search)}" />
        <select class="select" id="filter-category">
          <option value="">All Categories</option>
          ${state.lookups.categories.map((c) => `<option value="${c.category_id}" ${String(state.filters.category_id || "") === String(c.category_id) ? "selected" : ""}>${esc(c.category_name)}</option>`).join("")}
        </select>
        <select class="select" id="filter-author">
          <option value="">All Authors</option>
          ${state.lookups.authors.map((a) => `<option value="${a.author_id}" ${String(state.filters.author_id || "") === String(a.author_id) ? "selected" : ""}>${esc(a.author_name)}</option>`).join("")}
        </select>
        <select class="select" id="sort-by">
          <option value="book_id" ${state.sortBy === "book_id" ? "selected" : ""}>Sort: ID</option>
          <option value="title" ${state.sortBy === "title" ? "selected" : ""}>Sort: Title</option>
          <option value="price" ${state.sortBy === "price" ? "selected" : ""}>Sort: Price</option>
          <option value="quantity" ${state.sortBy === "quantity" ? "selected" : ""}>Sort: Quantity</option>
          <option value="rating" ${state.sortBy === "rating" ? "selected" : ""}>Sort: Rating</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Title</th><th>Author</th><th>Category</th><th>Publisher</th><th>Price</th><th>Stock</th><th>Rating</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((b) => `
              <tr>
                <td>${b.book_id}</td>
                <td><strong>${esc(b.title)}</strong></td>
                <td>${esc(b.author_name)}</td>
                <td><span class="badge badge-neutral">${esc(b.category_name)}</span></td>
                <td>${esc(b.publisher_name)}</td>
                <td>$${Number(b.price).toFixed(2)}</td>
                <td>${stockBadge(b.quantity)}</td>
                <td><span class="rating-val">${Number(b.rating).toFixed(2)}</span></td>
                <td class="actions-cell">
                  ${b.quantity > 0
                    ? `<button class="btn btn-outline-primary btn-sm" onclick="quickBorrowBook(${b.book_id})">Borrow</button>`
                    : `<button class="btn btn-outline-warning btn-sm" onclick="quickReserveBook(${b.book_id})">Reserve</button>`}
                  <button class="btn btn-secondary btn-sm" onclick="openBookModal(state.rowsMap[${b.book_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/books/${b.book_id}', 'book')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="9" class="empty-state">No books found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  bindStandardToolbar({
    extraFilters: [
      ["filter-category", "category_id"],
      ["filter-author", "author_id"],
    ],
  });
}

async function quickBorrowBook(bookId) {
  await refreshLookups();
  openBorrowingModal(null, bookId);
}

async function quickReserveBook(bookId) {
  await refreshLookups();
  openReservationModal(null, bookId);
}

// ============================================================================
// Authors
// ============================================================================
async function renderAuthors(container) {
  const params = new URLSearchParams({ sort_by: state.sortBy || "author_id", sort_dir: state.sortDir });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/authors?${params}`);
  cacheRows(rows, "author_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search authors by name, country, or email..." value="${esc(state.search)}" />
        <select class="select" id="sort-by">
          <option value="author_id" ${state.sortBy === "author_id" ? "selected" : ""}>Sort: ID</option>
          <option value="author_name" ${state.sortBy === "author_name" ? "selected" : ""}>Sort: Name</option>
          <option value="country" ${state.sortBy === "country" ? "selected" : ""}>Sort: Country</option>
          <option value="book_count" ${state.sortBy === "book_count" ? "selected" : ""}>Sort: Books</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Author Name</th><th>Country</th><th>Email</th><th>Books</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((a) => `
              <tr>
                <td>${a.author_id}</td>
                <td><strong>${esc(a.author_name)}</strong></td>
                <td>${esc(a.country)}</td>
                <td>${esc(a.email || "-")}</td>
                <td><span class="badge badge-neutral">${a.book_count}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm" onclick="openAuthorModal(state.rowsMap[${a.author_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/authors/${a.author_id}', 'author')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="6" class="empty-state">No authors found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar();
}

// ============================================================================
// Categories
// ============================================================================
async function renderCategories(container) {
  const params = new URLSearchParams({ sort_by: state.sortBy || "category_id", sort_dir: state.sortDir });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/categories?${params}`);
  cacheRows(rows, "category_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search categories..." value="${esc(state.search)}" />
        <select class="select" id="sort-by">
          <option value="category_id" ${state.sortBy === "category_id" ? "selected" : ""}>Sort: ID</option>
          <option value="category_name" ${state.sortBy === "category_name" ? "selected" : ""}>Sort: Name</option>
          <option value="book_count" ${state.sortBy === "book_count" ? "selected" : ""}>Sort: Books</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Category Name</th><th>Description</th><th>Books</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((c) => `
              <tr>
                <td>${c.category_id}</td>
                <td><strong>${esc(c.category_name)}</strong></td>
                <td>${esc(c.description || "-")}</td>
                <td><span class="badge badge-neutral">${c.book_count}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm" onclick="openCategoryModal(state.rowsMap[${c.category_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/categories/${c.category_id}', 'category')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="5" class="empty-state">No categories found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar();
}

// ============================================================================
// Publishers
// ============================================================================
async function renderPublishers(container) {
  const params = new URLSearchParams({ sort_by: state.sortBy || "publisher_id", sort_dir: state.sortDir });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/publishers?${params}`);
  cacheRows(rows, "publisher_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search publishers..." value="${esc(state.search)}" />
        <select class="select" id="sort-by">
          <option value="publisher_id" ${state.sortBy === "publisher_id" ? "selected" : ""}>Sort: ID</option>
          <option value="publisher_name" ${state.sortBy === "publisher_name" ? "selected" : ""}>Sort: Name</option>
          <option value="country" ${state.sortBy === "country" ? "selected" : ""}>Sort: Country</option>
          <option value="book_count" ${state.sortBy === "book_count" ? "selected" : ""}>Sort: Books</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Publisher Name</th><th>Country</th><th>Email</th><th>Books</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((p) => `
              <tr>
                <td>${p.publisher_id}</td>
                <td><strong>${esc(p.publisher_name)}</strong></td>
                <td>${esc(p.country)}</td>
                <td>${esc(p.email || "-")}</td>
                <td><span class="badge badge-neutral">${p.book_count}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm" onclick="openPublisherModal(state.rowsMap[${p.publisher_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/publishers/${p.publisher_id}', 'publisher')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="6" class="empty-state">No publishers found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar();
}

// ============================================================================
// Members
// ============================================================================
async function renderMembers(container) {
  const params = new URLSearchParams({ sort_by: state.sortBy || "member_id", sort_dir: state.sortDir });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/members?${params}`);
  cacheRows(rows, "member_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search members by name, phone, or address..." value="${esc(state.search)}" />
        <select class="select" id="sort-by">
          <option value="member_id" ${state.sortBy === "member_id" ? "selected" : ""}>Sort: ID</option>
          <option value="member_name" ${state.sortBy === "member_name" ? "selected" : ""}>Sort: Name</option>
          <option value="join_date" ${state.sortBy === "join_date" ? "selected" : ""}>Sort: Join Date</option>
          <option value="borrow_count" ${state.sortBy === "borrow_count" ? "selected" : ""}>Sort: Borrowings</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Member Name</th><th>Phone</th><th>Address</th><th>Join Date</th><th>Borrowings</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((m) => `
              <tr>
                <td>${m.member_id}</td>
                <td><strong>${esc(m.member_name)}</strong></td>
                <td>${esc(m.phone)}</td>
                <td>${esc(m.address || "-")}</td>
                <td>${esc(m.join_date)}</td>
                <td><span class="badge badge-neutral">${m.borrow_count}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm" onclick="openMemberModal(state.rowsMap[${m.member_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/members/${m.member_id}', 'member')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="7" class="empty-state">No members found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar();
}

// ============================================================================
// Librarians
// ============================================================================
async function renderLibrarians(container) {
  const params = new URLSearchParams({ sort_by: state.sortBy || "librarian_id", sort_dir: state.sortDir });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/librarians?${params}`);
  cacheRows(rows, "librarian_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search librarians..." value="${esc(state.search)}" />
        <select class="select" id="sort-by">
          <option value="librarian_id" ${state.sortBy === "librarian_id" ? "selected" : ""}>Sort: ID</option>
          <option value="librarian_name" ${state.sortBy === "librarian_name" ? "selected" : ""}>Sort: Name</option>
          <option value="salary" ${state.sortBy === "salary" ? "selected" : ""}>Sort: Salary</option>
          <option value="managed_count" ${state.sortBy === "managed_count" ? "selected" : ""}>Sort: Managed</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Librarian Name</th><th>Shift Time</th><th>Salary</th><th>Managed</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((l) => `
              <tr>
                <td>${l.librarian_id}</td>
                <td><strong>${esc(l.librarian_name)}</strong></td>
                <td>${esc(l.shift_time)}</td>
                <td>$${Number(l.salary).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                <td><span class="badge badge-neutral">${l.managed_count}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm" onclick="openLibrarianModal(state.rowsMap[${l.librarian_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/librarians/${l.librarian_id}', 'librarian')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="6" class="empty-state">No librarians found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar();
}

// ============================================================================
// Borrowing
// ============================================================================
async function renderBorrowings(container) {
  await refreshLookups();
  const params = new URLSearchParams({
    status: state.filters.status || "all",
    sort_by: state.sortBy || "borrowing_id",
    sort_dir: state.sortDir,
  });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/borrowings?${params}`);
  cacheRows(rows, "borrowing_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search by member, book, or librarian..." value="${esc(state.search)}" />
        <select class="select" id="filter-status">
          <option value="all" ${(state.filters.status || "all") === "all" ? "selected" : ""}>All Transactions</option>
          <option value="active" ${state.filters.status === "active" ? "selected" : ""}>Active</option>
          <option value="returned" ${state.filters.status === "returned" ? "selected" : ""}>Returned</option>
        </select>
        <select class="select" id="sort-by">
          <option value="borrowing_id" ${(state.sortBy || "borrowing_id") === "borrowing_id" ? "selected" : ""}>Sort: ID</option>
          <option value="borrowing_date" ${state.sortBy === "borrowing_date" ? "selected" : ""}>Sort: Borrow Date</option>
          <option value="return_date" ${state.sortBy === "return_date" ? "selected" : ""}>Sort: Return Date</option>
          <option value="member_name" ${state.sortBy === "member_name" ? "selected" : ""}>Sort: Member</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Book</th><th>Member</th><th>Librarian</th><th>Borrow Date</th><th>Return Date</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((b) => `
              <tr>
                <td>${b.borrowing_id}</td>
                <td><strong>${esc(b.book_title)}</strong></td>
                <td>${esc(b.member_name)}</td>
                <td>${esc(b.librarian_name)}</td>
                <td>${esc(b.borrowing_date)}</td>
                <td>${esc(b.return_date || "-")}</td>
                <td>${b.return_date ? `<span class="badge badge-success">Returned</span>` : `<span class="badge badge-warning">Active</span>`}</td>
                <td class="actions-cell">
                  ${!b.return_date ? `<button class="btn btn-success btn-sm" onclick="returnBook(${b.borrowing_id})">Return</button>` : ""}
                  <button class="btn btn-secondary btn-sm" onclick="openBorrowingModal(state.rowsMap[${b.borrowing_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/borrowings/${b.borrowing_id}', 'borrowing record')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="8" class="empty-state">No borrowing records found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar({ extraFilters: [["filter-status", "status"]] });
}

async function returnBook(id) {
  try {
    await api(`/api/borrowings/${id}/return`, { method: "POST" });
    toast("Book marked as returned.", "success");
    renderCurrentView();
  } catch (err) {
    toast(err.message, "error");
  }
}

// ============================================================================
// Reservations (with One-Click Lifecycle Workflow Actions)
// ============================================================================
async function renderReservations(container) {
  await refreshLookups();
  const params = new URLSearchParams({
    status: state.filters.status || "all",
    sort_by: state.sortBy || "reservation_id",
    sort_dir: state.sortDir,
  });
  if (state.search) params.set("search", state.search);
  const rows = await api(`/api/reservations?${params}`);
  cacheRows(rows, "reservation_id");

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input class="input search-input" id="search-box" placeholder="Search reservations by book or member..." value="${esc(state.search)}" />
        <select class="select" id="filter-status">
          <option value="all" ${(state.filters.status || "all") === "all" ? "selected" : ""}>All Statuses</option>
          <option value="Pending" ${state.filters.status === "Pending" ? "selected" : ""}>Pending</option>
          <option value="Confirmed" ${state.filters.status === "Confirmed" ? "selected" : ""}>Confirmed</option>
          <option value="Completed" ${state.filters.status === "Completed" ? "selected" : ""}>Completed</option>
          <option value="Cancelled" ${state.filters.status === "Cancelled" ? "selected" : ""}>Cancelled</option>
        </select>
        <select class="select" id="sort-by">
          <option value="reservation_id" ${(state.sortBy || "reservation_id") === "reservation_id" ? "selected" : ""}>Sort: ID</option>
          <option value="reservation_date" ${state.sortBy === "reservation_date" ? "selected" : ""}>Sort: Date</option>
          <option value="status" ${state.sortBy === "status" ? "selected" : ""}>Sort: Status</option>
        </select>
        <button class="btn btn-secondary" id="sort-dir-btn">${state.sortDir === "ASC" ? "ASC" : "DESC"}</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Book</th><th>Stock</th><th>Member</th><th>Phone</th><th>Date</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((r) => `
              <tr>
                <td>${r.reservation_id}</td>
                <td><strong>${esc(r.book_title)}</strong></td>
                <td>${stockBadge(r.book_quantity)}</td>
                <td>${esc(r.member_name)}</td>
                <td>${esc(r.member_phone)}</td>
                <td>${esc(r.reservation_date)}</td>
                <td>${resStatusBadge(r.status)}</td>
                <td class="actions-cell">
                  ${r.status === "Pending" ? `<button class="btn btn-outline-primary btn-sm" onclick="setReservationStatus(${r.reservation_id}, 'Confirmed')">Confirm</button>` : ""}
                  ${r.status === "Confirmed" ? `<button class="btn btn-success btn-sm" onclick="openConvertReservationModal(state.rowsMap[${r.reservation_id}])">Borrow</button>` : ""}
                  ${(r.status === "Pending" || r.status === "Confirmed") ? `<button class="btn btn-outline-warning btn-sm" onclick="setReservationStatus(${r.reservation_id}, 'Cancelled')">Cancel</button>` : ""}
                  <button class="btn btn-secondary btn-sm" onclick="openReservationModal(state.rowsMap[${r.reservation_id}])">Edit</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteRecord('/api/reservations/${r.reservation_id}', 'reservation')">Delete</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="8" class="empty-state">No reservations found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
  bindStandardToolbar({ extraFilters: [["filter-status", "status"]] });
}

async function setReservationStatus(id, status) {
  try {
    await api(`/api/reservations/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    toast(`Reservation marked as ${status}.`, "success");
    renderCurrentView();
  } catch (err) {
    toast(err.message, "error");
  }
}

function openConvertReservationModal(res) {
  openModal(
    `Convert Reservation #${res.reservation_id} to Borrowing`,
    `
      <div class="info-box">
        <div><strong>Book:</strong> ${esc(res.book_title)} (Current Stock: ${res.book_quantity})</div>
        <div><strong>Member:</strong> ${esc(res.member_name)}</div>
      </div>
      <div class="form-field">
        <label>Librarian Handling Checkout *</label>
        <select class="select" name="librarian_id" required>
          ${state.lookups.librarians.map((l) => `<option value="${l.librarian_id}">${esc(l.librarian_name)} (${esc(l.shift_time)})</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label>Borrowing Date *</label>
        <input class="input" name="borrowing_date" type="date" required value="${todayISO()}" />
      </div>
    `,
    async (fd) => {
      await api(`/api/reservations/${res.reservation_id}/convert-to-borrow`, {
        method: "POST",
        body: JSON.stringify({
          librarian_id: Number(fd.get("librarian_id")),
          borrowing_date: fd.get("borrowing_date"),
        }),
      });
      toast("Book issued and reservation completed.", "success");
    }
  );
}

// ============================================================================
// SQL Console (Clean editor, no preset suggestions)
// ============================================================================
function renderSqlConsole(container) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <span class="card-title">SQL Query</span>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-secondary btn-sm" id="btn-clear-sql">Clear</button>
          <button class="btn btn-primary btn-sm" id="btn-run-sql">Run Query</button>
        </div>
      </div>
      <div class="card-body">
        <textarea id="sql-input" class="sql-editor" spellcheck="false" placeholder="Write a SQL query (e.g. SELECT * FROM Books;)"></textarea>
        <div class="sql-hint">Press Ctrl+Enter to run read-only queries (SELECT, WITH, PRAGMA, EXPLAIN).</div>
        <div id="sql-result-wrap" style="margin-top:14px;"></div>
      </div>
    </div>
  `;

  document.getElementById("btn-run-sql").onclick = executeSqlFromBox;
  document.getElementById("btn-clear-sql").onclick = () => {
    document.getElementById("sql-input").value = "";
    document.getElementById("sql-result-wrap").innerHTML = "";
    document.getElementById("sql-input").focus();
  };
  document.getElementById("sql-input").addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key === "Enter") {
      e.preventDefault();
      executeSqlFromBox();
    }
  });
}

async function executeSqlFromBox() {
  const sql = document.getElementById("sql-input").value.trim();
  const wrap = document.getElementById("sql-result-wrap");
  if (!sql) {
    wrap.innerHTML = `<div style="padding:10px 12px;background:#f8fafc;border:1px solid #dce2e8;border-radius:6px;font-size:13px;color:#64748b;">Enter a SQL query above to see results.</div>`;
    return;
  }
  try {
    const res = await api("/api/sql/run", { method: "POST", body: JSON.stringify({ query: sql }) });
    wrap.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12.5px;color:#475569;">
        <strong>${res.row_count} row(s)</strong>
        <span>${res.elapsed_ms} ms</span>
      </div>
      <div class="table-wrap" style="border:1px solid #dce2e8;border-radius:6px;">
        <table>
          <thead><tr>${res.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
          <tbody>
            ${res.rows.length ? res.rows.map((row) => `
              <tr>${row.map((cell) => `<td>${cell === null ? "<span style='color:#94a3b8'>NULL</span>" : esc(cell)}</td>`).join("")}</tr>
            `).join("") : `<tr><td colspan="${Math.max(1, res.columns.length)}" class="empty-state">0 rows returned.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    wrap.innerHTML = `<div style="padding:11px 13px;background:#fee2e2;color:#991b1b;border-radius:6px;font-size:13px;">${esc(err.message)}</div>`;
  }
}

// ============================================================================
// Diagrams
// ============================================================================
function renderDiagrams(container) {
  const cacheBust = Date.now();
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <span class="card-title">ER Diagram</span>
        <a class="btn btn-secondary btn-sm" href="/docs-files/er_diagram.png" target="_blank">Open Image</a>
      </div>
      <div class="card-body">
        <div class="diagram-frame">
          <img src="/docs-files/er_diagram.png?v=${cacheBust}" alt="Library ER Diagram" />
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">Relational Schema</span>
        <a class="btn btn-secondary btn-sm" href="/docs-files/schema_diagram.png" target="_blank">Open Image</a>
      </div>
      <div class="card-body">
        <div class="diagram-frame">
          <img src="/docs-files/schema_diagram.png?v=${cacheBust}" alt="Library Relational Schema" />
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// Toolbar Binding
// ============================================================================
let searchTimer = null;
function bindStandardToolbar({ extraFilters = [] } = {}) {
  const searchBox = document.getElementById("search-box");
  if (searchBox) {
    searchBox.oninput = (e) => {
      state.search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        const pos = searchBox.selectionStart;
        renderCurrentView().then(() => {
          const nb = document.getElementById("search-box");
          if (nb) { nb.focus(); nb.setSelectionRange(pos, pos); }
        });
      }, 220);
    };
  }
  const sortSelect = document.getElementById("sort-by");
  if (sortSelect) {
    sortSelect.onchange = (e) => { state.sortBy = e.target.value; renderCurrentView(); };
  }
  const sortDirBtn = document.getElementById("sort-dir-btn");
  if (sortDirBtn) {
    sortDirBtn.onclick = () => {
      state.sortDir = state.sortDir === "ASC" ? "DESC" : "ASC";
      renderCurrentView();
    };
  }
  extraFilters.forEach(([elId, filterKey]) => {
    const el = document.getElementById(elId);
    if (el) {
      el.onchange = (e) => { state.filters[filterKey] = e.target.value; renderCurrentView(); };
    }
  });
}

// ============================================================================
// Modals & CRUD
// ============================================================================
function openModal(title, fieldsHtml, onSubmit) {
  document.getElementById("modal-title").textContent = title;
  const form = document.getElementById("modal-form");
  form.innerHTML = fieldsHtml;
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await onSubmit(new FormData(form));
      closeModal();
      renderCurrentView();
    } catch (err) {
      toast(err.message, "error");
    }
  };
  document.getElementById("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modal-backdrop").classList.add("hidden");
}

async function deleteRecord(endpoint, label) {
  if (!confirm(`Delete this ${label}?`)) return;
  try {
    await api(endpoint, { method: "DELETE" });
    toast(`Deleted ${label}.`, "success");
    renderCurrentView();
  } catch (err) {
    toast(err.message, "error");
  }
}

function openBookModal(book = null) {
  const isEdit = Boolean(book);
  openModal(
    isEdit ? `Edit Book #${book.book_id}` : "Add Book",
    `
      <div class="form-field">
        <label>Title *</label>
        <input class="input" name="title" required maxlength="150" value="${esc(book?.title || "")}" />
      </div>
      <div class="form-grid-2">
        <div class="form-field">
          <label>Price ($) *</label>
          <input class="input" name="price" type="number" step="0.01" min="0" required value="${book?.price ?? 25.00}" />
        </div>
        <div class="form-field">
          <label>Quantity *</label>
          <input class="input" name="quantity" type="number" min="0" required value="${book?.quantity ?? 5}" />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-field">
          <label>Rating (0 - 5)</label>
          <input class="input" name="rating" type="number" step="0.01" min="0" max="5" required value="${book?.rating ?? 4.50}" />
        </div>
        <div class="form-field">
          <label>Author *</label>
          <select class="select" name="author_id" required>
            ${state.lookups.authors.map((a) => `<option value="${a.author_id}" ${book?.author_id === a.author_id ? "selected" : ""}>${esc(a.author_name)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-field">
          <label>Category *</label>
          <select class="select" name="category_id" required>
            ${state.lookups.categories.map((c) => `<option value="${c.category_id}" ${book?.category_id === c.category_id ? "selected" : ""}>${esc(c.category_name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-field">
          <label>Publisher *</label>
          <select class="select" name="publisher_id" required>
            ${state.lookups.publishers.map((p) => `<option value="${p.publisher_id}" ${book?.publisher_id === p.publisher_id ? "selected" : ""}>${esc(p.publisher_name)}</option>`).join("")}
          </select>
        </div>
      </div>
    `,
    async (fd) => {
      const payload = {
        title: fd.get("title"),
        price: Number(fd.get("price")),
        quantity: Number(fd.get("quantity")),
        rating: Number(fd.get("rating")),
        author_id: Number(fd.get("author_id")),
        category_id: Number(fd.get("category_id")),
        publisher_id: Number(fd.get("publisher_id")),
      };
      await api(isEdit ? `/api/books/${book.book_id}` : "/api/books", {
        method: isEdit ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      toast(isEdit ? "Book updated." : "Book added.", "success");
    }
  );
}

function openAuthorModal(author = null) {
  const isEdit = Boolean(author);
  openModal(
    isEdit ? `Edit Author #${author.author_id}` : "Add Author",
    `
      <div class="form-field"><label>Author Name *</label><input class="input" name="author_name" required maxlength="100" value="${esc(author?.author_name || "")}" /></div>
      <div class="form-field"><label>Country *</label><input class="input" name="country" required maxlength="50" value="${esc(author?.country || "")}" /></div>
      <div class="form-field"><label>Email</label><input class="input" name="email" type="email" maxlength="100" value="${esc(author?.email || "")}" /></div>
    `,
    async (fd) => {
      const payload = { author_name: fd.get("author_name"), country: fd.get("country"), email: fd.get("email") || null };
      await api(isEdit ? `/api/authors/${author.author_id}` : "/api/authors", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Author updated." : "Author added.", "success");
    }
  );
}

function openCategoryModal(cat = null) {
  const isEdit = Boolean(cat);
  openModal(
    isEdit ? `Edit Category #${cat.category_id}` : "Add Category",
    `
      <div class="form-field"><label>Category Name *</label><input class="input" name="category_name" required maxlength="100" value="${esc(cat?.category_name || "")}" /></div>
      <div class="form-field"><label>Description</label><textarea class="textarea" name="description" rows="3" maxlength="255">${esc(cat?.description || "")}</textarea></div>
    `,
    async (fd) => {
      const payload = { category_name: fd.get("category_name"), description: fd.get("description") || null };
      await api(isEdit ? `/api/categories/${cat.category_id}` : "/api/categories", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Category updated." : "Category added.", "success");
    }
  );
}

function openPublisherModal(pub = null) {
  const isEdit = Boolean(pub);
  openModal(
    isEdit ? `Edit Publisher #${pub.publisher_id}` : "Add Publisher",
    `
      <div class="form-field"><label>Publisher Name *</label><input class="input" name="publisher_name" required maxlength="100" value="${esc(pub?.publisher_name || "")}" /></div>
      <div class="form-field"><label>Country *</label><input class="input" name="country" required maxlength="50" value="${esc(pub?.country || "")}" /></div>
      <div class="form-field"><label>Email</label><input class="input" name="email" type="email" maxlength="100" value="${esc(pub?.email || "")}" /></div>
    `,
    async (fd) => {
      const payload = { publisher_name: fd.get("publisher_name"), country: fd.get("country"), email: fd.get("email") || null };
      await api(isEdit ? `/api/publishers/${pub.publisher_id}` : "/api/publishers", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Publisher updated." : "Publisher added.", "success");
    }
  );
}

function openMemberModal(m = null) {
  const isEdit = Boolean(m);
  openModal(
    isEdit ? `Edit Member #${m.member_id}` : "Add Member",
    `
      <div class="form-field"><label>Member Name *</label><input class="input" name="member_name" required maxlength="100" value="${esc(m?.member_name || "")}" /></div>
      <div class="form-grid-2">
        <div class="form-field"><label>Phone *</label><input class="input" name="phone" required maxlength="20" value="${esc(m?.phone || "")}" /></div>
        <div class="form-field"><label>Join Date *</label><input class="input" name="join_date" type="date" required value="${esc(m?.join_date || todayISO())}" /></div>
      </div>
      <div class="form-field"><label>Address</label><input class="input" name="address" maxlength="255" value="${esc(m?.address || "")}" /></div>
    `,
    async (fd) => {
      const payload = { member_name: fd.get("member_name"), phone: fd.get("phone"), address: fd.get("address") || null, join_date: fd.get("join_date") };
      await api(isEdit ? `/api/members/${m.member_id}` : "/api/members", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Member updated." : "Member added.", "success");
    }
  );
}

function openLibrarianModal(l = null) {
  const isEdit = Boolean(l);
  openModal(
    isEdit ? `Edit Librarian #${l.librarian_id}` : "Add Librarian",
    `
      <div class="form-field"><label>Librarian Name *</label><input class="input" name="librarian_name" required maxlength="100" value="${esc(l?.librarian_name || "")}" /></div>
      <div class="form-grid-2">
        <div class="form-field"><label>Shift Time *</label><input class="input" name="shift_time" required maxlength="50" value="${esc(l?.shift_time || "Morning (08:00 - 16:00)")}" /></div>
        <div class="form-field"><label>Salary ($) *</label><input class="input" name="salary" type="number" step="0.01" min="0" required value="${l?.salary ?? 8000}" /></div>
      </div>
    `,
    async (fd) => {
      const payload = { librarian_name: fd.get("librarian_name"), shift_time: fd.get("shift_time"), salary: Number(fd.get("salary")) };
      await api(isEdit ? `/api/librarians/${l.librarian_id}` : "/api/librarians", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Librarian updated." : "Librarian added.", "success");
    }
  );
}

function openBorrowingModal(br = null, defaultBookId = null) {
  const isEdit = Boolean(br);
  const selectedBookId = br?.book_id ?? defaultBookId;
  openModal(
    isEdit ? `Edit Borrowing #${br.borrowing_id}` : "Issue Book",
    `
      <div class="form-field">
        <label>Book *</label>
        <select class="select" name="book_id" required>
          ${state.lookups.books.map((b) => `<option value="${b.book_id}" ${selectedBookId === b.book_id ? "selected" : ""}>${esc(b.title)} (Stock: ${b.quantity})</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label>Member *</label>
        <select class="select" name="member_id" required>
          ${state.lookups.members.map((m) => `<option value="${m.member_id}" ${br?.member_id === m.member_id ? "selected" : ""}>${esc(m.member_name)} (${esc(m.phone)})</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label>Librarian *</label>
        <select class="select" name="librarian_id" required>
          ${state.lookups.librarians.map((l) => `<option value="${l.librarian_id}" ${br?.librarian_id === l.librarian_id ? "selected" : ""}>${esc(l.librarian_name)}</option>`).join("")}
        </select>
      </div>
      <div class="form-grid-2">
        <div class="form-field"><label>Borrowing Date *</label><input class="input" name="borrowing_date" type="date" required value="${esc(br?.borrowing_date || todayISO())}" /></div>
        <div class="form-field"><label>Return Date (optional)</label><input class="input" name="return_date" type="date" value="${esc(br?.return_date || "")}" /></div>
      </div>
    `,
    async (fd) => {
      const payload = {
        book_id: Number(fd.get("book_id")),
        member_id: Number(fd.get("member_id")),
        librarian_id: Number(fd.get("librarian_id")),
        borrowing_date: fd.get("borrowing_date"),
        return_date: fd.get("return_date") || null,
      };
      await api(isEdit ? `/api/borrowings/${br.borrowing_id}` : "/api/borrowings", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Borrowing updated." : "Book issued.", "success");
    }
  );
}

function openReservationModal(res = null, defaultBookId = null) {
  const isEdit = Boolean(res);
  const selectedBookId = res?.book_id ?? defaultBookId;
  openModal(
    isEdit ? `Edit Reservation #${res.reservation_id}` : "New Reservation",
    `
      <div class="form-field">
        <label>Book *</label>
        <select class="select" name="book_id" required>
          ${state.lookups.books.map((b) => `<option value="${b.book_id}" ${selectedBookId === b.book_id ? "selected" : ""}>${esc(b.title)} (Stock: ${b.quantity})</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label>Member *</label>
        <select class="select" name="member_id" required>
          ${state.lookups.members.map((m) => `<option value="${m.member_id}" ${res?.member_id === m.member_id ? "selected" : ""}>${esc(m.member_name)}</option>`).join("")}
        </select>
      </div>
      <div class="form-grid-2">
        <div class="form-field"><label>Reservation Date *</label><input class="input" name="reservation_date" type="date" required value="${esc(res?.reservation_date || todayISO())}" /></div>
        <div class="form-field">
          <label>Status *</label>
          <select class="select" name="status" required>
            ${["Pending", "Confirmed", "Completed", "Cancelled"].map((st) => `<option value="${st}" ${(res?.status || "Pending") === st ? "selected" : ""}>${st}</option>`).join("")}
          </select>
        </div>
      </div>
    `,
    async (fd) => {
      const payload = {
        book_id: Number(fd.get("book_id")),
        member_id: Number(fd.get("member_id")),
        reservation_date: fd.get("reservation_date"),
        status: fd.get("status"),
      };
      await api(isEdit ? `/api/reservations/${res.reservation_id}` : "/api/reservations", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast(isEdit ? "Reservation updated." : "Reservation added.", "success");
    }
  );
}

// ============================================================================
// Init
// ============================================================================
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

document.getElementById("btn-primary-action").addEventListener("click", async () => {
  if (["books", "borrowings", "reservations"].includes(state.view)) {
    await refreshLookups();
  }
  switch (state.view) {
    case "books":        openBookModal(); break;
    case "authors":      openAuthorModal(); break;
    case "categories":   openCategoryModal(); break;
    case "publishers":   openPublisherModal(); break;
    case "members":      openMemberModal(); break;
    case "librarians":   openLibrarianModal(); break;
    case "borrowings":   openBorrowingModal(); break;
    case "reservations": openReservationModal(); break;
  }
});

document.getElementById("btn-reset-db").addEventListener("click", async () => {
  if (!confirm("Reset database to initial sample data?")) return;
  try {
    await api("/api/database/reset", { method: "POST" });
    toast("Database reset.", "success");
    renderCurrentView();
  } catch (err) {
    toast(err.message, "error");
  }
});

document.getElementById("modal-close").onclick = closeModal;
document.getElementById("modal-cancel").onclick = closeModal;
document.getElementById("modal-backdrop").addEventListener("click", (e) => {
  if (e.target.id === "modal-backdrop") closeModal();
});

switchView("dashboard");

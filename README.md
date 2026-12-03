# RBN's Library Workspace — Complete Library Management System

A full-stack, owner-managed Library Management System built with **HTML5, CSS3, Vanilla JavaScript (ES6+), Node.js, Express.js, and MongoDB (Mongoose)**.

Designed with a calm, minimalist commercial SaaS aesthetic and engineered for real-world library operations — featuring a **Programming & Technology-first book catalogue**, owner-only authentication, atomic book copy tracking, multi-book lending, overdue detection, Chart.js analytics, and CSV/PDF reporting.

---

## 1. Project Overview

**RBN's Library Workspace** is managed exclusively by a single **Library Owner / Admin**.

- There is **no public registration**, **no public user login**, and **no member login**.
- Members are owner-managed records with auto-generated Member IDs.
- All application data is stored in **MongoDB** through a secured **Express.js REST API** — never in `localStorage`, and never accessed directly from frontend JavaScript.

---

## 2. Main Features

- **Owner-Only Authentication:** Secure login page with show/hide password, remember-me option, bcrypt password hashing, JWT in HTTP-only cookies, login rate limiting, and server-side route protection for all dashboard pages and APIs.
- **Executive Owner Dashboard:** Live MongoDB statistics (Total Books, Total Copies, Total Members, Books on Loan, Available Books, Overdue Books), Hero banner, Recent Borrowing Activity, Workspace Activity Log, Quick Actions, and Collection Overview bars.
- **Book Management (CRUD):** Add, edit, delete, search, filter by category/author/availability, sort by title/publication year/date added, table & card views, pagination, book cover image uploads (Multer), and dedicated Book Details profiles.
- **Programming & Technology Priority Categories:** 63 curated categories prioritizing **Programming Languages** (C, C++, Java, Python, JavaScript, TypeScript, PHP, C#, Go, Rust, Kotlin, Swift, Ruby), **Software Development** (DSA, OOP, System Design, Clean Code, SQL, NoSQL, APIs, etc.), **Advanced Technology** (AI, ML, Deep Learning, Cybersecurity, Cloud, DevOps, Blockchain, etc.), plus General categories — with safe deletion rules.
- **Author Management:** Full CRUD, optional author photos, biographies, countries, and per-author book listings.
- **Member Management:** Owner-managed member profiles, auto-generated unique Member IDs (`RBN-M...`), search, status filters (`active` / `inactive` / `suspended`), active/overdue counts, and dedicated Member Details pages.
- **Book Issue System:** Searchable member picker + multi-book selector, availability validation, borrowing limits, and atomic MongoDB stock updates preserving `totalCopies = availableCopies + issuedCopies`.
- **Book Return System:** Search by Member ID, name, or book title; live overdue day & fine calculation; atomic return preventing double returns.
- **Borrowing History:** Permanent audit archive with search, date range, member, book, status filters, sorting, pagination, and Excel-safe CSV export.
- **Reports & Analytics (Chart.js):** Monthly Borrowing vs. Returns, Books by Category, Most Popular Categories, Overdue/Loan Status breakdown, Most Borrowed Books, Member Activity, date/category filters, CSV export, and print-ready PDF export.
- **Settings & Notifications:** Library info, logo upload, borrowing rules, fine rate, currency symbol, owner profile & avatar upload, password change, and live unread notification dropdown.

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES6+), Google Fonts (`Playfair Display`, `Inter`, `DM Sans`), Lucide Icons, Chart.js |
| **Backend** | Node.js, Express.js, Multer, Helmet, Express Rate Limit, Express Validator, Cookie Parser, CORS |
| **Database** | MongoDB, Mongoose ODM |
| **Authentication** | bcryptjs password hashing, JWT stored in `HttpOnly` cookies |

---

## 4. Screenshots

> Run the application locally and open `http://localhost:5000` to view:
> - **Owner Sign In** (`/login.html`) — split-panel dark teal & cream minimalist login
> - **Overview Dashboard** (`/index.html`) — dark teal collapsible sidebar, sage-green hero banner, 6 live stat cards, recent activity & quick actions
> - **Books Catalogue** (`/books.html`) — table & cover-card views, Programming/Tech priority filters, cover upload modal
> - **Reports & Analytics** (`/reports.html`) — Chart.js interactive visualizations & CSV/PDF export

---

## 5. Project Folder Structure

```text
Library-Management/
├── frontend/
│   ├── login.html
│   ├── index.html
│   ├── books.html
│   ├── book-details.html
│   ├── categories.html
│   ├── authors.html
│   ├── members.html
│   ├── member-details.html
│   ├── issue-books.html
│   ├── return-books.html
│   ├── history.html
│   ├── reports.html
│   ├── settings.html
│   ├── css/
│   │   ├── style.css
│   │   ├── dashboard.css
│   │   ├── components.css
│   │   ├── forms.css
│   │   └── responsive.css
│   └── js/
│       ├── app.js
│       ├── auth.js
│       ├── dashboard.js
│       ├── books.js
│       ├── book-details.js
│       ├── categories.js
│       ├── authors.js
│       ├── members.js
│       ├── member-details.js
│       ├── issue.js
│       ├── returns.js
│       ├── history.js
│       ├── reports.js
│       └── settings.js
├── backend/
│   ├── config/
│   │   └── database.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── authorController.js
│   │   ├── bookController.js
│   │   ├── categoryController.js
│   │   ├── dashboardController.js
│   │   ├── memberController.js
│   │   ├── notificationController.js
│   │   ├── reportController.js
│   │   ├── settingsController.js
│   │   └── transactionController.js
│   ├── middleware/
│   │   ├── auth.js
│   │   ├── errorHandler.js
│   │   ├── sanitize.js
│   │   ├── upload.js
│   │   └── validate.js
│   ├── models/
│   │   ├── ActivityLog.js
│   │   ├── Admin.js
│   │   ├── Author.js
│   │   ├── Book.js
│   │   ├── BorrowTransaction.js
│   │   ├── Category.js
│   │   ├── LibrarySettings.js
│   │   ├── Member.js
│   │   └── Notification.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── authorRoutes.js
│   │   ├── bookRoutes.js
│   │   ├── categoryRoutes.js
│   │   ├── dashboardRoutes.js
│   │   ├── memberRoutes.js
│   │   ├── notificationRoutes.js
│   │   ├── reportRoutes.js
│   │   ├── settingsRoutes.js
│   │   └── transactionRoutes.js
│   ├── services/
│   │   ├── activityService.js
│   │   └── transactionService.js
│   ├── utils/
│   │   ├── defaultCategories.js
│   │   └── helpers.js
│   └── server.js
├── scripts/
│   ├── createAdmin.js
│   └── seedCategories.js
├── uploads/
│   ├── book-covers/
│   ├── avatars/
│   └── logos/
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## 6. Installation Instructions

```bash
git clone <your-repository-url>
cd Library-Management
npm install
```

---

## 7. Node.js Setup

- **Node.js v18+** (v20 or v22 LTS recommended) and **npm v9+**.
- Verify installation:

```bash
node -v
npm -v
```

---

## 8. MongoDB Configuration

You can use either **Local MongoDB** or **MongoDB Atlas (Cloud)**:

### Option A — Local MongoDB
1. Install MongoDB Community Server and ensure the `mongod` service is running.
2. Set in `.env`:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/rbns_library_workspace
   ```

### Option B — MongoDB Atlas
1. Create a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. Create a database user and allow your IP address in Network Access.
3. Copy the connection string into `.env`:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/rbns_library_workspace?retryWrites=true&w=majority
   ```
   *(Atlas clusters support MongoDB multi-document transactions automatically!)*

---

## 9. Environment Variables

Copy `.env.example` to `.env` and update the values:

```bash
cp .env.example .env
```

| Variable | Description | Example |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `development` |
| `PORT` | HTTP server port | `5000` |
| `HOST` | Bind address | `0.0.0.0` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/rbns_library_workspace` |
| `JWT_SECRET` | Strong secret (32+ chars) for signing auth cookies | Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | Standard session duration | `1d` |
| `JWT_REMEMBER_EXPIRES_IN` | "Remember Me" session duration | `30d` |
| `COOKIE_SECURE` | Set `true` behind HTTPS | `false` |
| `CORS_ORIGIN` | Allowed frontend origin | `http://localhost:5000` |
| `ADMIN_NAME` | Initial owner display name (seed script) | `Library Admin` |
| `ADMIN_USERNAME` | Initial owner username (seed script) | `admin` |
| `ADMIN_EMAIL` | Initial owner email (seed script) | `admin@rbnslibrary.local` |
| `ADMIN_PASSWORD` | Initial owner password (min 8 chars) | `ChangeMe123!` |

---

## 10. Owner Account Creation

Run the secure seed script once to create the single **Library Owner** account, initialize `LibrarySettings`, and seed the 63 Programming & Library categories:

```bash
npm run seed:admin
```

To re-seed only the standard categories later without touching owner credentials:

```bash
npm run seed:categories
```

---

## 11. How to Run the Project

```bash
# Development mode (auto-restarts on file changes)
npm run dev

# Production mode
npm start
```

Open your browser at **http://localhost:5000** — unauthenticated requests automatically redirect to **`/login.html`**.

### Deploying to Vercel

This repository includes `vercel.json` and `api/index.js` so Express and `frontend/` deploy directly on Vercel:

1. Create a free **MongoDB Atlas** cluster and allow network access (`0.0.0.0/0`) for Vercel serverless functions.
2. In your Vercel Project **Settings → Environment Variables**, set:
   - `MONGODB_URI` — your MongoDB Atlas connection string
   - `JWT_SECRET` — a random 32+ character string
   - `NODE_ENV=production`
   - `COOKIE_SECURE=true`
   - `ADMIN_EMAIL` — your owner login email (e.g., your Gmail address)
   - `ADMIN_PASSWORD` — your owner login password (minimum 8 characters)
   - `ADMIN_NAME` *(optional)* — display name (e.g., `Library Admin`)
   - `ADMIN_USERNAME` *(optional)* — username (defaults to the part before `@` of `ADMIN_EMAIL`)
3. Redeploy on Vercel and sign in directly with your `ADMIN_EMAIL` and `ADMIN_PASSWORD`. On the first login to a fresh database, the backend automatically hashes your password into MongoDB, creates `LibrarySettings`, and seeds all 63 Programming & Library categories (no local CLI seed step required).
   - If you ever need to reset the existing owner's credentials from Vercel Environment Variables later, temporarily set `ADMIN_SYNC_FROM_ENV=true`, redeploy, sign in once, and then remove or set it back to `false`.

> **Note on Uploaded Images on Vercel:** Vercel's serverless filesystem is read-only outside `/tmp`, so uploaded book covers/avatars/logos use `/tmp/uploads` (ephemeral across cold starts). For permanent local-disk image storage, deploy on a persistent Node host such as Render, Railway, or a VPS.

---

## 12. API Documentation

All endpoints under `/api/*` (except `/api/auth/login`, `/api/auth/logout`, and `/api/health`) require a valid owner authentication cookie.

### Authentication
- `POST /api/auth/login` — Authenticate owner & set HTTP-only JWT cookie
- `POST /api/auth/logout` — Clear auth cookie
- `GET /api/auth/me` — Fetch authenticated owner profile + library settings
- `PUT /api/auth/profile` — Update owner profile (`multipart/form-data` with optional `avatar`)
- `POST /api/auth/change-password` — Change owner password

### Dashboard
- `GET /api/dashboard/stats` — Live MongoDB counts, copy totals, and recent loans
- `GET /api/dashboard/recent-activity` — Recent workspace activity log

### Books
- `GET /api/books` — List books (`search`, `category`, `author`, `availability`, `sort`, `page`, `limit`)
- `GET /api/books/:id` — Detailed book profile + borrowing stats & history
- `POST /api/books` — Create book (`multipart/form-data` with optional `coverImage`)
- `PUT /api/books/:id` — Update book (`multipart/form-data`)
- `DELETE /api/books/:id` — Delete book (blocked if on loan or has history)

### Categories & Authors
- `GET /api/categories`, `GET /api/categories/:id`, `POST /api/categories`, `PUT /api/categories/:id`, `DELETE /api/categories/:id`, `POST /api/categories/seed`
- `GET /api/authors`, `GET /api/authors/:id`, `POST /api/authors`, `PUT /api/authors/:id`, `DELETE /api/authors/:id`

### Members
- `GET /api/members` — List members (`search`, `status`, `page`, `limit`)
- `GET /api/members/:id` — Member profile, active loans, overdue count & history
- `POST /api/members`, `PUT /api/members/:id`, `DELETE /api/members/:id`

### Transactions (Issue, Return, History)
- `POST /api/transactions/issue` — Atomically issue one or multiple books (`memberId`, `bookIds[]`, `issueDate`, `dueDate`, `notes`)
- `GET /api/transactions/issued` — List active & overdue loans (`search`, `status`)
- `POST /api/transactions/return` — Atomically return a book & compute overdue fine (`transactionId`)
- `GET /api/transactions/overdue` — List overdue loans
- `GET /api/transactions/history` — Paginated borrowing archive (`search`, `status`, `member`, `book`, `dateFrom`, `dateTo`, `sort`)
- `GET /api/transactions/history/export` — Download filtered borrowing history CSV

### Reports, Settings & Notifications
- `GET /api/reports/overview`, `GET /api/reports/categories`, `GET /api/reports/borrowing`, `GET /api/reports/popular-books`, `GET /api/reports/export/csv`
- `GET /api/settings`, `PUT /api/settings`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`

---

## 13. Security Information

- **Password Hashing:** `bcryptjs` with 12 salt rounds; password hashes are excluded from queries (`select: false`).
- **HTTP-Only Cookies:** Auth tokens are stored in `HttpOnly`, `SameSite=Lax` cookies (never exposed to `document.cookie` or `localStorage`).
- **Rate Limiting:** Strict 15-minute window login rate limiter (`10 attempts`) + global API limiter.
- **HTTP Security Headers:** Configured via `helmet` with Content Security Policy.
- **NoSQL Injection Defense:** Recursive request sanitizer strips `$` and `.` operator keys and prototype-pollution keys from `body`, `query`, and `params`.
- **Safe File Uploads:** `multer` v2 validates image MIME types (`jpeg`, `png`, `webp`, `gif`), enforces a 3 MB limit, generates randomized filenames, and prevents path traversal on cleanup.
- **CSV Formula Injection Defense:** All exported CSV cells escape leading `=`, `+`, `@`, and `-` characters.

---

## 14. Troubleshooting Guide

- **`MONGODB_URI is not defined`**: Copy `.env.example` to `.env` and configure `MONGODB_URI` and `JWT_SECRET`.
- **`MongoServerSelectionError` / connection refused**: Verify your local `mongod` service is running or that your IP address is whitelisted in MongoDB Atlas Network Access.
- **Cannot log in after setup**: Run `npm run seed:admin` to create or reset the owner account credentials.
- **Cover image upload rejected**: Ensure the file is JPEG, PNG, WebP, or GIF and under 3 MB.
- **Cannot delete a category / author / book / member**: The backend intentionally protects referential and audit integrity — reassign books before deleting a category/author, and mark members with borrowing history as `inactive` instead of deleting them.

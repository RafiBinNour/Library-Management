'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const { connectDatabase } = require('./config/database');
const { sanitizeInput } = require('./middleware/sanitize');
const { requireApiAuth, requirePageAuth, redirectIfAuthenticated } = require('./middleware/auth');
const { UPLOAD_ROOT } = require('./middleware/upload');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const bookRoutes = require('./routes/bookRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const authorRoutes = require('./routes/authorRoutes');
const memberRoutes = require('./routes/memberRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const reportRoutes = require('./routes/reportRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

const app = express();

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const UPLOADS_DIR = UPLOAD_ROOT;

// Trust reverse proxies (e.g. Nginx, cloud deployments)
app.set('trust proxy', 1);

// Security HTTP headers
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://unpkg.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: null,
      },
    },
  })
);

// CORS configuration
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin requests (no Origin header) or explicitly allowed origins
      if (!origin || !allowedOrigins.length || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS policy.'));
    },
    credentials: true,
  })
);

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Body parsers & cookies
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// NoSQL injection sanitization
app.use(sanitizeInput);

// General API rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

// Health check (pass ?warm=1 from /login.html to pre-warm MongoDB connection while user types)
app.get('/api/health', async (req, res) => {
  if (req.query.warm === '1' && process.env.MONGODB_URI && mongoose.connection.readyState !== 1) {
    await connectDatabase().catch(() => {});
  }
  res.json({
    success: true,
    status: 'ok',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

// Ensure MongoDB connection is active for serverless (Vercel) & cold-start API requests
async function ensureDatabase(_req, res, next) {
  if (process.env.NODE_ENV === 'test' && !process.env.MONGODB_URI) {
    return next();
  }
  try {
    await connectDatabase();
    return next();
  } catch (err) {
    return res.status(503).json({
      success: false,
      message:
        'Database connection failed. Ensure MONGODB_URI is set and MongoDB Atlas allows connections.',
      ...(process.env.NODE_ENV !== 'production' ? { details: err.message } : {}),
    });
  }
}

// REST API Routes
app.use('/api/auth', ensureDatabase, authRoutes);
app.use('/api/dashboard', ensureDatabase, dashboardRoutes);
app.use('/api/books', ensureDatabase, bookRoutes);
app.use('/api/categories', ensureDatabase, categoryRoutes);
app.use('/api/authors', ensureDatabase, authorRoutes);
app.use('/api/members', ensureDatabase, memberRoutes);
app.use('/api/transactions', ensureDatabase, transactionRoutes);
app.use('/api/reports', ensureDatabase, reportRoutes);
app.use('/api/settings', ensureDatabase, settingsRoutes);
app.use('/api/notifications', ensureDatabase, notificationRoutes);

// Public non-sensitive library logo so the login screen displays the custom logo too
app.use(
  '/uploads/logos',
  express.static(path.join(UPLOADS_DIR, 'logos'), {
    dotfiles: 'deny',
    index: false,
    maxAge: '1d',
  })
);

// Uploaded media assets (owner-protected: book covers & avatars)
app.use(
  '/uploads',
  requireApiAuth,
  express.static(UPLOADS_DIR, {
    dotfiles: 'deny',
    index: false,
    maxAge: '1d',
  })
);

// Public static frontend stylesheets, scripts, and favicons (edge + browser cached via ?v= cache-busting)
const STATIC_ASSET_OPTS = {
  maxAge: '365d',
  immutable: true,
  etag: true,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  },
};
app.use('/css', express.static(path.join(FRONTEND_DIR, 'css'), STATIC_ASSET_OPTS));
app.use('/js', express.static(path.join(FRONTEND_DIR, 'js'), STATIC_ASSET_OPTS));
app.get('/favicon.svg', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.sendFile(path.join(FRONTEND_DIR, 'favicon.svg'));
});
app.get('/favicon.ico', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.sendFile(path.join(FRONTEND_DIR, 'favicon.ico'));
});
app.get('/apple-touch-icon.png', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.sendFile(path.join(FRONTEND_DIR, 'apple-touch-icon.png'));
});

function sendHtmlPage(res, filename) {
  res.setHeader('Cache-Control', 'private, no-cache');
  res.sendFile(path.join(FRONTEND_DIR, filename));
}

// Owner Login page
app.get('/login', redirectIfAuthenticated, (_req, res) => {
  sendHtmlPage(res, 'login.html');
});
app.get('/login.html', redirectIfAuthenticated, (_req, res) => {
  sendHtmlPage(res, 'login.html');
});

// Protected Dashboard HTML Pages
const PROTECTED_PAGES = [
  'index.html',
  'books.html',
  'book-details.html',
  'categories.html',
  'authors.html',
  'members.html',
  'member-details.html',
  'issue-books.html',
  'return-books.html',
  'history.html',
  'reports.html',
  'settings.html',
];

app.get('/', requirePageAuth, (_req, res) => {
  sendHtmlPage(res, 'index.html');
});

for (const page of PROTECTED_PAGES) {
  app.get(`/${page}`, requirePageAuth, (_req, res) => {
    sendHtmlPage(res, page);
  });
}

// 404 for unknown API endpoints; redirect unknown browser routes cleanly
app.use('/api', notFoundHandler);
app.use((_req, res) => {
  res.redirect('/');
});

// Centralized Error Handler
app.use(errorHandler);

async function startServer() {
  await connectDatabase();

  const port = parseInt(process.env.PORT, 10) || 5000;
  const host = process.env.HOST || '0.0.0.0';

  app.listen(port, host, () => {
    console.log(`[Server] RBN's Library Workspace running at http://${host}:${port}`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[Server] Startup failed:', err.message);
    process.exit(1);
  });
}

module.exports = { app, startServer };

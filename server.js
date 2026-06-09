/**
 * Onboardly — Signup Backend Server
 *
 * Simple Express server that:
 * - Serves the static landing page
 * - Accepts POST /api/signup with { email }
 * - Validates and saves emails to subscribers.json
 * - Prevents duplicate signups
 *
 * Start: node server.js
 * Then open http://localhost:3000
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const { sendWelcomeEmail } = require('./welcomeEmail');

const app = express();
const PORT = process.env.PORT || 3000;
const SUBSCRIBERS_FILE = path.join(__dirname, 'subscribers.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// Parse JSON bodies
app.use(express.json());

// Serve static frontend files from public/ directory
app.use(express.static(PUBLIC_DIR));

// Health check endpoint for Render
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

// ===== Rate Limiting =====
// Simple in-memory rate limiter (avoids extra dependency for small scale)
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX = 10; // max requests per window

function rateLimiter(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW) {
    rateLimitMap.set(ip, { windowStart: now, count: 1 });
    return next();
  }

  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) {
    return res.status(429).json({
      success: false,
      message: 'Too many requests. Please try again later.',
    });
  }

  next();
}

// Clean up rate limit map periodically
const cleanupInterval = setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_WINDOW;
  for (const [ip, entry] of rateLimitMap) {
    if (entry.windowStart < cutoff) rateLimitMap.delete(ip);
  }
}, 60_000);

// Allow clean shutdown
process.on('SIGTERM', () => { clearInterval(cleanupInterval); process.exit(0); });
process.on('SIGINT', () => { clearInterval(cleanupInterval); process.exit(0); });

// ===== Simple write lock to prevent concurrent write races =====
let writeLock = false;
const writeQueue = [];

function acquireLock() {
  return new Promise((resolve) => {
    if (!writeLock) {
      writeLock = true;
      resolve();
    } else {
      writeQueue.push(resolve);
    }
  });
}

function releaseLock() {
  if (writeQueue.length > 0) {
    const next = writeQueue.shift();
    next();
  } else {
    writeLock = false;
  }
}

// Load existing subscribers from file (create if doesn't exist)
function loadSubscribers() {
  try {
    if (fs.existsSync(SUBSCRIBERS_FILE)) {
      const data = fs.readFileSync(SUBSCRIBERS_FILE, 'utf8');
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (err) {
    console.error('Error reading subscribers file:', err.message);
  }
  return [];
}

// Save subscribers to file
function saveSubscribers(subscribers) {
  try {
    fs.writeFileSync(SUBSCRIBERS_FILE, JSON.stringify(subscribers, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing subscribers file:', err.message);
    return false;
  }
}

// Email validation
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// POST /api/signup — handle email signups
app.post('/api/signup', rateLimiter, async (req, res) => {
  const { email } = req.body;

  // Validate email presence
  if (!email || typeof email !== 'string') {
    return res.status(400).json({
      success: false,
      message: 'Email is required.',
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Validate email format
  if (!isValidEmail(normalizedEmail)) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid email address.',
    });
  }

  // Acquire write lock to prevent concurrent write races
  await acquireLock();

  try {
    // Load current subscribers
    const subscribers = loadSubscribers();

    // Check for duplicates
    const existing = subscribers.find(
      (s) => s.email.toLowerCase() === normalizedEmail
    );
    if (existing) {
      return res.status(200).json({
        success: true,
        message: "You're already on the list! Check your inbox.",
        alreadySubscribed: true,
      });
    }

    // Add new subscriber
    const subscriber = {
      email: normalizedEmail,
      subscribedAt: new Date().toISOString(),
      source: 'onboardly-landing',
    };

    subscribers.push(subscriber);

    // Save to file
    if (!saveSubscribers(subscribers)) {
      return res.status(500).json({
        success: false,
        message: 'Something went wrong. Please try again.',
      });
    }

    console.log(`✓ New subscriber: ${normalizedEmail} (total: ${subscribers.length})`);

    // Send welcome email (non-blocking — don't delay the response)
    sendWelcomeEmail(normalizedEmail).catch((err) => {
      console.error('  Unhandled welcome email error:', err.message);
    });

    return res.status(201).json({
      success: true,
      message: "You're in! Check your inbox for next steps.",
    });
  } finally {
    releaseLock();
  }
});

// GET /api/subscribers — view all subscribers
// NOTE: Dev-only. In production, requires ADMIN_KEY query param.
app.get('/api/subscribers', (req, res) => {
  // Gate behind admin key in production
  if (process.env.NODE_ENV === 'production') {
    const adminKey = process.env.ADMIN_KEY;
    if (!adminKey || req.query.key !== adminKey) {
      return res.status(404).end();
    }
  }

  const subscribers = loadSubscribers();
  res.json({
    count: subscribers.length,
    subscribers,
  });
});

// Catch-all: serve index.html for SPA-style routing
app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log('');
  console.log('  🚀  Onboardly server running at http://localhost:' + PORT);
  console.log('  📧  Signups saved to: ' + SUBSCRIBERS_FILE);
  console.log('  📊  View subscribers: http://localhost:' + PORT + '/api/subscribers');
  console.log('  💚  Health check: http://localhost:' + PORT + '/health');
  console.log('');
  console.log('  ⚠️  Note: subscribers.json is stored on local disk.');
  console.log('      On Render free tier, this file resets on every deploy.');
  console.log('      For production persistence, use a database or Render Disk.');
  console.log('');
  console.log('  Press Ctrl+C to stop');
  console.log('');
});

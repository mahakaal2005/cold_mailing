const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('./store');

const TOKEN_FILE = path.join(DATA_DIR, 'auth.token');

let token = null;

function ensureToken() {
  if (token) return token;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  } catch {
    token = '';
  }
  if (!token) {
    token = crypto.randomBytes(24).toString('hex');
    fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
  }
  return token;
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function verifyToken(candidate) {
  if (!candidate || !token) return false;
  return safeEqual(candidate, token);
}

function requireAuth(req, res, next) {
  const provided =
    (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || req.query.token;
  if (verifyToken(provided)) return next();
  res.status(401).json({ error: 'Unauthorized', authRequired: true });
}

module.exports = { ensureToken, verifyToken, requireAuth, TOKEN_FILE };

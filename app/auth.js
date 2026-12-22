// Passwords, sessions and request protection.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const db = require('./db');

const scrypt = promisify(crypto.scrypt);

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_RENEWAL_MS = 60 * 60 * 1000;
const LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_IP = Number(process.env.RATE_LIMIT_MAX) || 200;
const MAX_FAILED_LOGINS = 10;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// ---------- users and passwords ----------

function passwordError(password, confirmPassword) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`;
  }
  if (password !== confirmPassword) return 'Passwords do not match.';
  return null;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return { salt, hash: await scrypt(password, salt, 32) };
}

async function createUser({ name, email, password, role = 'student' }) {
  const user = { id: crypto.randomUUID(), name, email, role, ...(await hashPassword(password)) };
  db.users.create(user);
  return user;
}

const unknownUser = { salt: crypto.randomBytes(16), hash: crypto.randomBytes(32) };

// Checks a password and counts wrong ones. Returns { user }, with null for a wrong email or
// password, or { locked: true } after too many wrong ones. An unknown email takes the same time
// as a wrong password, so timing does not reveal who is registered.
async function checkPassword(req, email, password) {
  const emailKey = `${req.ip} failed ${email}`;
  const addressKey = `${req.ip} failed`;
  if (countOf(emailKey) >= MAX_FAILED_LOGINS || countOf(addressKey) >= MAX_REQUESTS_PER_IP) {
    return { locked: true };
  }
  // Counted before the check, so many guesses sent at the same time cannot slip through.
  increase(emailKey);
  const found = db.users.byEmail(email);
  const { salt, hash } = found ?? unknownUser;
  const matches = crypto.timingSafeEqual(hash, await scrypt(password, salt, 32));
  const user = found && matches && password.length <= MAX_PASSWORD_LENGTH ? found : null;
  // A school shares one address, so only wrong passwords count against it.
  if (user) counters.delete(emailKey);
  else increase(addressKey);
  return { user };
}

// Stores a new password and signs the user out everywhere, except in the session of "keepReq".
async function setPassword(user, password, keepReq) {
  const { salt, hash } = await hashPassword(password);
  db.users.setPassword(user.id, salt, hash);
  db.sessions.removeOthers(user.id, keepReq ? hashToken(readToken(keepReq)) : '');
  // A student who forgot the password may have been locked out by wrong guesses.
  for (const key of counters.keys()) if (key.endsWith(` failed ${user.email}`)) counters.delete(key);
}

// A password that is easy to read aloud and type, such as "bamo-tuki-revo-47".
function temporaryPassword() {
  const syllable = () => 'bdfgklmnprst'[crypto.randomInt(12)] + 'aeiou'[crypto.randomInt(5)];
  const word = () => syllable() + syllable();
  return `${word()}-${word()}-${word()}-${crypto.randomInt(10, 100)}`;
}

// ---------- sessions ----------

// Only a hash of the token is stored, so a leaked database cannot be used to sign in.
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function readToken(req) {
  return /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
}

function sendCookie(res, token) {
  res.cookie('sid', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_TTL_MS,
  });
}

// During an exam only the newest sign-in works, so a friend cannot write along on another computer.
// After a crash the student simply signs in on the next one.
function startSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.create(hashToken(token), user.id, Date.now() + SESSION_TTL_MS);
  if (user.role === 'student' && db.attempts.isWriting(user.id)) {
    db.sessions.removeOthers(user.id, hashToken(token));
  }
  sendCookie(res, token);
}

// Signs the user out everywhere but here.
const endOtherSessions = (req, user) => db.sessions.removeOthers(user.id, hashToken(readToken(req)));

function endSession(req, res) {
  db.sessions.remove(hashToken(readToken(req)));
  res.clearCookie('sid');
}

// Returns the signed-in user, or null. A session ends 24 hours after its last use. The new end
// is saved at most once an hour, not on every request.
function currentUser(req, res) {
  const token = readToken(req);
  const user = token ? db.sessions.user(hashToken(token)) : null;
  const now = Date.now();
  if (user && user.expiresAt < now + SESSION_TTL_MS - SESSION_RENEWAL_MS) {
    db.sessions.extend(hashToken(token), now + SESSION_TTL_MS);
    sendCookie(res, token);
  }
  return user;
}

// ---------- rate limits ----------

const counters = new Map(); // key -> { count, resetAt }

function countOf(key) {
  const counter = counters.get(key);
  return counter && counter.resetAt > Date.now() ? counter.count : 0;
}

function increase(key) {
  const count = countOf(key) + 1;
  const resetAt = count === 1 ? Date.now() + LIMIT_WINDOW_MS : counters.get(key).resetAt;
  counters.set(key, { count, resetAt });
  return count;
}

const TOO_MANY = { error: 'Too many attempts. Please try again in 15 minutes.' };

function limitRequests(req, res, next) {
  if (increase(`${req.ip} ${req.path}`) > MAX_REQUESTS_PER_IP) return res.status(429).json(TOO_MANY);
  next();
}

setInterval(() => {
  db.sessions.removeExpired();
  for (const [key, { resetAt }] of counters) {
    if (resetAt <= Date.now()) counters.delete(key);
  }
}, LIMIT_WINDOW_MS).unref();

// ---------- cross-site requests ----------

// Blocks changes sent by another website (CSRF). Browsers always add these headers
// themselves, and a web page cannot fake them.
function blockCrossSite(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const site = req.get('Sec-Fetch-Site');
  const origin = req.get('Origin');
  const host = req.get('Host');
  const allowed = site
    ? site === 'same-origin' || site === 'none'
    : !origin || origin === `http://${host}` || origin === `https://${host}`;
  if (!allowed) return res.status(403).json({ error: 'Cross-site request blocked.' });
  next();
}

module.exports = {
  TOO_MANY,
  passwordError,
  createUser,
  checkPassword,
  setPassword,
  temporaryPassword,
  startSession,
  endOtherSessions,
  endSession,
  currentUser,
  limitRequests,
  blockCrossSite,
};

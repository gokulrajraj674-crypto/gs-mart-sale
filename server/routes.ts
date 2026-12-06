import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  ALL_PERMISSIONS,
  addDaysToISTDate,
  db,
  getISTDateString,
  getISTTimestamp,
  hashPassword,
  hashSessionToken,
  logActivity,
  runInTransaction,
  seedDemoData,
  verifyPassword,
} from './db.ts';
import type { PermissionKey } from './db.ts';

interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  mobile_number: string;
  email: string;
  mobile_verified: boolean;
  email_verified: boolean;
  role: 'admin' | 'staff';
  permissions: string[];
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

function parsePermissions(raw: string, role: 'admin' | 'staff'): string[] {
  if (role === 'admin') return [...ALL_PERMISSIONS];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function createSessionForUser(userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expiresAt, getISTTimestamp());
  return rawToken;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.expires_at, u.id, u.username, u.full_name, u.mobile_number, u.email,
              u.mobile_verified, u.email_verified, u.role, u.permissions_json, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        expires_at: string;
        id: number;
        username: string;
        full_name: string;
        mobile_number: string;
        email: string;
        mobile_verified: number;
        email_verified: number;
        role: 'admin' | 'staff';
        permissions_json: string;
        is_active: number;
      }
    | undefined;

  if (!row || !row.is_active || new Date(row.expires_at).getTime() < Date.now()) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.user = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    mobile_number: row.mobile_number || '',
    email: row.email || '',
    mobile_verified: Boolean(row.mobile_verified),
    email_verified: Boolean(row.email_verified),
    role: row.role,
    permissions: parsePermissions(row.permissions_json, row.role),
  };
  req.sessionTokenHash = tokenHash;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required' });
    return;
  }
  next();
}

function requirePermission(perm: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role === 'admin' || req.user.permissions.includes(perm)) {
      next();
      return;
    }
    res.status(403).json({ error: `Permission denied: ${perm}` });
  };
}

function toNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function safeString(value: unknown, maxLen = 250): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..') && trimmed.length <= 300) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 600000) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed.slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeMobileNumber(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  let candidate = cleaned;
  if (candidate.startsWith('+91') && candidate.length === 13) {
    candidate = candidate.slice(3);
  } else if (/^91[6-9]\d{9}$/.test(candidate)) {
    candidate = candidate.slice(2);
  } else if (/^0[6-9]\d{9}$/.test(candidate)) {
    candidate = candidate.slice(1);
  }
  if (/^[6-9]\d{9}$/.test(candidate)) {
    return candidate;
  }
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().toLowerCase();
  if (!cleaned || cleaned.length > 150) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) return '';
  return cleaned;
}

type OtpPurpose = 'account_update' | 'password_change';

async function dispatchOtpMessages(params: {
  mobile: string;
  email: string;
  otp: string;
  username: string;
  purpose: OtpPurpose;
}): Promise<{
  deliveryMode: 'live' | 'preview';
  channels: { sms: boolean; email: boolean };
  previewOtp?: string;
}> {
  const { mobile, email, otp, username, purpose } = params;
  const actionLabel = purpose === 'password_change' ? 'password change' : 'account update';
  const smsBody = `GS Mart Stock MS: Your OTP for ${actionLabel} (@${username}) is ${otp}. Valid for 5 minutes.`;

  let emailSent = false;
  let smsSent = false;

  const resendKey = (process.env.RESEND_API_KEY ?? '').trim();
  if (resendKey && email) {
    try {
      const fromEmail = (process.env.OTP_FROM_EMAIL ?? '').trim() || 'GS Mart <onboarding@resend.dev>';
      const emailResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [email],
          subject: `GS Mart OTP Verification (${otp})`,
          text: `${smsBody}\n\nMobile: ${mobile}\nStore: GS Mart, Coimbatore`,
        }),
      });
      emailSent = emailResp.ok;
    } catch {
      emailSent = false;
    }
  }

  const fast2smsKey = (process.env.FAST2SMS_API_KEY ?? '').trim();
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID ?? '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN ?? '').trim();
  const twilioFrom = (process.env.TWILIO_FROM ?? '').trim();

  if (fast2smsKey && /^[6-9]\d{9}$/.test(mobile)) {
    try {
      const smsResp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2smsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message: smsBody,
          language: 'english',
          flash: 0,
          numbers: mobile,
        }),
      });
      smsSent = smsResp.ok;
    } catch {
      smsSent = false;
    }
  } else if (twilioSid && twilioToken && twilioFrom && mobile) {
    try {
      const toE164 = mobile.startsWith('+') ? mobile : `+91${mobile}`;
      const form = new URLSearchParams({
        To: toE164,
        From: twilioFrom,
        Body: smsBody,
      });
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const twResp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      smsSent = twResp.ok;
    } catch {
      smsSent = false;
    }
  }

  if (smsSent || emailSent) {
    return {
      deliveryMode: 'live',
      channels: { sms: smsSent, email: emailSent },
    };
  }

  return {
    deliveryMode: 'preview',
    channels: { sms: false, email: false },
    previewOtp: otp,
  };
}

function verifyAndConsumeOtp(params: {
  userId: number;
  otpId: number;
  otpCode: string;
  purpose: OtpPurpose;
  mobileNumber: string;
  email: string;
}): { ok: true } | { ok: false; status: number; error: string } {
  const { userId, otpId, otpCode, purpose, mobileNumber, email } = params;
  const trimmedCode = otpCode.trim();
  if (!otpId || !/^\d{6}$/.test(trimmedCode)) {
    return { ok: false, status: 400, error: 'Please enter the valid 6-digit OTP code.' };
  }

  const row = db
    .prepare(
      `SELECT id, mobile_number, email, otp_hash, expires_at, attempts, used
       FROM otp_verifications
       WHERE id = ? AND user_id = ? AND purpose = ?`
    )
    .get(otpId, userId, purpose) as
    | {
        id: number;
        mobile_number: string;
        email: string;
        otp_hash: string;
        expires_at: string;
        attempts: number;
        used: number;
      }
    | undefined;

  if (!row) {
    return { ok: false, status: 400, error: 'OTP request not found. Please send a new OTP.' };
  }
  if (row.used) {
    return { ok: false, status: 400, error: 'This OTP has already been used. Please request a new OTP.' };
  }
  if (row.attempts >= 5) {
    return { ok: false, status: 429, error: 'Too many invalid OTP attempts. Please request a new OTP.' };
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return { ok: false, status: 400, error: 'OTP has expired. Please request a new OTP.' };
  }
  if (row.mobile_number !== mobileNumber || row.email !== email) {
    return {
      ok: false,
      status: 400,
      error: 'Mobile number or mail ID changed after OTP was sent. Please request a new OTP.',
    };
  }

  const expectedHash = hashSessionToken(`${userId}:${purpose}:${mobileNumber}:${email}:${trimmedCode}`);
  const actualBuf = Buffer.from(row.otp_hash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  const matched =
    actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!matched) {
    db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    const remaining = Math.max(0, 5 - (row.attempts + 1));
    return {
      ok: false,
      status: 400,
      error: `Invalid OTP code. ${remaining} attempt(s) remaining.`,
    };
  }

  const consumed = db.prepare('UPDATE otp_verifications SET used = 1 WHERE id = ? AND used = 0').run(row.id);
  if (consumed.changes !== 1) {
    return { ok: false, status: 400, error: 'This OTP has already been used. Please request a new OTP.' };
  }

  return { ok: true };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Kolkata', date: getISTDateString() });
  });

  router.get('/auth/status', (_req, res) => {
    const adminRow = db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
      .get() as { cnt: number };
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    res.json({
      initialized: adminRow.cnt > 0,
      envPasscodeConfigured: envPasscode.length > 0,
    });
  });

  router.post('/auth/setup-admin', (req, res) => {
    const existingAdmin = db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
      .get() as { cnt: number };
    if (existingAdmin.cnt > 0) {
      res.status(403).json({ error: 'Administrator account is already configured.' });
      return;
    }

    const username = safeString(req.body?.username || 'admin', 50).toLowerCase();
    const fullName = safeString(req.body?.full_name || 'GS Mart Admin', 100);
    const rawMobile = safeString(req.body?.mobile_number || '', 30);
    const rawEmail = safeString(req.body?.email || '', 150);
    const mobileNumber = rawMobile ? normalizeMobileNumber(rawMobile) : '';
    const email = rawEmail ? normalizeEmail(rawEmail) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const loadDemo = req.body?.loadDemo !== false;

    if (!username || username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (rawMobile && !mobileNumber) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }
    if (rawEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const result = runInTransaction(() => {
      const checkAgain = db
        .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'")
        .get() as { cnt: number };
      if (checkAgain.cnt > 0) {
        throw new Error('ALREADY_INITIALIZED');
      }
      const passwordHash = hashPassword(password);
      const nowTs = getISTTimestamp();
      const insertRes = db
        .prepare(
          `INSERT INTO users (username, full_name, mobile_number, email, mobile_verified, email_verified, role, permissions_json, password_hash, is_active, created_at, last_login_at)
           VALUES (?, ?, ?, ?, 0, 0, 'admin', ?, ?, 1, ?, ?)`
        )
        .run(username, fullName, mobileNumber, email, JSON.stringify(ALL_PERMISSIONS), passwordHash, nowTs, nowTs);
      const userId = Number(insertRes.lastInsertRowid);

      if (loadDemo) {
        seedDemoData(userId);
      }

      logActivity(
        userId,
        username,
        'ADMIN_INITIALIZED',
        'user',
        userId,
        `Administrator account claimed${loadDemo ? ' with Coimbatore grocery demo catalog' : ''}`
      );
      const token = createSessionForUser(userId);
      return {
        token,
        user: {
          id: userId,
          username,
          full_name: fullName,
          mobile_number: mobileNumber,
          email,
          mobile_verified: false,
          email_verified: false,
          role: 'admin' as const,
          permissions: [...ALL_PERMISSIONS],
        },
      };
    });

    res.status(201).json(result);
  });

  router.post('/auth/login', (req, res) => {
    const username = safeString(req.body?.username, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();

    const userRow = db
      .prepare(
        `SELECT id, username, full_name, mobile_number, email, mobile_verified, email_verified,
                role, permissions_json, password_hash, is_active
         FROM users WHERE username = ?`
      )
      .get(username) as
      | {
          id: number;
          username: string;
          full_name: string;
          mobile_number: string;
          email: string;
          mobile_verified: number;
          email_verified: number;
          role: 'admin' | 'staff';
          permissions_json: string;
          password_hash: string;
          is_active: number;
        }
      | undefined;

    // Support ADMIN_PASSCODE override for admin account if configured in Secrets
    if (envPasscode && username === 'admin') {
      const a = Buffer.from(password);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        let targetUser = userRow;
        if (!targetUser) {
          const nowTs = getISTTimestamp();
          const resInsert = db
            .prepare(
              `INSERT INTO users (username, full_name, mobile_number, email, mobile_verified, email_verified, role, permissions_json, password_hash, is_active, created_at, last_login_at)
               VALUES ('admin', 'GS Mart Administrator', '', '', 0, 0, 'admin', ?, ?, 1, ?, ?)`
            )
            .run(JSON.stringify(ALL_PERMISSIONS), hashPassword(envPasscode), nowTs, nowTs);
          const uid = Number(resInsert.lastInsertRowid);
          seedDemoData(uid);
          targetUser = {
            id: uid,
            username: 'admin',
            full_name: 'GS Mart Administrator',
            mobile_number: '',
            email: '',
            mobile_verified: 0,
            email_verified: 0,
            role: 'admin',
            permissions_json: JSON.stringify(ALL_PERMISSIONS),
            password_hash: '',
            is_active: 1,
          };
        } else {
          db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(getISTTimestamp(), targetUser.id);
        }
        const token = createSessionForUser(targetUser.id);
        logActivity(targetUser.id, targetUser.username, 'LOGIN', 'session', targetUser.id, 'Admin signed in via passcode');
        res.json({
          token,
          user: {
            id: targetUser.id,
            username: targetUser.username,
            full_name: targetUser.full_name,
            mobile_number: targetUser.mobile_number || '',
            email: targetUser.email || '',
            mobile_verified: Boolean(targetUser.mobile_verified),
            email_verified: Boolean(targetUser.email_verified),
            role: targetUser.role,
            permissions: [...ALL_PERMISSIONS],
          },
        });
        return;
      }
    }

    if (!userRow || !userRow.is_active) {
      res.status(401).json({ error: 'Invalid username or password, or account inactive.' });
      return;
    }

    if (!verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(getISTTimestamp(), userRow.id);
    const token = createSessionForUser(userRow.id);
    logActivity(userRow.id, userRow.username, 'LOGIN', 'session', userRow.id, `${userRow.role} signed in`);

    res.json({
      token,
      user: {
        id: userRow.id,
        username: userRow.username,
        full_name: userRow.full_name,
        mobile_number: userRow.mobile_number || '',
        email: userRow.email || '',
        mobile_verified: Boolean(userRow.mobile_verified),
        email_verified: Boolean(userRow.email_verified),
        role: userRow.role,
        permissions: parsePermissions(userRow.permissions_json, userRow.role),
      },
    });
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    }
    if (req.user) {
      logActivity(req.user.id, req.user.username, 'LOGOUT', 'session', req.user.id, 'User signed out');
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  // Self-service account, mobile/email verification, password change & OTP endpoints
  router.post('/account/send-otp', requireAuth, async (req: AuthedRequest, res) => {
    const purpose: OtpPurpose | null =
      req.body?.purpose === 'password_change'
        ? 'password_change'
        : req.body?.purpose === 'account_update'
          ? 'account_update'
          : null;
    if (!purpose) {
      res.status(400).json({ error: 'Invalid OTP purpose.' });
      return;
    }

    const mobileNumber = normalizeMobileNumber(req.body?.mobile_number);
    const email = normalizeEmail(req.body?.email);

    if (!mobileNumber) {
      res.status(400).json({ error: 'Valid 10-digit mobile number is required to send OTP.' });
      return;
    }
    if (!email) {
      res.status(400).json({ error: 'Valid mail ID is required to send OTP.' });
      return;
    }

    const userId = req.user!.id;
    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashSessionToken(`${userId}:${purpose}:${mobileNumber}:${email}:${otp}`);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const nowTs = getISTTimestamp();

    const otpId = runInTransaction(() => {
      db.prepare('UPDATE otp_verifications SET used = 1 WHERE user_id = ? AND purpose = ? AND used = 0').run(
        userId,
        purpose
      );
      const ins = db
        .prepare(
          `INSERT INTO otp_verifications (user_id, purpose, mobile_number, email, otp_hash, expires_at, attempts, used, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)`
        )
        .run(userId, purpose, mobileNumber, email, otpHash, expiresAt, nowTs);
      return Number(ins.lastInsertRowid);
    });

    const delivery = await dispatchOtpMessages({
      mobile: mobileNumber,
      email,
      otp,
      username: req.user!.username,
      purpose,
    });

    logActivity(
      userId,
      req.user!.username,
      'OTP_SENT',
      'user',
      userId,
      `OTP sent to ${mobileNumber} & ${email} for ${purpose} (${delivery.deliveryMode})`
    );

    res.json({
      otp_id: otpId,
      expires_in_seconds: 300,
      mobile_number: mobileNumber,
      email,
      deliveryMode: delivery.deliveryMode,
      channels: delivery.channels,
      ...(delivery.previewOtp ? { previewOtp: delivery.previewOtp } : {}),
    });
  });

  router.put('/account/profile', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const fullName = safeString(req.body?.full_name, 100);
    const username = safeString(req.body?.username, 50).toLowerCase();
    const mobileNumber = normalizeMobileNumber(req.body?.mobile_number);
    const email = normalizeEmail(req.body?.email);
    const otpId = toNumber(req.body?.otp_id, 0);
    const otpCode = safeString(req.body?.otp_code, 10);

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!/^[a-z0-9_.-]{3,50}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3-50 characters (letters, numbers, _, ., -).' });
      return;
    }
    if (!mobileNumber) {
      res.status(400).json({ error: 'Valid 10-digit mobile number is required.' });
      return;
    }
    if (!email) {
      res.status(400).json({ error: 'Valid mail ID is required.' });
      return;
    }

    const existingUsername = db
      .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .get(username, userId) as { id: number } | undefined;
    if (existingUsername) {
      res.status(409).json({ error: 'Username is already taken by another account.' });
      return;
    }

    const verification = verifyAndConsumeOtp({
      userId,
      otpId,
      otpCode,
      purpose: 'account_update',
      mobileNumber,
      email,
    });
    if (!verification.ok) {
      res.status(verification.status).json({ error: verification.error });
      return;
    }

    db.prepare(
      `UPDATE users
       SET full_name = ?, username = ?, mobile_number = ?, email = ?, mobile_verified = 1, email_verified = 1
       WHERE id = ?`
    ).run(fullName, username, mobileNumber, email, userId);

    const updatedUser: AuthUser = {
      id: userId,
      username,
      full_name: fullName,
      mobile_number: mobileNumber,
      email,
      mobile_verified: true,
      email_verified: true,
      role: req.user!.role,
      permissions: req.user!.permissions,
    };

    logActivity(
      userId,
      username,
      'ACCOUNT_UPDATED',
      'user',
      userId,
      `Account & verified contact updated (${mobileNumber}, ${email})`
    );

    res.json({ user: updatedUser });
  });

  router.put('/account/password', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';
    const mobileNumber = normalizeMobileNumber(req.body?.mobile_number);
    const email = normalizeEmail(req.body?.email);
    const otpId = toNumber(req.body?.otp_id, 0);
    const otpCode = safeString(req.body?.otp_code, 10);

    if (!currentPassword) {
      res.status(400).json({ error: 'Current password is required.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    if (!mobileNumber) {
      res.status(400).json({ error: 'Valid 10-digit mobile number is required.' });
      return;
    }
    if (!email) {
      res.status(400).json({ error: 'Valid mail ID is required.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, username, full_name, role, permissions_json, password_hash FROM users WHERE id = ?')
      .get(userId) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: 'admin' | 'staff';
          permissions_json: string;
          password_hash: string;
        }
      | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    const envMatches =
      Boolean(envPasscode) &&
      userRow.username === 'admin' &&
      Buffer.from(currentPassword).length === Buffer.from(envPasscode).length &&
      crypto.timingSafeEqual(Buffer.from(currentPassword), Buffer.from(envPasscode));

    if (!envMatches && !verifyPassword(currentPassword, userRow.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const verification = verifyAndConsumeOtp({
      userId,
      otpId,
      otpCode,
      purpose: 'password_change',
      mobileNumber,
      email,
    });
    if (!verification.ok) {
      res.status(verification.status).json({ error: verification.error });
      return;
    }

    db.prepare(
      `UPDATE users
       SET password_hash = ?, mobile_number = ?, email = ?, mobile_verified = 1, email_verified = 1
       WHERE id = ?`
    ).run(hashPassword(newPassword), mobileNumber, email, userId);

    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
        userId,
        req.sessionTokenHash
      );
    }

    const updatedUser: AuthUser = {
      id: userRow.id,
      username: userRow.username,
      full_name: userRow.full_name,
      mobile_number: mobileNumber,
      email,
      mobile_verified: true,
      email_verified: true,
      role: userRow.role,
      permissions: parsePermissions(userRow.permissions_json, userRow.role),
    };

    logActivity(
      userId,
      userRow.username,
      'PASSWORD_CHANGED',
      'user',
      userId,
      `Password changed via OTP verification (${mobileNumber}, ${email})`
    );

    res.json({ ok: true, user: updatedUser });
  });

  // Dashboard summary
  router.get('/dashboard', requireAuth, (_req, res) => {
    const today = getISTDateString();
    const monthStart = `${today.slice(0, 7)}-01`;
    const expiryCutoff = addDaysToISTDate(today, 30);
    const sevenDaysAgo = addDaysToISTDate(today, -6);

    const productStats = db
      .prepare(
        `SELECT
          COUNT(*) as total_products,
          COALESCE(SUM(quantity), 0) as total_stock_units,
          COALESCE(SUM(quantity * purchase_price), 0) as inventory_cost_value,
          COALESCE(SUM(quantity * selling_price), 0) as inventory_retail_value,
          COALESCE(SUM(CASE WHEN quantity <= min_stock_level THEN 1 ELSE 0 END), 0) as low_stock_count,
          COALESCE(SUM(CASE WHEN expiry_date != '' AND expiry_date <= ? THEN 1 ELSE 0 END), 0) as expiring_count
         FROM products`
      )
      .get(expiryCutoff) as Record<string, number>;

    const todaySales = db
      .prepare(
        `SELECT COUNT(*) as invoice_count, COALESCE(SUM(total_amount), 0) as revenue
         FROM sales WHERE sale_date = ?`
      )
      .get(today) as { invoice_count: number; revenue: number };

    const monthSales = db
      .prepare(
        `SELECT COUNT(*) as invoice_count, COALESCE(SUM(total_amount), 0) as revenue
         FROM sales WHERE sale_date >= ? AND sale_date <= ?`
      )
      .get(monthStart, today) as { invoice_count: number; revenue: number };

    const monthPurchases = db
      .prepare(
        `SELECT COUNT(*) as purchase_count, COALESCE(SUM(total_amount), 0) as total_spend
         FROM purchases WHERE purchase_date >= ? AND purchase_date <= ?`
      )
      .get(monthStart, today) as { purchase_count: number; total_spend: number };

    const salesByDay = db
      .prepare(
        `SELECT sale_date as date, COALESCE(SUM(total_amount), 0) as amount
         FROM sales WHERE sale_date >= ? AND sale_date <= ?
         GROUP BY sale_date`
      )
      .all(sevenDaysAgo, today) as { date: string; amount: number }[];

    const purchasesByDay = db
      .prepare(
        `SELECT purchase_date as date, COALESCE(SUM(total_amount), 0) as amount
         FROM purchases WHERE purchase_date >= ? AND purchase_date <= ?
         GROUP BY purchase_date`
      )
      .all(sevenDaysAgo, today) as { date: string; amount: number }[];

    const salesMap = new Map(salesByDay.map((r) => [r.date, r.amount]));
    const purchasesMap = new Map(purchasesByDay.map((r) => [r.date, r.amount]));

    const dailySeries: { date: string; sales: number; purchases: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDaysToISTDate(today, -i);
      dailySeries.push({
        date: d,
        sales: Number((salesMap.get(d) ?? 0).toFixed(2)),
        purchases: Number((purchasesMap.get(d) ?? 0).toFixed(2)),
      });
    }

    const lowStockItems = db
      .prepare(
        `SELECT p.*, s.name as supplier_name
         FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE p.quantity <= p.min_stock_level
         ORDER BY (p.quantity - p.min_stock_level) ASC
         LIMIT 12`
      )
      .all();

    const expiringItems = db
      .prepare(
        `SELECT p.*, s.name as supplier_name
         FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE p.expiry_date != '' AND p.expiry_date <= ?
         ORDER BY p.expiry_date ASC
         LIMIT 12`
      )
      .all(expiryCutoff);

    const recentSales = db
      .prepare(
        `SELECT s.*, u.full_name as cashier_name
         FROM sales s
         LEFT JOIN users u ON u.id = s.created_by
         ORDER BY s.id DESC
         LIMIT 8`
      )
      .all();

    res.json({
      today,
      kpis: {
        totalProducts: productStats.total_products ?? 0,
        totalStockUnits: Number((productStats.total_stock_units ?? 0).toFixed(2)),
        lowStockCount: productStats.low_stock_count ?? 0,
        expiringCount: productStats.expiring_count ?? 0,
        todaySales: Number((todaySales.revenue ?? 0).toFixed(2)),
        todayInvoices: todaySales.invoice_count ?? 0,
        monthlySales: Number((monthSales.revenue ?? 0).toFixed(2)),
        monthlyInvoices: monthSales.invoice_count ?? 0,
        monthlyPurchases: Number((monthPurchases.total_spend ?? 0).toFixed(2)),
        inventoryCostValue: Number((productStats.inventory_cost_value ?? 0).toFixed(2)),
        inventoryRetailValue: Number((productStats.inventory_retail_value ?? 0).toFixed(2)),
      },
      dailySeries,
      lowStockItems,
      expiringItems,
      recentSales,
    });
  });

  // Products CRUD
  router.get('/products', requireAuth, (req, res) => {
    const search = safeString(req.query.search, 100);
    const category = safeString(req.query.category, 60);

    let sql = `
      SELECT p.*, s.name as supplier_name, s.name_ta as supplier_name_ta
      FROM products p
      LEFT JOIN suppliers s ON s.id = p.supplier_id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];

    if (search) {
      const cleanedId = search.replace(/^#|^id:/i, '').trim();
      const numericId = /^\d+$/.test(cleanedId) ? Number(cleanedId) : null;
      if (numericId !== null) {
        sql += ' AND (p.id = ? OR p.name LIKE ? OR p.name_ta LIKE ? OR p.barcode LIKE ? OR p.sku LIKE ?)';
        const like = `%${search}%`;
        params.push(numericId, like, like, like, like);
      } else {
        sql += ' AND (p.name LIKE ? OR p.name_ta LIKE ? OR p.barcode LIKE ? OR p.sku LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like, like);
      }
    }
    if (category && category !== 'ALL') {
      sql += ' AND p.category = ?';
      params.push(category);
    }

    sql += ' ORDER BY p.id DESC';
    const products = db.prepare(sql).all(...params);
    res.json({ products });
  });

  router.get('/products/:id', requireAuth, (req, res) => {
    const id = toNumber(req.params.id, 0);
    const product = db
      .prepare(
        `SELECT p.*, s.name as supplier_name, s.name_ta as supplier_name_ta
         FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE p.id = ?`
      )
      .get(id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product });
  });

  router.post('/products', requireAuth, requirePermission('manage_products'), (req: AuthedRequest, res) => {
    const name = safeString(req.body?.name, 140);
    const nameTa = safeString(req.body?.name_ta, 140);
    const barcode = safeString(req.body?.barcode, 50);
    const sku = safeString(req.body?.sku, 50).toUpperCase();
    const category = safeString(req.body?.category || 'Grains & Pulses', 60);
    const purchasePrice = toNumber(req.body?.purchase_price, -1);
    const sellingPrice = toNumber(req.body?.selling_price, -1);
    const gstRate = toNumber(req.body?.gst_rate, 0);
    const quantity = toNumber(req.body?.quantity, 0);
    const unit = safeString(req.body?.unit || 'pcs', 20);
    const supplierId = req.body?.supplier_id ? toNumber(req.body.supplier_id, 0) : null;
    const expiryDate = safeString(req.body?.expiry_date, 20);
    const minStockLevel = toNumber(req.body?.min_stock_level, 5);
    const imageUrl = sanitizeImageUrl(req.body?.image_url);

    if (!name || !barcode || !sku) {
      res.status(400).json({ error: 'Product name, barcode, and SKU are required.' });
      return;
    }
    if (purchasePrice < 0 || sellingPrice < 0 || quantity < 0 || minStockLevel < 0) {
      res.status(400).json({ error: 'Prices and stock quantities must be zero or positive.' });
      return;
    }

    try {
      const nowTs = getISTTimestamp();
      const created = runInTransaction(() => {
        const insertRes = db
          .prepare(
            `INSERT INTO products
              (name, name_ta, barcode, sku, category, purchase_price, selling_price, gst_rate, quantity, unit, supplier_id, expiry_date, min_stock_level, image_url, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            name,
            nameTa || name,
            barcode,
            sku,
            category,
            purchasePrice,
            sellingPrice,
            gstRate,
            quantity,
            unit,
            supplierId || null,
            expiryDate,
            minStockLevel,
            imageUrl,
            nowTs,
            nowTs
          );
        const productId = Number(insertRes.lastInsertRowid);
        if (quantity > 0) {
          db.prepare(
            `INSERT INTO stock_movements (product_id, movement_type, quantity_change, previous_qty, new_qty, reference_type, reference_id, reason, created_by, created_at)
             VALUES (?, 'STOCK_IN', ?, 0, ?, 'PRODUCT_CREATE', ?, 'Opening stock on product creation', ?, ?)`
          ).run(productId, quantity, quantity, String(productId), req.user!.id, nowTs);
        }
        logActivity(req.user!.id, req.user!.username, 'PRODUCT_CREATED', 'product', productId, `Added ${name} (${sku})`);
        return db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      });
      res.status(201).json({ product: created });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'A product with this barcode or SKU already exists.' });
        return;
      }
      res.status(500).json({ error: 'Failed to create product.' });
    }
  });

  router.put('/products/:id', requireAuth, requirePermission('manage_products'), (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
      | { id: number; quantity: number; name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const name = safeString(req.body?.name, 140);
    const nameTa = safeString(req.body?.name_ta, 140);
    const barcode = safeString(req.body?.barcode, 50);
    const sku = safeString(req.body?.sku, 50).toUpperCase();
    const category = safeString(req.body?.category || 'Grains & Pulses', 60);
    const purchasePrice = toNumber(req.body?.purchase_price, -1);
    const sellingPrice = toNumber(req.body?.selling_price, -1);
    const gstRate = toNumber(req.body?.gst_rate, 0);
    const quantity = toNumber(req.body?.quantity, existing.quantity);
    const unit = safeString(req.body?.unit || 'pcs', 20);
    const supplierId = req.body?.supplier_id ? toNumber(req.body.supplier_id, 0) : null;
    const expiryDate = safeString(req.body?.expiry_date, 20);
    const minStockLevel = toNumber(req.body?.min_stock_level, 5);
    const imageUrl = sanitizeImageUrl(req.body?.image_url);

    if (!name || !barcode || !sku || purchasePrice < 0 || sellingPrice < 0 || quantity < 0) {
      res.status(400).json({ error: 'Invalid product fields provided.' });
      return;
    }

    try {
      const nowTs = getISTTimestamp();
      const updated = runInTransaction(() => {
        db.prepare(
          `UPDATE products
           SET name = ?, name_ta = ?, barcode = ?, sku = ?, category = ?, purchase_price = ?, selling_price = ?, gst_rate = ?, quantity = ?, unit = ?, supplier_id = ?, expiry_date = ?, min_stock_level = ?, image_url = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          name,
          nameTa || name,
          barcode,
          sku,
          category,
          purchasePrice,
          sellingPrice,
          gstRate,
          quantity,
          unit,
          supplierId || null,
          expiryDate,
          minStockLevel,
          imageUrl,
          nowTs,
          id
        );

        if (quantity !== existing.quantity) {
          const diff = Number((quantity - existing.quantity).toFixed(3));
          db.prepare(
            `INSERT INTO stock_movements (product_id, movement_type, quantity_change, previous_qty, new_qty, reference_type, reference_id, reason, created_by, created_at)
             VALUES (?, 'ADJUSTMENT', ?, ?, ?, 'PRODUCT_EDIT', ?, 'Quantity updated in product edit', ?, ?)`
          ).run(id, diff, existing.quantity, quantity, String(id), req.user!.id, nowTs);
        }

        logActivity(req.user!.id, req.user!.username, 'PRODUCT_UPDATED', 'product', id, `Updated ${name} (${sku})`);
        return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      });
      res.json({ product: updated });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'Barcode or SKU conflicts with another product.' });
        return;
      }
      res.status(500).json({ error: 'Failed to update product.' });
    }
  });

  router.patch('/products/:id/price', requireAuth, requirePermission('manage_products'), (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    const existing = db.prepare('SELECT id, name, sku, purchase_price, selling_price, gst_rate FROM products WHERE id = ?').get(id) as
      | { id: number; name: string; sku: string; purchase_price: number; selling_price: number; gst_rate: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const purchasePrice = req.body?.purchase_price !== undefined ? toNumber(req.body.purchase_price, -1) : existing.purchase_price;
    const sellingPrice = req.body?.selling_price !== undefined ? toNumber(req.body.selling_price, -1) : existing.selling_price;
    const gstRate = req.body?.gst_rate !== undefined ? toNumber(req.body.gst_rate, existing.gst_rate) : existing.gst_rate;

    if (purchasePrice < 0 || sellingPrice < 0 || gstRate < 0 || gstRate > 28) {
      res.status(400).json({ error: 'Invalid price or GST values.' });
      return;
    }

    db.prepare(
      'UPDATE products SET purchase_price = ?, selling_price = ?, gst_rate = ?, updated_at = ? WHERE id = ?'
    ).run(purchasePrice, sellingPrice, gstRate, getISTTimestamp(), id);

    logActivity(
      req.user!.id,
      req.user!.username,
      'PRICE_UPDATED',
      'product',
      id,
      `${existing.name} (${existing.sku}): Selling ₹${existing.selling_price} -> ₹${sellingPrice}`
    );

    const updated = db
      .prepare(
        `SELECT p.*, s.name as supplier_name, s.name_ta as supplier_name_ta
         FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?`
      )
      .get(id);
    res.json({ product: updated });
  });

  router.delete('/products/expired', requireAuth, requirePermission('manage_products'), (req: AuthedRequest, res) => {
    const today = getISTDateString();
    const expired = db
      .prepare("SELECT id, name, sku, expiry_date FROM products WHERE expiry_date != '' AND expiry_date < ?")
      .all(today) as { id: number; name: string; sku: string; expiry_date: string }[];

    if (expired.length === 0) {
      res.json({ deletedCount: 0, deletedNames: [] });
      return;
    }

    runInTransaction(() => {
      db.prepare("DELETE FROM products WHERE expiry_date != '' AND expiry_date < ?").run(today);
      logActivity(
        req.user!.id,
        req.user!.username,
        'EXPIRED_PRODUCTS_DELETED',
        'product',
        'BULK',
        `Deleted ${expired.length} expired product(s): ${expired.map((e) => e.sku).join(', ')}`
      );
    });

    res.json({
      deletedCount: expired.length,
      deletedNames: expired.map((e) => e.name),
    });
  });

  router.delete('/products/:id', requireAuth, requirePermission('manage_products'), (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    const existing = db.prepare('SELECT id, name, sku FROM products WHERE id = ?').get(id) as
      | { id: number; name: string; sku: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logActivity(req.user!.id, req.user!.username, 'PRODUCT_DELETED', 'product', id, `Deleted ${existing.name} (${existing.sku})`);
    res.json({ ok: true });
  });

  // Stock Management
  router.get('/stock/movements', requireAuth, (req, res) => {
    const limit = Math.min(toNumber(req.query.limit, 100), 300);
    const productId = req.query.product_id ? toNumber(req.query.product_id, 0) : null;

    let sql = `
      SELECT m.*, p.name as product_name, p.name_ta as product_name_ta, p.sku, p.unit, u.full_name as user_name
      FROM stock_movements m
      JOIN products p ON p.id = m.product_id
      LEFT JOIN users u ON u.id = m.created_by
    `;
    const params: number[] = [];
    if (productId) {
      sql += ' WHERE m.product_id = ?';
      params.push(productId);
    }
    sql += ' ORDER BY m.id DESC LIMIT ?';
    params.push(limit);

    const movements = db.prepare(sql).all(...params);
    res.json({ movements });
  });

  router.post('/stock/adjust', requireAuth, requirePermission('manage_stock'), (req: AuthedRequest, res) => {
    const productId = toNumber(req.body?.product_id, 0);
    const movementType = safeString(req.body?.movement_type, 20) as 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
    const amount = toNumber(req.body?.quantity, NaN);
    const reason = safeString(req.body?.reason, 200);

    if (!productId || !['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT'].includes(movementType) || Number.isNaN(amount)) {
      res.status(400).json({ error: 'Valid product, adjustment type, and quantity are required.' });
      return;
    }
    if ((movementType === 'STOCK_IN' || movementType === 'STOCK_OUT') && amount <= 0) {
      res.status(400).json({ error: 'Quantity must be greater than zero for Stock-In / Stock-Out.' });
      return;
    }
    if (movementType === 'ADJUSTMENT' && amount < 0) {
      res.status(400).json({ error: 'Adjusted stock level cannot be negative.' });
      return;
    }

    try {
      const result = runInTransaction(() => {
        const product = db.prepare('SELECT id, name, quantity FROM products WHERE id = ?').get(productId) as
          | { id: number; name: string; quantity: number }
          | undefined;
        if (!product) {
          throw new Error('NOT_FOUND');
        }

        const prevQty = product.quantity;
        let newQty = prevQty;
        if (movementType === 'STOCK_IN') newQty = Number((prevQty + amount).toFixed(3));
        else if (movementType === 'STOCK_OUT') newQty = Number((prevQty - amount).toFixed(3));
        else newQty = Number(amount.toFixed(3));

        if (newQty < 0) {
          throw new Error('INSUFFICIENT_STOCK');
        }

        const delta = Number((newQty - prevQty).toFixed(3));
        const nowTs = getISTTimestamp();

        db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(newQty, nowTs, productId);
        db.prepare(
          `INSERT INTO stock_movements (product_id, movement_type, quantity_change, previous_qty, new_qty, reference_type, reference_id, reason, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, 'MANUAL', ?, ?, ?, ?)`
        ).run(
          productId,
          movementType,
          delta,
          prevQty,
          newQty,
          String(productId),
          reason || movementType,
          req.user!.id,
          nowTs
        );

        logActivity(
          req.user!.id,
          req.user!.username,
          movementType,
          'product',
          productId,
          `${product.name}: ${prevQty} -> ${newQty} (${reason || 'Stock adjustment'})`
        );

        return db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      });
      res.json({ product: result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      if (msg === 'INSUFFICIENT_STOCK') {
        res.status(400).json({ error: 'Insufficient stock for Stock-Out operation.' });
        return;
      }
      res.status(500).json({ error: 'Stock update failed.' });
    }
  });

  // Sales & Billing
  router.get('/sales', requireAuth, (req, res) => {
    const limit = Math.min(toNumber(req.query.limit, 100), 300);
    const search = safeString(req.query.search, 80);

    let sql = `
      SELECT s.*, u.full_name as cashier_name
      FROM sales s
      LEFT JOIN users u ON u.id = s.created_by
      WHERE 1=1
    `;
    const params: (string | number)[] = [];
    if (search) {
      sql += ' AND (s.invoice_number LIKE ? OR s.customer_name LIKE ? OR s.customer_phone LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY s.id DESC LIMIT ?';
    params.push(limit);

    const sales = db.prepare(sql).all(...params);
    res.json({ sales });
  });

  router.get('/sales/:id', requireAuth, (req, res) => {
    const id = toNumber(req.params.id, 0);
    const sale = db
      .prepare(
        `SELECT s.*, u.full_name as cashier_name
         FROM sales s
         LEFT JOIN users u ON u.id = s.created_by
         WHERE s.id = ?`
      )
      .get(id);
    if (!sale) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id ASC').all(id);
    res.json({ sale, items });
  });

  router.post('/sales', requireAuth, requirePermission('pos_sales'), (req: AuthedRequest, res) => {
    const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];
    const customerName = safeString(req.body?.customer_name || 'Walk-in Customer', 100);
    const customerPhone = safeString(req.body?.customer_phone, 20);
    const discountAmount = Math.max(0, toNumber(req.body?.discount_amount, 0));
    const paymentMethod = safeString(req.body?.payment_method || 'Cash', 20);
    const paymentStatus = paymentMethod === 'Credit' ? 'Pending' : 'Paid';

    if (itemsInput.length === 0) {
      res.status(400).json({ error: 'Add at least one product to the bill.' });
      return;
    }
    if (!['Cash', 'UPI', 'Card', 'Credit'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Invalid payment method.' });
      return;
    }

    try {
      const createdSale = runInTransaction(() => {
        const nowTs = getISTTimestamp();
        const today = getISTDateString();

        // Upsert customer if phone is provided
        let customerId: number | null = null;
        if (customerPhone) {
          const existingCustomer = db
            .prepare('SELECT id FROM customers WHERE phone = ?')
            .get(customerPhone) as { id: number } | undefined;
          if (existingCustomer) {
            customerId = existingCustomer.id;
            if (customerName && customerName !== 'Walk-in Customer') {
              db.prepare('UPDATE customers SET name = ? WHERE id = ?').run(customerName, customerId);
            }
          } else {
            const cRes = db
              .prepare('INSERT INTO customers (name, phone, address, created_at) VALUES (?, ?, ?, ?)')
              .run(customerName || 'Customer', customerPhone, 'Coimbatore', nowTs);
            customerId = Number(cRes.lastInsertRowid);
          }
        }

        let subtotal = 0;
        let gstAmountTotal = 0;
        const resolvedItems: {
          product_id: number;
          name: string;
          name_ta: string;
          quantity: number;
          unit: string;
          purchase_price: number;
          unit_price: number;
          gst_rate: number;
          gst_amount: number;
          line_total: number;
          prevQty: number;
          newQty: number;
        }[] = [];

        for (const rawItem of itemsInput) {
          const pid = toNumber(rawItem?.product_id, 0);
          const qty = toNumber(rawItem?.quantity, 0);
          if (!pid || qty <= 0) {
            throw new Error('INVALID_ITEM');
          }
          const product = db
            .prepare(
              'SELECT id, name, name_ta, quantity, unit, purchase_price, selling_price, gst_rate FROM products WHERE id = ?'
            )
            .get(pid) as
            | {
                id: number;
                name: string;
                name_ta: string;
                quantity: number;
                unit: string;
                purchase_price: number;
                selling_price: number;
                gst_rate: number;
              }
            | undefined;

          if (!product) throw new Error('PRODUCT_NOT_FOUND');
          if (product.quantity < qty) {
            throw new Error(`INSUFFICIENT_STOCK:${product.name}`);
          }

          const unitPrice = rawItem?.unit_price !== undefined ? Math.max(0, toNumber(rawItem.unit_price, product.selling_price)) : product.selling_price;
          const base = Number((unitPrice * qty).toFixed(2));
          const gst = Number(((base * product.gst_rate) / 100).toFixed(2));
          const lineTotal = Number((base + gst).toFixed(2));

          subtotal += base;
          gstAmountTotal += gst;

          resolvedItems.push({
            product_id: product.id,
            name: product.name,
            name_ta: product.name_ta,
            quantity: qty,
            unit: product.unit,
            purchase_price: product.purchase_price,
            unit_price: unitPrice,
            gst_rate: product.gst_rate,
            gst_amount: gst,
            line_total: lineTotal,
            prevQty: product.quantity,
            newQty: Number((product.quantity - qty).toFixed(3)),
          });
        }

        const safeDiscount = Math.min(discountAmount, subtotal + gstAmountTotal);
        const grandTotal = Number(Math.max(0, subtotal + gstAmountTotal - safeDiscount).toFixed(2));

        const countRow = db.prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM sales').get() as { max_id: number };
        const year = today.slice(0, 4);
        const invoiceNumber = `GSM-${year}-${String(countRow.max_id + 1).padStart(4, '0')}`;

        const saleRes = db
          .prepare(
            `INSERT INTO sales
              (invoice_number, customer_id, customer_name, customer_phone, subtotal, discount_amount, gst_amount, total_amount, payment_method, payment_status, sale_date, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            invoiceNumber,
            customerId,
            customerName || 'Walk-in Customer',
            customerPhone,
            Number(subtotal.toFixed(2)),
            Number(safeDiscount.toFixed(2)),
            Number(gstAmountTotal.toFixed(2)),
            grandTotal,
            paymentMethod,
            paymentStatus,
            today,
            req.user!.id,
            nowTs
          );
        const saleId = Number(saleRes.lastInsertRowid);

        for (const item of resolvedItems) {
          db.prepare(
            `INSERT INTO sale_items (sale_id, product_id, product_name, product_name_ta, quantity, unit, purchase_price, unit_price, gst_rate, gst_amount, line_total)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            saleId,
            item.product_id,
            item.name,
            item.name_ta,
            item.quantity,
            item.unit,
            item.purchase_price,
            item.unit_price,
            item.gst_rate,
            item.gst_amount,
            item.line_total
          );

          db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(
            item.newQty,
            nowTs,
            item.product_id
          );

          db.prepare(
            `INSERT INTO stock_movements (product_id, movement_type, quantity_change, previous_qty, new_qty, reference_type, reference_id, reason, created_by, created_at)
             VALUES (?, 'SALE', ?, ?, ?, 'SALE', ?, ?, ?, ?)`
          ).run(
            item.product_id,
            -item.quantity,
            item.prevQty,
            item.newQty,
            invoiceNumber,
            `Sold on invoice ${invoiceNumber}`,
            req.user!.id,
            nowTs
          );
        }

        logActivity(
          req.user!.id,
          req.user!.username,
          'SALE_CREATED',
          'sale',
          saleId,
          `Invoice ${invoiceNumber} · ₹${grandTotal.toFixed(2)} (${paymentMethod})`
        );

        const sale = db
          .prepare(
            `SELECT s.*, u.full_name as cashier_name
             FROM sales s LEFT JOIN users u ON u.id = s.created_by WHERE s.id = ?`
          )
          .get(saleId);
        const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
        return { sale, items };
      });

      res.status(201).json(createdSale);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('INSUFFICIENT_STOCK:')) {
        res.status(400).json({ error: `Insufficient stock for ${msg.split(':')[1]}` });
        return;
      }
      if (msg === 'INVALID_ITEM' || msg === 'PRODUCT_NOT_FOUND') {
        res.status(400).json({ error: 'Invalid product or quantity in sale items.' });
        return;
      }
      res.status(500).json({ error: 'Failed to record sale.' });
    }
  });

  // Purchases Management
  router.get('/purchases', requireAuth, (req, res) => {
    const limit = Math.min(toNumber(req.query.limit, 100), 300);
    const purchases = db
      .prepare(
        `SELECT p.*, s.name as supplier_name, s.phone as supplier_phone, u.full_name as recorded_by
         FROM purchases p
         JOIN suppliers s ON s.id = p.supplier_id
         LEFT JOIN users u ON u.id = p.created_by
         ORDER BY p.id DESC
         LIMIT ?`
      )
      .all(limit);
    res.json({ purchases });
  });

  router.get('/purchases/:id', requireAuth, (req, res) => {
    const id = toNumber(req.params.id, 0);
    const purchase = db
      .prepare(
        `SELECT p.*, s.name as supplier_name, s.phone as supplier_phone, u.full_name as recorded_by
         FROM purchases p
         JOIN suppliers s ON s.id = p.supplier_id
         LEFT JOIN users u ON u.id = p.created_by
         WHERE p.id = ?`
      )
      .get(id);
    if (!purchase) {
      res.status(404).json({ error: 'Purchase record not found.' });
      return;
    }
    const items = db.prepare('SELECT * FROM purchase_items WHERE purchase_id = ?').all(id);
    res.json({ purchase, items });
  });

  router.post('/purchases', requireAuth, requirePermission('manage_purchases'), (req: AuthedRequest, res) => {
    const supplierId = toNumber(req.body?.supplier_id, 0);
    const supplierInvoiceNo = safeString(req.body?.supplier_invoice_no, 60);
    const purchaseDate = safeString(req.body?.purchase_date, 20) || getISTDateString();
    const notes = safeString(req.body?.notes, 250);
    const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];
    const paymentStatusInput = safeString(req.body?.payment_status || 'Paid', 20);
    const paidAmountInput = toNumber(req.body?.paid_amount, 0);

    if (!supplierId || itemsInput.length === 0) {
      res.status(400).json({ error: 'Supplier and at least one purchase item are required.' });
      return;
    }
    if (!['Paid', 'Partial', 'Pending'].includes(paymentStatusInput)) {
      res.status(400).json({ error: 'Invalid payment status.' });
      return;
    }

    try {
      const created = runInTransaction(() => {
        const supplier = db.prepare('SELECT id, name FROM suppliers WHERE id = ?').get(supplierId) as
          | { id: number; name: string }
          | undefined;
        if (!supplier) throw new Error('SUPPLIER_NOT_FOUND');

        const nowTs = getISTTimestamp();
        let subtotal = 0;
        let gstTotal = 0;

        const resolved: {
          product_id: number;
          name: string;
          unit: string;
          quantity: number;
          purchase_price: number;
          gst_rate: number;
          gst_amount: number;
          line_total: number;
          expiry_date: string;
          prevQty: number;
          newQty: number;
        }[] = [];

        for (const raw of itemsInput) {
          const pid = toNumber(raw?.product_id, 0);
          const qty = toNumber(raw?.quantity, 0);
          const unitCost = toNumber(raw?.purchase_price, -1);
          const gstRate = Math.max(0, toNumber(raw?.gst_rate, 0));
          const exp = safeString(raw?.expiry_date, 20);

          if (!pid || qty <= 0 || unitCost < 0) throw new Error('INVALID_ITEM');
          const product = db
            .prepare('SELECT id, name, unit, quantity, expiry_date FROM products WHERE id = ?')
            .get(pid) as
            | { id: number; name: string; unit: string; quantity: number; expiry_date: string }
            | undefined;
          if (!product) throw new Error('PRODUCT_NOT_FOUND');

          const base = Number((unitCost * qty).toFixed(2));
          const gst = Number(((base * gstRate) / 100).toFixed(2));
          const lineTotal = Number((base + gst).toFixed(2));
          subtotal += base;
          gstTotal += gst;

          resolved.push({
            product_id: product.id,
            name: product.name,
            unit: product.unit,
            quantity: qty,
            purchase_price: unitCost,
            gst_rate: gstRate,
            gst_amount: gst,
            line_total: lineTotal,
            expiry_date: exp || product.expiry_date,
            prevQty: product.quantity,
            newQty: Number((product.quantity + qty).toFixed(3)),
          });
        }

        const totalAmount = Number((subtotal + gstTotal).toFixed(2));
        let paidAmount = paidAmountInput;
        if (paymentStatusInput === 'Paid') paidAmount = totalAmount;
        else if (paymentStatusInput === 'Pending') paidAmount = 0;
        else paidAmount = Math.min(totalAmount, Math.max(0, paidAmountInput));

        const countRow = db.prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM purchases').get() as { max_id: number };
        const purchaseNumber = `PUR-${purchaseDate.slice(0, 4)}-${String(countRow.max_id + 1).padStart(4, '0')}`;

        const purRes = db
          .prepare(
            `INSERT INTO purchases (purchase_number, supplier_id, supplier_invoice_no, purchase_date, subtotal, gst_amount, total_amount, paid_amount, payment_status, notes, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            purchaseNumber,
            supplierId,
            supplierInvoiceNo,
            purchaseDate,
            Number(subtotal.toFixed(2)),
            Number(gstTotal.toFixed(2)),
            totalAmount,
            Number(paidAmount.toFixed(2)),
            paymentStatusInput,
            notes,
            req.user!.id,
            nowTs
          );
        const purchaseId = Number(purRes.lastInsertRowid);

        for (const item of resolved) {
          db.prepare(
            `INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit, purchase_price, gst_rate, gst_amount, line_total, expiry_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            purchaseId,
            item.product_id,
            item.name,
            item.quantity,
            item.unit,
            item.purchase_price,
            item.gst_rate,
            item.gst_amount,
            item.line_total,
            item.expiry_date
          );

          db.prepare(
            'UPDATE products SET quantity = ?, purchase_price = ?, supplier_id = ?, expiry_date = ?, updated_at = ? WHERE id = ?'
          ).run(item.newQty, item.purchase_price, supplierId, item.expiry_date, nowTs, item.product_id);

          db.prepare(
            `INSERT INTO stock_movements (product_id, movement_type, quantity_change, previous_qty, new_qty, reference_type, reference_id, reason, created_by, created_at)
             VALUES (?, 'PURCHASE', ?, ?, ?, 'PURCHASE', ?, ?, ?, ?)`
          ).run(
            item.product_id,
            item.quantity,
            item.prevQty,
            item.newQty,
            purchaseNumber,
            `Purchase from ${supplier.name}`,
            req.user!.id,
            nowTs
          );
        }

        logActivity(
          req.user!.id,
          req.user!.username,
          'PURCHASE_RECORDED',
          'purchase',
          purchaseId,
          `${purchaseNumber} from ${supplier.name} · ₹${totalAmount.toFixed(2)}`
        );

        return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
      });

      res.status(201).json({ purchase: created });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'SUPPLIER_NOT_FOUND' || msg === 'INVALID_ITEM' || msg === 'PRODUCT_NOT_FOUND') {
        res.status(400).json({ error: 'Invalid supplier or purchase item details.' });
        return;
      }
      res.status(500).json({ error: 'Failed to record purchase.' });
    }
  });

  router.patch('/purchases/:id/payment', requireAuth, requirePermission('manage_purchases'), (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    const existing = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id) as
      | { id: number; purchase_number: string; total_amount: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Purchase not found.' });
      return;
    }

    const paidAmount = Math.min(existing.total_amount, Math.max(0, toNumber(req.body?.paid_amount, 0)));
    let status: 'Paid' | 'Partial' | 'Pending' = 'Pending';
    if (paidAmount >= existing.total_amount) status = 'Paid';
    else if (paidAmount > 0) status = 'Partial';

    db.prepare('UPDATE purchases SET paid_amount = ?, payment_status = ? WHERE id = ?').run(
      Number(paidAmount.toFixed(2)),
      status,
      id
    );
    logActivity(
      req.user!.id,
      req.user!.username,
      'PURCHASE_PAYMENT_UPDATED',
      'purchase',
      id,
      `${existing.purchase_number} payment updated to ₹${paidAmount.toFixed(2)} (${status})`
    );
    res.json({ purchase: db.prepare('SELECT * FROM purchases WHERE id = ?').get(id) });
  });

  // Suppliers & Customers
  router.get('/suppliers', requireAuth, (_req, res) => {
    const suppliers = db
      .prepare(
        `SELECT s.*,
          COUNT(p.id) as total_orders,
          COALESCE(SUM(p.total_amount), 0) as total_purchased,
          COALESCE(SUM(p.total_amount - p.paid_amount), 0) as pending_due
         FROM suppliers s
         LEFT JOIN purchases p ON p.supplier_id = s.id
         GROUP BY s.id
         ORDER BY s.id DESC`
      )
      .all();
    res.json({ suppliers });
  });

  router.post('/suppliers', requireAuth, requirePermission('manage_suppliers'), (req: AuthedRequest, res) => {
    const name = safeString(req.body?.name, 120);
    const nameTa = safeString(req.body?.name_ta, 120);
    const contactPerson = safeString(req.body?.contact_person, 100);
    const phone = safeString(req.body?.phone, 20);
    const email = safeString(req.body?.email, 100);
    const gstin = safeString(req.body?.gstin, 20).toUpperCase();
    const address = safeString(req.body?.address, 200);
    const city = safeString(req.body?.city || 'Coimbatore', 60);

    if (!name || !phone) {
      res.status(400).json({ error: 'Supplier name and phone number are required.' });
      return;
    }

    const resInsert = db
      .prepare(
        `INSERT INTO suppliers (name, name_ta, contact_person, phone, email, gstin, address, city, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(name, nameTa || name, contactPerson, phone, email, gstin, address, city, getISTTimestamp());
    const id = Number(resInsert.lastInsertRowid);
    logActivity(req.user!.id, req.user!.username, 'SUPPLIER_CREATED', 'supplier', id, `Added supplier ${name}`);
    res.status(201).json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) });
  });

  router.put('/suppliers/:id', requireAuth, requirePermission('manage_suppliers'), (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    const existing = db.prepare('SELECT id FROM suppliers WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    const name = safeString(req.body?.name, 120);
    const nameTa = safeString(req.body?.name_ta, 120);
    const contactPerson = safeString(req.body?.contact_person, 100);
    const phone = safeString(req.body?.phone, 20);
    const email = safeString(req.body?.email, 100);
    const gstin = safeString(req.body?.gstin, 20).toUpperCase();
    const address = safeString(req.body?.address, 200);
    const city = safeString(req.body?.city || 'Coimbatore', 60);

    if (!name || !phone) {
      res.status(400).json({ error: 'Supplier name and phone are required.' });
      return;
    }

    db.prepare(
      `UPDATE suppliers SET name = ?, name_ta = ?, contact_person = ?, phone = ?, email = ?, gstin = ?, address = ?, city = ? WHERE id = ?`
    ).run(name, nameTa || name, contactPerson, phone, email, gstin, address, city, id);
    logActivity(req.user!.id, req.user!.username, 'SUPPLIER_UPDATED', 'supplier', id, `Updated supplier ${name}`);
    res.json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) });
  });

  router.delete('/suppliers/:id', requireAuth, requirePermission('manage_suppliers'), (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    try {
      const info = db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Supplier not found.' });
        return;
      }
      logActivity(req.user!.id, req.user!.username, 'SUPPLIER_DELETED', 'supplier', id, `Deleted supplier #${id}`);
      res.json({ ok: true });
    } catch {
      res.status(409).json({ error: 'Cannot delete supplier with existing purchase records.' });
    }
  });

  router.get('/suppliers/:id/history', requireAuth, (req, res) => {
    const id = toNumber(req.params.id, 0);
    const purchases = db
      .prepare('SELECT * FROM purchases WHERE supplier_id = ? ORDER BY id DESC LIMIT 50')
      .all(id);
    const products = db
      .prepare('SELECT id, name, name_ta, sku, quantity, unit, purchase_price FROM products WHERE supplier_id = ?')
      .all(id);
    res.json({ purchases, products });
  });

  router.get('/customers', requireAuth, (_req, res) => {
    const customers = db
      .prepare(
        `SELECT c.*,
          COUNT(s.id) as total_visits,
          COALESCE(SUM(s.total_amount), 0) as total_spent,
          MAX(s.sale_date) as last_visit
         FROM customers c
         LEFT JOIN sales s ON s.customer_id = c.id
         GROUP BY c.id
         ORDER BY total_spent DESC`
      )
      .all();
    res.json({ customers });
  });

  router.post('/customers', requireAuth, requirePermission('pos_sales'), (req: AuthedRequest, res) => {
    const name = safeString(req.body?.name, 100);
    const phone = safeString(req.body?.phone, 20);
    const address = safeString(req.body?.address, 200);
    if (!name || !phone) {
      res.status(400).json({ error: 'Customer name and phone are required.' });
      return;
    }
    try {
      const insertRes = db
        .prepare('INSERT INTO customers (name, phone, address, created_at) VALUES (?, ?, ?, ?)')
        .run(name, phone, address, getISTTimestamp());
      const id = Number(insertRes.lastInsertRowid);
      res.status(201).json({ customer: db.prepare('SELECT * FROM customers WHERE id = ?').get(id) });
    } catch {
      res.status(409).json({ error: 'A customer with this phone number already exists.' });
    }
  });

  // Reports
  router.get('/reports', requireAuth, requirePermission('view_reports'), (req, res) => {
    const today = getISTDateString();
    const from = safeString(req.query.from, 20) || addDaysToISTDate(today, -29);
    const to = safeString(req.query.to, 20) || today;
    const expiryCutoff = addDaysToISTDate(today, 30);

    const salesSummary = db
      .prepare(
        `SELECT
          COUNT(*) as invoice_count,
          COALESCE(SUM(subtotal), 0) as subtotal,
          COALESCE(SUM(discount_amount), 0) as total_discount,
          COALESCE(SUM(gst_amount), 0) as total_gst,
          COALESCE(SUM(total_amount), 0) as total_revenue
         FROM sales
         WHERE sale_date >= ? AND sale_date <= ?`
      )
      .get(from, to) as Record<string, number>;

    const cogsRow = db
      .prepare(
        `SELECT COALESCE(SUM(si.purchase_price * si.quantity), 0) as total_cogs
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         WHERE s.sale_date >= ? AND s.sale_date <= ?`
      )
      .get(from, to) as { total_cogs: number };

    const paymentBreakdown = db
      .prepare(
        `SELECT payment_method, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as amount
         FROM sales
         WHERE sale_date >= ? AND sale_date <= ?
         GROUP BY payment_method`
      )
      .all(from, to);

    const topProducts = db
      .prepare(
        `SELECT COALESCE(si.product_id, 0) as product_id, si.product_name, si.product_name_ta, si.unit,
          SUM(si.quantity) as total_qty,
          SUM(si.line_total) as total_sales,
          SUM((si.unit_price - si.purchase_price) * si.quantity) as est_profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         WHERE s.sale_date >= ? AND s.sale_date <= ?
         GROUP BY COALESCE(CAST(si.product_id AS TEXT), si.product_name)
         ORDER BY total_sales DESC
         LIMIT 15`
      )
      .all(from, to);

    const dailySales = db
      .prepare(
        `SELECT sale_date as date, COUNT(*) as invoices, COALESCE(SUM(total_amount), 0) as revenue, COALESCE(SUM(gst_amount), 0) as gst
         FROM sales
         WHERE sale_date >= ? AND sale_date <= ?
         GROUP BY sale_date
         ORDER BY sale_date DESC`
      )
      .all(from, to);

    const purchaseSummary = db
      .prepare(
        `SELECT
          COUNT(*) as purchase_count,
          COALESCE(SUM(total_amount), 0) as total_amount,
          COALESCE(SUM(paid_amount), 0) as total_paid,
          COALESCE(SUM(total_amount - paid_amount), 0) as total_pending
         FROM purchases
         WHERE purchase_date >= ? AND purchase_date <= ?`
      )
      .get(from, to) as Record<string, number>;

    const supplierPurchases = db
      .prepare(
        `SELECT sup.name as supplier_name, sup.city, COUNT(p.id) as orders,
          COALESCE(SUM(p.total_amount), 0) as total_amount,
          COALESCE(SUM(p.paid_amount), 0) as paid_amount,
          COALESCE(SUM(p.total_amount - p.paid_amount), 0) as balance_due
         FROM purchases p
         JOIN suppliers sup ON sup.id = p.supplier_id
         WHERE p.purchase_date >= ? AND p.purchase_date <= ?
         GROUP BY sup.id
         ORDER BY total_amount DESC`
      )
      .all(from, to);

    const stockByCategory = db
      .prepare(
        `SELECT category,
          COUNT(*) as product_count,
          COALESCE(SUM(quantity), 0) as total_units,
          COALESCE(SUM(quantity * purchase_price), 0) as cost_value,
          COALESCE(SUM(quantity * selling_price), 0) as retail_value
         FROM products
         GROUP BY category
         ORDER BY retail_value DESC`
      )
      .all();

    const lowStockProducts = db
      .prepare(
        `SELECT p.*, s.name as supplier_name
         FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE p.quantity <= p.min_stock_level
         ORDER BY p.quantity ASC`
      )
      .all();

    const expiringProducts = db
      .prepare(
        `SELECT p.*, s.name as supplier_name
         FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE p.expiry_date != '' AND p.expiry_date <= ?
         ORDER BY p.expiry_date ASC`
      )
      .all(expiryCutoff);

    const netSalesBeforeTax = (salesSummary.subtotal ?? 0) - (salesSummary.total_discount ?? 0);
    const totalCogs = cogsRow.total_cogs ?? 0;
    const grossProfit = Number((netSalesBeforeTax - totalCogs).toFixed(2));

    res.json({
      range: { from, to },
      salesSummary: {
        invoiceCount: salesSummary.invoice_count ?? 0,
        subtotal: Number((salesSummary.subtotal ?? 0).toFixed(2)),
        totalDiscount: Number((salesSummary.total_discount ?? 0).toFixed(2)),
        totalGst: Number((salesSummary.total_gst ?? 0).toFixed(2)),
        totalRevenue: Number((salesSummary.total_revenue ?? 0).toFixed(2)),
        totalCogs: Number(totalCogs.toFixed(2)),
        grossProfit,
        marginPct: netSalesBeforeTax > 0 ? Number(((grossProfit / netSalesBeforeTax) * 100).toFixed(1)) : 0,
      },
      paymentBreakdown,
      topProducts,
      dailySales,
      purchaseSummary: {
        purchaseCount: purchaseSummary.purchase_count ?? 0,
        totalAmount: Number((purchaseSummary.total_amount ?? 0).toFixed(2)),
        totalPaid: Number((purchaseSummary.total_paid ?? 0).toFixed(2)),
        totalPending: Number((purchaseSummary.total_pending ?? 0).toFixed(2)),
      },
      supplierPurchases,
      stockByCategory,
      lowStockProducts,
      expiringProducts,
    });
  });

  // User Management & Activity Logs (Admin only)
  router.get('/users', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT id, username, full_name, mobile_number, email, mobile_verified, email_verified,
                role, permissions_json, is_active, created_at, last_login_at
         FROM users ORDER BY id ASC`
      )
      .all() as {
      id: number;
      username: string;
      full_name: string;
      mobile_number: string;
      email: string;
      mobile_verified: number;
      email_verified: number;
      role: 'admin' | 'staff';
      permissions_json: string;
      is_active: number;
      created_at: string;
      last_login_at: string | null;
    }[];

    const users = rows.map((u) => ({
      id: u.id,
      username: u.username,
      full_name: u.full_name,
      mobile_number: u.mobile_number || '',
      email: u.email || '',
      mobile_verified: Boolean(u.mobile_verified),
      email_verified: Boolean(u.email_verified),
      role: u.role,
      permissions: parsePermissions(u.permissions_json, u.role),
      is_active: Boolean(u.is_active),
      created_at: u.created_at,
      last_login_at: u.last_login_at,
    }));
    res.json({ users });
  });

  router.post('/users', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const username = safeString(req.body?.username, 50).toLowerCase();
    const fullName = safeString(req.body?.full_name, 100);
    const rawMobile = safeString(req.body?.mobile_number || '', 30);
    const rawEmail = safeString(req.body?.email || '', 150);
    const mobileNumber = rawMobile ? normalizeMobileNumber(rawMobile) : '';
    const email = rawEmail ? normalizeEmail(rawEmail) : '';
    const role = req.body?.role === 'admin' ? 'admin' : 'staff';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const perms = Array.isArray(req.body?.permissions)
      ? req.body.permissions.filter((p: unknown) => typeof p === 'string')
      : ['pos_sales'];

    if (!username || username.length < 3 || !fullName || password.length < 6) {
      res.status(400).json({ error: 'Username (3+ chars), full name, and password (6+ chars) are required.' });
      return;
    }
    if (rawMobile && !mobileNumber) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }
    if (rawEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid mail ID.' });
      return;
    }

    try {
      const insertRes = db
        .prepare(
          `INSERT INTO users (username, full_name, mobile_number, email, mobile_verified, email_verified, role, permissions_json, password_hash, is_active, created_at)
           VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, 1, ?)`
        )
        .run(
          username,
          fullName,
          mobileNumber,
          email,
          role,
          JSON.stringify(role === 'admin' ? ALL_PERMISSIONS : perms),
          hashPassword(password),
          getISTTimestamp()
        );
      const id = Number(insertRes.lastInsertRowid);
      logActivity(req.user!.id, req.user!.username, 'USER_CREATED', 'user', id, `Created ${role} user ${username}`);
      res.status(201).json({
        user: {
          id,
          username,
          full_name: fullName,
          mobile_number: mobileNumber,
          email,
          mobile_verified: false,
          email_verified: false,
          role,
          permissions: role === 'admin' ? [...ALL_PERMISSIONS] : perms,
          is_active: true,
        },
      });
    } catch {
      res.status(409).json({ error: 'Username already exists.' });
    }
  });

  router.put('/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = toNumber(req.params.id, 0);
    const target = db
      .prepare('SELECT id, username, mobile_number, email, mobile_verified, email_verified, role FROM users WHERE id = ?')
      .get(id) as
      | {
          id: number;
          username: string;
          mobile_number: string;
          email: string;
          mobile_verified: number;
          email_verified: number;
          role: 'admin' | 'staff';
        }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const fullName = safeString(req.body?.full_name, 100);
    const rawMobile = safeString(req.body?.mobile_number ?? target.mobile_number, 30);
    const rawEmail = safeString(req.body?.email ?? target.email, 150);
    const mobileNumber = rawMobile ? normalizeMobileNumber(rawMobile) : '';
    const email = rawEmail ? normalizeEmail(rawEmail) : '';
    const role = req.body?.role === 'admin' ? 'admin' : 'staff';
    const isActive = req.body?.is_active !== false ? 1 : 0;
    const perms = Array.isArray(req.body?.permissions)
      ? req.body.permissions.filter((p: unknown) => typeof p === 'string')
      : [];
    const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (id === req.user!.id && !isActive) {
      res.status(400).json({ error: 'You cannot deactivate your own active admin account.' });
      return;
    }
    if (rawMobile && !mobileNumber) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }
    if (rawEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid mail ID.' });
      return;
    }
    if (newPassword && newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const mobileVerified = mobileNumber === target.mobile_number ? target.mobile_verified : 0;
    const emailVerified = email === target.email ? target.email_verified : 0;

    if (newPassword) {
      db.prepare(
        `UPDATE users
         SET full_name = ?, mobile_number = ?, email = ?, mobile_verified = ?, email_verified = ?,
             role = ?, permissions_json = ?, is_active = ?, password_hash = ?
         WHERE id = ?`
      ).run(
        fullName || target.username,
        mobileNumber,
        email,
        mobileVerified,
        emailVerified,
        role,
        JSON.stringify(role === 'admin' ? ALL_PERMISSIONS : perms),
        isActive,
        hashPassword(newPassword),
        id
      );
    } else {
      db.prepare(
        `UPDATE users
         SET full_name = ?, mobile_number = ?, email = ?, mobile_verified = ?, email_verified = ?,
             role = ?, permissions_json = ?, is_active = ?
         WHERE id = ?`
      ).run(
        fullName || target.username,
        mobileNumber,
        email,
        mobileVerified,
        emailVerified,
        role,
        JSON.stringify(role === 'admin' ? ALL_PERMISSIONS : perms),
        isActive,
        id
      );
    }

    if (!isActive) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }

    logActivity(
      req.user!.id,
      req.user!.username,
      'USER_UPDATED',
      'user',
      id,
      `Updated user ${target.username} (${role}, active=${Boolean(isActive)})`
    );

    res.json({ ok: true });
  });

  router.get('/activity-logs', requireAuth, requireAdmin, (req, res) => {
    const limit = Math.min(toNumber(req.query.limit, 100), 300);
    const logs = db
      .prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?')
      .all(limit);
    res.json({ logs });
  });

  return router;
}

import crypto from 'node:crypto';
import { Router } from 'express';
import {
  type AuthenticatedRequest,
  SESSION_COOKIE_NAME,
  hashPassword,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from '../auth.js';
import { loadDb, saveDb } from '../store.js';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!username || !password) {
    res.status(400).json({ error: 'Benutzername und Passwort erforderlich.' });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Ungültiger Benutzername oder falsches Passwort.' });
    return;
  }

  const token = signSessionToken({
    userId: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
  });

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });

  res.json({
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
    },
  });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (!currentPassword || !newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Neues Passwort muss mindestens 6 Zeichen lang sein.' });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.id === req.user!.userId);
  if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Aktuelles Passwort ist nicht korrekt.' });
    return;
  }

  user.passwordHash = hashPassword(newPassword);
  saveDb(db);
  res.json({ ok: true });
});

authRouter.get('/users', requireAuth, requireAdmin, (_req, res) => {
  const db = loadDb();
  res.json(
    db.users.map((u) => ({
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      createdAt: u.createdAt,
    }))
  );
});

authRouter.post('/users', requireAuth, requireAdmin, (req, res) => {
  const { username, name, role, password } = req.body as {
    username?: string;
    name?: string;
    role?: 'admin' | 'leser';
    password?: string;
  };

  if (!username || !name || !password || password.length < 6) {
    res.status(400).json({ error: 'Bitte alle Felder ausfüllen (Passwort min. 6 Zeichen).' });
    return;
  }

  const db = loadDb();
  if (db.users.some((u) => u.username.toLowerCase() === username.trim().toLowerCase())) {
    res.status(409).json({ error: 'Benutzername existiert bereits.' });
    return;
  }

  const newUser = {
    id: `user-${crypto.randomUUID().slice(0, 8)}`,
    username: username.trim(),
    name: name.trim(),
    role: role === 'leser' ? ('leser' as const) : ('admin' as const),
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDb(db);
  res.status(201).json({
    id: newUser.id,
    username: newUser.username,
    name: newUser.name,
    role: newUser.role,
    createdAt: newUser.createdAt,
  });
});

authRouter.delete('/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  if (req.params.id === req.user!.userId) {
    res.status(400).json({ error: 'Sie können Ihren eigenen Benutzer nicht löschen.' });
    return;
  }
  const db = loadDb();
  db.users = db.users.filter((u) => u.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

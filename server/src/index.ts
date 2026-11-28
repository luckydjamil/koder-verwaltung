import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { apiRouter } from './routes/apiRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { createBackupFile, loadDb } from './store.js';

export function createApp() {
  const app = express();

  app.use(cors({ origin: true, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '15mb' }));

  // Datenbank initialisieren
  loadDb();

  app.use('/api/auth', authRouter);
  app.use('/api', apiRouter);

  // Fehlerbehandlung für Multer/API
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API-Fehler:', err.message);
    res.status(400).json({ error: err.message || 'Unbekannter Fehler' });
  });

  // Statisches Frontend ausliefern
  const clientDist = process.env.HV_CLIENT_DIST
    ? path.resolve(process.env.HV_CLIENT_DIST)
    : path.resolve(process.cwd(), 'client', 'dist');

  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}

export function startServer(port = Number(process.env.PORT) || 3001, host = '0.0.0.0'): Promise<{ server: http.Server; port: number }> {
  const app = createApp();

  // Automatisches Backup alle 24 Stunden (wenn aktiviert)
  const backupInterval = setInterval(() => {
    try {
      const db = loadDb();
      if (db.settings.autoBackupEnabled) {
        createBackupFile('auto');
      }
    } catch (err) {
      console.error('Automatisches Backup fehlgeschlagen:', err);
    }
  }, 1000 * 60 * 60 * 24);
  backupInterval.unref();

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`Hausverwaltung Server läuft auf http://localhost:${actualPort}`);
      resolve({ server, port: actualPort });
    });
    server.on('error', reject);
  });
}

if (process.env.HV_EMBEDDED !== '1') {
  void startServer();
}

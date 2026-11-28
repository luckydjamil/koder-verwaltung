import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Mail,
  RotateCcw,
  Send,
  Settings,
  Shield,
  Upload,
  UserPlus,
} from 'lucide-react';
import type {
  Apartment,
  AppSettings,
  AuthUser,
  BackupFileInfo,
  House,
  Payment,
  RepairTask,
  UtilityCost,
} from '../types';
import { apiRequest } from '../utils/api';
import { exportToCsv, exportToPdf, formatBytes, formatDate } from '../utils/format';

interface SettingsPageProps {
  currentUser: AuthUser;
  houses: House[];
  apartments: Apartment[];
  payments: Payment[];
  utilityCosts: UtilityCost[];
  repairs: RepairTask[];
  settings: AppSettings;
  onRefresh: () => Promise<void>;
}

type SettingsTab = 'allgemein' | 'email' | 'backups' | 'benutzer';

export function SettingsPage({
  currentUser,
  houses,
  apartments,
  payments,
  utilityCosts,
  repairs,
  settings,
  onRefresh,
}: SettingsPageProps) {
  const isAdmin = currentUser.role === 'admin';
  const [activeTab, setActiveTab] = useState<SettingsTab>('allgemein');

  const [ownerName, setOwnerName] = useState(settings.propertyOwnerName);
  const [autoBackup, setAutoBackup] = useState(settings.autoBackupEnabled);
  const [updateFeedUrl, setUpdateFeedUrl] = useState(settings.updateFeedUrl ?? '');
  const [generalMsg, setGeneralMsg] = useState('');
  const [updateResult, setUpdateResult] = useState<{
    message: string;
    updateAvailable?: boolean;
    latestVersion?: string;
    downloadUrl?: string;
    notes?: string;
  } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [appVersion, setAppVersion] = useState('…');
  const [downloadState, setDownloadState] = useState<{
    status: 'idle' | 'downloading' | 'ready' | 'error';
    progress: number;
    downloadedBytes: number;
    totalBytes: number;
    version?: string;
    fileName?: string;
    error?: string;
  }>({ status: 'idle', progress: 0, downloadedBytes: 0, totalBytes: 0 });

  // SMTP E-Mail-Versand
  const [smtpHost, setSmtpHost] = useState(settings.smtp?.host ?? 'smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(String(settings.smtp?.port ?? 465));
  const [smtpUser, setSmtpUser] = useState(settings.smtp?.user ?? 'koderverwaltung@gmail.com');
  const [smtpFromEmail, setSmtpFromEmail] = useState(settings.smtp?.fromEmail ?? 'koderverwaltung@gmail.com');
  const [smtpFromName, setSmtpFromName] = useState(settings.smtp?.fromName ?? 'Koder Verwaltung');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpMsg, setSmtpMsg] = useState('');
  const [sendingTestMail, setSendingTestMail] = useState(false);

  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [users, setUsers] = useState<Array<AuthUser & { createdAt: string }>>([]);

  // Passwort ändern
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  // Neuer Benutzer
  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'leser'>('leser');
  const [newUserPassword, setNewUserPassword] = useState('');

  // Berichtszeitraum
  const [reportYear, setReportYear] = useState(2026);
  const [reportMonth, setReportMonth] = useState('2026-11');

  useEffect(() => {
    setOwnerName(settings.propertyOwnerName);
    setAutoBackup(settings.autoBackupEnabled);
    setUpdateFeedUrl(settings.updateFeedUrl ?? '');
    if (settings.smtp) {
      setSmtpHost(settings.smtp.host);
      setSmtpPort(String(settings.smtp.port));
      setSmtpUser(settings.smtp.user);
      setSmtpFromEmail(settings.smtp.fromEmail);
      setSmtpFromName(settings.smtp.fromName);
    }
    void loadBackups();
    void apiRequest<typeof downloadState>('/api/system/update-status').then(setDownloadState).catch(() => {});
      void apiRequest<{ version: string }>('/api/system/version').then((res) => setAppVersion(res.version)).catch(() => {});
    if (isAdmin) void loadUsers();
  }, [settings, isAdmin]);

  useEffect(() => {
    const es = new EventSource('/api/events', { withCredentials: true });
    es.addEventListener('update-progress', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data);
        setDownloadState(data);
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, []);

  async function loadBackups() {
    const data = await apiRequest<BackupFileInfo[]>('/api/backups');
    setBackups(data);
  }

  async function loadUsers() {
    const data = await apiRequest<Array<AuthUser & { createdAt: string }>>('/api/auth/users');
    setUsers(data);
  }

  async function saveGeneralSettings(e: React.FormEvent) {
    e.preventDefault();
    setGeneralMsg('');
    await apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ propertyOwnerName: ownerName, autoBackupEnabled: autoBackup, updateFeedUrl }),
    });
    await onRefresh();
    setGeneralMsg('Allgemeine Einstellungen gespeichert.');
  }

  async function handleCheckUpdate() {
    setCheckingUpdate(true);
    setUpdateResult(null);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ updateFeedUrl }),
      });
      const res = await apiRequest<{
        message: string;
        updateAvailable?: boolean;
        latestVersion?: string;
        downloadUrl?: string;
        notes?: string;
      }>('/api/system/check-update', { method: 'POST' });
      setUpdateResult(res);
    } catch (err) {
      setUpdateResult({
        message: err instanceof Error ? err.message : 'Update-Prüfung fehlgeschlagen.',
      });
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleSaveSmtp(e: React.FormEvent) {
    e.preventDefault();
    setSmtpMsg('');
    await apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        smtp: {
          host: smtpHost,
          port: Number(smtpPort) || 465,
          secure: Number(smtpPort) === 465,
          user: smtpUser,
          fromEmail: smtpFromEmail,
          fromName: smtpFromName,
          appPassword: smtpPassword || undefined,
        },
      }),
    });
    setSmtpPassword('');
    await onRefresh();
    setSmtpMsg('SMTP-Einstellungen gespeichert.');
  }

  async function handleTestMail() {
    setSendingTestMail(true);
    setSmtpMsg('');
    try {
      const res = await apiRequest<{ message: string }>('/api/mail/test', {
        method: 'POST',
        body: JSON.stringify({ to: smtpFromEmail }),
      });
      setSmtpMsg(res.message);
    } catch (err) {
      setSmtpMsg(err instanceof Error ? err.message : 'Test-E-Mail fehlgeschlagen.');
    } finally {
      setSendingTestMail(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg('');
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Passwort erfolgreich geändert.');
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Fehler beim Ändern des Passworts.');
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/auth/users', {
      method: 'POST',
      body: JSON.stringify({
        username: newUsername,
        name: newName,
        role: newRole,
        password: newUserPassword,
      }),
    });
    setNewUsername('');
    setNewName('');
    setNewUserPassword('');
    await loadUsers();
  }

  async function handleDeleteUser(id: string) {
    if (!confirm('Benutzer wirklich löschen?')) return;
    await apiRequest(`/api/auth/users/${id}`, { method: 'DELETE' });
    await loadUsers();
  }

  async function handleCreateBackup() {
    await apiRequest('/api/backups/create', { method: 'POST' });
    await loadBackups();
    await onRefresh();
  }

  async function handleRestoreBackup(file: File) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    await apiRequest('/api/backups/restore', {
      method: 'POST',
      body: JSON.stringify(parsed),
    });
    await onRefresh();
    alert('Backup erfolgreich wiederhergestellt.');
  }

  function exportAnnualSummary(format: 'csv' | 'pdf') {
    const yearPayments = payments.filter((p) => p.month.startsWith(String(reportYear)));
    const yearCosts = utilityCosts.filter((u) => u.periodYear === reportYear);
    const yearRepairs = repairs.filter((r) => (r.dueDate ?? r.createdAt).startsWith(String(reportYear)));

    const headers = ['Haus', 'Sollmiete (Jahr)', 'Mieteinnahmen (Jahr)', 'Rückstände', 'Nebenkosten', 'Reparaturkosten'];
    const rows = houses.map((h) => {
      const aptIds = new Set(apartments.filter((a) => a.houseId === h.id).map((a) => a.id));
      const hPay = yearPayments.filter((p) => aptIds.has(p.apartmentId));
      const soll = hPay.reduce((s, p) => s + p.expectedAmount, 0);
      const ist = hPay.reduce((s, p) => s + p.paidAmount, 0);
      const nk = yearCosts.filter((c) => c.houseId === h.id).reduce((s, c) => s + c.amount, 0);
      const rep = yearRepairs
        .filter((r) => r.houseId === h.id)
        .reduce((s, r) => s + (r.actualCost ?? r.estimatedCost ?? 0), 0);
      return [h.name, soll.toFixed(2), ist.toFixed(2), Math.max(0, soll - ist).toFixed(2), nk.toFixed(2), rep.toFixed(2)];
    });

    if (format === 'csv') {
      exportToCsv(`jahresbericht-${reportYear}.csv`, headers, rows);
    } else {
      exportToPdf(
        `jahresbericht-${reportYear}.pdf`,
        `Jahresbericht Immobilienverwaltung ${reportYear}`,
        `${settings.propertyOwnerName} · Erstellt am ${formatDate(new Date().toISOString())}`,
        headers,
        rows
      );
    }
  }

  function exportMonthlyReport(format: 'csv' | 'pdf') {
    const mPay = payments.filter((p) => p.month === reportMonth);
    const headers = ['Wohnung', 'Haus', 'Sollmiete', 'Eingang', 'Differenz', 'Status'];
    const rows = mPay.map((p) => {
      const apt = apartments.find((a) => a.id === p.apartmentId);
      const house = houses.find((h) => h.id === apt?.houseId);
      return [
        apt?.number ?? '-',
        house?.name ?? '-',
        p.expectedAmount.toFixed(2),
        p.paidAmount.toFixed(2),
        Math.max(0, p.expectedAmount - p.paidAmount).toFixed(2),
        p.status,
      ];
    });
    if (format === 'csv') {
      exportToCsv(`monatsbericht-${reportMonth}.csv`, headers, rows);
    } else {
      exportToPdf(
        `monatsbericht-${reportMonth}.pdf`,
        `Monatsbericht Mieten (${reportMonth})`,
        `${settings.propertyOwnerName}`,
        headers,
        rows
      );
    }
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: 'allgemein', label: 'Allgemein & Updates', icon: Settings },
    { id: 'email', label: 'E-Mail (Gmail)', icon: Mail, adminOnly: true },
    { id: 'backups', label: 'Backups & Exporte', icon: Database, adminOnly: true },
    { id: 'benutzer', label: 'Sicherheit & Benutzer', icon: Shield },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Einstellungen</h2>
          <p className="text-sm text-slate-500">Kompakte Verwaltung für System, Updates, E-Mail-Versand, Backups und Benutzer.</p>
        </div>
      </div>

      {/* Kompakte Tab-Navigation */}
      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm">
        {tabs
          .filter((t) => !t.adminOnly || isAdmin)
          .map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                  active ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
      </div>

      {/* TAB 1: ALLGEMEIN & UPDATES */}
      {activeTab === 'allgemein' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {isAdmin && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                <Settings className="w-4 h-4 text-blue-600" /> Stammdaten & Automatik
              </div>
              <form onSubmit={saveGeneralSettings} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Eigentümer / Bestand Name</label>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    checked={autoBackup}
                    onChange={(e) => setAutoBackup(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Tägliches automatisches Backup aktivieren
                </label>
                {generalMsg && (
                  <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    {generalMsg}
                  </div>
                )}
                <button type="submit" className="rounded-xl bg-slate-800 text-white text-sm font-medium px-4 py-2 hover:bg-slate-900">
                  Speichern
                </button>
              </form>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <RotateCcw className="w-4 h-4 text-blue-600" /> Live-Updates & App-Version
              </div>
              <span className="text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                v{appVersion} · Echtzeit-Sync aktiv
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Live-Synchronisation läuft über diese Server-Adresse:
            </p>
            <code className="block break-all rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
              {`${window.location.origin}/api/events`}
            </code>
            <p className="text-xs text-slate-500">
              Für andere Geräte im selben Netzwerk ersetze „localhost“ durch die lokale IP-Adresse dieses PCs. Für automatische App-Updates muss eine version.json auf einem HTTPS-Server liegen (Felder: version, downloadUrl, notes).
            </p>
            {isAdmin && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={updateFeedUrl}
                  onChange={(e) => setUpdateFeedUrl(e.target.value)}
                  placeholder="https://.../version.json"
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleCheckUpdate}
                  disabled={checkingUpdate}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 disabled:opacity-60 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {checkingUpdate ? 'Prüfe...' : 'Updates suchen'}
                </button>
              </div>
            )}

            {updateResult && (
              <div
                className={`rounded-xl p-3.5 text-xs border space-y-2.5 ${
                  updateResult.updateAvailable
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="font-semibold">{updateResult.message}</div>
                {updateResult.notes && <div className="text-slate-600">{updateResult.notes}</div>}
                {updateResult.updateAvailable && updateResult.downloadUrl && downloadState.status === 'idle' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiRequest<typeof downloadState>('/api/system/download-update', {
                        method: 'POST',
                        body: JSON.stringify({
                          downloadUrl: updateResult.downloadUrl,
                          version: updateResult.latestVersion,
                        }),
                      });
                      setDownloadState(res);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3.5 py-2"
                  >
                    <Download className="w-3.5 h-3.5" /> Update herunterladen ({updateResult.latestVersion})
                  </button>
                )}
              </div>
            )}

            {downloadState.status !== 'idle' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                  <span>
                    {downloadState.status === 'downloading'
                      ? `Lade Update ${downloadState.version || ''}...`
                      : downloadState.status === 'ready'
                      ? `Bereit: ${downloadState.fileName}`
                      : `Fehler: ${downloadState.error || 'Unbekannt'}`}
                  </span>
                  <span>{downloadState.progress} %</span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      downloadState.status === 'error'
                        ? 'bg-rose-500'
                        : downloadState.status === 'ready'
                        ? 'bg-emerald-500'
                        : 'bg-blue-600'
                    }`}
                    style={{ width: `${downloadState.progress}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {formatBytes(downloadState.downloadedBytes)}
                    {downloadState.totalBytes > 0 ? ` / ${formatBytes(downloadState.totalBytes)}` : ''}
                  </span>
                  {downloadState.status === 'ready' && isAdmin && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest('/api/system/install-update', { method: 'POST' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Installieren & neu starten
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: E-MAIL (GMAIL SMTP) */}
      {activeTab === 'email' && isAdmin && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              <Mail className="w-4 h-4 text-blue-600" /> E-Mail-Versand (Gmail SMTP)
            </div>
            <span
              className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${
                settings.smtp?.hasPassword
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {settings.smtp?.hasPassword ? 'App-Passwort hinterlegt' : 'App-Passwort erforderlich'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Für den direkten Versand über <strong>{smtpFromEmail}</strong> benötigen Sie bei Google ein 16-stelliges{' '}
            <strong>App-Passwort</strong> (Google-Konto → Sicherheit → 2-Faktor-Authentifizierung → App-Passwörter).
          </p>
          <form onSubmit={handleSaveSmtp} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Absender-E-Mail</label>
                <input type="email" value={smtpFromEmail} onChange={(e) => setSmtpFromEmail(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Absender-Name</label>
                <input type="text" value={smtpFromName} onChange={(e) => setSmtpFromName(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">SMTP-Benutzername</label>
                <input type="text" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">SMTP-Server</label>
                <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Port (465 = SSL)</label>
                <input type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Gmail App-Passwort {settings.smtp?.hasPassword ? '(gespeichert)' : ''}
                </label>
                <input
                  type="password"
                  value={smtpPassword}
                  onChange={(e) => setSmtpPassword(e.target.value)}
                  placeholder={settings.smtp?.hasPassword ? '•••••••••••• (unverändert)' : '16-stelliges App-Passwort'}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            {smtpMsg && <div className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">{smtpMsg}</div>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="rounded-xl bg-slate-800 text-white text-sm font-medium px-4 py-2 hover:bg-slate-900">
                SMTP speichern
              </button>
              <button
                type="button"
                onClick={handleTestMail}
                disabled={sendingTestMail}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 text-white text-sm font-medium px-4 py-2 hover:bg-blue-700 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {sendingTestMail ? 'Sende...' : 'Test-E-Mail senden'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: BACKUPS & EXPORTE */}
      {activeTab === 'backups' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <Database className="w-4 h-4 text-emerald-600" /> Datensicherung & Backups
              </div>
              <span className="text-xs text-slate-500">
                Letztes: {settings.lastBackupAt ? formatDate(settings.lastBackupAt) : 'Noch keins'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleCreateBackup} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-medium px-3 py-2 hover:bg-emerald-700">
                <Database className="w-3.5 h-3.5" /> Backup erstellen
              </button>
              <a href="/api/backups/download" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs px-3 py-2 hover:bg-slate-50">
                <Download className="w-3.5 h-3.5" /> JSON herunterladen
              </a>
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs px-3 py-2 hover:bg-slate-50">
                <Upload className="w-3.5 h-3.5" /> Wiederherstellen
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleRestoreBackup(f);
                  }}
                />
              </label>
            </div>
            {backups.length > 0 && (
              <div className="text-xs text-slate-600 space-y-1 bg-slate-50 rounded-xl p-3 max-h-36 overflow-y-auto">
                <div className="font-semibold text-slate-700">Gespeicherte Server-Backups:</div>
                {backups.slice(0, 5).map((b) => (
                  <div key={b.fileName} className="flex justify-between">
                    <span className="truncate">{b.fileName}</span>
                    <span className="shrink-0 ml-2">{formatBytes(b.size)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" /> Schnell-Exporte (CSV / PDF)
            </div>
            <div className="space-y-3">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Monatsbericht</span>
                <div className="flex items-center gap-2">
                  <input type="month" value={reportMonth} onChange={(e) => setReportMonth(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white" />
                  <button type="button" onClick={() => exportMonthlyReport('csv')} className="rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100">CSV</button>
                  <button type="button" onClick={() => exportMonthlyReport('pdf')} className="rounded-lg bg-blue-600 text-white px-2.5 py-1 text-xs hover:bg-blue-700">PDF</button>
                </div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Jahresbericht</span>
                <div className="flex items-center gap-2">
                  <input type="number" value={reportYear} onChange={(e) => setReportYear(Number(e.target.value))} className="w-20 rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white" />
                  <button type="button" onClick={() => exportAnnualSummary('csv')} className="rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100">CSV</button>
                  <button type="button" onClick={() => exportAnnualSummary('pdf')} className="rounded-lg bg-blue-600 text-white px-2.5 py-1 text-xs hover:bg-blue-700">PDF</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SICHERHEIT & BENUTZER */}
      {activeTab === 'benutzer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              <KeyRound className="w-4 h-4 text-blue-600" /> Eigenes Passwort ändern
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input type="password" placeholder="Aktuelles Passwort" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              <input type="password" placeholder="Neues Passwort (min. 6 Zeichen)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
              {pwMsg && <p className="text-xs text-blue-700">{pwMsg}</p>}
              <button type="submit" className="rounded-xl bg-blue-600 text-white text-sm font-medium px-4 py-2 hover:bg-blue-700">
                Passwort aktualisieren
              </button>
            </form>
          </div>

          {isAdmin && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <Shield className="w-4 h-4 text-blue-600" /> Benutzer & Rollen
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {users.map((u) => (
                  <div key={u.id} className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                    <div>
                      <strong>{u.name}</strong> ({u.username}) ·{' '}
                      <span className="uppercase font-semibold text-blue-700">{u.role === 'admin' ? 'Verwalter' : 'Leser'}</span>
                    </div>
                    {u.id !== currentUser.id && (
                      <button type="button" onClick={() => handleDeleteUser(u.id)} className="text-rose-600 hover:underline">
                        Löschen
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <form onSubmit={handleCreateUser} className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <input type="text" placeholder="Benutzername / E-Mail" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs" required />
                <input type="text" placeholder="Anzeigename" value={newName} onChange={(e) => setNewName(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs" required />
                <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'admin' | 'leser')} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs bg-white">
                  <option value="leser">Leser (sensible Daten geschützt)</option>
                  <option value="admin">Verwalter (Vollzugriff)</option>
                </select>
                <input type="password" placeholder="Passwort (min. 6)" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs" required />
                <button type="submit" className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 text-white text-xs font-medium py-2 hover:bg-slate-900">
                  <UserPlus className="w-3.5 h-3.5" /> Benutzer anlegen
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

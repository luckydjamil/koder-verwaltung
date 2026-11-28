import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  CalendarClock,
  ChevronDown,
  DoorOpen,
  Euro,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Search,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  Apartment,
  AppSettings,
  AuthUser,
  DocumentItem,
  House,
  Payment,
  RepairTask,
  Tenant,
  UtilityCost,
} from './types';
import { apiRequest } from './utils/api';
import { formatDate } from './utils/format';
import { ToastContainer, type ToastMessage } from './components/UiPrimitives';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { HousesPage } from './pages/HousesPage';
import { ApartmentsPage } from './pages/ApartmentsPage';
import { TenantsPage } from './pages/TenantsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { UtilitiesPage } from './pages/UtilitiesPage';
import { RepairsPage } from './pages/RepairsPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

type TabKey =
  | 'dashboard'
  | 'houses'
  | 'apartments'
  | 'tenants'
  | 'payments'
  | 'utilities'
  | 'repairs'
  | 'documents'
  | 'reports'
  | 'settings';

const PAGE_TITLES: Record<TabKey, string> = {
  dashboard: 'Dashboard',
  houses: 'Häuser',
  apartments: 'Wohnungen',
  tenants: 'Mieter & Mietverträge',
  payments: 'Mietzahlungen',
  utilities: 'Nebenkosten',
  repairs: 'Reparaturen & Aufgaben',
  documents: 'Dokumente & Datenschutz',
  reports: 'Berichte & Exporte',
  settings: 'Einstellungen',
};

interface SearchResults {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  repairs: RepairTask[];
  documents: DocumentItem[];
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [selectedHouseScope, setSelectedHouseScope] = useState<string>('alle');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [houses, setHouses] = useState<House[]>([]);
  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [utilityCosts, setUtilityCosts] = useState<UtilityCost[]>([]);
  const [repairs, setRepairs] = useState<RepairTask[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    propertyOwnerName: 'Hausverwaltung',
    autoBackupEnabled: true,
    sampleDataActive: true,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  function notify(text: string, type: 'success' | 'error' = 'success') {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }

  useEffect(() => {
    void checkAuth();
  }, []);

  useEffect(() => {
    if (!user) {
      setLiveConnected(false);
      return;
    }
    const es = new EventSource('/api/events', { withCredentials: true });
    es.addEventListener('connected', () => setLiveConnected(true));
    es.addEventListener('data-updated', () => {
      void loadAllData();
    });
    es.onerror = () => {
      setLiveConnected(false);
    };
    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [user]);

  async function checkAuth() {
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/me');
      setUser(res.user);
      await loadAllData();
    } catch {
      setUser(null);
    } finally {
      setAuthChecked(true);
    }
  }

  async function loadAllData() {
    const [h, a, t, p, u, r, d, s] = await Promise.all([
      apiRequest<House[]>('/api/houses'),
      apiRequest<Apartment[]>('/api/apartments'),
      apiRequest<Tenant[]>('/api/tenants'),
      apiRequest<Payment[]>('/api/payments'),
      apiRequest<UtilityCost[]>('/api/utility-costs'),
      apiRequest<RepairTask[]>('/api/repairs'),
      apiRequest<DocumentItem[]>('/api/documents'),
      apiRequest<AppSettings>('/api/settings'),
    ]);
    setHouses(h);
    setApartments(a);
    setTenants(t);
    setPayments(p);
    setUtilityCosts(u);
    setRepairs(r);
    setDocuments(d);
    setSettings(s);
  }

  async function handleSearchChange(value: string) {
    setSearchQuery(value);
    if (!value.trim()) {
      setSearchResults(null);
      return;
    }
    const res = await apiRequest<SearchResults>(`/api/search?q=${encodeURIComponent(value.trim())}`);
    setSearchResults(res);
  }

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }

  // Gefilterte Daten nach globaler Hausauswahl in der Seitenleiste
  const scopedHouses = useMemo(
    () => (selectedHouseScope === 'alle' ? houses : houses.filter((h) => h.id === selectedHouseScope)),
    [houses, selectedHouseScope]
  );
  const scopedApts = useMemo(
    () => (selectedHouseScope === 'alle' ? apartments : apartments.filter((a) => a.houseId === selectedHouseScope)),
    [apartments, selectedHouseScope]
  );
  const scopedAptIds = useMemo(() => new Set(scopedApts.map((a) => a.id)), [scopedApts]);
  const scopedTenants = useMemo(
    () => (selectedHouseScope === 'alle' ? tenants : tenants.filter((t) => scopedAptIds.has(t.apartmentId))),
    [tenants, scopedAptIds, selectedHouseScope]
  );
  const scopedPayments = useMemo(
    () => (selectedHouseScope === 'alle' ? payments : payments.filter((p) => scopedAptIds.has(p.apartmentId))),
    [payments, scopedAptIds, selectedHouseScope]
  );
  const scopedUtilities = useMemo(
    () => (selectedHouseScope === 'alle' ? utilityCosts : utilityCosts.filter((u) => u.houseId === selectedHouseScope)),
    [utilityCosts, selectedHouseScope]
  );
  const scopedRepairs = useMemo(
    () => (selectedHouseScope === 'alle' ? repairs : repairs.filter((r) => r.houseId === selectedHouseScope)),
    [repairs, selectedHouseScope]
  );
  const scopedDocs = useMemo(
    () => (selectedHouseScope === 'alle' ? documents : documents.filter((d) => !d.houseId || d.houseId === selectedHouseScope)),
    [documents, selectedHouseScope]
  );

  // Zähler für Seitenleiste & Benachrichtigungen
  const todayIso = new Date().toISOString().slice(0, 10);
  const openPaymentsCount = scopedPayments.filter((p) => p.status === 'ueberfaellig' || p.status === 'offen' || p.status === 'teilweise_bezahlt').length;
  const openRepairsCount = scopedRepairs.filter((r) => r.status !== 'erledigt').length;
  const openDeadlines = useMemo(() => {
    const items: Array<{ id: string; title: string; date: string; tab: TabKey; sub: string }> = [];
    for (const t of scopedTenants) {
      for (const dl of t.deadlines) {
        if (!dl.done) {
          items.push({ id: dl.id, title: dl.title, date: dl.date, tab: 'tenants', sub: `${t.firstName} ${t.lastName}` });
        }
      }
    }
    for (const r of scopedRepairs) {
      if (r.status !== 'erledigt' && r.reminderDate) {
        items.push({ id: r.id, title: r.title, date: r.reminderDate, tab: 'repairs', sub: r.craftsmanName || 'Reparatur' });
      }
    }
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [scopedTenants, scopedRepairs]);

  const urgentDeadlinesCount = openDeadlines.filter((d) => d.date <= todayIso || d.date <= new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)).length;

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Lade Immobilienverwaltung...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLogin={async (u) => {
          setUser(u);
          await loadAllData();
        }}
      />
    );
  }

  const isAdmin = user.role === 'admin';
  const hasSampleData = settings.sampleDataActive || houses.some((h) => h.isSampleData);

  const navGroups: Array<{
    title: string;
    items: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }>;
  }> = [
    {
      title: 'Übersicht',
      items: [{ key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
    },
    {
      title: 'Immobilien',
      items: [
        { key: 'houses', label: 'Häuser', icon: Building2 },
        { key: 'apartments', label: 'Wohnungen', icon: DoorOpen },
        { key: 'tenants', label: 'Mieter', icon: Users, badge: urgentDeadlinesCount || undefined },
      ],
    },
    {
      title: 'Finanzen',
      items: [
        { key: 'payments', label: 'Mietzahlungen', icon: Euro, badge: openPaymentsCount || undefined },
        { key: 'utilities', label: 'Nebenkosten', icon: Receipt },
      ],
    },
    {
      title: 'Verwaltung',
      items: [
        { key: 'repairs', label: 'Reparaturen', icon: Wrench, badge: openRepairsCount || undefined },
        { key: 'documents', label: 'Dokumente', icon: FolderOpen },
        { key: 'reports', label: 'Berichte', icon: FileSpreadsheet },
      ],
    },
  ];

  const renderSidebarContent = (isMobile = false) => (
    <>
      <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-900 text-base truncate">Hausverwaltung</span>
        </div>
        {isMobile && (
          <button type="button" onClick={() => setMobileNavOpen(false)} className="p-1 rounded-lg text-slate-500">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Hausauswahl */}
      <div className="px-3 pt-3 pb-2">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1 mb-1">
          Objekt-Auswahl
        </label>
        <select
          value={selectedHouseScope}
          onChange={(e) => setSelectedHouseScope(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="alle">Alle Häuser ({houses.length})</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </div>

      {/* Gruppierte Navigation */}
      <nav className="flex-1 px-3 py-2 space-y-4 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="px-2 mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      if (isMobile) setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-sm transition ${
                      active
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-600 font-medium hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${
                          active ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Unten: Einstellungen & Benutzerprofil */}
      <div className="p-3 border-t border-slate-200 space-y-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('settings');
            if (isMobile) setMobileNavOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm transition ${
            activeTab === 'settings'
              ? 'bg-blue-50 text-blue-700 font-semibold'
              : 'text-slate-600 font-medium hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Settings className={`w-4 h-4 ${activeTab === 'settings' ? 'text-blue-600' : 'text-slate-400'}`} />
          Einstellungen
        </button>

        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-800 truncate">{user.name}</div>
            <div className="text-[11px] text-slate-500">{isAdmin ? 'Verwalter' : 'Leser'}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
            title="Abmelden"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-72 bg-white h-full shadow-xl flex flex-col z-10">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Vereinfachte Kopfzeile */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100"
              aria-label="Menü öffnen"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{PAGE_TITLES[activeTab]}</h1>
          </div>

          {/* Globale Suche */}
          <div className="flex-1 max-w-md relative hidden sm:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => void handleSearchChange(e.target.value)}
              placeholder="Suche nach Haus, Wohnung, Mieter, Vorgang..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchResults && (
              <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-40 max-h-96 overflow-y-auto space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-500 pb-1 border-b border-slate-100">
                  <span>Suchergebnisse</span>
                  <button type="button" onClick={() => { setSearchQuery(''); setSearchResults(null); }} className="text-blue-600 hover:underline">
                    Schließen
                  </button>
                </div>
                {searchResults.houses.map((h) => (
                  <button key={h.id} type="button" onClick={() => { setActiveTab('houses'); setSearchResults(null); }} className="w-full text-left p-2 rounded-lg hover:bg-slate-50 flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-blue-600" /> <strong>Haus:</strong> {h.name}
                  </button>
                ))}
                {searchResults.apartments.map((a) => (
                  <button key={a.id} type="button" onClick={() => { setActiveTab('apartments'); setSearchResults(null); }} className="w-full text-left p-2 rounded-lg hover:bg-slate-50 flex items-center gap-2">
                    <DoorOpen className="w-3.5 h-3.5 text-emerald-600" /> <strong>Wohnung:</strong> {a.number} ({a.floor})
                  </button>
                ))}
                {searchResults.tenants.map((t) => (
                  <button key={t.id} type="button" onClick={() => { setActiveTab('tenants'); setSearchResults(null); }} className="w-full text-left p-2 rounded-lg hover:bg-slate-50 flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-indigo-600" /> <strong>Mieter:</strong> {t.firstName} {t.lastName}
                  </button>
                ))}
                {searchResults.repairs.map((r) => (
                  <button key={r.id} type="button" onClick={() => { setActiveTab('repairs'); setSearchResults(null); }} className="w-full text-left p-2 rounded-lg hover:bg-slate-50 flex items-center gap-2">
                    <Wrench className="w-3.5 h-3.5 text-amber-600" /> <strong>Vorgang:</strong> {r.title}
                  </button>
                ))}
                {searchResults.documents.map((d) => (
                  <button key={d.id} type="button" onClick={() => { setActiveTab('documents'); setSearchResults(null); }} className="w-full text-left p-2 rounded-lg hover:bg-slate-50 flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-slate-600" /> <strong>Dokument:</strong> {d.title}
                  </button>
                ))}
                {searchResults.houses.length +
                  searchResults.apartments.length +
                  searchResults.tenants.length +
                  searchResults.repairs.length +
                  searchResults.documents.length ===
                  0 && <div className="p-2 text-slate-500">Keine Treffer gefunden.</div>}
              </div>
            )}
          </div>

          {/* Rechte Aktionen: Beispieldaten-Hinweis, Benachrichtigungen, Schnellzugriff */}
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${
                liveConnected
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-500'
              }`}
              title={liveConnected ? 'Echtzeit-Synchronisation aktiv' : 'Verbindung wird hergestellt...'}
            >
              <span className={`w-2 h-2 rounded-full ${liveConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
              Live
            </span>

            {hasSampleData && (
              <span className="hidden xl:inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium px-2.5 py-1 rounded-full">
                <Info className="w-3.5 h-3.5" /> Beispieldaten aktiv
              </span>
            )}

            {/* Benachrichtigungen */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setNotifOpen(!notifOpen); setQuickAddOpen(false); }}
                className="relative p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                title="Fristen & Erinnerungen"
              >
                <Bell className="w-4 h-4" />
                {openDeadlines.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {openDeadlines.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-40 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 pb-1.5 border-b border-slate-100">
                    <span className="flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-blue-600" /> Fristen & Erinnerungen
                    </span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-600">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {openDeadlines.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">Keine offenen Fristen oder Erinnerungen.</p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-1.5">
                      {openDeadlines.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => { setActiveTab(d.tab); setNotifOpen(false); }}
                          className="w-full text-left p-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">{d.title}</div>
                            <div className="text-[11px] text-slate-500 truncate">{d.sub}</div>
                          </div>
                          <span className={`shrink-0 font-semibold ${d.date <= todayIso ? 'text-rose-600' : 'text-blue-700'}`}>
                            {formatDate(d.date)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Schnellzugriff */}
            {isAdmin && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => { setQuickAddOpen(!quickAddOpen); setNotifOpen(false); }}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-2 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" /> Neu <ChevronDown className="w-3 h-3" />
                </button>
                {quickAddOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-40 text-xs">
                    <button
                      type="button"
                      onClick={() => { setActiveTab('tenants'); setQuickAddOpen(false); }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 flex items-center gap-2 text-slate-700"
                    >
                      <Users className="w-3.5 h-3.5 text-blue-600" /> Mieter verwalten
                    </button>
                    <button
                      type="button"
                      onClick={() => { setActiveTab('payments'); setQuickAddOpen(false); }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 flex items-center gap-2 text-slate-700"
                    >
                      <Euro className="w-3.5 h-3.5 text-emerald-600" /> Zahlung erfassen
                    </button>
                    <button
                      type="button"
                      onClick={() => { setActiveTab('repairs'); setQuickAddOpen(false); }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 flex items-center gap-2 text-slate-700"
                    >
                      <Wrench className="w-3.5 h-3.5 text-amber-600" /> Reparatur melden
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {hasSampleData && (
          <div className="xl:hidden bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs text-amber-800 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0" /> Beispieldaten aktiv (fiktive Testdaten)
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              houses={scopedHouses}
              apartments={scopedApts}
              tenants={scopedTenants}
              payments={scopedPayments}
              repairs={scopedRepairs}
              onNavigate={(tab) => setActiveTab(tab as TabKey)}
            />
          )}
          {activeTab === 'houses' && (
            <HousesPage houses={houses} apartments={apartments} documents={documents} isAdmin={isAdmin} onRefresh={loadAllData} />
          )}
          {activeTab === 'apartments' && (
            <ApartmentsPage houses={houses} apartments={scopedApts} tenants={tenants} isAdmin={isAdmin} onRefresh={loadAllData} onNotify={notify} />
          )}
          {activeTab === 'tenants' && (
            <TenantsPage houses={houses} apartments={scopedApts} tenants={scopedTenants} payments={scopedPayments} documents={documents} isAdmin={isAdmin} onRefresh={loadAllData} />
          )}
          {activeTab === 'payments' && (
            <PaymentsPage houses={houses} apartments={scopedApts} tenants={tenants} payments={scopedPayments} isAdmin={isAdmin} onRefresh={loadAllData} />
          )}
          {activeTab === 'utilities' && (
            <UtilitiesPage houses={scopedHouses} apartments={scopedApts} utilityCosts={scopedUtilities} documents={documents} isAdmin={isAdmin} onRefresh={loadAllData} />
          )}
          {activeTab === 'repairs' && (
            <RepairsPage houses={houses} apartments={scopedApts} repairs={scopedRepairs} documents={documents} isAdmin={isAdmin} onRefresh={loadAllData} onNotify={notify} />
          )}
          {activeTab === 'documents' && (
            <DocumentsPage houses={houses} apartments={scopedApts} tenants={tenants} documents={scopedDocs} isAdmin={isAdmin} onRefresh={loadAllData} onNotify={notify} />
          )}
          {activeTab === 'reports' && (
            <ReportsPage
              houses={scopedHouses}
              apartments={scopedApts}
              tenants={scopedTenants}
              payments={scopedPayments}
              utilityCosts={scopedUtilities}
              repairs={scopedRepairs}
              settings={settings}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsPage
              currentUser={user}
              houses={houses}
              apartments={apartments}
              payments={payments}
              utilityCosts={utilityCosts}
              repairs={repairs}
              settings={settings}
              onRefresh={loadAllData}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}

export default App;

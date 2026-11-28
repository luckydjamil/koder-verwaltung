import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  DoorOpen,
  Edit2,
  Euro,
  ExternalLink,
  FileText,
  FileWarning,
  Mail,
  PanelRightOpen,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  Apartment,
  DeadlineReminder,
  DepositStatus,
  DocumentItem,
  House,
  Payment,
  Tenant,
} from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDate } from '../utils/format';
import { Badge, Modal, PaymentStatusBadge } from '../components/UiPrimitives';

interface TenantsPageProps {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  payments: Payment[];
  documents: DocumentItem[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

type ContractStatus = 'aktiv' | 'befristet' | 'bald_auslaufend' | 'beendet';
type SortField = 'name' | 'apartment' | 'rent' | 'leaseStart' | 'nextDeadline';

function getContractStatus(tenant: Tenant, todayIso: string): ContractStatus {
  if (!tenant.leaseEnd) return 'aktiv';
  if (tenant.leaseEnd < todayIso) return 'beendet';
  const diffDays = Math.ceil((new Date(tenant.leaseEnd).getTime() - new Date(todayIso).getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 90) return 'bald_auslaufend';
  return 'befristet';
}

function getDeadlineUrgency(dateStr: string, todayIso: string): 'overdue' | 'soon' | 'normal' {
  if (dateStr < todayIso) return 'overdue';
  const diffDays = Math.ceil((new Date(dateStr).getTime() - new Date(todayIso).getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 14) return 'soon';
  return 'normal';
}

function ContractStatusBadge({ status }: { status: ContractStatus }) {
  if (status === 'aktiv') return <Badge variant="success">Aktiv (unbefristet)</Badge>;
  if (status === 'befristet') return <Badge variant="info">Befristet</Badge>;
  if (status === 'bald_auslaufend') return <Badge variant="warning">Läuft bald ab</Badge>;
  return <Badge variant="danger">Beendet</Badge>;
}

function DepositStatusBadge({ status }: { status: DepositStatus }) {
  if (status === 'bezahlt') return <Badge variant="success">Bezahlt</Badge>;
  if (status === 'teilweise') return <Badge variant="warning">Teilweise</Badge>;
  if (status === 'offen') return <Badge variant="danger">Offen</Badge>;
  return <Badge variant="neutral">Zurückgezahlt</Badge>;
}

function DeadlinePill({ deadline, todayIso }: { deadline: DeadlineReminder; todayIso: string }) {
  const urgency = getDeadlineUrgency(deadline.date, todayIso);
  const styles =
    urgency === 'overdue'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : urgency === 'soon'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium max-w-full ${styles}`}>
      {urgency === 'overdue' ? (
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
      ) : urgency === 'soon' ? (
        <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
      ) : (
        <CalendarClock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
      )}
      <span className="truncate">{deadline.title}</span>
      <span className="shrink-0 opacity-80">· {formatDate(deadline.date)}</span>
    </div>
  );
}

export function TenantsPage({
  houses,
  apartments,
  tenants,
  payments,
  documents,
  isAdmin,
  onRefresh,
}: TenantsPageProps) {
  const todayIso = new Date().toISOString().slice(0, 10);

  // Suche, Filter & Sortierung
  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState('alle');
  const [contractFilter, setContractFilter] = useState<'alle' | ContractStatus>('alle');
  const [deadlineFilter, setDeadlineFilter] = useState<'alle' | 'offen' | 'dringend' | 'ohne_vertrag'>('alle');
  const [sortField, setSortField] = useState<SortField>('apartment');
  const [sortAsc, setSortAsc] = useState(true);

  // Detail-Seitenpanel
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [panelDeadlineTitle, setPanelDeadlineTitle] = useState('');
  const [panelDeadlineDate, setPanelDeadlineDate] = useState('');

  // Erstellen / Bearbeiten Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Tenant | null>(null);
  const [apartmentId, setApartmentId] = useState(apartments[0]?.id ?? '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [leaseStart, setLeaseStart] = useState('');
  const [leaseEnd, setLeaseEnd] = useState('');
  const [coldRent, setColdRent] = useState('700');
  const [utilityPrepayment, setUtilityPrepayment] = useState('180');
  const [depositAmount, setDepositAmount] = useState('2100');
  const [depositStatus, setDepositStatus] = useState<DepositStatus>('bezahlt');
  const [notes, setNotes] = useState('');
  const [deadlines, setDeadlines] = useState<DeadlineReminder[]>([]);
  const [newDlTitle, setNewDlTitle] = useState('');
  const [newDlDate, setNewDlDate] = useState('');

  // Aufbereitete Mieterdaten
  const enrichedTenants = useMemo(() => {
    return tenants.map((t) => {
      const apt = apartments.find((a) => a.id === t.apartmentId);
      const house = houses.find((h) => h.id === apt?.houseId);
      const tenantDocs = documents.filter((d) => d.tenantId === t.id);
      const hasLeaseDoc = tenantDocs.some((d) => d.category === 'mietvertrag');
      const openDeadlines = t.deadlines
        .filter((d) => !d.done)
        .sort((a, b) => a.date.localeCompare(b.date));
      const nextDeadline = openDeadlines[0] ?? null;
      const hasUrgentDeadline = openDeadlines.some((d) => getDeadlineUrgency(d.date, todayIso) !== 'normal');
      const contractStatus = getContractStatus(t, todayIso);
      const totalRent = t.coldRent + t.utilityPrepayment;

      return {
        tenant: t,
        apt,
        house,
        tenantDocs,
        hasLeaseDoc,
        openDeadlines,
        nextDeadline,
        hasUrgentDeadline,
        contractStatus,
        totalRent,
      };
    });
  }, [tenants, apartments, houses, documents, todayIso]);

  // Kennzahlen
  const freeApartmentsCount = apartments.filter((a) => a.status === 'frei').length;
  const openDeadlinesCount = enrichedTenants.reduce((sum, item) => sum + item.openDeadlines.length, 0);
  const urgentDeadlinesCount = enrichedTenants.reduce(
    (sum, item) => sum + item.openDeadlines.filter((d) => getDeadlineUrgency(d.date, todayIso) !== 'normal').length,
    0
  );
  const missingLeaseDocsCount = enrichedTenants.filter((item) => !item.hasLeaseDoc).length;

  // Filtern & Sortieren
  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedTenants.filter((item) => {
      if (houseFilter !== 'alle' && item.house?.id !== houseFilter) return false;
      if (contractFilter !== 'alle' && item.contractStatus !== contractFilter) return false;
      if (deadlineFilter === 'offen' && item.openDeadlines.length === 0) return false;
      if (deadlineFilter === 'dringend' && !item.hasUrgentDeadline) return false;
      if (deadlineFilter === 'ohne_vertrag' && item.hasLeaseDoc) return false;

      if (q) {
        const haystack = [
          item.tenant.firstName,
          item.tenant.lastName,
          item.apt?.number ?? '',
          item.house?.name ?? '',
          item.house?.address ?? '',
          item.house?.zipCity ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = `${a.tenant.lastName} ${a.tenant.firstName}`.localeCompare(`${b.tenant.lastName} ${b.tenant.firstName}`, 'de');
      } else if (sortField === 'apartment') {
        cmp = (a.apt?.number ?? '').localeCompare(b.apt?.number ?? '', 'de');
      } else if (sortField === 'rent') {
        cmp = a.totalRent - b.totalRent;
      } else if (sortField === 'leaseStart') {
        cmp = a.tenant.leaseStart.localeCompare(b.tenant.leaseStart);
      } else if (sortField === 'nextDeadline') {
        const da = a.nextDeadline?.date ?? '9999-12-31';
        const db = b.nextDeadline?.date ?? '9999-12-31';
        cmp = da.localeCompare(db);
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [enrichedTenants, houseFilter, contractFilter, deadlineFilter, search, sortField, sortAsc]);

  const selectedItem = enrichedTenants.find((item) => item.tenant.id === selectedTenantId) ?? null;
  const selectedTenantPayments = useMemo(() => {
    if (!selectedItem) return [];
    return payments
      .filter((p) => p.tenantId === selectedItem.tenant.id || p.apartmentId === selectedItem.tenant.apartmentId)
      .sort((a, b) => b.month.localeCompare(a.month));
  }, [payments, selectedItem]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  }

  function resetFilters() {
    setSearch('');
    setHouseFilter('alle');
    setContractFilter('alle');
    setDeadlineFilter('alle');
  }

  function openCreate() {
    setEditing(null);
    const preferredApt = apartments.find((a) => a.status === 'frei') ?? apartments[0];
    setApartmentId(preferredApt?.id ?? '');
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setEmergencyContact('');
    setLeaseStart(todayIso);
    setLeaseEnd('');
    setColdRent(String(preferredApt?.coldRent ?? 700));
    setUtilityPrepayment(String(preferredApt?.utilityPrepayment ?? 180));
    setDepositAmount(String((preferredApt?.coldRent ?? 700) * 3));
    setDepositStatus('offen');
    setNotes('');
    setDeadlines([]);
    setModalOpen(true);
  }

  function openEdit(t: Tenant) {
    setEditing(t);
    setApartmentId(t.apartmentId);
    setFirstName(t.firstName);
    setLastName(t.lastName);
    setEmail(t.email);
    setPhone(t.phone);
    setEmergencyContact(t.emergencyContact ?? '');
    setLeaseStart(t.leaseStart);
    setLeaseEnd(t.leaseEnd ?? '');
    setColdRent(String(t.coldRent));
    setUtilityPrepayment(String(t.utilityPrepayment));
    setDepositAmount(String(t.depositAmount));
    setDepositStatus(t.depositStatus);
    setNotes(t.notes);
    setDeadlines(t.deadlines ?? []);
    setModalOpen(true);
  }

  function addModalDeadline() {
    if (!newDlTitle.trim() || !newDlDate) return;
    setDeadlines((prev) => [
      ...prev,
      { id: `dl-${Date.now()}`, title: newDlTitle.trim(), date: newDlDate, done: false },
    ]);
    setNewDlTitle('');
    setNewDlDate('');
  }

  async function handlePanelAddDeadline(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedItem || !isAdmin || !panelDeadlineTitle.trim() || !panelDeadlineDate) return;
    const updated = [
      ...selectedItem.tenant.deadlines,
      { id: `dl-${Date.now()}`, title: panelDeadlineTitle.trim(), date: panelDeadlineDate, done: false },
    ];
    await apiRequest(`/api/tenants/${selectedItem.tenant.id}`, {
      method: 'PUT',
      body: JSON.stringify({ deadlines: updated }),
    });
    setPanelDeadlineTitle('');
    setPanelDeadlineDate('');
    await onRefresh();
  }

  async function toggleDeadlineDone(tenant: Tenant, dlId: string) {
    if (!isAdmin) return;
    const updated = tenant.deadlines.map((d) => (d.id === dlId ? { ...d, done: !d.done } : d));
    await apiRequest(`/api/tenants/${tenant.id}`, {
      method: 'PUT',
      body: JSON.stringify({ deadlines: updated }),
    });
    await onRefresh();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      apartmentId,
      firstName,
      lastName,
      email,
      phone,
      emergencyContact,
      leaseStart,
      leaseEnd: leaseEnd || undefined,
      coldRent: Number(coldRent),
      utilityPrepayment: Number(utilityPrepayment),
      depositAmount: Number(depositAmount),
      depositStatus,
      notes,
      deadlines,
    };
    if (editing) {
      await apiRequest(`/api/tenants/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiRequest('/api/tenants', { method: 'POST', body: JSON.stringify(payload) });
    }
    setModalOpen(false);
    await onRefresh();
  }

  async function handleDelete(id: string) {
    if (!confirm('Diesen Mieter wirklich entfernen?')) return;
    await apiRequest(`/api/tenants/${id}`, { method: 'DELETE' });
    if (selectedTenantId === id) setSelectedTenantId(null);
    await onRefresh();
  }

  async function handleUpload(tenant: Tenant, file: File, category: 'mietvertrag' | 'sonstiges' = 'mietvertrag') {
    const apt = apartments.find((a) => a.id === tenant.apartmentId);
    const form = new FormData();
    form.append('file', file);
    form.append('title', file.name);
    form.append('category', category);
    form.append('entityType', 'tenant');
    form.append('entityId', tenant.id);
    if (apt) {
      form.append('houseId', apt.houseId);
      form.append('apartmentId', apt.id);
    }
    form.append('tenantId', tenant.id);
    form.append('sensitive', 'true');
    await apiRequest('/api/documents/upload', { method: 'POST', body: form });
    await onRefresh();
  }

  const hasActiveFilters =
    search.trim() !== '' || houseFilter !== 'alle' || contractFilter !== 'alle' || deadlineFilter !== 'alle';

  return (
    <div className="space-y-5">
      {/* Kopfbereich */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Mieter & Mietverträge</h2>
          <p className="text-sm text-slate-500">
            Kompakte Übersicht aller Mietverhältnisse, Kautionen, Fristen und Vertragsdokumente.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 shadow-sm transition"
          >
            <Plus className="w-4 h-4" /> Neuen Mieter anlegen
          </button>
        )}
      </div>

      {/* Kennzahlen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Aktive Mieter</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{tenants.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">in {apartments.length} Wohnungen</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Freie Wohnungen</span>
            <DoorOpen className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{freeApartmentsCount}</div>
          <div className="text-xs text-slate-500 mt-0.5">sofort vermietbar</div>
        </div>

        <button
          type="button"
          onClick={() => setDeadlineFilter(deadlineFilter === 'offen' ? 'alle' : 'offen')}
          className={`text-left bg-white rounded-2xl border px-4 py-3.5 shadow-sm transition ${
            deadlineFilter === 'offen' ? 'border-amber-400 ring-2 ring-amber-100' : 'border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Offene Fristen</span>
            <CalendarClock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{openDeadlinesCount}</div>
          <div className="text-xs text-amber-700 mt-0.5">
            {urgentDeadlinesCount > 0 ? `${urgentDeadlinesCount} dringend / überfällig` : 'Keine dringenden'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDeadlineFilter(deadlineFilter === 'ohne_vertrag' ? 'alle' : 'ohne_vertrag')}
          className={`text-left bg-white rounded-2xl border px-4 py-3.5 shadow-sm transition ${
            deadlineFilter === 'ohne_vertrag' ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Fehlende Verträge</span>
            <FileWarning className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{missingLeaseDocsCount}</div>
          <div className="text-xs text-slate-500 mt-0.5">ohne hochgeladenen Mietvertrag</div>
        </button>
      </div>

      {/* Such- & Filterleiste */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Suche nach Name, Haus, Adresse oder Wohnungsnr...."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={houseFilter}
            onChange={(e) => setHouseFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="alle">Alle Häuser</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>

          <select
            value={contractFilter}
            onChange={(e) => setContractFilter(e.target.value as 'alle' | ContractStatus)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="alle">Alle Vertragsstatus</option>
            <option value="aktiv">Aktiv (unbefristet)</option>
            <option value="befristet">Befristet</option>
            <option value="bald_auslaufend">Läuft bald ab</option>
            <option value="beendet">Beendet</option>
          </select>

          <select
            value={deadlineFilter}
            onChange={(e) => setDeadlineFilter(e.target.value as 'alle' | 'offen' | 'dringend' | 'ohne_vertrag')}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="alle">Alle Fristen</option>
            <option value="offen">Mit offenen Fristen</option>
            <option value="dringend">Überfällig / Bald fällig</option>
            <option value="ohne_vertrag">Fehlender Mietvertrag</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-blue-600 hover:underline px-2 py-1"
            >
              Zurücksetzen
            </button>
          )}
        </div>
      </div>

      {/* Leerzustand */}
      {tenants.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-800">Noch keine Mieter vorhanden</div>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Legen Sie Ihren ersten Mieter an oder laden Sie in den Einstellungen die fiktiven Beispieldaten für 2 Häuser und 11 Wohnungen.
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2"
            >
              <Plus className="w-4 h-4" /> Neuen Mieter anlegen
            </button>
          )}
        </div>
      ) : filteredTenants.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <div className="font-semibold text-slate-800">Keine passenden Mieter gefunden</div>
          <p className="text-sm text-slate-500">Passen Sie Ihre Suchbegriffe oder Filterkriterien an.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            Alle Filter zurücksetzen
          </button>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Tabelle */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Mieter <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort('apartment')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Haus & Wohnung <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('rent')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Miete (Gesamt) <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort('leaseStart')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Vertragsstatus <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Kaution</th>
                  <th className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort('nextDeadline')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Nächste Frist <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTenants.map((item) => {
                  const { tenant, apt, house, hasLeaseDoc, nextDeadline, contractStatus, totalRent } = item;
                  const isSelected = selectedTenantId === tenant.id;
                  return (
                    <tr
                      key={tenant.id}
                      onClick={() => setSelectedTenantId(tenant.id)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {tenant.firstName} {tenant.lastName}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                          {!hasLeaseDoc && (
                            <span className="text-rose-600 font-medium inline-flex items-center gap-1">
                              <FileWarning className="w-3 h-3" /> Vertrag fehlt
                            </span>
                          )}
                          {hasLeaseDoc && (
                            <span className="text-emerald-700 inline-flex items-center gap-1">
                              <FileText className="w-3 h-3" /> {item.tenantDocs.length} Dok.
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{apt?.number ?? '–'}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[200px]">
                          {house?.name ?? '–'}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="font-semibold text-slate-900">{formatCurrency(totalRent)}</div>
                        <div className="text-xs text-slate-500">
                          {formatCurrency(tenant.coldRent)} + {formatCurrency(tenant.utilityPrepayment)} NK
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <ContractStatusBadge status={contractStatus} />
                        <div className="text-xs text-slate-500 mt-1">
                          ab {formatDate(tenant.leaseStart)}
                          {tenant.leaseEnd ? ` bis ${formatDate(tenant.leaseEnd)}` : ''}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <DepositStatusBadge status={tenant.depositStatus} />
                        <div className="text-xs text-slate-500 mt-1">{formatCurrency(tenant.depositAmount)}</div>
                      </td>

                      <td className="px-4 py-3 max-w-[220px]">
                        {nextDeadline ? (
                          <DeadlinePill deadline={nextDeadline} todayIso={todayIso} />
                        ) : (
                          <span className="text-xs text-slate-400">Keine offenen Fristen</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedTenantId(tenant.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg"
                            title="Details öffnen"
                          >
                            <PanelRightOpen className="w-3.5 h-3.5" /> Öffnen
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(tenant)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                                title="Bearbeiten"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(tenant.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                                title="Löschen"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile kompakte Mieter-Karten */}
          <div className="md:hidden space-y-3">
            {filteredTenants.map((item) => {
              const { tenant, apt, house, nextDeadline, contractStatus, totalRent, hasLeaseDoc } = item;
              return (
                <div
                  key={tenant.id}
                  onClick={() => setSelectedTenantId(tenant.id)}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 active:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {tenant.firstName} {tenant.lastName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {apt?.number} · {house?.name}
                      </div>
                    </div>
                    <ContractStatusBadge status={contractStatus} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-slate-50 rounded-xl p-2.5 text-xs">
                    <div>
                      <div className="text-slate-500">Gesamtmiete</div>
                      <div className="font-semibold text-slate-900">{formatCurrency(totalRent)}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatCurrency(tenant.coldRent)} + {formatCurrency(tenant.utilityPrepayment)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Kaution</div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="font-semibold text-slate-900">{formatCurrency(tenant.depositAmount)}</span>
                        <DepositStatusBadge status={tenant.depositStatus} />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {nextDeadline ? (
                      <DeadlinePill deadline={nextDeadline} todayIso={todayIso} />
                    ) : (
                      <span className="text-xs text-slate-400">Keine offenen Fristen</span>
                    )}
                    {!hasLeaseDoc && (
                      <span className="text-xs text-rose-600 font-medium inline-flex items-center gap-1">
                        <FileWarning className="w-3.5 h-3.5" /> Vertrag fehlt
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setSelectedTenantId(tenant.id)}
                      className="text-xs font-medium text-blue-600 px-2.5 py-1.5 rounded-lg bg-blue-50"
                    >
                      Details öffnen
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => openEdit(tenant)}
                        className="text-xs font-medium text-slate-700 px-2.5 py-1.5 rounded-lg bg-slate-100"
                      >
                        Bearbeiten
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Detail-Seitenpanel (Slide-Over Drawer) */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="flex-1" onClick={() => setSelectedTenantId(null)} />
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            {/* Panel-Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                    <Building2 className="w-3 h-3" /> {selectedItem.apt?.number} · {selectedItem.house?.name.split('–')[0].trim()}
                  </span>
                  <ContractStatusBadge status={selectedItem.contractStatus} />
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1.5">
                  {selectedItem.tenant.firstName} {selectedItem.tenant.lastName}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedItem.tenant)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium px-3 py-1.5"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Bearbeiten
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedTenantId(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Panel-Inhalt */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 1. Kontakt & 2. Mietvertrag nebeneinander */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <section className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kontakt</div>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedItem.tenant.email || 'Keine E-Mail hinterlegt'}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{selectedItem.tenant.phone || 'Kein Telefon hinterlegt'}</span>
                    </div>
                    {selectedItem.tenant.emergencyContact && (
                      <div className="flex items-start gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100">
                        <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>Notfall: {selectedItem.tenant.emergencyContact}</span>
                      </div>
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mietvertrag</div>
                  <div className="space-y-1.5 text-sm text-slate-700">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Mietbeginn:</span>
                      <span className="font-medium">{formatDate(selectedItem.tenant.leaseStart)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Mietende:</span>
                      <span className="font-medium">
                        {selectedItem.tenant.leaseEnd ? formatDate(selectedItem.tenant.leaseEnd) : 'Unbefristet'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Wohnung:</span>
                      <span className="font-medium">
                        {selectedItem.apt?.number} ({selectedItem.apt?.areaSqm} m²)
                      </span>
                    </div>
                  </div>
                  {selectedItem.tenant.notes && (
                    <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-2 border border-slate-100">
                      {selectedItem.tenant.notes}
                    </p>
                  )}
                </section>
              </div>

              {/* 3. Miete & Kaution */}
              <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Euro className="w-3.5 h-3.5" /> Miete & Kaution
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-3 text-sm">
                  <div>
                    <div className="text-xs text-slate-500">Kaltmiete</div>
                    <div className="font-semibold text-slate-900">{formatCurrency(selectedItem.tenant.coldRent)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Nebenkosten</div>
                    <div className="font-semibold text-slate-900">{formatCurrency(selectedItem.tenant.utilityPrepayment)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Gesamtmiete</div>
                    <div className="font-bold text-blue-700">{formatCurrency(selectedItem.totalRent)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Kaution</div>
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      {formatCurrency(selectedItem.tenant.depositAmount)}
                      <DepositStatusBadge status={selectedItem.tenant.depositStatus} />
                    </div>
                  </div>
                </div>
              </section>

              {/* 4. Zahlungen */}
              <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Zahlungen (letzte Monate)</span>
                  <span className="text-xs text-slate-500">{selectedTenantPayments.length} Einträge</span>
                </div>
                {selectedTenantPayments.length === 0 ? (
                  <p className="text-xs text-slate-500">Noch keine Mietzahlungen für diesen Mieter erfasst.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                    {selectedTenantPayments.slice(0, 5).map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-white">
                        <div>
                          <span className="font-semibold text-slate-900">{p.month}</span>
                          <span className="text-slate-500 ml-2">
                            {formatCurrency(p.paidAmount)} / {formatCurrency(p.expectedAmount)}
                          </span>
                        </div>
                        <PaymentStatusBadge status={p.status} />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 5. Fristen & Erinnerungen */}
              <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Fristen & Erinnerungen ({selectedItem.openDeadlines.length} offen)
                  </span>
                </div>
                {selectedItem.tenant.deadlines.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Keine Fristen oder Erinnerungen hinterlegt.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedItem.tenant.deadlines.map((dl) => {
                      const urgency = getDeadlineUrgency(dl.date, todayIso);
                      const rowStyle = dl.done
                        ? 'bg-slate-50 text-slate-400 line-through border-slate-100'
                        : urgency === 'overdue'
                        ? 'bg-rose-50 text-rose-900 border-rose-200'
                        : urgency === 'soon'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-slate-50 text-slate-800 border-slate-200';
                      return (
                        <button
                          key={dl.id}
                          type="button"
                          onClick={() => void toggleDeadlineDone(selectedItem.tenant, dl.id)}
                          className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs border transition ${rowStyle}`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            {dl.done ? <CheckSquare className="w-4 h-4 shrink-0" /> : <Square className="w-4 h-4 shrink-0" />}
                            <span className="truncate font-medium">{dl.title}</span>
                          </span>
                          <span className="font-semibold shrink-0">{formatDate(dl.date)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {isAdmin && (
                  <form onSubmit={handlePanelAddDeadline} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Neue Frist / Erinnerung..."
                      value={panelDeadlineTitle}
                      onChange={(e) => setPanelDeadlineTitle(e.target.value)}
                      className="sm:col-span-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                      required
                    />
                    <input
                      type="date"
                      value={panelDeadlineDate}
                      onChange={(e) => setPanelDeadlineDate(e.target.value)}
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                      required
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium px-3 py-1.5"
                    >
                      + Frist speichern
                    </button>
                  </form>
                )}
              </section>

              {/* 6. Dokumente */}
              <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Dokumente & Mietvertrag ({selectedItem.tenantDocs.length})
                  </span>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg">
                        <Upload className="w-3.5 h-3.5" /> Mietvertrag
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUpload(selectedItem.tenant, f, 'mietvertrag');
                          }}
                        />
                      </label>
                      <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg">
                        <Upload className="w-3.5 h-3.5" /> Weiteres Dok.
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUpload(selectedItem.tenant, f, 'sonstiges');
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {selectedItem.tenantDocs.length === 0 ? (
                  <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center gap-2">
                    <FileWarning className="w-4 h-4 shrink-0" /> Noch kein Mietvertrag oder Dokument hochgeladen.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedItem.tenantDocs.map((d) => (
                      <a
                        key={d.id}
                        href={`/api/documents/${d.id}/file`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-medium text-slate-800 truncate">{d.title}</span>
                          <Badge variant="neutral">{d.category === 'mietvertrag' ? 'Mietvertrag' : 'Dokument'}</Badge>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Mieter anlegen / bearbeiten */}
      <Modal open={modalOpen} title={editing ? 'Mieter bearbeiten' : 'Neuen Mieter anlegen'} onClose={() => setModalOpen(false)} wide>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Wohnung</label>
              <select
                value={apartmentId}
                onChange={(e) => {
                  const id = e.target.value;
                  setApartmentId(id);
                  const apt = apartments.find((a) => a.id === id);
                  if (apt && !editing) {
                    setColdRent(String(apt.coldRent));
                    setUtilityPrepayment(String(apt.utilityPrepayment));
                    setDepositAmount(String(apt.coldRent * 3));
                  }
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {apartments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.number} ({houses.find((h) => h.id === a.houseId)?.name.split('–')[0].trim()})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Vorname</label>
              <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} required className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nachname</label>
              <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} required className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">E-Mail</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Telefon</label>
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Notfallkontakt</label>
              <input type="text" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mietbeginn</label>
              <input type="date" value={leaseStart} onChange={(e) => setLeaseStart(e.target.value)} required className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mietende (optional)</label>
              <input type="date" value={leaseEnd} onChange={(e) => setLeaseEnd(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kaltmiete (€)</label>
              <input type="number" step="0.01" value={coldRent} onChange={(e) => setColdRent(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nebenkosten (€)</label>
              <input type="number" step="0.01" value={utilityPrepayment} onChange={(e) => setUtilityPrepayment(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kaution (€)</label>
              <input type="number" step="0.01" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kautionsstatus</label>
              <select value={depositStatus} onChange={(e) => setDepositStatus(e.target.value as DepositStatus)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="bezahlt">Bezahlt</option>
                <option value="teilweise">Teilweise bezahlt</option>
                <option value="offen">Offen</option>
                <option value="zurueckgezahlt">Zurückgezahlt</option>
              </select>
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-200">
            <div className="text-sm font-semibold text-slate-800">Fristen & Erinnerungen</div>
            {deadlines.map((d) => (
              <div key={d.id} className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-lg border border-slate-200">
                <span>{d.title} ({formatDate(d.date)})</span>
                <button type="button" onClick={() => setDeadlines((prev) => prev.filter((x) => x.id !== d.id))} className="text-rose-600 hover:underline">
                  Entfernen
                </button>
              </div>
            ))}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="text" placeholder="Frist / Erinnerung..." value={newDlTitle} onChange={(e) => setNewDlTitle(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input type="date" value={newDlDate} onChange={(e) => setNewDlDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <button type="button" onClick={addModalDeadline} className="rounded-lg bg-slate-800 text-white text-xs px-3 py-1.5 hover:bg-slate-900">
                + Frist hinzufügen
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notizen</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Abbrechen
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
              Speichern
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

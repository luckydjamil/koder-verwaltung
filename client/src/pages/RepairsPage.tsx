import React, { useState } from 'react';
import {
  Bell,
  Calendar,
  Edit2,
  FileText,
  MessageSquarePlus,
  PanelRightOpen,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { Apartment, DocumentItem, House, RepairStatus, RepairTask, RepairUrgency } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDate } from '../utils/format';
import { Badge, Modal, RepairStatusBadge, RepairUrgencyBadge } from '../components/UiPrimitives';

interface RepairsPageProps {
  houses: House[];
  apartments: Apartment[];
  repairs: RepairTask[];
  documents: DocumentItem[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export function RepairsPage({ houses, apartments, repairs, documents, isAdmin, onRefresh, onNotify }: RepairsPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('alle');
  const [urgencyFilter, setUrgencyFilter] = useState('alle');
  const [selectedRepairId, setSelectedRepairId] = useState<string | null>(null);
  const [historyNote, setHistoryNote] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RepairTask | null>(null);

  const [houseId, setHouseId] = useState(houses[0]?.id ?? '');
  const [apartmentId, setApartmentId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<RepairUrgency>('mittel');
  const [status, setStatus] = useState<RepairStatus>('offen');
  const [craftsmanName, setCraftsmanName] = useState('');
  const [craftsmanPhone, setCraftsmanPhone] = useState('');
  const [craftsmanEmail, setCraftsmanEmail] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [actualCost, setActualCost] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [appointmentDate, setAppointmentDate] = useState('');
  const [reminderDate, setReminderDate] = useState('');

  const q = search.trim().toLowerCase();
  const filtered = repairs.filter((r) => {
    if (statusFilter !== 'alle' && r.status !== statusFilter) return false;
    if (urgencyFilter !== 'alle' && r.urgency !== urgencyFilter) return false;
    if (q) {
      const apt = apartments.find((a) => a.id === r.apartmentId);
      const house = houses.find((h) => h.id === r.houseId);
      const hay = `${r.title} ${r.description} ${r.craftsmanName} ${apt?.number ?? ''} ${house?.name ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const selectedRepair = repairs.find((r) => r.id === selectedRepairId) ?? null;

  function openCreate() {
    setEditing(null);
    setHouseId(houses[0]?.id ?? '');
    setApartmentId('');
    setTitle('');
    setDescription('');
    setUrgency('mittel');
    setStatus('offen');
    setCraftsmanName('');
    setCraftsmanPhone('');
    setCraftsmanEmail('');
    setEstimatedCost('');
    setActualCost('');
    setDueDate('');
    setAppointmentDate('');
    setReminderDate('');
    setModalOpen(true);
  }

  function openEdit(r: RepairTask) {
    setEditing(r);
    setHouseId(r.houseId);
    setApartmentId(r.apartmentId ?? '');
    setTitle(r.title);
    setDescription(r.description);
    setUrgency(r.urgency);
    setStatus(r.status);
    setCraftsmanName(r.craftsmanName);
    setCraftsmanPhone(r.craftsmanPhone);
    setCraftsmanEmail(r.craftsmanEmail ?? '');
    setEstimatedCost(r.estimatedCost !== undefined ? String(r.estimatedCost) : '');
    setActualCost(r.actualCost !== undefined ? String(r.actualCost) : '');
    setDueDate(r.dueDate ?? '');
    setAppointmentDate(r.appointmentDate ?? '');
    setReminderDate(r.reminderDate ?? '');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      houseId,
      apartmentId: apartmentId || undefined,
      title,
      description,
      urgency,
      status,
      craftsmanName,
      craftsmanPhone,
      craftsmanEmail: craftsmanEmail || undefined,
      estimatedCost: estimatedCost ? Number(estimatedCost) : undefined,
      actualCost: actualCost ? Number(actualCost) : undefined,
      dueDate: dueDate || undefined,
      appointmentDate: appointmentDate || undefined,
      reminderDate: reminderDate || undefined,
    };
    if (editing) {
      await apiRequest(`/api/repairs/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      onNotify?.('Vorgang aktualisiert.');
    } else {
      await apiRequest('/api/repairs', { method: 'POST', body: JSON.stringify(payload) });
      onNotify?.('Reparatur / Aufgabe angelegt.');
    }
    setModalOpen(false);
    await onRefresh();
  }

  async function addHistoryNote(repairId: string) {
    if (!historyNote.trim()) return;
    await apiRequest(`/api/repairs/${repairId}/history`, {
      method: 'POST',
      body: JSON.stringify({ note: historyNote.trim() }),
    });
    setHistoryNote('');
    onNotify?.('Verlaufsnotiz gespeichert.');
    await onRefresh();
  }

  async function handleUpload(repair: RepairTask, file: File) {
    const form = new FormData();
    form.append('file', file);
    form.append('title', file.name);
    form.append('category', 'reparatur');
    form.append('entityType', 'repair');
    form.append('entityId', repair.id);
    form.append('houseId', repair.houseId);
    if (repair.apartmentId) form.append('apartmentId', repair.apartmentId);
    await apiRequest('/api/documents/upload', { method: 'POST', body: form });
    onNotify?.('Datei hochgeladen.');
    await onRefresh();
  }

  async function handleDelete(id: string) {
    if (!confirm('Diesen Vorgang wirklich löschen?')) return;
    await apiRequest(`/api/repairs/${id}`, { method: 'DELETE' });
    if (selectedRepairId === id) setSelectedRepairId(null);
    onNotify?.('Vorgang gelöscht.');
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reparaturen & Aufgaben ({filtered.length})</h2>
          <p className="text-sm text-slate-500">Schadensmeldungen, Handwerkertermine, Kosten und Verlauf.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            disabled={houses.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2.5 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Neuen Vorgang anlegen
          </button>
        )}
      </div>

      {/* Such- & Filterleiste */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Suche nach Vorgang, Handwerker, Wohnung..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
            <option value="alle">Alle Status</option>
            <option value="offen">Offen</option>
            <option value="in_bearbeitung">In Bearbeitung</option>
            <option value="wartend">Wartend</option>
            <option value="erledigt">Erledigt</option>
          </select>
          <select value={urgencyFilter} onChange={(e) => setUrgencyFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
            <option value="alle">Alle Dringlichkeiten</option>
            <option value="notfall">Notfall</option>
            <option value="hoch">Hoch</option>
            <option value="mittel">Mittel</option>
            <option value="niedrig">Niedrig</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Wrench className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-800">Keine Vorgänge vorhanden</div>
          <p className="text-sm text-slate-500">Keine Reparaturen oder Aufgaben für die aktuelle Auswahl gefunden.</p>
        </div>
      ) : (
        <>
          {/* Desktop/Tablet Tabelle */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Vorgang</th>
                  <th className="px-4 py-3">Objekt / Wohnung</th>
                  <th className="px-4 py-3">Handwerker</th>
                  <th className="px-4 py-3">Dringlichkeit & Status</th>
                  <th className="px-4 py-3">Termin / Fälligkeit</th>
                  <th className="px-4 py-3 text-right">Kosten</th>
                  <th className="px-4 py-3 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  const house = houses.find((h) => h.id === r.houseId);
                  const apt = apartments.find((a) => a.id === r.apartmentId);
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRepairId(r.id)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{r.title}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[240px]">{r.description}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-800">{apt?.number ?? 'Allgemein'}</div>
                        <div className="text-slate-500">{house?.name.split('–')[0].trim()}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-800">{r.craftsmanName || 'Offen'}</div>
                        {r.craftsmanPhone && <div className="text-slate-500">{r.craftsmanPhone}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <RepairUrgencyBadge urgency={r.urgency} />
                          <RepairStatusBadge status={r.status} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {r.dueDate ? formatDate(r.dueDate) : '–'}
                        {r.reminderDate && r.status !== 'erledigt' && (
                          <div className="text-amber-700 font-medium flex items-center gap-1 mt-0.5">
                            <Bell className="w-3 h-3" /> {formatDate(r.reminderDate)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold text-slate-900">
                        {r.actualCost !== undefined
                          ? formatCurrency(r.actualCost)
                          : r.estimatedCost !== undefined
                          ? `~${formatCurrency(r.estimatedCost)}`
                          : '–'}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedRepairId(r.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg"
                          >
                            <PanelRightOpen className="w-3.5 h-3.5" /> Details
                          </button>
                          {isAdmin && (
                            <>
                              <button type="button" onClick={() => openEdit(r)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600">
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button type="button" onClick={() => handleDelete(r.id)} className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600">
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

          {/* Mobile kompakte Liste */}
          <div className="md:hidden space-y-3">
            {filtered.map((r) => {
              const house = houses.find((h) => h.id === r.houseId);
              const apt = apartments.find((a) => a.id === r.apartmentId);
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedRepairId(r.id)}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{r.title}</div>
                      <div className="text-xs text-slate-500">
                        {house?.name.split('–')[0].trim()} {apt ? `· ${apt.number}` : ''}
                      </div>
                    </div>
                    <RepairStatusBadge status={r.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>{r.craftsmanName || 'Handwerker offen'}</span>
                    <RepairUrgencyBadge urgency={r.urgency} />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Detail-Seitenpanel für Reparaturen */}
      {selectedRepair && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="flex-1" onClick={() => setSelectedRepairId(null)} />
          <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <RepairUrgencyBadge urgency={selectedRepair.urgency} />
                  <RepairStatusBadge status={selectedRepair.status} />
                </div>
                <h3 className="text-lg font-bold text-slate-900">{selectedRepair.title}</h3>
              </div>
              <div className="flex items-center gap-1.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedRepair)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Bearbeiten
                  </button>
                )}
                <button type="button" onClick={() => setSelectedRepairId(null)} className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {selectedRepair.description && (
                <p className="text-sm text-slate-700 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                  {selectedRepair.description}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                <div>
                  <div className="text-slate-500">Handwerker</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{selectedRepair.craftsmanName || 'Offen'}</div>
                  {selectedRepair.craftsmanPhone && (
                    <div className="flex items-center gap-1 text-slate-600 mt-0.5">
                      <Phone className="w-3 h-3" /> {selectedRepair.craftsmanPhone}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">Kosten: </span>
                    <span className="font-semibold">
                      {selectedRepair.actualCost !== undefined
                        ? `${formatCurrency(selectedRepair.actualCost)} (Ist)`
                        : selectedRepair.estimatedCost !== undefined
                        ? `~${formatCurrency(selectedRepair.estimatedCost)} (Schätzung)`
                        : '–'}
                    </span>
                  </div>
                  {selectedRepair.dueDate && (
                    <div className="flex items-center gap-1 text-slate-600">
                      <Calendar className="w-3 h-3" /> Fällig: {formatDate(selectedRepair.dueDate)}
                    </div>
                  )}
                  {selectedRepair.reminderDate && (
                    <div className="flex items-center gap-1 text-amber-700 font-medium">
                      <Bell className="w-3 h-3" /> Erinnerung: {formatDate(selectedRepair.reminderDate)}
                    </div>
                  )}
                </div>
              </div>

              {/* Verlauf */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verlauf</div>
                <div className="space-y-1.5">
                  {selectedRepair.history.map((h) => (
                    <div key={h.id} className="text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                      <span className="font-semibold text-slate-700">{formatDate(h.date)} ({h.author}):</span>{' '}
                      <span className="text-slate-600">{h.note}</span>
                    </div>
                  ))}
                </div>
                {isAdmin && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Verlaufsnotiz hinzufügen..."
                      value={historyNote}
                      onChange={(e) => setHistoryNote(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void addHistoryNote(selectedRepair.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-800 text-white text-xs px-3 py-1.5 hover:bg-slate-900"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" /> Notiz
                    </button>
                  </div>
                )}
              </div>

              {/* Fotos & Belege */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fotos & Belege</span>
                  {isAdmin && (
                    <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg">
                      <Upload className="w-3.5 h-3.5" /> Hochladen
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUpload(selectedRepair, f);
                        }}
                      />
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {documents
                    .filter((d) => d.entityType === 'repair' && d.entityId === selectedRepair.id)
                    .map((d) => (
                      <a
                        key={d.id}
                        href={`/api/documents/${d.id}/file`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl"
                      >
                        <FileText className="w-3.5 h-3.5 text-blue-600" /> {d.title}
                        <Badge variant="neutral">Datei</Badge>
                      </a>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal */}
      <Modal open={modalOpen} title={editing ? 'Vorgang bearbeiten' : 'Neue Reparatur / Aufgabe'} onClose={() => setModalOpen(false)} wide>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Haus</label>
              <select value={houseId} onChange={(e) => { setHouseId(e.target.value); setApartmentId(''); }} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Wohnung (optional)</label>
              <select value={apartmentId} onChange={(e) => setApartmentId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="">Gesamtes Haus / Allgemein</option>
                {apartments.filter((a) => a.houseId === houseId).map((a) => (
                  <option key={a.id} value={a.id}>{a.number}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Titel</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Beschreibung</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Dringlichkeit</label>
              <select value={urgency} onChange={(e) => setUrgency(e.target.value as RepairUrgency)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="niedrig">Niedrig</option>
                <option value="mittel">Mittel</option>
                <option value="hoch">Hoch</option>
                <option value="notfall">Notfall</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as RepairStatus)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="offen">Offen</option>
                <option value="in_bearbeitung">In Bearbeitung</option>
                <option value="wartend">Wartend</option>
                <option value="erledigt">Erledigt</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Handwerker</label>
              <input type="text" value={craftsmanName} onChange={(e) => setCraftsmanName(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Telefon</label>
              <input type="text" value={craftsmanPhone} onChange={(e) => setCraftsmanPhone(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">E-Mail</label>
              <input type="email" value={craftsmanEmail} onChange={(e) => setCraftsmanEmail(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Schätzung (€)</label>
              <input type="number" step="0.01" value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Ist-Kosten (€)</label>
              <input type="number" step="0.01" value={actualCost} onChange={(e) => setActualCost(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Fällig am</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Erinnerung am</label>
              <input type="date" value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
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

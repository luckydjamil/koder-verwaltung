import React, { useState } from 'react';
import { DoorOpen, Edit2, Gauge, Plus, Search, Trash2 } from 'lucide-react';
import type { Apartment, ApartmentStatus, House, MeterReading, MeterType, Tenant } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDate } from '../utils/format';
import { ApartmentStatusBadge, Modal } from '../components/UiPrimitives';

interface ApartmentsPageProps {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export function ApartmentsPage({ houses, apartments, tenants, isAdmin, onRefresh, onNotify }: ApartmentsPageProps) {
  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState('alle');
  const [statusFilter, setStatusFilter] = useState('alle');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Apartment | null>(null);

  const [houseId, setHouseId] = useState(houses[0]?.id ?? '');
  const [number, setNumber] = useState('');
  const [floor, setFloor] = useState('');
  const [areaSqm, setAreaSqm] = useState('65');
  const [rooms, setRooms] = useState('2.5');
  const [coldRent, setColdRent] = useState('750');
  const [utilityPrepayment, setUtilityPrepayment] = useState('180');
  const [status, setStatus] = useState<ApartmentStatus>('frei');
  const [notes, setNotes] = useState('');
  const [meterReadings, setMeterReadings] = useState<MeterReading[]>([]);

  const [newMeterType, setNewMeterType] = useState<MeterType>('strom');
  const [newMeterNumber, setNewMeterNumber] = useState('');
  const [newMeterReading, setNewMeterReading] = useState('');
  const [newMeterUnit, setNewMeterUnit] = useState('kWh');
  const [newMeterDate, setNewMeterDate] = useState(new Date().toISOString().slice(0, 10));

  const q = search.trim().toLowerCase();
  const filtered = apartments.filter((a) => {
    if (houseFilter !== 'alle' && a.houseId !== houseFilter) return false;
    if (statusFilter !== 'alle' && a.status !== statusFilter) return false;
    if (q) {
      const tenant = tenants.find((t) => t.apartmentId === a.id);
      const house = houses.find((h) => h.id === a.houseId);
      const hay = `${a.number} ${a.floor} ${a.notes} ${house?.name ?? ''} ${tenant ? `${tenant.firstName} ${tenant.lastName}` : ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  function openCreate() {
    setEditing(null);
    setHouseId(houses[0]?.id ?? '');
    setNumber('');
    setFloor('');
    setAreaSqm('65');
    setRooms('2.5');
    setColdRent('750');
    setUtilityPrepayment('180');
    setStatus('frei');
    setNotes('');
    setMeterReadings([]);
    setModalOpen(true);
  }

  function openEdit(a: Apartment) {
    setEditing(a);
    setHouseId(a.houseId);
    setNumber(a.number);
    setFloor(a.floor);
    setAreaSqm(String(a.areaSqm));
    setRooms(String(a.rooms));
    setColdRent(String(a.coldRent));
    setUtilityPrepayment(String(a.utilityPrepayment));
    setStatus(a.status);
    setNotes(a.notes);
    setMeterReadings(a.meterReadings ?? []);
    setModalOpen(true);
  }

  function addMeterReading() {
    if (!newMeterNumber || !newMeterReading) return;
    setMeterReadings((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        type: newMeterType,
        meterNumber: newMeterNumber,
        reading: Number(newMeterReading),
        unit: newMeterUnit,
        date: newMeterDate,
      },
    ]);
    setNewMeterNumber('');
    setNewMeterReading('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      houseId,
      number,
      floor,
      areaSqm: Number(areaSqm),
      rooms: Number(rooms),
      coldRent: Number(coldRent),
      utilityPrepayment: Number(utilityPrepayment),
      status,
      notes,
      meterReadings,
    };
    if (editing) {
      await apiRequest(`/api/apartments/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      onNotify?.('Wohnung aktualisiert.');
    } else {
      await apiRequest('/api/apartments', { method: 'POST', body: JSON.stringify(payload) });
      onNotify?.('Neue Wohnung angelegt.');
    }
    setModalOpen(false);
    await onRefresh();
  }

  async function handleDelete(id: string) {
    if (!confirm('Diese Wohnung wirklich löschen?')) return;
    await apiRequest(`/api/apartments/${id}`, { method: 'DELETE' });
    onNotify?.('Wohnung gelöscht.');
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Wohnungen ({filtered.length})</h2>
          <p className="text-sm text-slate-500">Flächen, Mieten, Status und Zählerstände aller Einheiten.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            disabled={houses.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2.5 shadow-sm transition"
          >
            <Plus className="w-4 h-4" /> Neue Wohnung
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
            placeholder="Suche nach Wohnungsnr., Etage, Mieter..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={houseFilter} onChange={(e) => setHouseFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
            <option value="alle">Alle Häuser</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
            <option value="alle">Alle Status</option>
            <option value="vermietet">Vermietet</option>
            <option value="frei">Frei</option>
            <option value="in_renovierung">In Renovierung</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <DoorOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-800">Keine Wohnungen vorhanden</div>
          <p className="text-sm text-slate-500">
            {apartments.length === 0
              ? 'Legen Sie zuerst ein Haus und anschließend Ihre Wohnungen an.'
              : 'Keine Wohnungen für die gewählten Filter gefunden.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop/Tablet Tabelle */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Wohnung</th>
                  <th className="px-4 py-3">Haus</th>
                  <th className="px-4 py-3">Fläche / Zimmer</th>
                  <th className="px-4 py-3 text-right">Warmmiete</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Mieter</th>
                  <th className="px-4 py-3">Zähler</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Aktionen</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((apt) => {
                  const house = houses.find((h) => h.id === apt.houseId);
                  const tenant = tenants.find((t) => t.apartmentId === apt.id);
                  return (
                    <tr key={apt.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{apt.number}</div>
                        <div className="text-xs text-slate-500">{apt.floor}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{house?.name ?? '–'}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <span className="font-medium">{apt.areaSqm} m²</span> · {apt.rooms} Zi.
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-semibold text-slate-900">{formatCurrency(apt.coldRent + apt.utilityPrepayment)}</div>
                        <div className="text-xs text-slate-500">
                          {formatCurrency(apt.coldRent)} + {formatCurrency(apt.utilityPrepayment)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <ApartmentStatusBadge status={apt.status} />
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">
                        {tenant ? `${tenant.firstName} ${tenant.lastName}` : <span className="text-slate-400">–</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {apt.meterReadings.length > 0 ? (
                          <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md">
                            <Gauge className="w-3 h-3 text-slate-500" /> {apt.meterReadings.length}
                          </span>
                        ) : (
                          '–'
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openEdit(apt)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600" title="Bearbeiten">
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => handleDelete(apt.id)} className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600" title="Löschen">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile kompakte Liste */}
          <div className="md:hidden space-y-3">
            {filtered.map((apt) => {
              const house = houses.find((h) => h.id === apt.houseId);
              const tenant = tenants.find((t) => t.apartmentId === apt.id);
              return (
                <div key={apt.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {apt.number} <span className="text-xs font-normal text-slate-500">· {apt.floor}</span>
                      </div>
                      <div className="text-xs text-slate-500">{house?.name}</div>
                    </div>
                    <ApartmentStatusBadge status={apt.status} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-xs">
                    <div>
                      <div className="text-slate-500">Fläche</div>
                      <div className="font-semibold">{apt.areaSqm} m²</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Zimmer</div>
                      <div className="font-semibold">{apt.rooms}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Warmmiete</div>
                      <div className="font-semibold">{formatCurrency(apt.coldRent + apt.utilityPrepayment)}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-600">
                      Mieter: <strong>{tenant ? `${tenant.firstName} ${tenant.lastName}` : 'Leerstand'}</strong>
                    </span>
                    {isAdmin && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => openEdit(apt)} className="text-blue-600 font-medium">Bearbeiten</button>
                        <button type="button" onClick={() => handleDelete(apt.id)} className="text-rose-600 font-medium">Löschen</button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <Modal open={modalOpen} title={editing ? `Wohnung ${editing.number} bearbeiten` : 'Neue Wohnung anlegen'} onClose={() => setModalOpen(false)} wide>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Haus</label>
              <select value={houseId} onChange={(e) => setHouseId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as ApartmentStatus)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="vermietet">Vermietet</option>
                <option value="frei">Frei</option>
                <option value="in_renovierung">In Renovierung</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Wohnungsnr.</label>
              <input type="text" value={number} onChange={(e) => setNumber(e.target.value)} required className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Etage</label>
              <input type="text" value={floor} onChange={(e) => setFloor(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Fläche (m²)</label>
              <input type="number" step="0.1" value={areaSqm} onChange={(e) => setAreaSqm(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Zimmer</label>
              <input type="number" step="0.5" value={rooms} onChange={(e) => setRooms(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Aktuelle Kaltmiete (€)</label>
              <input type="number" step="0.01" value={coldRent} onChange={(e) => setColdRent(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">NK-Vorauszahlung (€)</label>
              <input type="number" step="0.01" value={utilityPrepayment} onChange={(e) => setUtilityPrepayment(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-200">
            <div className="text-sm font-semibold text-slate-800">Zählerstände</div>
            {meterReadings.map((m) => (
              <div key={m.id} className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-lg border border-slate-200">
                <span>
                  <strong className="capitalize">{m.type}</strong> · {m.meterNumber}: {m.reading} {m.unit} ({formatDate(m.date)})
                </span>
                <button type="button" onClick={() => setMeterReadings((prev) => prev.filter((x) => x.id !== m.id))} className="text-rose-600 hover:underline">
                  Entfernen
                </button>
              </div>
            ))}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
              <select
                value={newMeterType}
                onChange={(e) => {
                  const t = e.target.value as MeterType;
                  setNewMeterType(t);
                  setNewMeterUnit(t === 'wasser' || t === 'gas' ? 'm³' : 'kWh');
                }}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
              >
                <option value="strom">Strom</option>
                <option value="wasser">Wasser</option>
                <option value="heizung">Heizung</option>
                <option value="gas">Gas</option>
              </select>
              <input type="text" placeholder="Zählernr." value={newMeterNumber} onChange={(e) => setNewMeterNumber(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
              <input type="number" step="0.1" placeholder="Stand" value={newMeterReading} onChange={(e) => setNewMeterReading(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
              <input type="date" value={newMeterDate} onChange={(e) => setNewMeterDate(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
              <button type="button" onClick={addMeterReading} className="rounded-lg bg-slate-800 text-white text-xs px-2 py-1.5 hover:bg-slate-900">
                + Hinzufügen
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

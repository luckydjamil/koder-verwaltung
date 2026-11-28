import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, FileText, Plus, Trash2, Upload } from 'lucide-react';
import type {
  AllocationKey,
  Apartment,
  DocumentItem,
  House,
  HouseSettlement,
  UtilityCategory,
  UtilityCost,
} from '../types';
import { apiRequest } from '../utils/api';
import { exportToCsv, exportToPdf, formatCurrency, formatDate } from '../utils/format';
import { Badge, Modal } from '../components/UiPrimitives';

interface UtilitiesPageProps {
  houses: House[];
  apartments: Apartment[];
  utilityCosts: UtilityCost[];
  documents: DocumentItem[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

const CATEGORY_LABELS: Record<UtilityCategory, string> = {
  heizung: 'Heizung / Brennstoff',
  wasser: 'Wasser / Abwasser',
  muell: 'Müllabfuhr',
  hausstrom: 'Hausstrom / Allgemeinstrom',
  versicherung: 'Gebäudeversicherung',
  grundsteuer: 'Grundsteuer',
  hausmeister: 'Hausmeister / Reinigung',
  sonstiges: 'Sonstige umlagefähige Kosten',
};

const KEY_LABELS: Record<AllocationKey, string> = {
  flaeche: 'Nach Wohnfläche (m²)',
  einheiten: 'Nach Wohneinheiten',
  direkt: 'Direkt auf Wohnung',
};

export function UtilitiesPage({ houses, apartments, utilityCosts, documents, isAdmin, onRefresh }: UtilitiesPageProps) {
  const [selectedHouseId, setSelectedHouseId] = useState(houses[0]?.id ?? '');
  const [selectedYear, setSelectedYear] = useState(2026);
  const [settlements, setSettlements] = useState<HouseSettlement[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [houseId, setHouseId] = useState(houses[0]?.id ?? '');
  const [apartmentId, setApartmentId] = useState('');
  const [periodYear, setPeriodYear] = useState('2026');
  const [category, setCategory] = useState<UtilityCategory>('heizung');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [allocationKey, setAllocationKey] = useState<AllocationKey>('flaeche');
  const [note, setNote] = useState('');

  useEffect(() => {
    void loadSettlement();
  }, [selectedHouseId, selectedYear, utilityCosts]);

  async function loadSettlement() {
    const query = new URLSearchParams({ year: String(selectedYear) });
    if (selectedHouseId) query.set('houseId', selectedHouseId);
    const data = await apiRequest<HouseSettlement[]>(`/api/utility-costs/settlement?${query.toString()}`);
    setSettlements(data);
  }

  const filteredCosts = utilityCosts.filter(
    (c) => (!selectedHouseId || c.houseId === selectedHouseId) && c.periodYear === selectedYear
  );

  async function handleSaveCost(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/utility-costs', {
      method: 'POST',
      body: JSON.stringify({
        houseId,
        apartmentId: allocationKey === 'direkt' ? apartmentId : undefined,
        periodYear: Number(periodYear),
        category,
        title,
        amount: Number(amount),
        date,
        allocationKey,
        note,
      }),
    });
    setModalOpen(false);
    setTitle('');
    setAmount('');
    setNote('');
    await onRefresh();
  }

  async function handleDeleteCost(id: string) {
    if (!confirm('Kostenposition wirklich löschen?')) return;
    await apiRequest(`/api/utility-costs/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  async function handleReceiptUpload(cost: UtilityCost, file: File) {
    const form = new FormData();
    form.append('file', file);
    form.append('title', `Beleg: ${cost.title}`);
    form.append('category', 'beleg');
    form.append('entityType', 'utility');
    form.append('entityId', cost.id);
    form.append('houseId', cost.houseId);
    const doc = await apiRequest<DocumentItem>('/api/documents/upload', { method: 'POST', body: form });
    await apiRequest(`/api/utility-costs/${cost.id}`, {
      method: 'PUT',
      body: JSON.stringify({ receiptDocId: doc.id }),
    });
    await onRefresh();
  }

  function exportSettlement(s: HouseSettlement, type: 'csv' | 'pdf') {
    const headers = ['Wohnung', 'Mieter', 'Fläche (m²)', 'Monate', 'Anteilige Kosten', 'Vorauszahlungen', 'Saldo (+Nachzahlung / -Guthaben)'];
    const rows = s.rows.map((r) => [
      r.apartmentNumber,
      r.tenantName,
      r.areaSqm,
      r.activeMonths,
      r.allocatedCost.toFixed(2),
      r.totalPrepaid.toFixed(2),
      r.balance.toFixed(2),
    ]);
    if (type === 'csv') {
      exportToCsv(`nebenkosten-entwurf-${s.year}-${s.houseId}.csv`, headers, rows);
    } else {
      exportToPdf(
        `nebenkosten-entwurf-${s.year}-${s.houseId}.pdf`,
        `ENTWURF: Nebenkostenabrechnung ${s.year}`,
        `${s.houseName} · Gesamtkosten: ${formatCurrency(s.totalHouseCosts)}`,
        headers,
        rows,
        'ENTWURF – Bitte alle Positionen und Zählerstände vor Versand an die Mieter prüfen.'
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Nebenkosten & Abrechnungsvorbereitung</h2>
          <p className="text-sm text-slate-500">Umlagefähige Kosten erfassen, Belege zuordnen und Entwürfe prüfen.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5"
          >
            <Plus className="w-4 h-4" /> Kostenposition erfassen
          </button>
        )}
      </div>

      {/* Entwurf-Hinweis */}
      <div className="flex items-start gap-3 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong>Hinweis (ENTWURFSMODUS):</strong> Alle Nebenkosten-Berechnungen und Abrechnungsübersichten dienen der
          Vorbereitung und sind als <strong>Entwurf</strong> gekennzeichnet. Bitte prüfen Sie alle Belege und Verteilerschlüssel vor dem Versand.
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <select
          value={selectedHouseId}
          onChange={(e) => setSelectedHouseId(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="">Alle Häuser</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>{h.name}</option>
          ))}
        </select>
        <input
          type="number"
          value={selectedYear}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          className="w-28 rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      {/* Kostenliste */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900">Erfasste umlagefähige Kosten ({selectedYear})</h3>
          <span className="text-sm font-bold text-slate-900">
            Summe: {formatCurrency(filteredCosts.reduce((s, c) => s + c.amount, 0))}
          </span>
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Datum</th>
              <th className="px-4 py-3">Haus</th>
              <th className="px-4 py-3">Kostenart & Bezeichnung</th>
              <th className="px-4 py-3">Verteilerschlüssel</th>
              <th className="px-4 py-3 text-right">Betrag</th>
              <th className="px-4 py-3">Beleg</th>
              {isAdmin && <th className="px-4 py-3 text-right">Aktion</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCosts.map((c) => {
              const house = houses.find((h) => h.id === c.houseId);
              const doc = documents.find((d) => d.id === c.receiptDocId);
              return (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-xs text-slate-600">{formatDate(c.date)}</td>
                  <td className="px-4 py-3 text-xs font-medium">{house?.name.split('–')[0].trim()}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{c.title}</div>
                    <div className="text-xs text-slate-500">{CATEGORY_LABELS[c.category]}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{KEY_LABELS[c.allocationKey]}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatCurrency(c.amount)}</td>
                  <td className="px-4 py-3">
                    {doc ? (
                      <a href={`/api/documents/${doc.id}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                        <FileText className="w-3.5 h-3.5" /> Beleg
                      </a>
                    ) : isAdmin ? (
                      <label className="cursor-pointer inline-flex items-center gap-1 text-xs text-slate-600 hover:text-blue-600">
                        <Upload className="w-3.5 h-3.5" /> Hochladen
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleReceiptUpload(c, f);
                          }}
                        />
                      </label>
                    ) : (
                      <span className="text-xs text-slate-400">–</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => handleDeleteCost(c.id)} className="text-rose-600 hover:text-rose-700 p-1">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Abrechnungsentwurf je Haus */}
      {settlements.map((s) => (
        <div key={s.houseId} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
            <div className="flex items-center gap-2.5">
              <Badge variant="warning">ENTWURF</Badge>
              <div>
                <h3 className="font-semibold text-slate-900">
                  Abrechnungsübersicht {s.year} · {s.houseName}
                </h3>
                <p className="text-xs text-slate-500">
                  Gesamtkosten: {formatCurrency(s.totalHouseCosts)} · Gesamtfläche: {s.totalArea} m²
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => exportSettlement(s, 'csv')}
                className="inline-flex items-center gap-1 text-xs font-medium bg-white border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> CSV-Entwurf
              </button>
              <button
                type="button"
                onClick={() => exportSettlement(s, 'pdf')}
                className="inline-flex items-center gap-1 text-xs font-medium bg-white border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> PDF-Entwurf
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Wohnung</th>
                  <th className="px-4 py-3">Mieter</th>
                  <th className="px-4 py-3 text-right">Fläche</th>
                  <th className="px-4 py-3 text-right">Anteilige Kosten</th>
                  <th className="px-4 py-3 text-right">Vorauszahlungen</th>
                  <th className="px-4 py-3 text-right">Ergebnis (Entwurf)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {s.rows.map((r) => (
                  <tr key={r.apartmentId}>
                    <td className="px-4 py-3 font-medium">{r.apartmentNumber}</td>
                    <td className="px-4 py-3">{r.tenantName}</td>
                    <td className="px-4 py-3 text-right">{r.areaSqm} m²</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(r.allocatedCost)}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(r.totalPrepaid)}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${r.balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {r.balance > 0 ? `Nachzahlung ${formatCurrency(r.balance)}` : `Guthaben ${formatCurrency(Math.abs(r.balance))}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <Modal open={modalOpen} title="Umlagefähige Kosten erfassen" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSaveCost} className="space-y-4">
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
              <label className="block text-sm font-medium text-slate-700 mb-1">Abrechnungsjahr</label>
              <input type="number" value={periodYear} onChange={(e) => setPeriodYear(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kostenart</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as UtilityCategory)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Verteilerschlüssel</label>
              <select value={allocationKey} onChange={(e) => setAllocationKey(e.target.value as AllocationKey)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="flaeche">Nach Wohnfläche (m²)</option>
                <option value="einheiten">Nach Wohneinheiten</option>
                <option value="direkt">Direkt auf Wohnung</option>
              </select>
            </div>
          </div>

          {allocationKey === 'direkt' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Zugeordnete Wohnung</label>
              <select value={apartmentId} onChange={(e) => setApartmentId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="">Bitte wählen...</option>
                {apartments.filter((a) => a.houseId === houseId).map((a) => (
                  <option key={a.id} value={a.id}>{a.number}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Bezeichnung</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Wasserrechnung Stadtwerke" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Betrag (€)</label>
              <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Belegdatum</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notiz</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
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

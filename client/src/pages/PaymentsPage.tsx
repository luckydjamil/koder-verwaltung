import React, { useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, Download, Plus, RefreshCw } from 'lucide-react';
import type { Apartment, House, Payment, PaymentMethod, PaymentStatus, Tenant } from '../types';
import { apiRequest } from '../utils/api';
import { exportToCsv, exportToPdf, formatCurrency, formatDate } from '../utils/format';
import { Modal, PaymentStatusBadge } from '../components/UiPrimitives';

interface PaymentsPageProps {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  payments: Payment[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  ueberweisung: 'Überweisung',
  dauerauftrag: 'Dauerauftrag',
  lastschrift: 'Lastschrift',
  bar: 'Barzahlung',
  sonstiges: 'Sonstiges',
};

export function PaymentsPage({ houses, apartments, tenants, payments, isAdmin, onRefresh }: PaymentsPageProps) {
  const [viewMode, setViewMode] = useState<'monat' | 'jahr' | 'rueckstaende'>('monat');
  const months = Array.from(new Set(payments.map((p) => p.month))).sort().reverse();
  const [selectedMonth, setSelectedMonth] = useState(months[0] ?? new Date().toISOString().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(selectedMonth.slice(0, 4));

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Payment | null>(null);

  const [apartmentId, setApartmentId] = useState(apartments[0]?.id ?? '');
  const [month, setMonth] = useState(selectedMonth);
  const [dueDate, setDueDate] = useState(`${selectedMonth}-05`);
  const [expectedAmount, setExpectedAmount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paidDate, setPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('ueberweisung');
  const [note, setNote] = useState('');

  const arrearsList = payments.filter((p) => p.status !== 'bezahlt' && p.expectedAmount > p.paidAmount);
  const totalArrears = arrearsList.reduce((sum, p) => sum + (p.expectedAmount - p.paidAmount), 0);

  const displayedPayments =
    viewMode === 'monat'
      ? payments.filter((p) => p.month === selectedMonth)
      : viewMode === 'jahr'
      ? payments.filter((p) => p.month.startsWith(selectedYear))
      : arrearsList;

  const totalExpected = displayedPayments.reduce((s, p) => s + p.expectedAmount, 0);
  const totalPaid = displayedPayments.reduce((s, p) => s + p.paidAmount, 0);

  function openCreate() {
    setEditing(null);
    const apt = apartments.find((a) => a.status === 'vermietet') ?? apartments[0];
    setApartmentId(apt?.id ?? '');
    setMonth(selectedMonth);
    setDueDate(`${selectedMonth}-05`);
    const exp = apt ? apt.coldRent + apt.utilityPrepayment : 0;
    setExpectedAmount(String(exp));
    setPaidAmount(String(exp));
    setPaidDate(new Date().toISOString().slice(0, 10));
    setPaymentMethod('ueberweisung');
    setNote('');
    setModalOpen(true);
  }

  function openEditPayment(p: Payment) {
    setEditing(p);
    setApartmentId(p.apartmentId);
    setMonth(p.month);
    setDueDate(p.dueDate);
    setExpectedAmount(String(p.expectedAmount));
    setPaidAmount(String(p.paidAmount || p.expectedAmount));
    setPaidDate(p.paidDate || new Date().toISOString().slice(0, 10));
    setPaymentMethod(p.paymentMethod ?? 'ueberweisung');
    setNote(p.note ?? '');
    setModalOpen(true);
  }

  async function handleGenerateMonth() {
    const res = await apiRequest<{ createdCount: number }>('/api/payments/generate', {
      method: 'POST',
      body: JSON.stringify({ month: selectedMonth }),
    });
    alert(`${res.createdCount} neue Mietforderung(en) für ${selectedMonth} erstellt.`);
    await onRefresh();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const tenant = tenants.find((t) => t.apartmentId === apartmentId);
    const payload = {
      apartmentId,
      tenantId: tenant?.id,
      month,
      dueDate,
      expectedAmount: Number(expectedAmount),
      paidAmount: Number(paidAmount),
      paidDate: Number(paidAmount) > 0 ? paidDate : undefined,
      paymentMethod: Number(paidAmount) > 0 ? paymentMethod : undefined,
      note,
    };
    if (editing) {
      await apiRequest(`/api/payments/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiRequest('/api/payments', { method: 'POST', body: JSON.stringify(payload) });
    }
    setModalOpen(false);
    await onRefresh();
  }

  function handleExport(type: 'csv' | 'pdf') {
    const headers = ['Monat', 'Wohnung', 'Mieter', 'Sollmiete', 'Eingang', 'Offen', 'Datum', 'Zahlungsart', 'Status'];
    const rows = displayedPayments.map((p) => {
      const apt = apartments.find((a) => a.id === p.apartmentId);
      const t = tenants.find((x) => x.id === p.tenantId);
      return [
        p.month,
        apt?.number ?? '-',
        t ? `${t.firstName} ${t.lastName}` : '-',
        p.expectedAmount.toFixed(2),
        p.paidAmount.toFixed(2),
        Math.max(0, p.expectedAmount - p.paidAmount).toFixed(2),
        p.paidDate ? formatDate(p.paidDate) : '-',
        p.paymentMethod ? METHOD_LABELS[p.paymentMethod] : '-',
        p.status,
      ];
    });
    if (type === 'csv') {
      exportToCsv(`mietzahlungen-${viewMode}.csv`, headers, rows);
    } else {
      exportToPdf(
        `mietzahlungen-${viewMode}.pdf`,
        'Mietzahlungen & Rückstände',
        `Ansicht: ${viewMode === 'monat' ? selectedMonth : viewMode === 'jahr' ? selectedYear : 'Alle Rückstände'}`,
        headers,
        rows
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Mietzahlungen</h2>
          <p className="text-sm text-slate-500">
            Manuelle Erfassung & Übersicht. Keine automatischen Überweisungen oder Bankanbindungen.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm px-3 py-2"
          >
            <Download className="w-4 h-4" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm px-3 py-2"
          >
            <Download className="w-4 h-4" /> PDF
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleGenerateMonth}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm font-medium px-3 py-2"
              >
                <RefreshCw className="w-4 h-4" /> Sollmieten {selectedMonth} erzeugen
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2"
              >
                <Plus className="w-4 h-4" /> Zahlung eintragen
              </button>
            </>
          )}
        </div>
      </div>

      {/* Zusammenfassung */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Sollmiete (Auswahl)</div>
          <div className="text-xl font-bold text-slate-900 mt-1">{formatCurrency(totalExpected)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Eingegangen (Auswahl)</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">{formatCurrency(totalPaid)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" /> Gesamtrückstände (alle Monate)
          </div>
          <div className="text-xl font-bold text-rose-600 mt-1">
            {formatCurrency(totalArrears)} ({arrearsList.length} offen)
          </div>
        </div>
      </div>

      {/* Filter-Leiste */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="flex gap-2">
          {(['monat', 'jahr', 'rueckstaende'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`px-3.5 py-1.5 rounded-xl text-sm font-medium transition ${
                viewMode === mode ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {mode === 'monat' ? 'Monatsübersicht' : mode === 'jahr' ? 'Jahresübersicht' : `Rückstände (${arrearsList.length})`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-400" />
          {viewMode === 'monat' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
          )}
          {viewMode === 'jahr' && (
            <input
              type="number"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-28 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
          )}
        </div>
      </div>

      {/* Tabelle */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Monat</th>
              <th className="px-4 py-3">Haus / Wohnung</th>
              <th className="px-4 py-3">Mieter</th>
              <th className="px-4 py-3 text-right">Sollmiete</th>
              <th className="px-4 py-3 text-right">Eingang</th>
              <th className="px-4 py-3">Zahlungsdatum / Art</th>
              <th className="px-4 py-3">Status</th>
              {isAdmin && <th className="px-4 py-3 text-right">Aktion</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {displayedPayments.map((p) => {
              const apt = apartments.find((a) => a.id === p.apartmentId);
              const house = houses.find((h) => h.id === apt?.houseId);
              const tenant = tenants.find((t) => t.id === p.tenantId);
              return (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium">{p.month}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{apt?.number}</div>
                    <div className="text-xs text-slate-500">{house?.name.split('–')[0].trim()}</div>
                  </td>
                  <td className="px-4 py-3">{tenant ? `${tenant.firstName} ${tenant.lastName}` : '–'}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatCurrency(p.expectedAmount)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatCurrency(p.paidAmount)}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {p.paidDate ? `${formatDate(p.paidDate)} · ${p.paymentMethod ? METHOD_LABELS[p.paymentMethod] : ''}` : `Fällig: ${formatDate(p.dueDate)}`}
                  </td>
                  <td className="px-4 py-3">
                    <PaymentStatusBadge status={p.status} />
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditPayment(p)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Erfassen / Bearbeiten
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
            {displayedPayments.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  Keine Zahlungen für diese Auswahl vorhanden.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} title={editing ? 'Zahlung erfassen / bearbeiten' : 'Neue Zahlung manuell eintragen'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Wohnung</label>
              <select
                value={apartmentId}
                disabled={Boolean(editing)}
                onChange={(e) => {
                  const id = e.target.value;
                  setApartmentId(id);
                  const apt = apartments.find((a) => a.id === id);
                  if (apt) setExpectedAmount(String(apt.coldRent + apt.utilityPrepayment));
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              >
                {apartments.map((a) => (
                  <option key={a.id} value={a.id}>{a.number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Monat</label>
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Sollmiete (€)</label>
              <input type="number" step="0.01" value={expectedAmount} onChange={(e) => setExpectedAmount(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Zahlungseingang (€)</label>
              <input type="number" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Zahlungsdatum</label>
              <input type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Zahlungsart</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="ueberweisung">Überweisung</option>
                <option value="dauerauftrag">Dauerauftrag</option>
                <option value="lastschrift">Lastschrift</option>
                <option value="bar">Barzahlung</option>
                <option value="sonstiges">Sonstiges</option>
              </select>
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

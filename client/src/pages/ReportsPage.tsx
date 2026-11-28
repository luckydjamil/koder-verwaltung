import React, { useState } from 'react';
import { Archive, Download, FileSpreadsheet, FileText, Info, Landmark, MailPlus } from 'lucide-react';
import type { Apartment, AppSettings, House, Payment, RepairTask, Tenant, UtilityCost } from '../types';
import { exportToCsv, exportToPdf, formatCurrency, formatDate } from '../utils/format';
import { LetterTemplatesModal, type LetterType } from '../components/LetterTemplatesModal';

interface ReportsPageProps {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  payments: Payment[];
  utilityCosts: UtilityCost[];
  repairs: RepairTask[];
  settings: AppSettings;
}

export function ReportsPage({
  houses,
  apartments,
  tenants,
  payments,
  utilityCosts,
  repairs,
  settings,
}: ReportsPageProps) {
  const [reportYear, setReportYear] = useState(2026);
  const [reportMonth, setReportMonth] = useState('2026-11');
  const [letterModalOpen, setLetterModalOpen] = useState(false);
  const [letterType, setLetterType] = useState<LetterType>('mahnung');

  const yearPayments = payments.filter((p) => (p.paidDate ?? p.month).startsWith(String(reportYear)));
  const yearCosts = utilityCosts.filter((u) => u.periodYear === reportYear);
  const yearRepairs = repairs.filter((r) => (r.dueDate ?? r.createdAt).startsWith(String(reportYear)));

  // Anlage V Berechnung (Zufluss-/Abflussprinzip)
  const anlageVRows = houses.map((h) => {
    const aptIds = new Set(apartments.filter((a) => a.houseId === h.id).map((a) => a.id));
    const hPay = yearPayments.filter((p) => aptIds.has(p.apartmentId));

    let receivedCold = 0;
    let receivedNk = 0;
    for (const p of hPay) {
      if (p.paidAmount <= 0) continue;
      const apt = apartments.find((a) => a.id === p.apartmentId);
      const t = tenants.find((x) => x.id === p.tenantId);
      const cold = t?.coldRent ?? apt?.coldRent ?? 0;
      const nk = t?.utilityPrepayment ?? apt?.utilityPrepayment ?? 0;
      const sum = cold + nk;
      if (sum > 0) {
        receivedCold += p.paidAmount * (cold / sum);
        receivedNk += p.paidAmount * (nk / sum);
      } else {
        receivedCold += p.paidAmount;
      }
    }

    const totalIncome = receivedCold + receivedNk;
    const operatingCosts = yearCosts.filter((c) => c.houseId === h.id).reduce((s, c) => s + c.amount, 0);
    const maintenanceCosts = yearRepairs
      .filter((r) => r.houseId === h.id)
      .reduce((s, r) => s + (r.actualCost ?? r.estimatedCost ?? 0), 0);
    const totalExpenses = operatingCosts + maintenanceCosts;
    const surplus = totalIncome - totalExpenses;

    return {
      houseName: h.name,
      receivedCold,
      receivedNk,
      totalIncome,
      operatingCosts,
      maintenanceCosts,
      totalExpenses,
      surplus,
    };
  });

  const anlageVTotals = anlageVRows.reduce(
    (acc, r) => ({
      receivedCold: acc.receivedCold + r.receivedCold,
      receivedNk: acc.receivedNk + r.receivedNk,
      totalIncome: acc.totalIncome + r.totalIncome,
      operatingCosts: acc.operatingCosts + r.operatingCosts,
      maintenanceCosts: acc.maintenanceCosts + r.maintenanceCosts,
      totalExpenses: acc.totalExpenses + r.totalExpenses,
      surplus: acc.surplus + r.surplus,
    }),
    { receivedCold: 0, receivedNk: 0, totalIncome: 0, operatingCosts: 0, maintenanceCosts: 0, totalExpenses: 0, surplus: 0 }
  );

  function exportAnlageV(format: 'csv' | 'pdf') {
    const headers = [
      'Objekt / Haus',
      'Kaltmieten (Zufluss)',
      'NK-Vorauszahlungen',
      'Einnahmen Gesamt',
      'Betriebskosten',
      'Erhaltungsaufwand / Reparaturen',
      'Überschuss',
    ];
    const rows = anlageVRows.map((r) => [
      r.houseName,
      r.receivedCold.toFixed(2),
      r.receivedNk.toFixed(2),
      r.totalIncome.toFixed(2),
      r.operatingCosts.toFixed(2),
      r.maintenanceCosts.toFixed(2),
      r.surplus.toFixed(2),
    ]);
    rows.push([
      'GESAMT',
      anlageVTotals.receivedCold.toFixed(2),
      anlageVTotals.receivedNk.toFixed(2),
      anlageVTotals.totalIncome.toFixed(2),
      anlageVTotals.operatingCosts.toFixed(2),
      anlageVTotals.maintenanceCosts.toFixed(2),
      anlageVTotals.surplus.toFixed(2),
    ]);

    if (format === 'csv') {
      exportToCsv(`anlage-v-uebersicht-${reportYear}.csv`, headers, rows);
    } else {
      exportToPdf(
        `anlage-v-uebersicht-${reportYear}.pdf`,
        `Anlage V – Steuerübersicht ${reportYear}`,
        `${settings.propertyOwnerName} · Zufluss-/Abflussprinzip`,
        headers,
        rows,
        'Hinweis: Orientierungshilfe für die Steuererklärung (ohne Gewähr, keine Steuerberatung). AfA & Schuldzinsen ggf. im Steuerprogramm ergänzen.'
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
        `${settings.propertyOwnerName} · Stand ${formatDate(new Date().toISOString())}`,
        headers,
        rows
      );
    }
  }

  function openTemplate(type: LetterType) {
    setLetterType(type);
    setLetterModalOpen(true);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Berichte, Anlage V & Vorlagen</h2>
        <p className="text-sm text-slate-500">
          Steuerübersicht (Anlage V), Monatsberichte (CSV/PDF) sowie Mietanschreiben & Mahnwesen-Vorlagen.
        </p>
      </div>

      {/* Mietanschreiben & Mahnwesen-Vorlagen */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <MailPlus className="w-4 h-4 text-blue-600" /> Mietanschreiben & Mahnwesen-Vorlagen (PDF-Brief)
        </div>
        <p className="text-xs text-slate-500">
          Erstellen Sie mit wenigen Klicks vorbefüllte Schreiben für Ihre Mieter und speichern Sie diese als DIN-A4-PDF.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => openTemplate('mahnung')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium px-3.5 py-2"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" /> Zahlungserinnerung / Mahnung
          </button>
          <button
            type="button"
            onClick={() => openTemplate('mieterhoehung')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium px-3.5 py-2"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" /> Mieterhöhung (§ 558 BGB + Kappungsgrenze)
          </button>
          <button
            type="button"
            onClick={() => openTemplate('nebenkosten')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium px-3.5 py-2"
          >
            <FileText className="w-3.5 h-3.5 text-amber-600" /> Einzel-Nebenkostenabrechnung
          </button>
        </div>
      </div>

      {/* Anlage V Steuer-Export */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Landmark className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="font-semibold text-sm text-slate-900">Anlage V – Steuerübersicht ({reportYear})</h3>
              <p className="text-xs text-slate-500">Einnahmen & Werbungskosten nach Zufluss-/Abflussprinzip</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              value={reportYear}
              onChange={(e) => setReportYear(Number(e.target.value))}
              className="w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={() => exportAnlageV('csv')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => exportAnlageV('pdf')}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" /> PDF (Anlage V)
            </button>
            <a
              href={`/api/reports/tax-package?year=${reportYear}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
              title="Anlage V, Mietzahlungen, Nebenkosten, Reparaturen & alle Belege als ZIP"
            >
              <Archive className="w-3.5 h-3.5" /> Steuerpaket (ZIP)
            </a>
          </div>
        </div>

        <div className="px-5 py-2.5 bg-blue-50/70 border-b border-blue-100 text-xs text-blue-900 flex items-center gap-2">
          <Info className="w-4 h-4 text-blue-600 shrink-0" />
          Orientierungshilfe für ELSTER / Anlage V. AfA (Abschreibung) und Schuldzinsen ggf. im Steuerprogramm ergänzen.
        </div>

        {anlageVRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Noch keine Objekte für eine Auswertung vorhanden.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Haus / Objekt</th>
                  <th className="px-4 py-3 text-right">Kaltmiete (Ist)</th>
                  <th className="px-4 py-3 text-right">NK-Vorausz. (Ist)</th>
                  <th className="px-4 py-3 text-right">Einnahmen</th>
                  <th className="px-4 py-3 text-right">Betriebskosten</th>
                  <th className="px-4 py-3 text-right">Reparaturen</th>
                  <th className="px-4 py-3 text-right">Überschuss</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {anlageVRows.map((r) => (
                  <tr key={r.houseName} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{r.houseName}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(r.receivedCold)}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(r.receivedNk)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">{formatCurrency(r.totalIncome)}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(r.operatingCosts)}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(r.maintenanceCosts)}</td>
                    <td className={`px-4 py-3 text-right font-bold ${r.surplus >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                      {formatCurrency(r.surplus)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold border-t-2 border-slate-200">
                  <td className="px-4 py-3">Gesamt ({reportYear})</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(anlageVTotals.receivedCold)}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(anlageVTotals.receivedNk)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">{formatCurrency(anlageVTotals.totalIncome)}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(anlageVTotals.operatingCosts)}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(anlageVTotals.maintenanceCosts)}</td>
                  <td className="px-4 py-3 text-right text-blue-700">{formatCurrency(anlageVTotals.surplus)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Monatsbericht Mieten */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <FileSpreadsheet className="w-4 h-4 text-blue-600" /> Monatsbericht Mieten & Rückstände
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={reportMonth} onChange={(e) => setReportMonth(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white" />
          <button type="button" onClick={() => exportMonthlyReport('csv')} className="inline-flex items-center gap-1 rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" onClick={() => exportMonthlyReport('pdf')} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-blue-700">
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      <LetterTemplatesModal
        open={letterModalOpen}
        onClose={() => setLetterModalOpen(false)}
        initialType={letterType}
        houses={houses}
        apartments={apartments}
        tenants={tenants}
        payments={payments}
        settings={settings}
      />
    </div>
  );
}

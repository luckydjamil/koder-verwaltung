import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  DoorOpen,
  Euro,
  Wrench,
} from 'lucide-react';
import type { Apartment, House, Payment, RepairTask, Tenant } from '../types';
import { formatCurrency, formatDate } from '../utils/format';
import { PaymentStatusBadge, RepairStatusBadge, RepairUrgencyBadge } from '../components/UiPrimitives';

interface DashboardProps {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  payments: Payment[];
  repairs: RepairTask[];
  onNavigate: (tab: string) => void;
}

export function DashboardPage({
  houses,
  apartments,
  tenants,
  payments,
  repairs,
  onNavigate,
}: DashboardProps) {
  const rentedCount = apartments.filter((a) => a.status === 'vermietet').length;
  const freeCount = apartments.filter((a) => a.status === 'frei').length;
  const renoCount = apartments.filter((a) => a.status === 'in_renovierung').length;

  const currentMonth = new Date().toISOString().slice(0, 7);
  const months = Array.from(new Set(payments.map((p) => p.month))).sort();
  const activeMonth = months.includes(currentMonth) ? currentMonth : months[months.length - 1] ?? currentMonth;

  const monthPayments = payments.filter((p) => p.month === activeMonth);
  const expectedRentMonth = monthPayments.reduce((sum, p) => sum + p.expectedAmount, 0);
  const receivedRentMonth = monthPayments.reduce((sum, p) => sum + p.paidAmount, 0);

  const openOrOverduePayments = payments.filter(
    (p) => p.status === 'offen' || p.status === 'teilweise_bezahlt' || p.status === 'ueberfaellig'
  );
  const totalArrears = openOrOverduePayments.reduce((sum, p) => sum + Math.max(0, p.expectedAmount - p.paidAmount), 0);

  const openRepairs = repairs.filter((r) => r.status !== 'erledigt');

  const upcomingItems: Array<{ id: string; date: string; title: string; subtitle: string; type: 'frist' | 'reparatur' }> = [];
  for (const t of tenants) {
    const apt = apartments.find((a) => a.id === t.apartmentId);
    for (const dl of t.deadlines) {
      if (!dl.done) {
        upcomingItems.push({
          id: dl.id,
          date: dl.date,
          title: dl.title,
          subtitle: `${t.firstName} ${t.lastName}${apt ? ` · ${apt.number}` : ''}`,
          type: 'frist',
        });
      }
    }
  }
  for (const r of openRepairs) {
    const date = r.appointmentDate ? r.appointmentDate.slice(0, 10) : r.reminderDate || r.dueDate;
    if (date) {
      const apt = apartments.find((a) => a.id === r.apartmentId);
      upcomingItems.push({
        id: r.id,
        date,
        title: r.title,
        subtitle: `${r.craftsmanName || 'Handwerker offen'}${apt ? ` · ${apt.number}` : ''}`,
        type: 'reparatur',
      });
    }
  }
  upcomingItems.sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-5">
      {/* Kompakte Kennzahlen-Leiste */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('houses')}
          className="text-left bg-white rounded-xl border border-slate-200 px-3.5 py-3 shadow-sm hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Häuser & Whg.</span>
            <Building2 className="w-3.5 h-3.5 text-blue-600" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">
            {houses.length} / {apartments.length}
          </div>
          <div className="text-[11px] text-slate-500">Objekte & Einheiten</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('apartments')}
          className="text-left bg-white rounded-xl border border-slate-200 px-3.5 py-3 shadow-sm hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Vermietet / Frei</span>
            <DoorOpen className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">
            {rentedCount} / {freeCount}
          </div>
          <div className="text-[11px] text-slate-500">
            {renoCount > 0 ? `${renoCount} in Renovierung` : 'Bestandsstatus'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="text-left bg-white rounded-xl border border-slate-200 px-3.5 py-3 shadow-sm hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Miete ({activeMonth})</span>
            <Euro className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">{formatCurrency(receivedRentMonth)}</div>
          <div className="text-[11px] text-slate-500">Soll: {formatCurrency(expectedRentMonth)}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="text-left bg-white rounded-xl border border-slate-200 px-3.5 py-3 shadow-sm hover:border-rose-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Offene Mieten</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className={`text-lg font-bold mt-1 ${totalArrears > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {formatCurrency(totalArrears)}
          </div>
          <div className="text-[11px] text-slate-500">{openOrOverduePayments.length} Position(en)</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tenants')}
          className="text-left bg-white rounded-xl border border-slate-200 px-3.5 py-3 shadow-sm hover:border-amber-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Anstehende Fristen</span>
            <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">{upcomingItems.length}</div>
          <div className="text-[11px] text-slate-500">Fristen & Termine</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('repairs')}
          className="text-left bg-white rounded-xl border border-slate-200 px-3.5 py-3 shadow-sm hover:border-amber-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Offene Reparaturen</span>
            <Wrench className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">{openRepairs.length}</div>
          <div className="text-[11px] text-slate-500">
            {openRepairs.filter((r) => r.urgency === 'hoch' || r.urgency === 'notfall').length} dringend
          </div>
        </button>
      </div>

      {/* Listenansichten: Zahlungseingänge/Rückstände, Fristen & Reparaturen */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Offene Zahlungen */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Offene & überfällige Mieten</h3>
            <button type="button" onClick={() => onNavigate('payments')} className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1">
              Alle <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {openOrOverduePayments.length === 0 ? (
              <div className="p-4 text-xs text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> Alle Mieten vollständig eingegangen.
              </div>
            ) : (
              openOrOverduePayments.slice(0, 6).map((p) => {
                const apt = apartments.find((a) => a.id === p.apartmentId);
                const tenant = tenants.find((t) => t.id === p.tenantId);
                const rest = Math.max(0, p.expectedAmount - p.paidAmount);
                return (
                  <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {apt?.number ?? '–'} · {tenant ? `${tenant.firstName} ${tenant.lastName}` : 'Mieter'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {p.month} · Offen: <strong className="text-rose-600">{formatCurrency(rest)}</strong>
                      </div>
                    </div>
                    <PaymentStatusBadge status={p.status} />
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Anstehende Fristen & Aufgaben */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Anstehende Fristen & Termine</h3>
            <button type="button" onClick={() => onNavigate('tenants')} className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1">
              Mieter <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {upcomingItems.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">Keine anstehenden Fristen oder Termine.</div>
            ) : (
              upcomingItems.slice(0, 6).map((item) => (
                <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
                  </div>
                  <span className="text-[11px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md shrink-0">
                    {formatDate(item.date)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Offene Reparaturen */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Offene Reparaturen</h3>
            <button type="button" onClick={() => onNavigate('repairs')} className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1">
              Alle <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {openRepairs.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">Keine offenen Reparaturen.</div>
            ) : (
              openRepairs.slice(0, 6).map((r) => {
                const apt = apartments.find((a) => a.id === r.apartmentId);
                const house = houses.find((h) => h.id === r.houseId);
                return (
                  <div key={r.id} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{r.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {house?.name.split('–')[0].trim()}{apt ? ` · ${apt.number}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <RepairUrgencyBadge urgency={r.urgency} />
                      <RepairStatusBadge status={r.status} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Kompakte Häuser-Übersicht */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Objektübersicht</h3>
          <button type="button" onClick={() => onNavigate('houses')} className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1">
            Häuser verwalten <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {houses.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Noch keine Häuser angelegt. Erstellen Sie Ihr erstes Haus unter „Häuser“ oder laden Sie die Beispieldaten in den Einstellungen.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2.5">Haus / Adresse</th>
                  <th className="px-4 py-2.5">Baujahr</th>
                  <th className="px-4 py-2.5 text-right">Wohnungen</th>
                  <th className="px-4 py-2.5 text-right">Vermietet / Frei</th>
                  <th className="px-4 py-2.5 text-right">Soll-Warmmiete / Monat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {houses.map((house) => {
                  const houseApts = apartments.filter((a) => a.houseId === house.id);
                  const hRented = houseApts.filter((a) => a.status === 'vermietet').length;
                  const hFree = houseApts.filter((a) => a.status === 'frei').length;
                  const hTarget = houseApts
                    .filter((a) => a.status === 'vermietet')
                    .reduce((sum, a) => sum + a.coldRent + a.utilityPrepayment, 0);
                  return (
                    <tr key={house.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{house.name}</div>
                        <div className="text-xs text-slate-500">{house.address}, {house.zipCity}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{house.buildYear}</td>
                      <td className="px-4 py-2.5 text-right font-medium">{houseApts.length}</td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="text-emerald-700 font-medium">{hRented}</span> /{' '}
                        <span className="text-blue-700 font-medium">{hFree}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900">{formatCurrency(hTarget)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

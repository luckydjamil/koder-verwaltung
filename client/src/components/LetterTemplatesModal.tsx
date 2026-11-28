import React, { useEffect, useState } from 'react';
import jsPDF from 'jspdf';
import { AlertTriangle, Download, Mail, Send } from 'lucide-react';
import type { Apartment, AppSettings, House, HouseSettlement, Payment, Tenant } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDate } from '../utils/format';
import { Modal } from './UiPrimitives';

export type LetterType = 'mahnung' | 'mieterhoehung' | 'nebenkosten';

interface LetterTemplatesModalProps {
  open: boolean;
  onClose: () => void;
  initialType?: LetterType;
  initialTenantId?: string;
  initialPayment?: Payment | null;
  initialSettlement?: { house: House; year: number; row: HouseSettlement['rows'][number] } | null;
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  payments: Payment[];
  settings: AppSettings;
}

export function LetterTemplatesModal({
  open,
  onClose,
  initialType = 'mahnung',
  initialTenantId,
  initialPayment,
  initialSettlement,
  houses,
  apartments,
  tenants,
  payments,
  settings,
}: LetterTemplatesModalProps) {
  const [letterType, setLetterType] = useState<LetterType>(initialType);
  const [tenantId, setTenantId] = useState(initialTenantId ?? tenants[0]?.id ?? '');

  // Mahnung
  const [mahnungStufe, setMahnungStufe] = useState<'erinnerung' | 'mahnung1' | 'mahnung2'>('erinnerung');
  const [openAmount, setOpenAmount] = useState('0');
  const [paymentMonth, setPaymentMonth] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');

  // Mieterhöhung
  const [newColdRent, setNewColdRent] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [capLimitPercent, setCapLimitPercent] = useState<15 | 20>(15);

  // Nebenkosten
  const [nkYear, setNkYear] = useState('2026');
  const [nkAllocated, setNkAllocated] = useState('0');
  const [nkPrepaid, setNkPrepaid] = useState('0');
  const [nkIsDraft, setNkIsDraft] = useState(true);

  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');

  const tenant = tenants.find((t) => t.id === tenantId) ?? tenants[0];
  const apt = apartments.find((a) => a.id === tenant?.apartmentId);
  const house = houses.find((h) => h.id === apt?.houseId);

  useEffect(() => {
    if (!open) return;
    setLetterType(initialType);
    if (initialTenantId) setTenantId(initialTenantId);
    else if (initialPayment?.tenantId) setTenantId(initialPayment.tenantId);
    else if (!tenantId && tenants[0]) setTenantId(tenants[0].id);

    const plus10Days = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    setDeadlineDate(plus10Days);

    if (initialPayment) {
      setOpenAmount(String(Math.max(0, initialPayment.expectedAmount - initialPayment.paidAmount).toFixed(2)));
      setPaymentMonth(initialPayment.month);
    }

    if (initialSettlement) {
      setNkYear(String(initialSettlement.year));
      setNkAllocated(initialSettlement.row.allocatedCost.toFixed(2));
      setNkPrepaid(initialSettlement.row.totalPrepaid.toFixed(2));
      const matchingTenant = tenants.find((t) => t.apartmentId === initialSettlement.row.apartmentId);
      if (matchingTenant) setTenantId(matchingTenant.id);
    }
  }, [open, initialType, initialTenantId, initialPayment, initialSettlement]);

  // Felder aktualisieren, wenn Mieter wechselt
  useEffect(() => {
    if (!tenant) return;
    if (!initialPayment) {
      const openPay = payments.find(
        (p) => (p.tenantId === tenant.id || p.apartmentId === tenant.apartmentId) && p.status !== 'bezahlt'
      );
      if (openPay) {
        setOpenAmount(String(Math.max(0, openPay.expectedAmount - openPay.paidAmount).toFixed(2)));
        setPaymentMonth(openPay.month);
      }
    }
    setNewColdRent(String(Math.round(tenant.coldRent * 1.1)));
    const nextQuarter = new Date();
    nextQuarter.setMonth(nextQuarter.getMonth() + 3, 1);
    setEffectiveDate(nextQuarter.toISOString().slice(0, 10));
  }, [tenantId]);

  const currentCold = tenant?.coldRent ?? 0;
  const targetCold = Number(newColdRent) || 0;
  const increasePct = currentCold > 0 ? ((targetCold - currentCold) / currentCold) * 100 : 0;
  const exceedsCap = increasePct > capLimitPercent;

  // Text automatisch generieren
  useEffect(() => {
    if (!tenant) return;
    const salutation = `Sehr geehrte(r) ${tenant.firstName} ${tenant.lastName},`;
    const aptLabel = `${house?.address ?? ''}, ${apt?.number ?? ''}`;

    if (letterType === 'mahnung') {
      const titleMap = {
        erinnerung: `Freundliche Zahlungserinnerung – Miete ${paymentMonth || 'aktueller Monat'}`,
        mahnung1: `1. Mahnung – Offene Mietzahlung ${paymentMonth || ''}`,
        mahnung2: `2. Mahnung (Letzte Frist) – Mietrückstand ${paymentMonth || ''}`,
      };
      setSubject(titleMap[mahnungStufe]);
      setBodyText(
        `${salutation}\n\n` +
          `bei der Prüfung unserer Mieteingänge für die Wohnung ${aptLabel} haben wir festgestellt, dass für den Zeitraum ${paymentMonth || '(siehe Konto)'} noch ein offener Betrag in Höhe von ${formatCurrency(Number(openAmount) || 0)} besteht.\n\n` +
          (mahnungStufe === 'erinnerung'
            ? `Sicherlich handelt es sich hierbei um ein Versehen. Wir bitten Sie, den offenen Betrag bis spätestens ${formatDate(deadlineDate)} zu überweisen.`
            : `Wir bitten Sie dringend, den rückständigen Betrag in Höhe von ${formatCurrency(Number(openAmount) || 0)} bis spätestens ${formatDate(deadlineDate)} auf unser bekanntes Mietkonto zu überweisen.`) +
          `\n\nSollte sich Ihre Zahlung mit diesem Schreiben gekreuzt haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.\n\nMit freundlichen Grüßen\n${settings.propertyOwnerName}`
      );
    } else if (letterType === 'mieterhoehung') {
      setSubject(`Anpassung der Nettokaltmiete gemäß § 558 BGB – ${apt?.number ?? ''}`);
      setBodyText(
        `${salutation}\n\n` +
          `für Ihre gemietete Wohnung (${aptLabel}, ${apt?.areaSqm ?? 0} m²) beträgt die aktuelle Nettokaltmiete ${formatCurrency(currentCold)}.\n\n` +
          `Unter Berücksichtigung der ortsüblichen Vergleichsmiete sowie der gesetzlichen Kappungsgrenze (${capLimitPercent} % in drei Jahren) bitten wir um Ihre Zustimmung zur Anpassung der monatlichen Nettokaltmiete auf ${formatCurrency(targetCold)} (Erhöhung um ${increasePct.toFixed(1)} %) mit Wirkung zum ${formatDate(effectiveDate)}.\n\n` +
          `Die monatliche Nebenkostenvorauszahlung bleibt unverändert bei ${formatCurrency(tenant.utilityPrepayment)}. Die neue Gesamtmiete beträgt somit ${formatCurrency(targetCold + tenant.utilityPrepayment)}.\n\n` +
          `Bitte senden Sie uns Ihre schriftliche Zustimmung bis zum Ablauf des übernächsten Monats zu.\n\nMit freundlichen Grüßen\n${settings.propertyOwnerName}`
      );
    } else {
      const allocated = Number(nkAllocated) || 0;
      const prepaid = Number(nkPrepaid) || 0;
      const diff = allocated - prepaid;
      setSubject(
        `${nkIsDraft ? '[ENTWURF] ' : ''}Nebenkostenabrechnung ${nkYear} – ${apt?.number ?? ''}`
      );
      setBodyText(
        `${salutation}\n\n` +
          `anbei erhalten Sie die Übersicht Ihrer Nebenkostenabrechnung für das Abrechnungsjahr ${nkYear} für die Wohnung ${aptLabel}:\n\n` +
          `- Anteilige umlagefähige Betriebskosten: ${formatCurrency(allocated)}\n` +
          `- Geleistete Vorauszahlungen: ${formatCurrency(prepaid)}\n` +
          `- Ergebnis: ${diff > 0 ? `Nachzahlung von ${formatCurrency(diff)}` : `Guthaben von ${formatCurrency(Math.abs(diff))}`}\n\n` +
          (diff > 0
            ? `Wir bitten um Überweisung der Nachzahlung in Höhe von ${formatCurrency(diff)} innerhalb von 30 Tagen nach Erhalt dieser Abrechnung.`
            : `Ihr Guthaben in Höhe von ${formatCurrency(Math.abs(diff))} wird Ihnen auf Ihr bekanntes Konto erstattet bzw. mit der nächsten Miete verrechnet.`) +
          (nkIsDraft ? `\n\n[HINWEIS: DIESES SCHREIBEN IST EIN ENTWURF – VOR VERSAND PRÜFEN]` : '') +
          `\n\nMit freundlichen Grüßen\n${settings.propertyOwnerName}`
      );
    }
  }, [letterType, tenantId, mahnungStufe, openAmount, paymentMonth, deadlineDate, newColdRent, effectiveDate, capLimitPercent, nkYear, nkAllocated, nkPrepaid, nkIsDraft]);

  const [mailSending, setMailSending] = useState(false);
  const [mailStatus, setMailStatus] = useState('');

  function buildLetterPdf() {
    if (!tenant) return null;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(9);
    doc.setTextColor(110);
    doc.text(settings.propertyOwnerName, 20, 22);

    doc.setFontSize(11);
    doc.setTextColor(20);
    doc.text(`${tenant.firstName} ${tenant.lastName}`, 20, 38);
    doc.text(`${house?.address ?? ''} (${apt?.number ?? ''})`, 20, 44);
    doc.text(`${house?.zipCity ?? ''}`, 20, 50);

    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(`Datum: ${formatDate(new Date().toISOString())}`, 150, 38);

    doc.setFontSize(12);
    doc.setTextColor(15);
    doc.setFont('helvetica', 'bold');
    doc.text(subject, 20, 72, { maxWidth: 170 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const lines = doc.splitTextToSize(bodyText, 170);
    doc.text(lines, 20, 86);
    return doc;
  }

  function exportLetterPdf() {
    const doc = buildLetterPdf();
    if (!doc || !tenant) return;
    doc.save(`anschreiben-${letterType}-${tenant.lastName.toLowerCase()}.pdf`);
  }

  async function handleSendEmail() {
    if (!tenant) return;
    if (!tenant.email || tenant.email.includes('***')) {
      setMailStatus('Für diesen Mieter ist keine gültige E-Mail-Adresse hinterlegt.');
      return;
    }
    const doc = buildLetterPdf();
    if (!doc) return;
    setMailSending(true);
    setMailStatus('');
    try {
      const dataUri = doc.output('datauristring');
      const base64 = dataUri.split(',')[1];
      const filename = `anschreiben-${letterType}-${tenant.lastName.toLowerCase()}.pdf`;
      const res = await apiRequest<{ message: string }>('/api/mail/send', {
        method: 'POST',
        body: JSON.stringify({
          to: tenant.email,
          subject,
          text: bodyText,
          attachmentBase64: base64,
          attachmentFilename: filename,
        }),
      });
      setMailStatus(res.message);
    } catch (err) {
      setMailStatus(err instanceof Error ? err.message : 'E-Mail-Versand fehlgeschlagen.');
    } finally {
      setMailSending(false);
    }
  }

  return (
    <Modal open={open} title="Mietanschreiben & Mahnwesen-Vorlagen" onClose={onClose} wide>
      {tenants.length === 0 ? (
        <p className="text-sm text-slate-500">Bitte legen Sie zuerst einen Mieter an, um Anschreiben zu erstellen.</p>
      ) : (
        <div className="space-y-4">
          {/* Vorlagenauswahl */}
          <div className="flex flex-wrap gap-2">
            {([
              { id: 'mahnung', label: 'Zahlungserinnerung / Mahnung' },
              { id: 'mieterhoehung', label: 'Mieterhöhung (§ 558 BGB)' },
              { id: 'nebenkosten', label: 'Nebenkosten-Anschreiben' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLetterType(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                  letterType === t.id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Mieterauswahl */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mieter / Empfänger</label>
              <select
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {tenants.map((t) => {
                  const a = apartments.find((x) => x.id === t.apartmentId);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.firstName} {t.lastName} ({a?.number ?? '–'})
                    </option>
                  );
                })}
              </select>
            </div>

            {letterType === 'mahnung' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Mahnstufe</label>
                <select
                  value={mahnungStufe}
                  onChange={(e) => setMahnungStufe(e.target.value as 'erinnerung' | 'mahnung1' | 'mahnung2')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="erinnerung">Zahlungserinnerung</option>
                  <option value="mahnung1">1. Mahnung</option>
                  <option value="mahnung2">2. Mahnung (Letzte Frist)</option>
                </select>
              </div>
            )}

            {letterType === 'mieterhoehung' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Kappungsgrenze (3 Jahre)</label>
                <select
                  value={capLimitPercent}
                  onChange={(e) => setCapLimitPercent(Number(e.target.value) as 15 | 20)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value={15}>15 % (angespannter Wohnungsmarkt)</option>
                  <option value={20}>20 % (regulär)</option>
                </select>
              </div>
            )}
          </div>

          {/* Spezifische Parameter */}
          {letterType === 'mahnung' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Offener Betrag (€)</label>
                <input type="number" step="0.01" value={openAmount} onChange={(e) => setOpenAmount(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Monat</label>
                <input type="month" value={paymentMonth} onChange={(e) => setPaymentMonth(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Zahlungsfrist bis</label>
                <input type="date" value={deadlineDate} onChange={(e) => setDeadlineDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
            </div>
          )}

          {letterType === 'mieterhoehung' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Aktuelle Kaltmiete</label>
                  <input type="text" disabled value={formatCurrency(currentCold)} className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Neue Kaltmiete (€)</label>
                  <input type="number" step="0.01" value={newColdRent} onChange={(e) => setNewColdRent(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Wirksam ab</label>
                  <input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
                </div>
              </div>
              {exceedsCap && (
                <div className="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Achtung: Erhöhung von {increasePct.toFixed(1)} % überschreitet die gewählte Kappungsgrenze von {capLimitPercent} %!
                </div>
              )}
            </div>
          )}

          {letterType === 'nebenkosten' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Jahr</label>
                <input type="number" value={nkYear} onChange={(e) => setNkYear(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Anteilige Kosten (€)</label>
                <input type="number" step="0.01" value={nkAllocated} onChange={(e) => setNkAllocated(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Vorauszahlungen (€)</label>
                <input type="number" step="0.01" value={nkPrepaid} onChange={(e) => setNkPrepaid(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <label className="flex items-center gap-1.5 text-xs text-slate-700 pb-2">
                <input type="checkbox" checked={nkIsDraft} onChange={(e) => setNkIsDraft(e.target.checked)} />
                Als Entwurf kennzeichnen
              </label>
            </div>
          )}

          {/* Betreff & Text (editierbar) */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Betreff</label>
              <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Brieftext (vor PDF-Export frei anpassbar)</label>
              <textarea rows={8} value={bodyText} onChange={(e) => setBodyText(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed font-mono" />
            </div>
          </div>

          {mailStatus && (
            <div className="text-xs font-medium bg-blue-50 border border-blue-200 text-blue-800 rounded-xl px-3 py-2">
              {mailStatus}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Schließen
            </button>
            {tenant?.email && !tenant.email.includes('***') && (
              <a
                href={`mailto:${encodeURIComponent(tenant.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium"
              >
                <Mail className="w-4 h-4" /> Mail-App öffnen
              </a>
            )}
            <button
              type="button"
              onClick={handleSendEmail}
              disabled={mailSending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-60"
            >
              <Send className="w-4 h-4" /> {mailSending ? 'Sende...' : 'Per E-Mail senden (PDF)'}
            </button>
            <button
              type="button"
              onClick={exportLetterPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
            >
              <Download className="w-4 h-4" /> PDF speichern
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

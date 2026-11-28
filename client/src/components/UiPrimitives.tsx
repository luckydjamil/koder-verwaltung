import React from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import type { ApartmentStatus, PaymentStatus, RepairStatus, RepairUrgency } from '../types';

export function Badge({
  children,
  variant = 'neutral',
}: {
  children: React.ReactNode;
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}) {
  const styles: Record<string, string> = {
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    warning: 'bg-amber-50 text-amber-700 border-amber-200',
    danger: 'bg-rose-50 text-rose-700 border-rose-200',
    info: 'bg-blue-50 text-blue-700 border-blue-200',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${styles[variant]}`}>
      {children}
    </span>
  );
}

export function ApartmentStatusBadge({ status }: { status: ApartmentStatus }) {
  if (status === 'vermietet') return <Badge variant="success">Vermietet</Badge>;
  if (status === 'frei') return <Badge variant="info">Frei</Badge>;
  return <Badge variant="warning">In Renovierung</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  if (status === 'bezahlt') return <Badge variant="success">Bezahlt</Badge>;
  if (status === 'teilweise_bezahlt') return <Badge variant="warning">Teilweise bezahlt</Badge>;
  if (status === 'ueberfaellig') return <Badge variant="danger">Überfällig</Badge>;
  return <Badge variant="neutral">Offen</Badge>;
}

export function RepairStatusBadge({ status }: { status: RepairStatus }) {
  if (status === 'erledigt') return <Badge variant="success">Erledigt</Badge>;
  if (status === 'in_bearbeitung') return <Badge variant="info">In Bearbeitung</Badge>;
  if (status === 'wartend') return <Badge variant="warning">Wartend</Badge>;
  return <Badge variant="danger">Offen</Badge>;
}

export function RepairUrgencyBadge({ urgency }: { urgency: RepairUrgency }) {
  if (urgency === 'notfall') return <Badge variant="danger">Notfall</Badge>;
  if (urgency === 'hoch') return <Badge variant="warning">Hoch</Badge>;
  if (urgency === 'mittel') return <Badge variant="info">Mittel</Badge>;
  return <Badge variant="neutral">Niedrig</Badge>;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            aria-label="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error';
}

export function ToastContainer({ toasts, onDismiss }: { toasts: ToastMessage[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-2 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium ${
            t.type === 'success'
              ? 'bg-white border-emerald-200 text-emerald-800'
              : 'bg-white border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            {t.text}
          </span>
          <button type="button" onClick={() => onDismiss(t.id)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

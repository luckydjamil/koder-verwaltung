import React, { useState } from 'react';
import { Eye, FileText, FolderOpen, Lock, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { Apartment, DocumentCategory, DocumentItem, House, Tenant } from '../types';
import { apiRequest } from '../utils/api';
import { formatBytes, formatDate } from '../utils/format';
import { Badge, Modal } from '../components/UiPrimitives';

interface DocumentsPageProps {
  houses: House[];
  apartments: Apartment[];
  tenants: Tenant[];
  documents: DocumentItem[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

const CAT_LABELS: Record<DocumentCategory, string> = {
  mietvertrag: 'Mietvertrag',
  ausweis: 'Ausweis / Bonität (Sensibel)',
  beleg: 'Nebenkosten-Beleg',
  reparatur: 'Reparatur / Foto',
  haus_foto: 'Hausfoto',
  haus_dokument: 'Hausdokument',
  sonstiges: 'Sonstiges',
};

export function DocumentsPage({ houses, apartments, tenants, documents, isAdmin, onRefresh, onNotify }: DocumentsPageProps) {
  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState('alle');
  const [categoryFilter, setCategoryFilter] = useState('alle');
  const [modalOpen, setModalOpen] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('haus_dokument');
  const [houseId, setHouseId] = useState(houses[0]?.id ?? '');
  const [apartmentId, setApartmentId] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [sensitive, setSensitive] = useState(false);
  const [error, setError] = useState('');

  const q = search.trim().toLowerCase();
  const filtered = documents.filter((d) => {
    if (houseFilter !== 'alle' && d.houseId !== houseFilter) return false;
    if (categoryFilter !== 'alle' && d.category !== categoryFilter) return false;
    if (q) {
      const hay = `${d.title} ${d.originalName} ${CAT_LABELS[d.category]}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Bitte wählen Sie eine PDF- oder Bilddatei aus.');
      return;
    }
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('title', title || file.name);
      form.append('category', category);
      form.append('entityType', tenantId ? 'tenant' : apartmentId ? 'apartment' : 'house');
      form.append('entityId', tenantId || apartmentId || houseId);
      if (houseId) form.append('houseId', houseId);
      if (apartmentId) form.append('apartmentId', apartmentId);
      if (tenantId) form.append('tenantId', tenantId);
      form.append('sensitive', String(sensitive));

      await apiRequest('/api/documents/upload', { method: 'POST', body: form });
      setModalOpen(false);
      setFile(null);
      setTitle('');
      onNotify?.('Dokument hochgeladen.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload fehlgeschlagen.');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Dieses Dokument wirklich löschen?')) return;
    await apiRequest(`/api/documents/${id}`, { method: 'DELETE' });
    onNotify?.('Dokument gelöscht.');
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Dokumente & Datenschutz ({filtered.length})</h2>
          <p className="text-sm text-slate-500">Geordnet nach Haus, Wohnung und Mieter. Unterstützt PDF- und Bilddateien.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Dokument hochladen
          </button>
        )}
      </div>

      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Suche nach Dateiname oder Titel..."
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
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
            <option value="alle">Alle Kategorien</option>
            {Object.entries(CAT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-800">Keine Dokumente vorhanden</div>
          <p className="text-sm text-slate-500">Laden Sie PDFs (z. B. Mietverträge, Belege) oder Fotos hoch.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Dokument</th>
                <th className="px-4 py-3">Kategorie</th>
                <th className="px-4 py-3">Zuordnung</th>
                <th className="px-4 py-3">Größe / Datum</th>
                <th className="px-4 py-3 text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((d) => {
                const house = houses.find((h) => h.id === d.houseId);
                const apt = apartments.find((a) => a.id === d.apartmentId);
                const tenant = tenants.find((t) => t.id === d.tenantId);

                return (
                  <tr key={d.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            {d.title}
                            {d.sensitive && (
                              <Badge variant="warning">
                                <Lock className="w-3 h-3 mr-1" /> Sensibel
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{d.originalName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">{CAT_LABELS[d.category]}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {[house?.name.split('–')[0].trim(), apt?.number, tenant ? `${tenant.firstName} ${tenant.lastName}` : '']
                        .filter(Boolean)
                        .join(' · ') || '–'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatBytes(d.size)} · {formatDate(d.uploadedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={`/api/documents/${d.id}/file`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" /> Öffnen
                        </a>
                        {isAdmin && (
                          <button type="button" onClick={() => handleDelete(d.id)} className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} title="Dokument hochladen (PDF / Bild)" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleUpload} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Datei auswählen</label>
            <input
              type="file"
              accept="application/pdf,image/*"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                if (f && !title) setTitle(f.name);
              }}
              className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-blue-50 file:text-blue-700 file:font-medium"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Titel</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" required />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kategorie</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                {Object.entries(CAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Haus</label>
              <select value={houseId} onChange={(e) => setHouseId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="">Kein Haus</option>
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Wohnung (optional)</label>
              <select value={apartmentId} onChange={(e) => setApartmentId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="">Keine Wohnung</option>
                {apartments.filter((a) => !houseId || a.houseId === houseId).map((a) => (
                  <option key={a.id} value={a.id}>{a.number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mieter (optional)</label>
              <select value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                <option value="">Kein Mieter</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>{t.firstName} {t.lastName}</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} className="rounded border-slate-300" />
            Als sensibles Dokument markieren (nur für Verwalter sichtbar)
          </label>

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Abbrechen
            </button>
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
              <Upload className="w-4 h-4" /> Hochladen
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

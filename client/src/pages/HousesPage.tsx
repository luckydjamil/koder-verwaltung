import React, { useState } from 'react';
import { Building2, Edit2, FileText, ImagePlus, Plus, Trash2 } from 'lucide-react';
import type { Apartment, DocumentItem, House } from '../types';
import { apiRequest } from '../utils/api';
import { Modal } from '../components/UiPrimitives';

interface HousesPageProps {
  houses: House[];
  apartments: Apartment[];
  documents: DocumentItem[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

export function HousesPage({ houses, apartments, documents, isAdmin, onRefresh }: HousesPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<House | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [zipCity, setZipCity] = useState('');
  const [buildYear, setBuildYear] = useState('2000');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  function openCreate() {
    setEditing(null);
    setName('');
    setAddress('');
    setZipCity('');
    setBuildYear('2000');
    setNotes('');
    setError('');
    setModalOpen(true);
  }

  function openEdit(h: House) {
    setEditing(h);
    setName(h.name);
    setAddress(h.address);
    setZipCity(h.zipCity);
    setBuildYear(String(h.buildYear));
    setNotes(h.notes);
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const payload = { name, address, zipCity, buildYear: Number(buildYear), notes };
      if (editing) {
        await apiRequest(`/api/houses/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/api/houses', { method: 'POST', body: JSON.stringify(payload) });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Dieses Haus wirklich löschen?')) return;
    try {
      await apiRequest(`/api/houses/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
    }
  }

  async function handleFileUpload(houseId: string, category: 'haus_foto' | 'haus_dokument', file: File) {
    const form = new FormData();
    form.append('file', file);
    form.append('title', file.name);
    form.append('category', category);
    form.append('entityType', 'house');
    form.append('entityId', houseId);
    form.append('houseId', houseId);
    await apiRequest('/api/documents/upload', { method: 'POST', body: form });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Häuser</h2>
          <p className="text-sm text-slate-500">Verwalten Sie Ihre Gebäude, Baujahre, Fotos und Hausdokumente.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5 transition"
          >
            <Plus className="w-4 h-4" /> Neues Haus anlegen
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {houses.map((house) => {
          const houseApts = apartments.filter((a) => a.houseId === house.id);
          const houseDocs = documents.filter((d) => d.houseId === house.id && d.entityType === 'house');
          const photos = houseDocs.filter((d) => d.category === 'haus_foto' && d.mimeType.startsWith('image/'));
          const otherDocs = houseDocs.filter((d) => d.category !== 'haus_foto');

          return (
            <div key={house.id} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">{house.name}</h3>
                    <p className="text-sm text-slate-500">
                      {house.address}, {house.zipCity} · Baujahr {house.buildYear}
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(house)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                      title="Bearbeiten"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(house.id)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      title="Löschen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl p-3 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Wohnungen</div>
                  <div className="font-semibold text-slate-900">{houseApts.length}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Gesamtfläche</div>
                  <div className="font-semibold text-slate-900">
                    {houseApts.reduce((s, a) => s + a.areaSqm, 0)} m²
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Vermietet</div>
                  <div className="font-semibold text-slate-900">
                    {houseApts.filter((a) => a.status === 'vermietet').length} / {houseApts.length}
                  </div>
                </div>
              </div>

              {house.notes && (
                <p className="text-sm text-slate-600 bg-slate-50/70 rounded-xl p-3 border border-slate-100">
                  {house.notes}
                </p>
              )}

              {/* Fotos */}
              {photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {photos.map((p) => (
                    <a
                      key={p.id}
                      href={`/api/documents/${p.id}/file`}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl overflow-hidden border border-slate-200 h-24"
                    >
                      <img src={`/api/documents/${p.id}/file`} alt={p.title} className="w-full h-full object-cover" />
                    </a>
                  ))}
                </div>
              )}

              {/* Dokumente & Uploads */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Fotos & Dokumente ({houseDocs.length})
                  </span>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1.5 rounded-lg">
                        <ImagePlus className="w-3.5 h-3.5" /> Foto
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFileUpload(house.id, 'haus_foto', f);
                          }}
                        />
                      </label>
                      <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 px-2.5 py-1.5 rounded-lg">
                        <FileText className="w-3.5 h-3.5" /> Dokument
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFileUpload(house.id, 'haus_dokument', f);
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
                {otherDocs.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {otherDocs.map((d) => (
                      <a
                        key={d.id}
                        href={`/api/documents/${d.id}/file`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg"
                      >
                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                        {d.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={modalOpen} title={editing ? 'Haus bearbeiten' : 'Neues Haus anlegen'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Bezeichnung / Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Haus 1 – Musterstraße 12"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Straße & Hausnummer</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">PLZ & Ort</label>
              <input
                type="text"
                value={zipCity}
                onChange={(e) => setZipCity(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Baujahr</label>
            <input
              type="number"
              value={buildYear}
              onChange={(e) => setBuildYear(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Allgemeine Notizen</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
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

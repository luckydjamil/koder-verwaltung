import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import archiver from 'archiver';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { type AuthenticatedRequest, requireAdmin, requireAuth } from '../auth.js';
import { addSseClient, broadcastEvent } from '../events.js';
import {
  DATA_DIR,
  UPLOADS_DIR,
  clearSampleDataOnly,
  createBackupFile,
  listBackupFiles,
  loadDb,
  resetToSampleData,
  restoreFromBackupObject,
  saveDb,
} from '../store.js';
import type {
  Apartment,
  DocumentItem,
  House,
  Payment,
  PaymentStatus,
  RepairTask,
  Tenant,
  UtilityCost,
} from '../types.js';

export const apiRouter = Router();
apiRouter.use(requireAuth);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Nur PDF- und Bilddateien (JPG, PNG, WebP, GIF) sind erlaubt.'));
    }
  },
});

function maskTenant(tenant: Tenant, isAdmin: boolean): Tenant {
  if (isAdmin) return tenant;
  return {
    ...tenant,
    email: '*** (geschützt)',
    phone: '*** (geschützt)',
    emergencyContact: tenant.emergencyContact ? '*** (geschützt)' : undefined,
    notes: 'Sensible Mieterdaten nur für Verwalter sichtbar.',
  };
}

function computePaymentStatus(expected: number, paid: number, dueDate: string, currentStatus?: PaymentStatus): PaymentStatus {
  if (paid >= expected && expected > 0) return 'bezahlt';
  if (paid > 0 && paid < expected) return 'teilweise_bezahlt';
  const today = new Date().toISOString().slice(0, 10);
  if (dueDate < today || currentStatus === 'ueberfaellig') return 'ueberfaellig';
  return 'offen';
}

// ---------- HOUSES ----------
apiRouter.get('/houses', (_req, res) => {
  const db = loadDb();
  res.json(db.houses);
});

apiRouter.post('/houses', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body as Partial<House>;
  if (!body.name || !body.address) {
    res.status(400).json({ error: 'Name und Adresse sind erforderlich.' });
    return;
  }
  const house: House = {
    id: `haus-${crypto.randomUUID().slice(0, 8)}`,
    name: body.name.trim(),
    address: body.address.trim(),
    zipCity: (body.zipCity ?? '').trim(),
    buildYear: Number(body.buildYear) || new Date().getFullYear(),
    notes: body.notes ?? '',
    photoUrl: body.photoUrl,
    isSampleData: false,
    createdAt: new Date().toISOString(),
  };
  db.houses.push(house);
  saveDb(db);
  res.status(201).json(house);
});

apiRouter.put('/houses/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const house = db.houses.find((h) => h.id === req.params.id);
  if (!house) {
    res.status(404).json({ error: 'Haus nicht gefunden.' });
    return;
  }
  const body = req.body as Partial<House>;
  if (body.name !== undefined) house.name = body.name.trim();
  if (body.address !== undefined) house.address = body.address.trim();
  if (body.zipCity !== undefined) house.zipCity = body.zipCity.trim();
  if (body.buildYear !== undefined) house.buildYear = Number(body.buildYear);
  if (body.notes !== undefined) house.notes = body.notes;
  if (body.photoUrl !== undefined) house.photoUrl = body.photoUrl;
  saveDb(db);
  res.json(house);
});

apiRouter.delete('/houses/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const hasApartments = db.apartments.some((a) => a.houseId === req.params.id);
  if (hasApartments) {
    res.status(400).json({ error: 'Haus enthält noch Wohnungen. Bitte zuerst die Wohnungen entfernen.' });
    return;
  }
  db.houses = db.houses.filter((h) => h.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- APARTMENTS ----------
apiRouter.get('/apartments', (_req, res) => {
  const db = loadDb();
  res.json(db.apartments);
});

apiRouter.post('/apartments', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body as Partial<Apartment>;
  if (!body.houseId || !body.number) {
    res.status(400).json({ error: 'Haus und Wohnungsnummer sind erforderlich.' });
    return;
  }
  const apt: Apartment = {
    id: `whg-${crypto.randomUUID().slice(0, 8)}`,
    houseId: body.houseId,
    number: body.number.trim(),
    floor: (body.floor ?? '').trim(),
    areaSqm: Number(body.areaSqm) || 0,
    rooms: Number(body.rooms) || 1,
    coldRent: Number(body.coldRent) || 0,
    utilityPrepayment: Number(body.utilityPrepayment) || 0,
    status: body.status ?? 'frei',
    meterReadings: Array.isArray(body.meterReadings) ? body.meterReadings : [],
    notes: body.notes ?? '',
    isSampleData: false,
  };
  db.apartments.push(apt);
  saveDb(db);
  res.status(201).json(apt);
});

apiRouter.put('/apartments/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const apt = db.apartments.find((a) => a.id === req.params.id);
  if (!apt) {
    res.status(404).json({ error: 'Wohnung nicht gefunden.' });
    return;
  }
  const body = req.body as Partial<Apartment>;
  if (body.houseId !== undefined) apt.houseId = body.houseId;
  if (body.number !== undefined) apt.number = body.number.trim();
  if (body.floor !== undefined) apt.floor = body.floor.trim();
  if (body.areaSqm !== undefined) apt.areaSqm = Number(body.areaSqm);
  if (body.rooms !== undefined) apt.rooms = Number(body.rooms);
  if (body.coldRent !== undefined) apt.coldRent = Number(body.coldRent);
  if (body.utilityPrepayment !== undefined) apt.utilityPrepayment = Number(body.utilityPrepayment);
  if (body.status !== undefined) apt.status = body.status;
  if (body.meterReadings !== undefined) apt.meterReadings = body.meterReadings;
  if (body.notes !== undefined) apt.notes = body.notes;
  saveDb(db);
  res.json(apt);
});

apiRouter.delete('/apartments/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  db.apartments = db.apartments.filter((a) => a.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- TENANTS ----------
apiRouter.get('/tenants', (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const isAdmin = req.user?.role === 'admin';
  res.json(db.tenants.map((t) => maskTenant(t, isAdmin)));
});

apiRouter.post('/tenants', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body as Partial<Tenant>;
  if (!body.apartmentId || !body.firstName || !body.lastName || !body.leaseStart) {
    res.status(400).json({ error: 'Wohnung, Vorname, Nachname und Mietbeginn sind erforderlich.' });
    return;
  }
  const tenant: Tenant = {
    id: `miet-${crypto.randomUUID().slice(0, 8)}`,
    apartmentId: body.apartmentId,
    firstName: body.firstName.trim(),
    lastName: body.lastName.trim(),
    email: (body.email ?? '').trim(),
    phone: (body.phone ?? '').trim(),
    emergencyContact: body.emergencyContact?.trim(),
    leaseStart: body.leaseStart,
    leaseEnd: body.leaseEnd || undefined,
    coldRent: Number(body.coldRent) || 0,
    utilityPrepayment: Number(body.utilityPrepayment) || 0,
    depositAmount: Number(body.depositAmount) || 0,
    depositStatus: body.depositStatus ?? 'offen',
    deadlines: Array.isArray(body.deadlines) ? body.deadlines : [],
    notes: body.notes ?? '',
    isSampleData: false,
  };
  db.tenants.push(tenant);

  const apt = db.apartments.find((a) => a.id === tenant.apartmentId);
  if (apt && apt.status !== 'vermietet') {
    apt.status = 'vermietet';
  }
  saveDb(db);
  res.status(201).json(tenant);
});

apiRouter.put('/tenants/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const tenant = db.tenants.find((t) => t.id === req.params.id);
  if (!tenant) {
    res.status(404).json({ error: 'Mieter nicht gefunden.' });
    return;
  }
  const body = req.body as Partial<Tenant>;
  Object.assign(tenant, {
    apartmentId: body.apartmentId ?? tenant.apartmentId,
    firstName: body.firstName !== undefined ? body.firstName.trim() : tenant.firstName,
    lastName: body.lastName !== undefined ? body.lastName.trim() : tenant.lastName,
    email: body.email !== undefined ? body.email.trim() : tenant.email,
    phone: body.phone !== undefined ? body.phone.trim() : tenant.phone,
    emergencyContact: body.emergencyContact !== undefined ? body.emergencyContact : tenant.emergencyContact,
    leaseStart: body.leaseStart ?? tenant.leaseStart,
    leaseEnd: body.leaseEnd !== undefined ? body.leaseEnd || undefined : tenant.leaseEnd,
    coldRent: body.coldRent !== undefined ? Number(body.coldRent) : tenant.coldRent,
    utilityPrepayment: body.utilityPrepayment !== undefined ? Number(body.utilityPrepayment) : tenant.utilityPrepayment,
    depositAmount: body.depositAmount !== undefined ? Number(body.depositAmount) : tenant.depositAmount,
    depositStatus: body.depositStatus ?? tenant.depositStatus,
    deadlines: body.deadlines ?? tenant.deadlines,
    notes: body.notes ?? tenant.notes,
  });
  saveDb(db);
  res.json(tenant);
});

apiRouter.delete('/tenants/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  db.tenants = db.tenants.filter((t) => t.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- PAYMENTS ----------
apiRouter.get('/payments', (_req, res) => {
  const db = loadDb();
  res.json(db.payments);
});

apiRouter.post('/payments', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body as Partial<Payment>;
  if (!body.apartmentId || !body.month || body.expectedAmount === undefined) {
    res.status(400).json({ error: 'Wohnung, Monat und Sollmiete sind erforderlich.' });
    return;
  }
  const expected = Number(body.expectedAmount) || 0;
  const paid = Number(body.paidAmount) || 0;
  const dueDate = body.dueDate || `${body.month}-05`;
  const payment: Payment = {
    id: `pay-${crypto.randomUUID().slice(0, 8)}`,
    apartmentId: body.apartmentId,
    tenantId: body.tenantId,
    month: body.month,
    dueDate,
    expectedAmount: expected,
    paidAmount: paid,
    paidDate: body.paidDate || undefined,
    paymentMethod: body.paymentMethod,
    status: body.status ?? computePaymentStatus(expected, paid, dueDate),
    note: body.note,
    isSampleData: false,
  };
  db.payments.push(payment);
  saveDb(db);
  res.status(201).json(payment);
});

apiRouter.post('/payments/generate', requireAdmin, (req, res) => {
  const { month } = req.body as { month?: string };
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    res.status(400).json({ error: 'Gültiger Monat im Format JJJJ-MM erforderlich.' });
    return;
  }
  const db = loadDb();
  const created: Payment[] = [];
  for (const apt of db.apartments) {
    if (apt.status !== 'vermietet') continue;
    const exists = db.payments.some((p) => p.apartmentId === apt.id && p.month === month);
    if (exists) continue;
    const tenant = db.tenants.find((t) => t.apartmentId === apt.id && (!t.leaseEnd || t.leaseEnd >= `${month}-01`));
    const expected = (tenant?.coldRent ?? apt.coldRent) + (tenant?.utilityPrepayment ?? apt.utilityPrepayment);
    const dueDate = `${month}-05`;
    const payment: Payment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      apartmentId: apt.id,
      tenantId: tenant?.id,
      month,
      dueDate,
      expectedAmount: expected,
      paidAmount: 0,
      status: computePaymentStatus(expected, 0, dueDate),
      isSampleData: false,
    };
    db.payments.push(payment);
    created.push(payment);
  }
  saveDb(db);
  res.json({ createdCount: created.length, created });
});

apiRouter.put('/payments/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Zahlung nicht gefunden.' });
    return;
  }
  const body = req.body as Partial<Payment>;
  if (body.expectedAmount !== undefined) payment.expectedAmount = Number(body.expectedAmount);
  if (body.paidAmount !== undefined) payment.paidAmount = Number(body.paidAmount);
  if (body.paidDate !== undefined) payment.paidDate = body.paidDate || undefined;
  if (body.paymentMethod !== undefined) payment.paymentMethod = body.paymentMethod;
  if (body.dueDate !== undefined) payment.dueDate = body.dueDate;
  if (body.note !== undefined) payment.note = body.note;
  payment.status = body.status ?? computePaymentStatus(payment.expectedAmount, payment.paidAmount, payment.dueDate);
  saveDb(db);
  res.json(payment);
});

apiRouter.delete('/payments/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  db.payments = db.payments.filter((p) => p.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- UTILITY COSTS (NEBENKOSTEN) ----------
apiRouter.get('/utility-costs', (_req, res) => {
  const db = loadDb();
  res.json(db.utilityCosts);
});

apiRouter.post('/utility-costs', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body as Partial<UtilityCost>;
  if (!body.houseId || !body.title || body.amount === undefined || !body.periodYear) {
    res.status(400).json({ error: 'Haus, Bezeichnung, Betrag und Abrechnungsjahr sind erforderlich.' });
    return;
  }
  const item: UtilityCost = {
    id: `nk-${crypto.randomUUID().slice(0, 8)}`,
    houseId: body.houseId,
    apartmentId: body.apartmentId || undefined,
    periodYear: Number(body.periodYear),
    category: body.category ?? 'sonstiges',
    title: body.title.trim(),
    amount: Number(body.amount),
    date: body.date ?? new Date().toISOString().slice(0, 10),
    allocationKey: body.allocationKey ?? 'flaeche',
    receiptDocId: body.receiptDocId,
    note: body.note,
    isSampleData: false,
  };
  db.utilityCosts.push(item);
  saveDb(db);
  res.status(201).json(item);
});

apiRouter.put('/utility-costs/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const item = db.utilityCosts.find((u) => u.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Kostenposition nicht gefunden.' });
    return;
  }
  const body = req.body as Partial<UtilityCost>;
  Object.assign(item, {
    houseId: body.houseId ?? item.houseId,
    apartmentId: body.apartmentId !== undefined ? body.apartmentId || undefined : item.apartmentId,
    periodYear: body.periodYear !== undefined ? Number(body.periodYear) : item.periodYear,
    category: body.category ?? item.category,
    title: body.title !== undefined ? body.title.trim() : item.title,
    amount: body.amount !== undefined ? Number(body.amount) : item.amount,
    date: body.date ?? item.date,
    allocationKey: body.allocationKey ?? item.allocationKey,
    receiptDocId: body.receiptDocId !== undefined ? body.receiptDocId : item.receiptDocId,
    note: body.note !== undefined ? body.note : item.note,
  });
  saveDb(db);
  res.json(item);
});

apiRouter.delete('/utility-costs/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  db.utilityCosts = db.utilityCosts.filter((u) => u.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

apiRouter.get('/utility-costs/settlement', (req, res) => {
  const houseId = String(req.query.houseId ?? '');
  const year = Number(req.query.year) || new Date().getFullYear();
  const db = loadDb();

  const houses = houseId ? db.houses.filter((h) => h.id === houseId) : db.houses;
  const result = houses.map((house) => {
    const houseApts = db.apartments.filter((a) => a.houseId === house.id);
    const totalArea = houseApts.reduce((sum, a) => sum + a.areaSqm, 0) || 1;
    const totalUnits = houseApts.length || 1;
    const costs = db.utilityCosts.filter((c) => c.houseId === house.id && c.periodYear === year);
    const totalHouseCosts = costs.reduce((sum, c) => sum + c.amount, 0);

    const rows = houseApts.map((apt) => {
      const tenant = db.tenants.find((t) => t.apartmentId === apt.id);
      let allocatedCost = 0;
      for (const cost of costs) {
        if (cost.allocationKey === 'direkt' && cost.apartmentId) {
          if (cost.apartmentId === apt.id) allocatedCost += cost.amount;
        } else if (cost.allocationKey === 'einheiten') {
          allocatedCost += cost.amount / totalUnits;
        } else {
          allocatedCost += cost.amount * (apt.areaSqm / totalArea);
        }
      }

      // Vorauszahlungen aus tatsächlichen/geplanten Monaten im Jahr (vereinfacht 12 Monate für Entwurf, falls kein unterjähriger Einzug)
      let activeMonths = 12;
      if (tenant?.leaseStart) {
        const startYear = Number(tenant.leaseStart.slice(0, 4));
        const startMonth = Number(tenant.leaseStart.slice(5, 7));
        if (startYear > year) activeMonths = 0;
        else if (startYear === year) activeMonths = Math.max(0, 13 - startMonth);
      }
      const monthlyPrepayment = tenant ? tenant.utilityPrepayment : apt.utilityPrepayment;
      const totalPrepaid = apt.status === 'vermietet' ? monthlyPrepayment * activeMonths : 0;
      const balance = Number((allocatedCost - totalPrepaid).toFixed(2));

      return {
        apartmentId: apt.id,
        apartmentNumber: apt.number,
        areaSqm: apt.areaSqm,
        status: apt.status,
        tenantName: tenant ? `${tenant.firstName} ${tenant.lastName}` : 'Leerstand / Eigentümer',
        activeMonths,
        monthlyPrepayment,
        totalPrepaid: Number(totalPrepaid.toFixed(2)),
        allocatedCost: Number(allocatedCost.toFixed(2)),
        balance, // > 0 Nachzahlung, < 0 Guthaben
      };
    });

    return {
      isDraft: true,
      draftNotice: 'ENTWURF – Alle Berechnungen vor Versand an Mieter fachlich und anhand der Originalbelege prüfen.',
      houseId: house.id,
      houseName: house.name,
      year,
      totalArea,
      totalUnits,
      totalHouseCosts: Number(totalHouseCosts.toFixed(2)),
      rows,
    };
  });

  res.json(result);
});

// ---------- REPAIRS ----------
apiRouter.get('/repairs', (_req, res) => {
  const db = loadDb();
  res.json(db.repairs);
});

apiRouter.post('/repairs', requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const body = req.body as Partial<RepairTask>;
  if (!body.houseId || !body.title) {
    res.status(400).json({ error: 'Haus und Titel sind erforderlich.' });
    return;
  }
  const repair: RepairTask = {
    id: `rep-${crypto.randomUUID().slice(0, 8)}`,
    houseId: body.houseId,
    apartmentId: body.apartmentId || undefined,
    title: body.title.trim(),
    description: body.description ?? '',
    urgency: body.urgency ?? 'mittel',
    status: body.status ?? 'offen',
    craftsmanName: body.craftsmanName ?? '',
    craftsmanPhone: body.craftsmanPhone ?? '',
    craftsmanEmail: body.craftsmanEmail,
    estimatedCost: body.estimatedCost !== undefined ? Number(body.estimatedCost) : undefined,
    actualCost: body.actualCost !== undefined ? Number(body.actualCost) : undefined,
    dueDate: body.dueDate || undefined,
    appointmentDate: body.appointmentDate || undefined,
    reminderDate: body.reminderDate || undefined,
    history: [
      {
        id: `rh-${crypto.randomUUID().slice(0, 6)}`,
        date: new Date().toISOString().slice(0, 10),
        author: req.user?.name ?? 'Verwalter',
        note: 'Vorgang angelegt.',
        status: body.status ?? 'offen',
      },
    ],
    isSampleData: false,
    createdAt: new Date().toISOString(),
  };
  db.repairs.push(repair);
  saveDb(db);
  res.status(201).json(repair);
});

apiRouter.put('/repairs/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const repair = db.repairs.find((r) => r.id === req.params.id);
  if (!repair) {
    res.status(404).json({ error: 'Vorgang nicht gefunden.' });
    return;
  }
  const body = req.body as Partial<RepairTask>;
  const prevStatus = repair.status;
  Object.assign(repair, {
    houseId: body.houseId ?? repair.houseId,
    apartmentId: body.apartmentId !== undefined ? body.apartmentId || undefined : repair.apartmentId,
    title: body.title !== undefined ? body.title.trim() : repair.title,
    description: body.description ?? repair.description,
    urgency: body.urgency ?? repair.urgency,
    status: body.status ?? repair.status,
    craftsmanName: body.craftsmanName ?? repair.craftsmanName,
    craftsmanPhone: body.craftsmanPhone ?? repair.craftsmanPhone,
    craftsmanEmail: body.craftsmanEmail !== undefined ? body.craftsmanEmail : repair.craftsmanEmail,
    estimatedCost: body.estimatedCost !== undefined ? Number(body.estimatedCost) : repair.estimatedCost,
    actualCost: body.actualCost !== undefined ? Number(body.actualCost) : repair.actualCost,
    dueDate: body.dueDate !== undefined ? body.dueDate || undefined : repair.dueDate,
    appointmentDate: body.appointmentDate !== undefined ? body.appointmentDate || undefined : repair.appointmentDate,
    reminderDate: body.reminderDate !== undefined ? body.reminderDate || undefined : repair.reminderDate,
  });
  if (body.status && body.status !== prevStatus) {
    repair.history.push({
      id: `rh-${crypto.randomUUID().slice(0, 6)}`,
      date: new Date().toISOString().slice(0, 10),
      author: req.user?.name ?? 'Verwalter',
      note: `Status geändert: ${prevStatus} → ${body.status}`,
      status: body.status,
    });
  }
  saveDb(db);
  res.json(repair);
});

apiRouter.post('/repairs/:id/history', requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const repair = db.repairs.find((r) => r.id === req.params.id);
  if (!repair) {
    res.status(404).json({ error: 'Vorgang nicht gefunden.' });
    return;
  }
  const { note } = req.body as { note?: string };
  if (!note?.trim()) {
    res.status(400).json({ error: 'Notiz erforderlich.' });
    return;
  }
  repair.history.push({
    id: `rh-${crypto.randomUUID().slice(0, 6)}`,
    date: new Date().toISOString().slice(0, 10),
    author: req.user?.name ?? 'Verwalter',
    note: note.trim(),
  });
  saveDb(db);
  res.json(repair);
});

apiRouter.delete('/repairs/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  db.repairs = db.repairs.filter((r) => r.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- DOCUMENTS ----------
apiRouter.get('/documents', (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const isAdmin = req.user?.role === 'admin';
  const docs = isAdmin ? db.documents : db.documents.filter((d) => !d.sensitive);
  res.json(docs);
});

apiRouter.post('/documents/upload', requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Keine gültige Datei hochgeladen.' });
    return;
  }
  const db = loadDb();
  const body = req.body as {
    title?: string;
    category?: DocumentItem['category'];
    entityType?: DocumentItem['entityType'];
    entityId?: string;
    houseId?: string;
    apartmentId?: string;
    tenantId?: string;
    sensitive?: string;
  };

  const doc: DocumentItem = {
    id: `doc-${crypto.randomUUID().slice(0, 8)}`,
    title: (body.title || req.file.originalname).trim(),
    category: body.category || 'sonstiges',
    entityType: body.entityType || 'house',
    entityId: body.entityId || '',
    houseId: body.houseId || undefined,
    apartmentId: body.apartmentId || undefined,
    tenantId: body.tenantId || undefined,
    fileName: req.file.filename,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
    uploadedAt: new Date().toISOString(),
    sensitive: body.sensitive === 'true',
    isSampleData: false,
  };
  db.documents.push(doc);
  saveDb(db);
  res.status(201).json(doc);
});

apiRouter.get('/documents/:id/file', (req: AuthenticatedRequest, res) => {
  const db = loadDb();
  const doc = db.documents.find((d) => d.id === req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Dokument nicht gefunden.' });
    return;
  }
  if (doc.sensitive && req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Keine Berechtigung für sensible Dokumente.' });
    return;
  }
  const filePath = path.join(UPLOADS_DIR, doc.fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Datei auf dem Datenträger nicht gefunden.' });
    return;
  }
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.originalName)}"`);
  fs.createReadStream(filePath).pipe(res);
});

apiRouter.delete('/documents/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const doc = db.documents.find((d) => d.id === req.params.id);
  if (doc) {
    const filePath = path.join(UPLOADS_DIR, doc.fileName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    db.documents = db.documents.filter((d) => d.id !== req.params.id);
    saveDb(db);
  }
  res.json({ ok: true });
});

// ---------- SEARCH ----------
apiRouter.get('/search', (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  if (!q) {
    res.json({ houses: [], apartments: [], tenants: [], repairs: [], documents: [] });
    return;
  }
  const db = loadDb();
  const isAdmin = req.user?.role === 'admin';

  const houses = db.houses.filter(
    (h) => h.name.toLowerCase().includes(q) || h.address.toLowerCase().includes(q) || h.zipCity.toLowerCase().includes(q)
  );
  const apartments = db.apartments.filter(
    (a) => a.number.toLowerCase().includes(q) || a.floor.toLowerCase().includes(q) || a.notes.toLowerCase().includes(q)
  );
  const tenants = db.tenants
    .filter((t) => `${t.firstName} ${t.lastName}`.toLowerCase().includes(q) || (isAdmin && t.email.toLowerCase().includes(q)))
    .map((t) => maskTenant(t, isAdmin));
  const repairs = db.repairs.filter(
    (r) =>
      r.title.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.craftsmanName.toLowerCase().includes(q)
  );
  const documents = db.documents.filter(
    (d) => (isAdmin || !d.sensitive) && (d.title.toLowerCase().includes(q) || d.originalName.toLowerCase().includes(q))
  );

  res.json({ houses, apartments, tenants, repairs, documents });
});

// ---------- SETTINGS & BACKUPS ----------
function getSanitizedSettings() {
  const db = loadDb();
  const smtp = db.settings.smtp;
  return {
    ...db.settings,
    smtp: {
      host: smtp?.host || 'smtp.gmail.com',
      port: smtp?.port || 465,
      secure: smtp?.secure ?? true,
      user: smtp?.user || 'koderverwaltung@gmail.com',
      fromName: smtp?.fromName || db.settings.propertyOwnerName || 'Koder Verwaltung',
      fromEmail: smtp?.fromEmail || 'koderverwaltung@gmail.com',
      hasPassword: Boolean(smtp?.appPassword),
    },
  };
}

apiRouter.get('/settings', (_req, res) => {
  res.json(getSanitizedSettings());
});

apiRouter.put('/settings', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body as Partial<typeof db.settings>;
  if (body.propertyOwnerName !== undefined) db.settings.propertyOwnerName = body.propertyOwnerName;
  if (body.autoBackupEnabled !== undefined) db.settings.autoBackupEnabled = Boolean(body.autoBackupEnabled);
  if (body.updateFeedUrl !== undefined) db.settings.updateFeedUrl = body.updateFeedUrl.trim();
  if (body.smtp !== undefined) {
    const prevPw = db.settings.smtp?.appPassword ?? '';
    const nextPw = body.smtp.appPassword && body.smtp.appPassword.trim() ? body.smtp.appPassword.trim() : prevPw;
    db.settings.smtp = {
      host: (body.smtp.host || 'smtp.gmail.com').trim(),
      port: Number(body.smtp.port) || 465,
      secure: Boolean(body.smtp.secure),
      user: (body.smtp.user || 'koderverwaltung@gmail.com').trim(),
      fromName: (body.smtp.fromName || db.settings.propertyOwnerName || 'Koder Verwaltung').trim(),
      fromEmail: (body.smtp.fromEmail || 'koderverwaltung@gmail.com').trim(),
      appPassword: nextPw,
    };
  }
  saveDb(db);
  res.json(getSanitizedSettings());
});

// ---------- E-MAIL-VERSAND (SMTP / GMAIL) ----------
function createMailTransporter() {
  const db = loadDb();
  const smtp = db.settings.smtp;
  if (!smtp || !smtp.appPassword) {
    throw new Error('Bitte hinterlegen Sie zuerst Ihr Gmail App-Passwort unter Einstellungen → E-Mail-Versand.');
  }
  const transporter = nodemailer.createTransport({
    host: smtp.host || 'smtp.gmail.com',
    port: smtp.port || 465,
    secure: smtp.secure ?? true,
    auth: {
      user: smtp.user,
      pass: smtp.appPassword,
    },
  });
  return { transporter, smtp };
}

apiRouter.post('/mail/test', requireAdmin, async (req, res) => {
  try {
    const { to } = req.body as { to?: string };
    const { transporter, smtp } = createMailTransporter();
    const target = (to || smtp.fromEmail || smtp.user).trim();
    await transporter.sendMail({
      from: `"${smtp.fromName}" <${smtp.fromEmail}>`,
      to: target,
      subject: 'Test-E-Mail – Hausverwaltung',
      text: 'Der E-Mail-Versand Ihrer Hausverwaltung über Gmail SMTP funktioniert einwandfrei.',
    });
    res.json({ ok: true, message: `Test-E-Mail erfolgreich an ${target} gesendet.` });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'E-Mail-Versand fehlgeschlagen.' });
  }
});

apiRouter.post('/mail/send', requireAdmin, async (req, res) => {
  try {
    const { to, subject, text, attachmentBase64, attachmentFilename } = req.body as {
      to?: string;
      subject?: string;
      text?: string;
      attachmentBase64?: string;
      attachmentFilename?: string;
    };
    if (!to || !subject || !text) {
      res.status(400).json({ error: 'Empfänger, Betreff und Text sind erforderlich.' });
      return;
    }
    const { transporter, smtp } = createMailTransporter();
    const attachments =
      attachmentBase64 && attachmentFilename
        ? [{ filename: attachmentFilename, content: Buffer.from(attachmentBase64, 'base64'), contentType: 'application/pdf' }]
        : undefined;

    await transporter.sendMail({
      from: `"${smtp.fromName}" <${smtp.fromEmail}>`,
      to: to.trim(),
      subject,
      text,
      attachments,
    });
    res.json({ ok: true, message: `E-Mail erfolgreich an ${to.trim()} gesendet.` });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'E-Mail-Versand fehlgeschlagen.' });
  }
});

// ---------- LIVE EVENTS (SSE) ----------
apiRouter.get('/events', (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  addSseClient(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  res.on('close', () => clearInterval(heartbeat));
});

// ---------- SYSTEM & LIVE-UPDATE-CHECK ----------
const APP_VERSION = process.env.HV_APP_VERSION || process.env.npm_package_version || '1.0.0';

apiRouter.get('/system/version', (_req, res) => {
  const db = loadDb();
  res.json({
    version: APP_VERSION,
    updateFeedUrl: db.settings.updateFeedUrl ?? '',
  });
});

apiRouter.post('/system/check-update', async (_req, res) => {
  const db = loadDb();
  const feedUrl = db.settings.updateFeedUrl?.trim();
  if (!feedUrl) {
    res.json({
      currentVersion: APP_VERSION,
      updateAvailable: false,
      message: 'Kein Update-Server konfiguriert. Sie nutzen Version ' + APP_VERSION + '.',
    });
    return;
  }

  try {
    const parsedFeedUrl = new URL(feedUrl);
    if (parsedFeedUrl.protocol !== 'https:') throw new Error('Die Update-Manifest-URL muss HTTPS verwenden.');
    const response = await fetch(parsedFeedUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const manifest = (await response.json()) as { version?: string; downloadUrl?: string; notes?: string };
    if (!manifest.version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)) {
      throw new Error('Das Manifest enthält keine gültige Versionsnummer.');
    }
    let downloadUrl: string | undefined;
    if (manifest.downloadUrl) {
      const parsedDownloadUrl = new URL(manifest.downloadUrl, parsedFeedUrl);
      if (parsedDownloadUrl.protocol !== 'https:') throw new Error('Die Update-Datei muss über HTTPS bereitgestellt werden.');
      downloadUrl = parsedDownloadUrl.toString();
    }
    const latest = manifest.version;
    const updateAvailable = latest !== APP_VERSION && Boolean(downloadUrl);
    res.json({
      currentVersion: APP_VERSION,
      latestVersion: latest,
      updateAvailable,
      downloadUrl,
      notes: manifest.notes,
      message: updateAvailable
        ? `Neue Version ${latest} verfügbar!`
        : `Sie verwenden bereits die aktuelle Version (${APP_VERSION}).`,
    });
  } catch (err) {
    res.status(502).json({
      error: `Update-Prüfung fehlgeschlagen: ${err instanceof Error ? err.message : 'Verbindungsfehler'}`,
    });
  }
});

interface UpdateDownloadState {
  status: 'idle' | 'downloading' | 'ready' | 'error';
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  version?: string;
  fileName?: string;
  filePath?: string;
  error?: string;
}

let updateDownloadState: UpdateDownloadState = {
  status: 'idle',
  progress: 0,
  downloadedBytes: 0,
  totalBytes: 0,
};

function emitUpdateProgress() {
  broadcastEvent('update-progress', updateDownloadState);
}

apiRouter.get('/system/update-status', (_req, res) => {
  res.json(updateDownloadState);
});

apiRouter.post('/system/download-update', requireAdmin, async (req, res) => {
  const { downloadUrl, version } = req.body as { downloadUrl?: string; version?: string };
  if (!downloadUrl) {
    res.status(400).json({ error: 'Keine Download-URL angegeben.' });
    return;
  }
  let parsedDownloadUrl: URL;
  try {
    parsedDownloadUrl = new URL(downloadUrl);
  } catch {
    res.status(400).json({ error: 'Ungültige Download-URL.' });
    return;
  }
  if (parsedDownloadUrl.protocol !== 'https:' || !parsedDownloadUrl.pathname.toLowerCase().endsWith('.exe')) {
    res.status(400).json({ error: 'Updates müssen als Windows-EXE über HTTPS bereitgestellt werden.' });
    return;
  }
  if (updateDownloadState.status === 'downloading') {
    res.json(updateDownloadState);
    return;
  }

  const updatesDir = path.join(DATA_DIR, 'updates');
  fs.mkdirSync(updatesDir, { recursive: true });
  const rawName = path.basename(parsedDownloadUrl.pathname) || `Hausverwaltung-Update-${version || 'neu'}.exe`;
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const targetPath = path.join(updatesDir, safeName);

  updateDownloadState = {
    status: 'downloading',
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    version,
    fileName: safeName,
    filePath: targetPath,
  };
  emitUpdateProgress();
  res.json(updateDownloadState);

  try {
    const response = await fetch(parsedDownloadUrl, { signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }
    const totalBytes = Number(response.headers.get('content-length')) || 0;
    updateDownloadState.totalBytes = totalBytes;

    const writer = fs.createWriteStream(targetPath);
    const reader = response.body.getReader();
    let downloadedBytes = 0;
    let lastEmit = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        await new Promise<void>((resolve, reject) => {
          writer.write(Buffer.from(value), (err) => (err ? reject(err) : resolve()));
        });
        downloadedBytes += value.byteLength;
        updateDownloadState.downloadedBytes = downloadedBytes;
        updateDownloadState.progress = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 50;
        const now = Date.now();
        if (now - lastEmit > 200) {
          lastEmit = now;
          emitUpdateProgress();
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      writer.end(() => resolve());
      writer.on('error', reject);
    });

    updateDownloadState.status = 'ready';
    updateDownloadState.progress = 100;
    emitUpdateProgress();
  } catch (err) {
    updateDownloadState.status = 'error';
    updateDownloadState.error = err instanceof Error ? err.message : 'Download fehlgeschlagen.';
    emitUpdateProgress();
  }
});

apiRouter.post('/system/install-update', requireAdmin, (_req, res) => {
  if (process.env.HV_EMBEDDED !== '1' || process.platform !== 'win32') {
    res.status(400).json({ error: 'Die automatische Installation ist nur in der Windows-Desktop-App verfügbar.' });
    return;
  }
  if (updateDownloadState.status !== 'ready' || !updateDownloadState.filePath || !fs.existsSync(updateDownloadState.filePath)) {
    res.status(400).json({ error: 'Kein heruntergeladenes Update bereit.' });
    return;
  }

  const installerPath = updateDownloadState.filePath;
  res.json({ ok: true, message: 'Update-Installer wird gestartet...' });

  setTimeout(() => {
    try {
      const child = spawn(installerPath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      process.exit(0);
    } catch (err) {
      console.error('Fehler beim Starten des Installers:', err);
    }
  }, 600);
});

apiRouter.get('/backups', (_req, res) => {
  res.json(listBackupFiles());
});

apiRouter.post('/backups/create', requireAdmin, (_req, res) => {
  const info = createBackupFile('manuell');
  res.status(201).json(info);
});

apiRouter.get('/backups/download', requireAdmin, (_req, res) => {
  const db = loadDb();
  const now = new Date().toISOString();
  db.settings.lastBackupAt = now;
  saveDb(db);
  const fileName = `hausverwaltung-backup-${now.slice(0, 10)}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(JSON.stringify({ exportedAt: now, version: 1, database: db }, null, 2));
});

apiRouter.post('/backups/restore', requireAdmin, (req, res) => {
  try {
    restoreFromBackupObject(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.' });
  }
});

apiRouter.post('/backups/reset-sample', requireAdmin, (_req, res) => {
  resetToSampleData();
  res.json({ ok: true });
});

apiRouter.post('/backups/clear-sample', requireAdmin, (_req, res) => {
  clearSampleDataOnly();
  res.json({ ok: true });
});

// ---------- 1-KLICK-STEUERPAKET (ZIP) ----------
function toCsvBuffer(headers: string[], rows: Array<Array<string | number>>): Buffer {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    return str.includes(';') || str.includes('"') || str.includes('\n') ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))];
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf-8');
}

apiRouter.get('/reports/tax-package', requireAdmin, (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const db = loadDb();
  const yearStr = String(year);

  const yearPayments = db.payments.filter((p) => (p.paidDate ?? p.month).startsWith(yearStr));
  const yearCosts = db.utilityCosts.filter((c) => c.periodYear === year);
  const yearRepairs = db.repairs.filter((r) => (r.dueDate ?? r.createdAt).startsWith(yearStr));

  // 1. Anlage V Übersicht
  const anlageVRows: Array<Array<string | number>> = [];
  let sumCold = 0;
  let sumNk = 0;
  let sumInc = 0;
  let sumOp = 0;
  let sumRep = 0;

  for (const h of db.houses) {
    const aptIds = new Set(db.apartments.filter((a) => a.houseId === h.id).map((a) => a.id));
    const hPay = yearPayments.filter((p) => aptIds.has(p.apartmentId));
    let cold = 0;
    let nk = 0;
    for (const p of hPay) {
      if (p.paidAmount <= 0) continue;
      const apt = db.apartments.find((a) => a.id === p.apartmentId);
      const t = db.tenants.find((x) => x.id === p.tenantId);
      const cRent = t?.coldRent ?? apt?.coldRent ?? 0;
      const uRent = t?.utilityPrepayment ?? apt?.utilityPrepayment ?? 0;
      const total = cRent + uRent;
      if (total > 0) {
        cold += p.paidAmount * (cRent / total);
        nk += p.paidAmount * (uRent / total);
      } else {
        cold += p.paidAmount;
      }
    }
    const inc = cold + nk;
    const op = yearCosts.filter((c) => c.houseId === h.id).reduce((s, c) => s + c.amount, 0);
    const rep = yearRepairs
      .filter((r) => r.houseId === h.id)
      .reduce((s, r) => s + (r.actualCost ?? r.estimatedCost ?? 0), 0);
    sumCold += cold;
    sumNk += nk;
    sumInc += inc;
    sumOp += op;
    sumRep += rep;
    anlageVRows.push([
      h.name,
      cold.toFixed(2),
      nk.toFixed(2),
      inc.toFixed(2),
      op.toFixed(2),
      rep.toFixed(2),
      (inc - op - rep).toFixed(2),
    ]);
  }
  anlageVRows.push([
    'GESAMT',
    sumCold.toFixed(2),
    sumNk.toFixed(2),
    sumInc.toFixed(2),
    sumOp.toFixed(2),
    sumRep.toFixed(2),
    (sumInc - sumOp - sumRep).toFixed(2),
  ]);

  const anlageVCsv = toCsvBuffer(
    ['Haus', 'Kaltmiete (Ist)', 'NK-Vorauszahlungen (Ist)', 'Einnahmen Gesamt', 'Betriebskosten', 'Reparaturen', 'Ueberschuss'],
    anlageVRows
  );

  // 2. Mietzahlungen
  const paymentsCsv = toCsvBuffer(
    ['Monat', 'Haus', 'Wohnung', 'Mieter', 'Sollmiete', 'Eingang', 'Zahlungsdatum', 'Zahlungsart', 'Status'],
    yearPayments.map((p) => {
      const apt = db.apartments.find((a) => a.id === p.apartmentId);
      const house = db.houses.find((h) => h.id === apt?.houseId);
      const t = db.tenants.find((x) => x.id === p.tenantId);
      return [
        p.month,
        house?.name ?? '-',
        apt?.number ?? '-',
        t ? `${t.firstName} ${t.lastName}` : '-',
        p.expectedAmount.toFixed(2),
        p.paidAmount.toFixed(2),
        p.paidDate ?? '-',
        p.paymentMethod ?? '-',
        p.status,
      ];
    })
  );

  // 3. Nebenkosten
  const costsCsv = toCsvBuffer(
    ['Datum', 'Haus', 'Kostenart', 'Bezeichnung', 'Betrag', 'Verteilerschluessel'],
    yearCosts.map((c) => {
      const house = db.houses.find((h) => h.id === c.houseId);
      return [c.date, house?.name ?? '-', c.category, c.title, c.amount.toFixed(2), c.allocationKey];
    })
  );

  // 4. Reparaturen
  const repairsCsv = toCsvBuffer(
    ['Datum', 'Haus', 'Wohnung', 'Titel', 'Handwerker', 'Status', 'Schaetzung', 'Ist-Kosten'],
    yearRepairs.map((r) => {
      const house = db.houses.find((h) => h.id === r.houseId);
      const apt = db.apartments.find((a) => a.id === r.apartmentId);
      return [
        r.dueDate ?? r.createdAt.slice(0, 10),
        house?.name ?? '-',
        apt?.number ?? 'Allgemein',
        r.title,
        r.craftsmanName || '-',
        r.status,
        r.estimatedCost !== undefined ? r.estimatedCost.toFixed(2) : '-',
        r.actualCost !== undefined ? r.actualCost.toFixed(2) : '-',
      ];
    })
  );

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="Steuerpaket-Hausverwaltung-${year}.zip"`);

  const createArchive = archiver as unknown as (format: 'zip', options?: archiver.ArchiverOptions) => archiver.Archiver;
  const archive = createArchive('zip', { zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    console.error('ZIP-Fehler:', err);
    if (!res.headersSent) res.status(500).json({ error: 'ZIP-Erstellung fehlgeschlagen.' });
  });
  archive.pipe(res);

  archive.append(anlageVCsv, { name: `01_Anlage_V_Uebersicht_${year}.csv` });
  archive.append(paymentsCsv, { name: `02_Mietzahlungen_${year}.csv` });
  archive.append(costsCsv, { name: `03_Nebenkosten_${year}.csv` });
  archive.append(repairsCsv, { name: `04_Reparaturen_${year}.csv` });

  // Belege & relevante Dokumente beifügen
  const linkedReceiptIds = new Set(yearCosts.map((c) => c.receiptDocId).filter(Boolean) as string[]);
  const relevantDocs = db.documents.filter(
    (d) =>
      linkedReceiptIds.has(d.id) ||
      ((d.category === 'beleg' || d.category === 'reparatur' || d.category === 'haus_dokument') &&
        d.uploadedAt.startsWith(yearStr))
  );

  let attachedCount = 0;
  for (const doc of relevantDocs) {
    const filePath = path.join(UPLOADS_DIR, doc.fileName);
    if (fs.existsSync(filePath)) {
      const safeDocName = doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
      archive.file(filePath, { name: `Belege/${doc.id}_${safeDocName}` });
      attachedCount++;
    }
  }

  const readme =
    `Steuerpaket Hausverwaltung (${db.settings.propertyOwnerName}) - Jahr ${year}\r\n` +
    `Erstellt am: ${new Date().toLocaleDateString('de-DE')}\r\n\r\n` +
    `Inhalt:\r\n` +
    `- 01_Anlage_V_Uebersicht_${year}.csv (Einnahmen & Ausgaben nach Zufluss-/Abflussprinzip)\r\n` +
    `- 02_Mietzahlungen_${year}.csv\r\n` +
    `- 03_Nebenkosten_${year}.csv\r\n` +
    `- 04_Reparaturen_${year}.csv\r\n` +
    `- Belege/ (${attachedCount} hochgeladene Belege/Dokumente)\r\n\r\n` +
    `Hinweis: Orientierungshilfe fuer Steuerberater / ELSTER (Anlage V). AfA und Schuldzinsen bitte separat ergaenzen.\r\n`;
  archive.append(readme, { name: 'LIESMICH.txt' });

  void archive.finalize();
});

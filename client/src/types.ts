export type UserRole = 'admin' | 'leser';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
}

export interface House {
  id: string;
  name: string;
  address: string;
  zipCity: string;
  buildYear: number;
  notes: string;
  photoUrl?: string;
  isSampleData?: boolean;
  createdAt: string;
}

export type MeterType = 'strom' | 'wasser' | 'heizung' | 'gas';

export interface MeterReading {
  id: string;
  type: MeterType;
  meterNumber: string;
  reading: number;
  unit: string;
  date: string;
}

export type ApartmentStatus = 'vermietet' | 'frei' | 'in_renovierung';

export interface Apartment {
  id: string;
  houseId: string;
  number: string;
  floor: string;
  areaSqm: number;
  rooms: number;
  coldRent: number;
  utilityPrepayment: number;
  status: ApartmentStatus;
  meterReadings: MeterReading[];
  notes: string;
  isSampleData?: boolean;
}

export interface DeadlineReminder {
  id: string;
  title: string;
  date: string;
  note?: string;
  done: boolean;
}

export type DepositStatus = 'bezahlt' | 'teilweise' | 'offen' | 'zurueckgezahlt';

export interface Tenant {
  id: string;
  apartmentId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  emergencyContact?: string;
  leaseStart: string;
  leaseEnd?: string;
  coldRent: number;
  utilityPrepayment: number;
  depositAmount: number;
  depositStatus: DepositStatus;
  deadlines: DeadlineReminder[];
  notes: string;
  isSampleData?: boolean;
}

export type PaymentMethod = 'ueberweisung' | 'dauerauftrag' | 'lastschrift' | 'bar' | 'sonstiges';
export type PaymentStatus = 'offen' | 'teilweise_bezahlt' | 'bezahlt' | 'ueberfaellig';

export interface Payment {
  id: string;
  apartmentId: string;
  tenantId?: string;
  month: string;
  dueDate: string;
  expectedAmount: number;
  paidAmount: number;
  paidDate?: string;
  paymentMethod?: PaymentMethod;
  status: PaymentStatus;
  note?: string;
  isSampleData?: boolean;
}

export type UtilityCategory =
  | 'heizung'
  | 'wasser'
  | 'muell'
  | 'hausstrom'
  | 'versicherung'
  | 'grundsteuer'
  | 'hausmeister'
  | 'sonstiges';

export type AllocationKey = 'flaeche' | 'einheiten' | 'direkt';

export interface UtilityCost {
  id: string;
  houseId: string;
  apartmentId?: string;
  periodYear: number;
  category: UtilityCategory;
  title: string;
  amount: number;
  date: string;
  allocationKey: AllocationKey;
  receiptDocId?: string;
  note?: string;
  isSampleData?: boolean;
}

export interface SettlementRow {
  apartmentId: string;
  apartmentNumber: string;
  areaSqm: number;
  status: ApartmentStatus;
  tenantName: string;
  activeMonths: number;
  monthlyPrepayment: number;
  totalPrepaid: number;
  allocatedCost: number;
  balance: number;
}

export interface HouseSettlement {
  isDraft: boolean;
  draftNotice: string;
  houseId: string;
  houseName: string;
  year: number;
  totalArea: number;
  totalUnits: number;
  totalHouseCosts: number;
  rows: SettlementRow[];
}

export type RepairUrgency = 'niedrig' | 'mittel' | 'hoch' | 'notfall';
export type RepairStatus = 'offen' | 'in_bearbeitung' | 'wartend' | 'erledigt';

export interface RepairHistoryEntry {
  id: string;
  date: string;
  author: string;
  note: string;
  status?: RepairStatus;
}

export interface RepairTask {
  id: string;
  houseId: string;
  apartmentId?: string;
  title: string;
  description: string;
  urgency: RepairUrgency;
  status: RepairStatus;
  craftsmanName: string;
  craftsmanPhone: string;
  craftsmanEmail?: string;
  estimatedCost?: number;
  actualCost?: number;
  dueDate?: string;
  appointmentDate?: string;
  reminderDate?: string;
  history: RepairHistoryEntry[];
  isSampleData?: boolean;
  createdAt: string;
}

export type DocumentCategory =
  | 'mietvertrag'
  | 'ausweis'
  | 'beleg'
  | 'reparatur'
  | 'haus_foto'
  | 'haus_dokument'
  | 'sonstiges';

export type DocumentEntityType = 'house' | 'apartment' | 'tenant' | 'repair' | 'utility';

export interface DocumentItem {
  id: string;
  title: string;
  category: DocumentCategory;
  entityType: DocumentEntityType;
  entityId: string;
  houseId?: string;
  apartmentId?: string;
  tenantId?: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  sensitive?: boolean;
  isSampleData?: boolean;
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  appPassword?: string;
  hasPassword?: boolean;
  fromName: string;
  fromEmail: string;
}

export interface AppSettings {
  propertyOwnerName: string;
  autoBackupEnabled: boolean;
  lastBackupAt?: string;
  sampleDataActive: boolean;
  updateFeedUrl?: string;
  smtp?: SmtpSettings;
}

export interface BackupFileInfo {
  fileName: string;
  createdAt: string;
  size: number;
}

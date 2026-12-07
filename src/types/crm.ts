export type UserRole = 'owner' | 'co_owner' | 'admin' | 'manager' | 'staff';
export type AppLanguage = 'en' | 'hi' | 'mr';
export type CarSegment = 'small' | 'medium' | 'large' | 'xlarge';
export type LegacyOrModernSegment = CarSegment | 'hatchback' | 'sedan' | 'suv' | 'luxury';
export type LeadPriority = 'Hot' | 'Warm' | 'Cold';
export type PriorityMode = 'manual' | 'auto';
export type FollowUpChannel = 'Call' | 'Store Visit' | 'WhatsApp' | 'Video Call' | 'Other';
export type FollowUpStatus = 'Pending' | 'Done';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  active: boolean;
  language: AppLanguage;
  createdAt?: unknown;
}

export interface TeamMember {
  uid: string;
  name: string;
  phone?: string;
  role: UserRole;
  active: boolean;
}

export interface LeadNote {
  text: string;
  at: string;
  by: string;
  byName: string;
}

export interface LeadFollowUp {
  id: string;
  stepNumber: number;
  channel: FollowUpChannel;
  status: FollowUpStatus;
  scheduledDate: string;
  scheduledTime?: string;
  whatHappened: string;
  discountUpdate?: string;
  nextFollowUpDate?: string;
  nextFollowUpTime?: string;
  leadTypeBefore?: LeadPriority;
  leadTypeAfter?: LeadPriority;
  attendedBy?: string;
  by: string;
  byName: string;
  at: string;
  completedAt?: string;
}

export interface LeadCar {
  make?: string;
  model?: string;
  segment?: LegacyOrModernSegment;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  whatsapp?: string;
  car?: LeadCar;
  service: string;
  packageId?: string;
  budget?: number;
  discountGiven?: string;
  source: string;
  stage: string;
  priority: LeadPriority;
  priorityMode: PriorityMode;
  score: number;
  tags?: string[];
  assignedTo: string;
  attendedBy?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtIso?: string;
  nextFollowUp?: string;
  followUpTime?: string;
  followUpStatus?: FollowUpStatus;
  followUps?: LeadFollowUp[];
  bestTimeToCall?: string;
  rescheduleCount: number;
  lostReason?: string;
  referredBy?: string;
  customerId?: string;
  deleted: boolean;
  notes?: LeadNote[];
}

export interface LeadCall {
  id: string;
  at: string;
  by: string;
  byName: string;
  outcome: 'Answered' | 'Not reachable' | 'Busy';
  note?: string;
}

export interface LeadHistory {
  id: string;
  at: string;
  by: string;
  byName: string;
  type: 'stage' | 'field' | 'assign' | 'merge' | 'created';
  from: string;
  to: string;
}

export interface PublicLead {
  id: string;
  name: string;
  phone: string;
  car?: string;
  service: string;
  message?: string;
  language?: AppLanguage;
  status: 'Needs review' | 'Converted' | 'Dismissed';
  createdAt?: unknown;
}

export interface AppointmentChecklist {
  existingDamage: string[];
  accessories: string;
  fuelLevel: string;
  notes: string;
}

export type AppointmentStatus =
  | 'Scheduled'
  | 'Done'
  | 'Completed'
  | 'Postponed'
  | 'Preponed'
  | 'Cancelled'
  | 'No-show';

export interface Appointment {
  id: string;
  leadId?: string;
  customerId?: string;
  customerSource?: 'lead' | 'customer' | 'walkin';
  leadName?: string;
  leadPhone?: string;
  carLabel?: string;
  date: string;
  slotStart: string;
  slotEnd?: string;
  bay?: number;
  service: string;
  carNotes?: string;
  amountFinalized?: number;
  bookedBy?: string;
  bookedByUid?: string;
  bookedByPhone?: string;
  status: AppointmentStatus;
  jobStatus: 'Not started' | 'In progress' | 'Ready' | 'Delivered';
  previousDate?: string;
  previousSlotStart?: string;
  rescheduleReason?: string;
  reminderCustomerSentAt?: string;
  reminderBookerSentAt?: string;
  estimatedDelivery?: string;
  checklist?: AppointmentChecklist;
  photos?: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuotationItem {
  description: string;
  qty: number;
  unit: 'sqft' | 'piece' | 'job';
  rate: number;
  amount: number;
}

export interface QuotationDiscount {
  amount: number;
  reason: string;
  approvedBy: string;
}

export interface Quotation {
  id: string;
  leadId: string;
  leadName?: string;
  leadPhone?: string;
  carLabel?: string;
  number: string;
  version: number;
  parentId?: string;
  items: QuotationItem[];
  packageId?: string;
  subtotal: number;
  discount?: QuotationDiscount;
  total: number;
  validTill: string;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Expired';
  sentAt?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  deleted: boolean;
}

export interface Payment {
  id: string;
  leadId: string;
  quotationId?: string;
  appointmentId?: string;
  amount: number;
  mode: 'cash' | 'upi' | 'card' | 'bank';
  type: 'advance' | 'balance';
  at: string;
  receivedBy: string;
  receivedByName?: string;
  note?: string;
}

export interface CustomerCar {
  make: string;
  model: string;
  number?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  birthday?: string;
  cars: CustomerCar[];
  createdFromLeadId?: string;
  referredBy?: string;
  totalSpent: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  deleted: boolean;
}

export interface CustomerService {
  id: string;
  date: string;
  service: string;
  car: string;
  amount: number;
  nextServiceDue?: string;
  reminderSent: boolean;
}

export interface Referral {
  id: string;
  referrerCustomerId: string;
  referrerName?: string;
  referredLeadId: string;
  referredName?: string;
  status: 'Pending' | 'Won';
  rewardGiven: boolean;
  rewardNote?: string;
  createdBy: string;
}

export interface StageConfig {
  name: string;
  color: string;
}

export interface ServiceConfig {
  id: string;
  name: string;
  category?: string;
  unit: 'job' | 'sqft' | 'piece';
  prices: Record<CarSegment, number>;
}

export interface PackageConfig {
  id: string;
  name: string;
  services: string[];
  price: number;
}

export interface MediaItem {
  id: string;
  title: string;
  type: 'brochure' | 'catalogue' | 'video' | 'location' | 'pricelist' | 'review' | 'other';
  url: string;
  fileId?: string;
  fileName?: string;
  sizeBytes?: number;
}

export interface StudioConfig {
  name: string;
  address: string;
  mapsLink: string;
  phone: string;
  email?: string;
  gstin?: string;
  reviewLink: string;
}

export interface ScoreRulesConfig {
  budgetGiven: number;
  luxuryCar: number;
  askedQuotation: number;
  recentReply: number;
  reschedulePenalty: number;
  stalePenalty: number;
}

export interface BaysConfig {
  bayCount: number;
  slotMinutes: number;
  openTime: string;
  closeTime: string;
}

export interface AllStudioSettings {
  stages: StageConfig[];
  followupRules: Record<string, number>;
  services: ServiceConfig[];
  packages: PackageConfig[];
  templates: Record<string, string>;
  media: MediaItem[];
  advisors: string[];
  monthlyTarget: number;
  studio: StudioConfig;
  scoreRules: ScoreRulesConfig;
  bays: BaysConfig;
}

export interface ActivityLog {
  id: string;
  at: string;
  uid: string;
  userName: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
}

export interface TrashItem {
  id: string;
  entity: 'lead' | 'quotation' | 'customer';
  originalId: string;
  data: Record<string, unknown>;
  deletedAt: string;
  deletedBy: string;
  deletedByName?: string;
}

export interface OwnerReportConfig {
  ownerWhatsapp: string;
  reportTime: string;
  autoSendAtSixPm: boolean;
  lastSentDate?: string;
  lastSentAt?: string;
}

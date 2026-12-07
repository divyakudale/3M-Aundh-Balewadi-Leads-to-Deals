import * as XLSX from 'xlsx';
import type { CarSegment, Lead, LeadPriority, LegacyOrModernSegment, ScoreRulesConfig } from '../types/crm';

export const SEGMENT_LABELS: Record<CarSegment, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  xlarge: 'X-Large',
};

export function normalizeSegment(seg?: LegacyOrModernSegment | string): CarSegment {
  const s = String(seg || '').toLowerCase().trim();
  if (s === 'small' || s === 'hatchback') return 'small';
  if (s === 'medium' || s === 'sedan') return 'medium';
  if (s === 'large' || s === 'suv') return 'large';
  if (s === 'xlarge' || s === 'x-large' || s === 'x large' || s === 'luxury') return 'xlarge';
  return 'medium';
}

export function formatSegmentLabel(seg?: LegacyOrModernSegment | string): string {
  return SEGMENT_LABELS[normalizeSegment(seg)];
}

/**
 * Normalizes any pasted Indian phone string (+91, spaces, dashes) to last 10 digits.
 * Returns empty string if fewer than 10 digits.
 */
export function cleanPhone10(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

export function isValidPhone10(phone: string): boolean {
  return /^[0-9]{10}$/.test(phone);
}

/**
 * Escapes HTML special characters for safe interpolation outside React JSX.
 */
export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates external URLs to block javascript: or data: schemes.
 */
export function sanitizeHttpUrl(url: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function addDaysIso(days: number, fromDate?: string): string {
  const base = fromDate ? new Date(`${fromDate}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return toIsoDate(base);
}

export function tomorrowIso(): string {
  return addDaysIso(1);
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatFullDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Formats a 24-hour "HH:mm" time string into 12-hour format with AM/PM (e.g. "14:30" -> "2:30 PM").
 */
export function formatTime12h(time24?: string, fallback = ''): string {
  const raw = String(time24 || '').trim();
  if (!raw) return fallback;
  if (/\b(am|pm)\b/i.test(raw)) return raw.replace(/\s+/g, ' ').toUpperCase();
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!match) return raw;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return raw;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function timestampToIso(ts: unknown): string {
  if (!ts) return '';
  if (typeof ts === 'string') return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return new Date(((ts as { seconds: number }).seconds || 0) * 1000).toISOString();
  }
  return '';
}

export function formatINR(amount: number): string {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function generateId(prefix = ''): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36);
  return prefix ? `${prefix}_${time}_${rand}` : `${time}_${rand}`;
}

/**
 * Computes lead score & suggested priority from settings/scoreRules.
 */
export function calculateLeadScore(
  lead: Partial<Lead>,
  rules: ScoreRulesConfig
): { score: number; suggestedPriority: LeadPriority } {
  let score = 20; // baseline enquiry score
  if (lead.budget && lead.budget > 0) score += rules.budgetGiven;
  if (normalizeSegment(lead.car?.segment) === 'xlarge') score += rules.luxuryCar;
  if (
    lead.stage === 'Quotation Sent' ||
    lead.stage === 'Negotiation' ||
    lead.stage === 'Appointment Booked'
  ) {
    score += rules.askedQuotation;
  }
  const now = Date.now();
  const lastNote = lead.notes && lead.notes.length > 0 ? lead.notes[lead.notes.length - 1] : undefined;
  const lastActivityMs = lastNote ? new Date(lastNote.at).getTime() : now;
  const daysSinceActivity = Math.floor((now - lastActivityMs) / (1000 * 60 * 60 * 24));
  if (daysSinceActivity <= 3 && (lead.notes?.length || 0) > 0) {
    score += rules.recentReply;
  }
  if ((lead.rescheduleCount || 0) >= 3) {
    score += rules.reschedulePenalty;
  }
  if (daysSinceActivity >= 14 && lead.stage !== 'Won' && lead.stage !== 'Lost') {
    score += rules.stalePenalty;
  }

  let suggestedPriority: LeadPriority = 'Cold';
  if (score >= 60) suggestedPriority = 'Hot';
  else if (score >= 30) suggestedPriority = 'Warm';

  return { score, suggestedPriority };
}

/**
 * Compresses an image file in the browser before uploading to Firebase Storage.
 */
export async function compressImageFile(file: File, maxDim = 1280, quality = 0.72): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error('Image compression failed'));
          else resolve(blob);
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read image'));
    };
    img.src = url;
  });
}

export function exportLeadsToExcel(
  leads: Lead[],
  teamMap: Record<string, string>,
  filename = `3M_Aundh_Balewadi_Leads_${todayIso()}.xlsx`
): void {
  const rows = leads.map((l) => {
    const lastNote = l.notes && l.notes.length > 0 ? l.notes[l.notes.length - 1].text : '';
    const carStr = [l.car?.make, l.car?.model, l.car?.segment ? formatSegmentLabel(l.car.segment) : '']
      .filter(Boolean)
      .join(' ');
    return {
      Name: l.name,
      Phone: l.phone,
      Car: carStr,
      Service: l.service,
      Stage: l.stage,
      Priority: l.priority,
      Source: l.source,
      Budget: l.budget || '',
      Discount_Given: l.discountGiven || '',
      Tags: (l.tags || []).join(', '),
      'Next Follow-up': l.nextFollowUp || '',
      'Follow-up Status': l.followUpStatus || 'Pending',
      'Follow-ups Logged': (l.followUps || []).length,
      'Last Note': lastNote,
      'Attended By': l.attendedBy || teamMap[l.assignedTo] || l.assignedTo,
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leads');
  XLSX.writeFile(wb, filename);
}

export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  filename: string
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename);
}

export function buildAdvisorOptions(params: {
  currentUserName?: string;
  team?: { name?: string; active?: boolean }[];
  settingsAdvisors?: string[];
  fallbackAdvisors?: string[];
  extraNames?: (string | undefined)[];
}): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw?: string) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(trimmed);
  };

  pushUnique(params.currentUserName);

  for (const m of params.team || []) {
    if (m.active && m.name) pushUnique(m.name);
  }

  const base =
    params.settingsAdvisors && params.settingsAdvisors.length > 0
      ? params.settingsAdvisors
      : params.fallbackAdvisors || [];
  for (const adv of base) {
    pushUnique(adv);
  }

  for (const extra of params.extraNames || []) {
    pushUnique(extra);
  }

  return result;
}

export function buildAppointmentSlots(
  openTime: string,
  closeTime: string,
  slotMinutes: number
): { start: string; end: string }[] {
  const [oh, om] = openTime.split(':').map(Number);
  const [ch, cm] = closeTime.split(':').map(Number);
  let cur = (oh || 9) * 60 + (om || 30);
  const endLimit = (ch || 19) * 60 + (cm || 30);
  const slots: { start: string; end: string }[] = [];
  const step = Math.max(30, slotMinutes || 120);

  while (cur + step <= endLimit) {
    const sh = String(Math.floor(cur / 60)).padStart(2, '0');
    const sm = String(cur % 60).padStart(2, '0');
    const eh = String(Math.floor((cur + step) / 60)).padStart(2, '0');
    const em = String((cur + step) % 60).padStart(2, '0');
    slots.push({ start: `${sh}:${sm}`, end: `${eh}:${em}` });
    cur += step;
  }
  return slots;
}

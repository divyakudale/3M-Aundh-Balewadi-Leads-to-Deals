import { addDaysIso, formatINR, formatShortDate, formatTime12h, timestampToIso, toIsoDate } from './utils';
import type {
  ActivityLog,
  Appointment,
  Lead,
  LeadFollowUp,
  Payment,
  Quotation,
} from '../types/crm';

export interface DailyFollowUpEntry {
  leadId: string;
  leadName: string;
  phone: string;
  service: string;
  fu: LeadFollowUp;
}

export interface TeamActionSummary {
  uid: string;
  userName: string;
  totalActions: number;
  leadsCreated: number;
  followUpsLogged: number;
  callsMade: number;
  whatsappSent: number;
  quotesHandled: number;
  paymentsRecorded: number;
  appointmentsHandled: number;
  stageUpdates: number;
  otherActions: number;
  logs: ActivityLog[];
}

export interface OwnerDailyReport {
  date: string;
  newLeads: Lead[];
  newLeadsBySource: { source: string; count: number }[];
  newLeadsByPriority: Record<'Hot' | 'Warm' | 'Cold', number>;
  followUpsDoneToday: DailyFollowUpEntry[];
  followUpsPendingToday: Lead[];
  followUpsOverdue: Lead[];
  followUpsByChannel: { channel: string; count: number }[];
  dealsWonToday: { lead: Lead; revenue: number }[];
  dealsWonRevenue: number;
  dealsLostToday: Lead[];
  lostReasonsToday: { reason: string; count: number }[];
  quotationsCreatedToday: Quotation[];
  quotationsSentToday: Quotation[];
  quotationsAcceptedToday: Quotation[];
  appointmentsToday: Appointment[];
  appointmentsCompletedToday: Appointment[];
  appointmentsScheduledToday: Appointment[];
  appointmentsCancelledToday: Appointment[];
  appointmentsBookedToday: Appointment[];
  appointmentsTomorrow: Appointment[];
  appointmentsTodayAmount: number;
  paymentsToday: Payment[];
  paymentsTotalToday: number;
  paymentsByMode: { mode: string; amount: number }[];
  activityToday: ActivityLog[];
  teamActivity: TeamActionSummary[];
  pipelineSummary: {
    activeLeads: number;
    hotLeads: number;
    pendingFollowUps: number;
  };
}

export function toLocalDateKey(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const iso = timestampToIso(value);
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return toIsoDate(d);
}

export function getLeadRevenueValue(
  lead: Lead,
  payments: Payment[],
  quotations: Quotation[]
): number {
  const paid = payments
    .filter((p) => p.leadId === lead.id)
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  if (paid > 0) return paid;
  const accepted = quotations.find((q) => q.leadId === lead.id && q.status === 'Accepted');
  if (accepted) return Number(accepted.total) || 0;
  const latest = [...quotations]
    .filter((q) => q.leadId === lead.id)
    .sort((a, b) => (b.version || 1) - (a.version || 1))[0];
  if (latest) return Number(latest.total) || 0;
  return Number(lead.budget) || 0;
}

export function buildOwnerDailyReport(
  targetDate: string,
  data: {
    leads: Lead[];
    appointments: Appointment[];
    quotations: Quotation[];
    payments: Payment[];
    activityLogs: ActivityLog[];
  }
): OwnerDailyReport {
  const { leads, appointments, quotations, payments, activityLogs } = data;
  const nextDate = addDaysIso(1, targetDate);

  // 1. New leads created on targetDate
  const newLeads = leads.filter((l) => {
    const createdDay = toLocalDateKey(l.createdAt) || toLocalDateKey(l.createdAtIso);
    return createdDay === targetDate;
  });

  const sourceMap = new Map<string, number>();
  const newLeadsByPriority: Record<'Hot' | 'Warm' | 'Cold', number> = {
    Hot: 0,
    Warm: 0,
    Cold: 0,
  };
  for (const l of newLeads) {
    sourceMap.set(l.source || 'Other', (sourceMap.get(l.source || 'Other') || 0) + 1);
    if (l.priority in newLeadsByPriority) {
      newLeadsByPriority[l.priority] += 1;
    }
  }
  const newLeadsBySource = Array.from(sourceMap.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count);

  // 2. Follow-ups done on targetDate + pending/overdue as of targetDate
  const followUpsDoneToday: DailyFollowUpEntry[] = [];
  const channelMap = new Map<string, number>();
  for (const l of leads) {
    for (const fu of l.followUps || []) {
      const doneDate =
        toLocalDateKey(fu.completedAt) ||
        toLocalDateKey(fu.at) ||
        toLocalDateKey(fu.scheduledDate);
      if (fu.status === 'Done' && doneDate === targetDate) {
        followUpsDoneToday.push({
          leadId: l.id,
          leadName: l.name,
          phone: l.phone,
          service: l.service,
          fu,
        });
        channelMap.set(fu.channel, (channelMap.get(fu.channel) || 0) + 1);
      }
    }
  }
  followUpsDoneToday.sort((a, b) => (b.fu.completedAt || b.fu.at || '').localeCompare(a.fu.completedAt || a.fu.at || ''));

  const followUpsByChannel = Array.from(channelMap.entries())
    .map(([channel, count]) => ({ channel, count }))
    .sort((a, b) => b.count - a.count);

  const openLeads = leads.filter((l) => l.stage !== 'Won' && l.stage !== 'Lost');
  const followUpsPendingToday = openLeads.filter(
    (l) => l.nextFollowUp === targetDate && (l.followUpStatus || 'Pending') !== 'Done'
  );
  const followUpsOverdue = openLeads.filter(
    (l) => Boolean(l.nextFollowUp) && (l.nextFollowUp || '') < targetDate && (l.followUpStatus || 'Pending') !== 'Done'
  );

  // 3. Deals closed (Won / Lost) on targetDate
  const dealsWonToday = leads
    .filter((l) => l.stage === 'Won' && (toLocalDateKey(l.updatedAt) || toLocalDateKey(l.createdAtIso)) === targetDate)
    .map((lead) => ({
      lead,
      revenue: getLeadRevenueValue(lead, payments, quotations),
    }));
  const dealsWonRevenue = dealsWonToday.reduce((s, d) => s + d.revenue, 0);

  const dealsLostToday = leads.filter(
    (l) => l.stage === 'Lost' && (toLocalDateKey(l.updatedAt) || toLocalDateKey(l.createdAtIso)) === targetDate
  );
  const lostReasonMap = new Map<string, number>();
  for (const l of dealsLostToday) {
    const r = l.lostReason || 'Unspecified';
    lostReasonMap.set(r, (lostReasonMap.get(r) || 0) + 1);
  }
  const lostReasonsToday = Array.from(lostReasonMap.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  // 4. Quotations, Appointments & Payments on targetDate
  const quotationsCreatedToday = quotations.filter(
    (q) => toLocalDateKey(q.createdAt) === targetDate
  );
  const quotationsSentToday = quotations.filter(
    (q) => toLocalDateKey(q.sentAt) === targetDate
  );
  const quotationsAcceptedToday = quotations.filter(
    (q) => q.status === 'Accepted' && toLocalDateKey(q.updatedAt) === targetDate
  );

  const appointmentsToday = appointments
    .filter((a) => a.date === targetDate)
    .sort((a, b) => (a.slotStart || '').localeCompare(b.slotStart || ''));
  const appointmentsCompletedToday = appointmentsToday.filter(
    (a) => a.status === 'Done' || a.status === 'Completed' || a.jobStatus === 'Delivered' || a.jobStatus === 'Ready'
  );
  const appointmentsCancelledToday = appointmentsToday.filter(
    (a) => a.status === 'Cancelled' || a.status === 'No-show'
  );
  const appointmentsScheduledToday = appointmentsToday.filter(
    (a) =>
      a.status === 'Scheduled' ||
      a.status === 'Postponed' ||
      a.status === 'Preponed'
  );
  const appointmentsBookedToday = appointments
    .filter((a) => toLocalDateKey(a.createdAt) === targetDate)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.slotStart || '').localeCompare(b.slotStart || ''));
  const appointmentsTomorrow = appointments
    .filter(
      (a) =>
        a.date === nextDate &&
        (a.status === 'Scheduled' || a.status === 'Postponed' || a.status === 'Preponed')
    )
    .sort((a, b) => (a.slotStart || '').localeCompare(b.slotStart || ''));
  const appointmentsTodayAmount = appointmentsToday
    .filter((a) => a.status !== 'Cancelled' && a.status !== 'No-show')
    .reduce((sum, a) => sum + (Number(a.amountFinalized) || 0), 0);

  const paymentsToday = payments.filter((p) => toLocalDateKey(p.at) === targetDate);
  const paymentsTotalToday = paymentsToday.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const modeMap = new Map<string, number>();
  for (const p of paymentsToday) {
    modeMap.set(p.mode, (modeMap.get(p.mode) || 0) + (Number(p.amount) || 0));
  }
  const paymentsByMode = Array.from(modeMap.entries())
    .map(([mode, amount]) => ({ mode, amount }))
    .sort((a, b) => b.amount - a.amount);

  // 5. Team & App Activity ("Who all has done what all on this app")
  const activityToday = activityLogs
    .filter((log) => toLocalDateKey(log.at) === targetDate)
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const teamActivityMap = new Map<string, TeamActionSummary>();
  for (const log of activityToday) {
    const key = log.uid || log.userName || 'unknown';
    const cur = teamActivityMap.get(key) || {
      uid: log.uid,
      userName: log.userName || 'Team Member',
      totalActions: 0,
      leadsCreated: 0,
      followUpsLogged: 0,
      callsMade: 0,
      whatsappSent: 0,
      quotesHandled: 0,
      paymentsRecorded: 0,
      appointmentsHandled: 0,
      stageUpdates: 0,
      otherActions: 0,
      logs: [],
    };
    cur.totalActions += 1;
    cur.logs.push(log);
    const act = (log.action || '').toLowerCase();
    if (act === 'create' || act === 'bulk_import') cur.leadsCreated += 1;
    else if (act === 'followup' || act === 'followup_status') cur.followUpsLogged += 1;
    else if (act === 'call') cur.callsMade += 1;
    else if (act === 'whatsapp_sent') cur.whatsappSent += 1;
    else if (act.startsWith('quotation')) cur.quotesHandled += 1;
    else if (act === 'payment') cur.paymentsRecorded += 1;
    else if (act === 'book_appointment' || act.startsWith('appointment_')) cur.appointmentsHandled += 1;
    else if (act === 'stage_change' || act === 'priority_change') cur.stageUpdates += 1;
    else cur.otherActions += 1;

    teamActivityMap.set(key, cur);
  }
  const teamActivity = Array.from(teamActivityMap.values()).sort(
    (a, b) => b.totalActions - a.totalActions
  );

  return {
    date: targetDate,
    newLeads,
    newLeadsBySource,
    newLeadsByPriority,
    followUpsDoneToday,
    followUpsPendingToday,
    followUpsOverdue,
    followUpsByChannel,
    dealsWonToday,
    dealsWonRevenue,
    dealsLostToday,
    lostReasonsToday,
    quotationsCreatedToday,
    quotationsSentToday,
    quotationsAcceptedToday,
    appointmentsToday,
    appointmentsCompletedToday,
    appointmentsScheduledToday,
    appointmentsCancelledToday,
    appointmentsBookedToday,
    appointmentsTomorrow,
    appointmentsTodayAmount,
    paymentsToday,
    paymentsTotalToday,
    paymentsByMode,
    activityToday,
    teamActivity,
    pipelineSummary: {
      activeLeads: openLeads.length,
      hotLeads: openLeads.filter((l) => l.priority === 'Hot').length,
      pendingFollowUps: followUpsPendingToday.length + followUpsOverdue.length,
    },
  };
}

function formatApptSummaryLine(a: Appointment, includeDate = false): string {
  const timeLabel = formatTime12h(a.slotStart, 'Time TBD');
  const when = includeDate
    ? `${a.date ? formatShortDate(a.date) : 'Date TBD'} ${timeLabel}`
    : timeLabel;
  const name = a.leadName || 'Customer';
  const car = a.carLabel ? ` (${a.carLabel})` : '';
  const svc = a.service ? ` — ${a.service.slice(0, 28)}` : '';
  const amt = a.amountFinalized && a.amountFinalized > 0 ? ` · ${formatINR(a.amountFinalized)}` : '';
  const by = a.bookedBy ? ` · By ${a.bookedBy}` : '';
  return `  - ${when} · ${name}${car}${svc} [${a.status}]${amt}${by}`;
}

export function formatOwnerDailyWhatsAppMessage(
  report: OwnerDailyReport,
  studioName = '3M Car Care Studio · Aundh Balewadi'
): string {
  const dateLabel = formatShortDate(report.date);
  const tomorrowLabel = formatShortDate(addDaysIso(1, report.date));
  const lines: string[] = [
    `*${studioName}*`,
    `*6:00 PM Daily Owner Report — ${dateLabel} (${report.date})*`,
    '',
    `*1. LEADS TODAY*`,
    `• New Leads Added: *${report.newLeads.length}* (Hot: ${report.newLeadsByPriority.Hot}, Warm: ${report.newLeadsByPriority.Warm}, Cold: ${report.newLeadsByPriority.Cold})`,
  ];

  if (report.newLeadsBySource.length > 0) {
    lines.push(
      `• Sources: ${report.newLeadsBySource.map((s) => `${s.source} (${s.count})`).join(', ')}`
    );
  }
  if (report.newLeads.length > 0) {
    const preview = report.newLeads
      .slice(0, 5)
      .map((l) => `${l.name} (${l.service.slice(0, 28)})`)
      .join('; ');
    lines.push(`• Highlights: ${preview}${report.newLeads.length > 5 ? ` +${report.newLeads.length - 5} more` : ''}`);
  }

  lines.push('');
  lines.push(`*2. FOLLOW-UPS TODAY*`);
  lines.push(
    `• Follow-Ups Done: *${report.followUpsDoneToday.length}*${
      report.followUpsByChannel.length > 0
        ? ` (${report.followUpsByChannel.map((c) => `${c.channel}: ${c.count}`).join(', ')})`
        : ''
    }`
  );
  lines.push(
    `• Still Pending Today: *${report.followUpsPendingToday.length}* | Overdue: *${report.followUpsOverdue.length}*`
  );

  lines.push('');
  lines.push(`*3. DEALS CLOSED & REVENUE*`);
  lines.push(
    `• Deals Won Today: *${report.dealsWonToday.length}* (Value: *${formatINR(report.dealsWonRevenue)}*)`
  );
  if (report.dealsWonToday.length > 0) {
    lines.push(
      `  Won: ${report.dealsWonToday
        .slice(0, 5)
        .map((d) => `${d.lead.name} ${formatINR(d.revenue)}`)
        .join(', ')}`
    );
  }
  lines.push(`• Leads Lost Today: *${report.dealsLostToday.length}*`);
  if (report.lostReasonsToday.length > 0) {
    lines.push(
      `  Reasons: ${report.lostReasonsToday.map((r) => `${r.reason} (${r.count})`).join(', ')}`
    );
  }
  lines.push(
    `• Payments Collected Today: *${formatINR(report.paymentsTotalToday)}* (${report.paymentsToday.length} txns)`
  );
  lines.push(
    `• Quotations Sent: *${report.quotationsSentToday.length}*`
  );

  lines.push('');
  lines.push(`*4. APPOINTMENTS REPORT*`);
  lines.push(
    `• Today (${dateLabel}): *${report.appointmentsToday.length}* (Done: ${report.appointmentsCompletedToday.length}, Active/Scheduled: ${report.appointmentsScheduledToday.length}, Cancelled/No-show: ${report.appointmentsCancelledToday.length})`
  );
  if (report.appointmentsTodayAmount > 0) {
    lines.push(`• Today's Finalized Appointment Value: *${formatINR(report.appointmentsTodayAmount)}*`);
  }
  if (report.appointmentsToday.length > 0) {
    for (const a of report.appointmentsToday.slice(0, 8)) {
      lines.push(formatApptSummaryLine(a, false));
    }
    if (report.appointmentsToday.length > 8) {
      lines.push(`  +${report.appointmentsToday.length - 8} more today`);
    }
  }
  lines.push(`• Newly Booked Today: *${report.appointmentsBookedToday.length}*`);
  if (report.appointmentsBookedToday.length > 0) {
    for (const a of report.appointmentsBookedToday.slice(0, 5)) {
      lines.push(formatApptSummaryLine(a, true));
    }
    if (report.appointmentsBookedToday.length > 5) {
      lines.push(`  +${report.appointmentsBookedToday.length - 5} more booked today`);
    }
  }
  lines.push(
    `• Tomorrow (${tomorrowLabel}) Upcoming: *${report.appointmentsTomorrow.length}*`
  );
  if (report.appointmentsTomorrow.length > 0) {
    for (const a of report.appointmentsTomorrow.slice(0, 6)) {
      lines.push(formatApptSummaryLine(a, false));
    }
    if (report.appointmentsTomorrow.length > 6) {
      lines.push(`  +${report.appointmentsTomorrow.length - 6} more tomorrow`);
    }
  }

  lines.push('');
  lines.push(`*5. TEAM ACTIVITY (WHO DID WHAT TODAY)*`);
  if (report.teamActivity.length === 0) {
    lines.push(`• No team activity logged yet today.`);
  } else {
    for (const member of report.teamActivity) {
      const parts: string[] = [];
      if (member.leadsCreated) parts.push(`${member.leadsCreated} leads`);
      if (member.followUpsLogged) parts.push(`${member.followUpsLogged} follow-ups`);
      if (member.appointmentsHandled) parts.push(`${member.appointmentsHandled} appts`);
      if (member.callsMade) parts.push(`${member.callsMade} calls`);
      if (member.whatsappSent) parts.push(`${member.whatsappSent} WA`);
      if (member.quotesHandled) parts.push(`${member.quotesHandled} quotes`);
      if (member.paymentsRecorded) parts.push(`${member.paymentsRecorded} payments`);
      if (member.stageUpdates) parts.push(`${member.stageUpdates} stage/type updates`);
      if (member.otherActions) parts.push(`${member.otherActions} updates`);
      lines.push(`• *${member.userName}* (${member.totalActions}): ${parts.join(', ')}`);
    }
  }

  lines.push('');
  lines.push(
    `Active Pipeline: ${report.pipelineSummary.activeLeads} open leads (${report.pipelineSummary.hotLeads} Hot).`
  );

  return lines.join('\n');
}

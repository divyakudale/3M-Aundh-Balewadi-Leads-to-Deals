import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  IndianRupee,
  MessageSquare,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import type { SixPmReportState } from '../hooks/useOwnerSixPmReport';
import { buildOwnerDailyReport, formatOwnerDailyWhatsAppMessage } from '../lib/ownerReport';
import { canViewOwnerDashboard } from '../lib/permissions';
import {
  addDaysIso,
  cleanPhone10,
  exportRowsToExcel,
  formatFullDateTime,
  formatINR,
  formatSegmentLabel,
  formatShortDate,
  formatTime12h,
  todayIso,
} from '../lib/utils';
import { TimeInput12h } from '../components/TimeInput12h';
import { openWhatsAppChat } from '../lib/whatsapp';

interface OwnerDashboardPageProps {
  onOpenLead: (leadId: string) => void;
  sixPmState: SixPmReportState;
}

export const OwnerDashboardPage: React.FC<OwnerDashboardPageProps> = ({
  onOpenLead,
  sixPmState,
}) => {
  const { profile } = useAuth();
  const {
    leads,
    appointments,
    quotations,
    payments,
    activityLogs,
    teamMap,
    settings,
    ownerReportConfig,
    saveOwnerReportConfig,
  } = useCRMData();

  const [selectedDate, setSelectedDate] = useState(todayIso());
  const [detailTab, setDetailTab] = useState<'new_leads' | 'followups' | 'closed' | 'money'>('new_leads');
  const [selectedActorUid, setSelectedActorUid] = useState<string>('');
  const [activitySearch, setActivitySearch] = useState('');

  // Editable 6 PM WhatsApp config state
  const [waPhoneInput, setWaPhoneInput] = useState(ownerReportConfig.ownerWhatsapp);
  const [reportTimeInput, setReportTimeInput] = useState(ownerReportConfig.reportTime || '18:00');
  const [autoSendInput, setAutoSendInput] = useState(ownerReportConfig.autoSendAtSixPm);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configNotice, setConfigNotice] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  useEffect(() => {
    setWaPhoneInput(ownerReportConfig.ownerWhatsapp);
    setReportTimeInput(ownerReportConfig.reportTime || '18:00');
    setAutoSendInput(ownerReportConfig.autoSendAtSixPm);
  }, [ownerReportConfig]);

  const report = useMemo(
    () =>
      buildOwnerDailyReport(selectedDate, {
        leads,
        appointments,
        quotations,
        payments,
        activityLogs,
      }),
    [selectedDate, leads, appointments, quotations, payments, activityLogs]
  );

  const whatsAppMessage = useMemo(
    () => formatOwnerDailyWhatsAppMessage(report, settings.studio.name),
    [report, settings.studio.name]
  );

  const filteredActivity = useMemo(() => {
    return report.activityToday.filter((a) => {
      if (selectedActorUid && a.uid !== selectedActorUid) return false;
      if (activitySearch.trim()) {
        const q = activitySearch.toLowerCase();
        const hay = `${a.userName} ${a.action} ${a.entity} ${a.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.activityToday, selectedActorUid, activitySearch]);

  if (!canViewOwnerDashboard(profile?.role)) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20 p-6 text-center text-sm text-red-700 dark:text-red-300">
        Access restricted: Owner Dashboard is visible only to Owner, Co-Owner, and Admin accounts.
      </div>
    );
  }

  const handleSaveWhatsAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanPhone10(waPhoneInput);
    if (!cleaned) {
      setConfigNotice('Enter a valid 10-digit WhatsApp mobile number.');
      return;
    }
    setSavingConfig(true);
    setConfigNotice('');
    try {
      await saveOwnerReportConfig({
        ownerWhatsapp: cleaned,
        reportTime: reportTimeInput || '18:00',
        autoSendAtSixPm: autoSendInput,
      });
      setConfigNotice('6:00 PM WhatsApp report settings saved.');
      setTimeout(() => setConfigNotice(''), 3000);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSendWhatsAppNow = async () => {
    const phone = cleanPhone10(waPhoneInput) || ownerReportConfig.ownerWhatsapp;
    if (!phone) return;
    if (selectedDate === todayIso()) {
      await sixPmState.triggerWhatsAppNow();
    } else {
      openWhatsAppChat(phone, whatsAppMessage);
    }
  };

  const handleCopyMessage = async () => {
    await navigator.clipboard.writeText(whatsAppMessage);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2000);
  };

  const handleExportDailyExcel = () => {
    const rows: Record<string, unknown>[] = [
      ...report.teamActivity.map((m) => ({
        Section: 'Team Activity Summary',
        Date: report.date,
        Person: m.userName,
        Detail: `Total ${m.totalActions} actions: ${m.leadsCreated} leads, ${m.followUpsLogged} follow-ups, ${m.callsMade} calls, ${m.whatsappSent} WhatsApp, ${m.quotesHandled} quotes, ${m.paymentsRecorded} payments`,
        Amount_INR: '',
      })),
      ...report.newLeads.map((l) => ({
        Section: 'New Lead',
        Date: report.date,
        Person: l.attendedBy || teamMap[l.assignedTo] || '',
        Detail: `${l.name} (${l.phone}) — ${l.service} [${l.source}, ${l.priority}]`,
        Amount_INR: l.budget || 0,
      })),
      ...report.followUpsDoneToday.map(({ leadName, phone, fu }) => ({
        Section: `Follow-Up #${fu.stepNumber} (${fu.channel})`,
        Date: report.date,
        Person: fu.attendedBy || fu.byName,
        Detail: `${leadName} (${phone}) — ${fu.whatHappened || 'Completed'}${fu.discountUpdate ? ` | Discount: ${fu.discountUpdate}` : ''}`,
        Amount_INR: '',
      })),
      ...report.dealsWonToday.map(({ lead, revenue }) => ({
        Section: 'Deal Won',
        Date: report.date,
        Person: lead.attendedBy || teamMap[lead.assignedTo] || '',
        Detail: `${lead.name} (${lead.phone}) — ${lead.service}`,
        Amount_INR: revenue,
      })),
      ...report.dealsLostToday.map((lead) => ({
        Section: 'Lead Lost',
        Date: report.date,
        Person: lead.attendedBy || teamMap[lead.assignedTo] || '',
        Detail: `${lead.name} (${lead.phone}) — Reason: ${lead.lostReason || 'Unspecified'}`,
        Amount_INR: 0,
      })),
      ...report.appointmentsToday.map((a) => ({
        Section: 'Appointment Today',
        Date: a.date || report.date,
        Person: a.bookedBy || '',
        Detail: `${a.leadName || 'Customer'} (${a.leadPhone || ''}) — ${a.carLabel || ''} · ${a.service || ''} [${a.status}] ${formatTime12h(a.slotStart)}`.trim(),
        Amount_INR: a.amountFinalized || 0,
      })),
      ...report.appointmentsBookedToday
        .filter((a) => a.date !== report.date)
        .map((a) => ({
          Section: 'Appointment Booked Today (Upcoming)',
          Date: a.date || '',
          Person: a.bookedBy || '',
          Detail: `${a.leadName || 'Customer'} (${a.leadPhone || ''}) — ${a.carLabel || ''} · ${a.service || ''} [${a.status}] ${formatTime12h(a.slotStart)}`.trim(),
          Amount_INR: a.amountFinalized || 0,
        })),
    ];

    if (rows.length === 0) {
      rows.push({
        Section: 'Daily Summary',
        Date: report.date,
        Person: profile?.name || 'Owner',
        Detail: 'No records recorded for this date.',
        Amount_INR: 0,
      });
    }

    exportRowsToExcel(
      rows,
      'OwnerDailyReport',
      `3M_Aundh_Balewadi_Owner_Report_${report.date}.xlsx`
    );
  };

  const today = todayIso();
  const yesterday = addDaysIso(-1, today);

  return (
    <div className="space-y-6">
      {/* Header & Date Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Owner-Only View</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Owner Daily Command Dashboard
          </h1>
          <p className="text-xs text-slate-500">
            Daily summary of new leads, follow-ups, deals closed, revenue &amp; every team member&rsquo;s activity on {formatShortDate(selectedDate)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border ${
              selectedDate === today
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(yesterday)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border ${
              selectedDate === yesterday
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Yesterday
          </button>
          <input
            type="date"
            aria-label="Report date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value || today)}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono"
          />
          <button
            type="button"
            onClick={handleExportDailyExcel}
            className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* 6:00 PM Owner WhatsApp Daily Report Card */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-gradient-to-br from-emerald-50/70 to-white dark:from-emerald-950/30 dark:to-slate-900 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                Daily 6:00 PM WhatsApp Report to Owner
              </span>
              {sixPmState.countdownLabel && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-[11px] font-mono font-semibold inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {sixPmState.countdownLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Compiles daily leads, follow-ups, appointments, deals closed &amp; team activity and opens WhatsApp to your Owner number at <strong>6:00 PM</strong> while the CRM is active.
              {ownerReportConfig.lastSentDate === today && ownerReportConfig.lastSentAt && (
                <span className="ml-1 text-emerald-700 dark:text-emerald-300 font-medium">
                  Last triggered: {formatFullDateTime(ownerReportConfig.lastSentAt)}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSendWhatsAppNow()}
              className="min-h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Send {formatShortDate(selectedDate)} Report on WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMessage()}
              className="min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedMsg ? 'Copied!' : 'Copy Text'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              {showPreview ? 'Hide Preview' : 'Preview Message'}
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSaveWhatsAppConfig}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-3 border-t border-emerald-200/70 dark:border-emerald-900/50"
        >
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Owner WhatsApp Number (10-digit)
            </label>
            <input
              type="tel"
              value={waPhoneInput}
              onChange={(e) => setWaPhoneInput(e.target.value)}
              placeholder="9090381999"
              maxLength={15}
              className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Daily Report Time
            </label>
            <TimeInput12h
              value={reportTimeInput}
              onChange={setReportTimeInput}
              compact
              ariaLabel="Daily report time"
            />
          </div>
          <div className="sm:col-span-3 flex items-center min-h-[38px]">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSendInput}
                onChange={(e) => setAutoSendInput(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              <span>Auto-trigger at 6:00 PM daily</span>
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingConfig}
              className="w-full min-h-[38px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
            >
              {savingConfig ? 'Saving...' : 'Save Schedule'}
            </button>
          </div>
          {configNotice && (
            <div className="sm:col-span-12 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {configNotice}
            </div>
          )}
        </form>

        {showPreview && (
          <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3.5 text-xs whitespace-pre-wrap font-sans text-slate-800 dark:text-slate-200 max-h-72 overflow-y-auto">
            {whatsAppMessage}
          </pre>
        )}
      </div>

      {/* Top 6 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>New Leads</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {report.newLeads.length}
          </div>
          <div className="text-[11px] text-slate-500">
            {report.newLeadsByPriority.Hot} Hot · {report.newLeadsByPriority.Warm} Warm
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Follow-Ups Done</span>
            <CalendarCheck2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-600">
            {report.followUpsDoneToday.length}
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400">
            {report.followUpsPendingToday.length} due · {report.followUpsOverdue.length} overdue
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-300">
            <span>Deals Won</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {report.dealsWonToday.length}
          </div>
          <div className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
            {formatINR(report.dealsWonRevenue)}
          </div>
        </div>

        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-red-700 dark:text-red-300">
            <span>Leads Lost</span>
            <TrendingDown className="w-4 h-4 text-red-600" />
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">
            {report.dealsLostToday.length}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {report.lostReasonsToday[0]?.reason || 'No lost leads'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Payments In</span>
            <IndianRupee className="w-4 h-4 text-slate-400" />
          </div>
          <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatINR(report.paymentsTotalToday)}
          </div>
          <div className="text-[11px] text-slate-500">
            {report.paymentsToday.length} txns · {report.quotationsSentToday.length} quotes sent
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>App Actions</span>
            <Activity className="w-4 h-4 text-red-600" />
          </div>
          <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {report.activityToday.length}
          </div>
          <div className="text-[11px] text-slate-500">
            By {report.teamActivity.length} team member{report.teamActivity.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* SECTION A: WHO ALL HAS DONE WHAT ALL ON THIS APP */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-red-600" />
              Who Did What Today ({formatShortDate(selectedDate)})
            </h2>
            <p className="text-xs text-slate-500">
              Click any team member to filter their exact actions on the app
            </p>
          </div>
          {selectedActorUid && (
            <button
              type="button"
              onClick={() => setSelectedActorUid('')}
              className="text-xs font-semibold text-red-600 hover:underline self-start sm:self-auto"
            >
              Clear Member Filter
            </button>
          )}
        </div>

        {/* Per-Member Action Breakdown Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2 text-left">Team Member</th>
                <th className="py-2 px-2 text-right">Total</th>
                <th className="py-2 px-2 text-right">New Leads</th>
                <th className="py-2 px-2 text-right">Follow-Ups</th>
                <th className="py-2 px-2 text-right">Appts</th>
                <th className="py-2 px-2 text-right">Calls</th>
                <th className="py-2 px-2 text-right">WhatsApp</th>
                <th className="py-2 px-2 text-right">Quotes</th>
                <th className="py-2 px-2 text-right">Payments</th>
                <th className="py-2 px-2 text-right">Stage / Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {report.teamActivity.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-5 text-center text-slate-400">
                    No staff or owner actions logged on {formatShortDate(selectedDate)}.
                  </td>
                </tr>
              ) : (
                report.teamActivity.map((m) => (
                  <tr
                    key={m.uid || m.userName}
                    onClick={() => setSelectedActorUid(selectedActorUid === m.uid ? '' : m.uid)}
                    className={`cursor-pointer transition-colors ${
                      selectedActorUid === m.uid
                        ? 'bg-red-50/70 dark:bg-red-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-2 font-semibold text-slate-900 dark:text-white">
                      {m.userName}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold">{m.totalActions}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{m.leadsCreated}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-emerald-600">{m.followUpsLogged}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-sky-600">{m.appointmentsHandled}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{m.callsMade}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{m.whatsappSent}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{m.quotesHandled}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{m.paymentsRecorded}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{m.stageUpdates}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Filterable Chronological Action Log */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Filter by team member"
              value={selectedActorUid}
              onChange={(e) => setSelectedActorUid(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
            >
              <option value="">All Team Members ({report.activityToday.length})</option>
              {report.teamActivity.map((m) => (
                <option key={m.uid || m.userName} value={m.uid}>
                  {m.userName} ({m.totalActions})
                </option>
              ))}
            </select>
            <input
              type="search"
              value={activitySearch}
              onChange={(e) => setActivitySearch(e.target.value)}
              placeholder="Search action, lead name, quote, payment..."
              className="flex-1 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
            />
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
            {filteredActivity.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No matching activity entries for {formatShortDate(selectedDate)}.
              </p>
            ) : (
              filteredActivity.map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 dark:text-white">{log.userName}</span>
                    <span className="mx-1.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono uppercase text-slate-600 dark:text-slate-300">
                      {log.action.replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200">{log.summary}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-slate-400">
                    <span>
                      {new Date(log.at).toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                      })}
                    </span>
                    {log.entity === 'lead' && leads.some((l) => l.id === log.entityId) && (
                      <button
                        type="button"
                        onClick={() => onOpenLead(log.entityId)}
                        className="text-red-600 hover:underline font-sans font-semibold inline-flex items-center gap-0.5"
                      >
                        View <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* SECTION B: DAILY BREAKDOWN (NEW LEADS / FOLLOW-UPS / CLOSED DEALS / QUOTES & MONEY) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'new_leads', label: `New Leads (${report.newLeads.length})` },
            {
              id: 'followups',
              label: `Follow-Ups (${report.followUpsDoneToday.length} Done / ${report.followUpsPendingToday.length + report.followUpsOverdue.length} Open)`,
            },
            {
              id: 'closed',
              label: `Deals Closed (${report.dealsWonToday.length} Won / ${report.dealsLostToday.length} Lost)`,
            },
            {
              id: 'money',
              label: `Appointments, Quotes & Payments (${report.appointmentsToday.length + report.paymentsToday.length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id as typeof detailTab)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                detailTab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab 1: New Leads */}
        {detailTab === 'new_leads' && (
          <div className="space-y-3">
            {report.newLeadsBySource.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {report.newLeadsBySource.map((s) => (
                  <span
                    key={s.source}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    {s.source}: <strong className="font-mono">{s.count}</strong>
                  </span>
                ))}
              </div>
            )}
            {report.newLeads.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No new leads added on {formatShortDate(selectedDate)}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.newLeads.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onOpenLead(l.id)}
                    className="w-full py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">{l.name}</span>
                        <span className="font-mono text-xs text-slate-500">{l.phone}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                          {l.priority}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {l.service} · {[l.car?.make, l.car?.model].filter(Boolean).join(' ')}{' '}
                        {l.car?.segment ? `(${formatSegmentLabel(l.car.segment)})` : ''}
                      </div>
                    </div>
                    <div className="text-xs text-slate-500 sm:text-right">
                      <div>{l.source} · {l.stage}</div>
                      <div>Attended: <strong>{l.attendedBy || teamMap[l.assignedTo] || '—'}</strong></div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Follow-ups Done & Pending */}
        {detailTab === 'followups' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Completed Follow-Ups on {formatShortDate(selectedDate)} ({report.followUpsDoneToday.length})
              </h3>
              {report.followUpsDoneToday.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">No follow-ups marked Done on this date.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.followUpsDoneToday.map(({ leadId, leadName, phone, fu }) => (
                    <button
                      key={`${leadId}_${fu.id}`}
                      type="button"
                      onClick={() => onOpenLead(leadId)}
                      className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {leadName} ({phone}) — <span className="font-mono">FU #{fu.stepNumber}</span> · {fu.channel}
                        </span>
                        <span className="text-slate-500">
                          By <strong>{fu.attendedBy || fu.byName}</strong>
                        </span>
                      </div>
                      {fu.whatHappened && <p className="text-slate-700 dark:text-slate-200">{fu.whatHappened}</p>}
                      <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                        {fu.discountUpdate && <span>Discount: <strong>{fu.discountUpdate}</strong></span>}
                        {fu.leadTypeAfter && (
                          <span>
                            Lead Type:{' '}
                            <strong>
                              {fu.leadTypeBefore && fu.leadTypeBefore !== fu.leadTypeAfter
                                ? `${fu.leadTypeBefore} → ${fu.leadTypeAfter}`
                                : fu.leadTypeAfter}
                            </strong>
                          </span>
                        )}
                        {fu.nextFollowUpDate && (
                          <span>Next: <strong className="font-mono">{formatShortDate(fu.nextFollowUpDate)}</strong></span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase text-amber-700 dark:text-amber-300 mb-2">
                Pending Today &amp; Overdue Follow-Ups ({report.followUpsPendingToday.length + report.followUpsOverdue.length})
              </h3>
              {report.followUpsPendingToday.length + report.followUpsOverdue.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">Zero pending or overdue follow-ups!</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {[...report.followUpsOverdue, ...report.followUpsPendingToday].slice(0, 30).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => onOpenLead(l.id)}
                      className="w-full py-2 px-2 flex items-center justify-between gap-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">{l.name}</span>{' '}
                        <span className="text-slate-500">({l.service})</span>
                      </div>
                      <div className="font-mono text-[11px] shrink-0">
                        <span className={(l.nextFollowUp || '') < selectedDate ? 'text-red-600 font-bold' : 'text-amber-600'}>
                          {formatShortDate(l.nextFollowUp)}
                        </span>{' '}
                        · {l.attendedBy || teamMap[l.assignedTo] || '—'}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Deals Closed (Won & Lost) */}
        {detailTab === 'closed' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300">
                  Deals Won ({report.dealsWonToday.length})
                </h3>
                <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  {formatINR(report.dealsWonRevenue)}
                </span>
              </div>
              {report.dealsWonToday.length === 0 ? (
                <p className="text-xs text-slate-400">No deals closed as Won on this date.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.dealsWonToday.map(({ lead, revenue }) => (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => onOpenLead(lead.id)}
                      className="w-full py-2 flex items-center justify-between text-left text-xs hover:underline"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{lead.name}</div>
                        <div className="text-slate-500">{lead.service} · {lead.attendedBy || teamMap[lead.assignedTo]}</div>
                      </div>
                      <span className="font-mono font-bold text-emerald-600">{formatINR(revenue)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-red-200 dark:border-red-900/60 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase text-red-700 dark:text-red-300">
                Leads Lost ({report.dealsLostToday.length})
              </h3>
              {report.dealsLostToday.length === 0 ? (
                <p className="text-xs text-slate-400">No leads marked Lost on this date.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.dealsLostToday.map((lead) => (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => onOpenLead(lead.id)}
                      className="w-full py-2 flex items-center justify-between text-left text-xs hover:underline"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{lead.name}</div>
                        <div className="text-slate-500">{lead.service}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-medium">
                        {lead.lostReason || 'Unspecified'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Quotations, Appointments & Payments */}
        {detailTab === 'money' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <h3 className="font-bold uppercase text-slate-500">
                Payments Collected ({formatINR(report.paymentsTotalToday)})
              </h3>
              {report.paymentsToday.length === 0 ? (
                <p className="text-slate-400">No payments logged on this date.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.paymentsToday.map((p) => (
                    <div key={p.id} className="py-1.5 flex justify-between gap-2">
                      <div>
                        <div className="font-semibold uppercase">{p.mode} · {p.type}</div>
                        <div className="text-slate-500">By {p.receivedByName || teamMap[p.receivedBy] || 'Staff'}</div>
                      </div>
                      <span className="font-mono font-bold text-emerald-600">{formatINR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <h3 className="font-bold uppercase text-slate-500">
                Quotations ({report.quotationsCreatedToday.length} Created / {report.quotationsSentToday.length} Sent)
              </h3>
              {report.quotationsCreatedToday.length === 0 && report.quotationsSentToday.length === 0 ? (
                <p className="text-slate-400">No quotations activity on this date.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {Array.from(
                    new Map([...report.quotationsCreatedToday, ...report.quotationsSentToday].map((q) => [q.id, q])).values()
                  ).map((q) => (
                    <div key={q.id} className="py-1.5 flex justify-between gap-2">
                      <div>
                        <div className="font-semibold">{q.leadName || q.number}</div>
                        <div className="text-slate-500">{q.number} v{q.version} · {q.status}</div>
                      </div>
                      <span className="font-mono font-semibold">{formatINR(q.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
              <h3 className="font-bold uppercase text-slate-500">
                Appointments ({report.appointmentsToday.length} Today · {report.appointmentsBookedToday.length} Booked · {report.appointmentsTomorrow.length} Tomorrow)
              </h3>
              {report.appointmentsToday.length === 0 &&
              report.appointmentsBookedToday.length === 0 &&
              report.appointmentsTomorrow.length === 0 ? (
                <p className="text-slate-400">No appointments for this date or tomorrow.</p>
              ) : (
                <div className="space-y-2.5">
                  {report.appointmentsToday.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {report.appointmentsToday.map((a) => (
                        <div key={a.id} className="py-1.5">
                          <div className="font-semibold">
                            {a.leadName || 'Customer'}
                            {a.carLabel ? ` (${a.carLabel})` : ''} · {formatTime12h(a.slotStart, 'Time TBD')}
                          </div>
                          <div className="text-slate-500">
                            {a.service || 'Service TBD'} · {a.status}
                            {a.amountFinalized ? ` · ${formatINR(a.amountFinalized)}` : ''}
                            {a.bookedBy ? ` · Booked by ${a.bookedBy}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {report.appointmentsBookedToday.filter((a) => a.date !== selectedDate).length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] font-bold uppercase text-slate-400 mb-1">
                        Booked Today for Upcoming Dates
                      </div>
                      {report.appointmentsBookedToday
                        .filter((a) => a.date !== selectedDate)
                        .map((a) => (
                          <div key={a.id} className="py-1 text-slate-600 dark:text-slate-300">
                            <strong>{a.leadName || 'Customer'}</strong> — {formatShortDate(a.date)} {formatTime12h(a.slotStart)} · {a.service || 'Service TBD'}
                          </div>
                        ))}
                    </div>
                  )}
                  {report.appointmentsTomorrow.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] font-bold uppercase text-sky-600 dark:text-sky-400 mb-1">
                        Tomorrow&rsquo;s Schedule ({report.appointmentsTomorrow.length})
                      </div>
                      {report.appointmentsTomorrow.map((a) => (
                        <div key={a.id} className="py-1 text-slate-600 dark:text-slate-300">
                          <strong>{formatTime12h(a.slotStart, 'TBD')}</strong> · {a.leadName || 'Customer'}
                          {a.carLabel ? ` (${a.carLabel})` : ''} · {a.service || 'Service TBD'}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

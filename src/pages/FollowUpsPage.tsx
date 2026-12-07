import React, { useMemo, useState } from 'react';
import { arrayUnion, doc, increment, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Calendar, CheckCircle2, Clock, MessageSquare, Phone } from 'lucide-react';
import { FollowUpModal } from '../components/FollowUpModal';
import { SummaryBanner } from '../components/SummaryBanner';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { addDaysIso, formatShortDate, formatTime12h, todayIso, tomorrowIso } from '../lib/utils';
import { fillTemplate, openWhatsAppChat } from '../lib/whatsapp';
import type { FollowUpStatus, Lead, LeadFollowUp } from '../types/crm';

interface FollowUpsPageProps {
  onOpenLead: (leadId: string) => void;
  onStartCall: (leadId: string) => void;
  onNavigateAppointments: () => void;
  focusSection?: 'today' | 'overdue' | null;
}

export const FollowUpsPage: React.FC<FollowUpsPageProps> = ({
  onOpenLead,
  onStartCall,
  onNavigateAppointments,
}) => {
  const { profile } = useAuth();
  const { leads, settings } = useCRMData();

  const [statusTab, setStatusTab] = useState<'Pending' | 'Done' | 'All'>('Pending');
  const [modalLead, setModalLead] = useState<Lead | null>(null);
  const [modalEditingFu, setModalEditingFu] = useState<LeadFollowUp | null>(null);
  const [modalDefaultStatus, setModalDefaultStatus] = useState<FollowUpStatus>('Done');

  const [rescheduleLead, setRescheduleLead] = useState<Lead | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');

  const today = todayIso();
  const tomorrow = tomorrowIso();
  const weekEnd = addDaysIso(7, today);

  const sections = useMemo(() => {
    const priorityRank = { Hot: 0, Warm: 1, Cold: 2 };
    const active = leads.filter(
      (l) => l.stage !== 'Won' && l.stage !== 'Lost' && Boolean(l.nextFollowUp)
    );
    const sortFn = (a: Lead, b: Lead) => {
      const pr = priorityRank[a.priority] - priorityRank[b.priority];
      if (pr !== 0) return pr;
      return (a.nextFollowUp || '').localeCompare(b.nextFollowUp || '');
    };

    const byTab = active.filter((l) => {
      if (statusTab === 'All') return true;
      const st = l.followUpStatus || 'Pending';
      return st === statusTab;
    });

    return {
      overdue: byTab.filter((l) => (l.nextFollowUp || '') < today).sort(sortFn),
      today: byTab.filter((l) => l.nextFollowUp === today).sort(sortFn),
      tomorrow: byTab.filter((l) => l.nextFollowUp === tomorrow).sort(sortFn),
      thisWeek: byTab
        .filter((l) => (l.nextFollowUp || '') > tomorrow && (l.nextFollowUp || '') <= weekEnd)
        .sort(sortFn),
      later: byTab.filter((l) => (l.nextFollowUp || '') > weekEnd).sort(sortFn),
    };
  }, [leads, today, tomorrow, weekEnd, statusTab]);

  const completedLogItems = useMemo(() => {
    const list: { lead: Lead; fu: LeadFollowUp }[] = [];
    for (const l of leads) {
      for (const fu of l.followUps || []) {
        if (fu.status === 'Done') {
          list.push({ lead: l, fu });
        }
      }
    }
    return list.sort((a, b) => (b.fu.completedAt || b.fu.at).localeCompare(a.fu.completedAt || a.fu.at));
  }, [leads]);

  const openDonePopup = (lead: Lead) => {
    const pendingFu = (lead.followUps || []).find((f) => f.status === 'Pending') || null;
    setModalLead(lead);
    setModalEditingFu(pendingFu);
    setModalDefaultStatus('Done');
  };

  const openReschedulePopup = (lead: Lead) => {
    setRescheduleDate(addDaysIso(1, today));
    setRescheduleLead(lead);
  };

  const confirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !rescheduleLead || !rescheduleDate) return;
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'leads', rescheduleLead.id), {
        nextFollowUp: rescheduleDate,
        followUpStatus: 'Pending',
        rescheduleCount: increment(1),
        notes: arrayUnion({
          text: `Follow-up rescheduled to ${formatShortDate(rescheduleDate)}`,
          at: nowIso,
          by: profile.uid,
          byName: profile.name,
        }),
        updatedAt: serverTimestamp(),
      });
      setRescheduleLead(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${rescheduleLead.id}`);
    }
  };

  const handleWhatsApp = (lead: Lead) => {
    const carLabel = [lead.car?.make, lead.car?.model].filter(Boolean).join(' ') || 'your car';
    const tpl =
      lead.stage === 'Quotation Sent'
        ? settings.templates.quotation_followup
        : settings.templates.first_contact;
    const msg = fillTemplate(tpl || '', {
      name: lead.name,
      service: lead.service,
      car: carLabel,
      studio: settings.studio.name,
    });
    openWhatsAppChat(lead.whatsapp || lead.phone, msg);
  };

  const renderSection = (title: string, items: Lead[], isOverdue = false) => (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2
          className={`text-sm font-bold ${
            isOverdue ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'
          }`}
        >
          {title} (<span className="font-mono tabular-nums">{items.length}</span>)
        </h2>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-400">
          No follow-ups in {title.toLowerCase()}.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((lead) => {
            const lastNote =
              lead.notes && lead.notes.length > 0 ? lead.notes[lead.notes.length - 1].text : '';
            const fuCount = (lead.followUps || []).length;
            const currentStep =
              (lead.followUps || []).find((f) => f.status === 'Pending')?.stepNumber || fuCount + 1;
            const fuStatus = lead.followUpStatus || 'Pending';

            return (
              <div
                key={lead.id}
                className={`rounded-xl border bg-white dark:bg-slate-900 p-4 space-y-3 ${
                  isOverdue && fuStatus === 'Pending'
                    ? 'border-red-300 dark:border-red-900/70'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenLead(lead.id)}
                    className="text-left min-w-0"
                  >
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {lead.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {lead.service} · <span className="font-mono">{formatShortDate(lead.nextFollowUp)}</span>
                      {lead.followUpTime ? ` ${formatTime12h(lead.followUpTime)}` : ''}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 ${
                        fuStatus === 'Done'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900'
                          : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
                      }`}
                    >
                      {fuStatus === 'Done' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      FU #{currentStep} · {fuStatus}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        lead.priority === 'Hot'
                          ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900'
                          : lead.priority === 'Warm'
                            ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
                            : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900'
                      }`}
                    >
                      {lead.priority}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {lead.attendedBy && <span>Advisor: <strong>{lead.attendedBy}</strong></span>}
                  {lead.discountGiven && <span>Discount: <strong>{lead.discountGiven}</strong></span>}
                  {lead.bestTimeToCall && <span>Best time: {lead.bestTimeToCall}</span>}
                  {(lead.rescheduleCount || 0) >= 3 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold">
                      <AlertTriangle className="w-3 h-3" />
                      Rescheduled {lead.rescheduleCount}x
                    </span>
                  )}
                </div>

                {lastNote && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {lastNote}
                  </p>
                )}

                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  <a
                    href={`tel:+91${lead.phone}`}
                    onClick={() => onStartCall(lead.id)}
                    className="min-h-[44px] flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleWhatsApp(lead)}
                    className="min-h-[44px] flex items-center justify-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openDonePopup(lead)}
                    className="min-h-[44px] flex items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Done</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openReschedulePopup(lead)}
                    className="min-h-[44px] flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Later</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <SummaryBanner
        onNavigateFollowups={() => {}}
        onNavigateAppointments={onNavigateAppointments}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(['Pending', 'Done', 'All'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusTab(st)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold ${
                statusTab === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st === 'Pending' ? 'Pending Follow-Ups' : st === 'Done' ? `Completed (${completedLogItems.length})` : 'All Scheduled'}
            </button>
          ))}
        </div>
      </div>

      {statusTab === 'Done' ? (
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Completed Follow-Up Logs (<span className="font-mono">{completedLogItems.length}</span>)
          </h2>
          {completedLogItems.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
              No completed follow-ups logged yet. Click &ldquo;Done&rdquo; on any follow-up to log call/store visit details.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {completedLogItems.map(({ lead, fu }) => (
                <div
                  key={`${lead.id}_${fu.id}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => onOpenLead(lead.id)} className="text-left">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">{lead.name}</div>
                      <div className="text-slate-500">
                        FU #{fu.stepNumber} · {fu.channel} · {formatShortDate(fu.scheduledDate)}
                        {fu.attendedBy ? ` · ${fu.attendedBy}` : ''}
                      </div>
                    </button>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold">
                      Done
                    </span>
                  </div>
                  {fu.whatHappened && <p className="text-slate-700 dark:text-slate-200">{fu.whatHappened}</p>}
                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                    {fu.discountUpdate && <span>Discount: <strong>{fu.discountUpdate}</strong></span>}
                    {fu.leadTypeAfter && (
                      <span>
                        Lead type:{' '}
                        <strong>
                          {fu.leadTypeBefore && fu.leadTypeBefore !== fu.leadTypeAfter
                            ? `${fu.leadTypeBefore} → ${fu.leadTypeAfter}`
                            : fu.leadTypeAfter}
                        </strong>
                      </span>
                    )}
                    {fu.nextFollowUpDate && <span>Next: <strong className="font-mono">{formatShortDate(fu.nextFollowUpDate)}</strong></span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          {renderSection('Overdue', sections.overdue, true)}
          {renderSection('Today', sections.today)}
          {renderSection('Tomorrow', sections.tomorrow)}
          {renderSection('This Week', sections.thisWeek)}
          {renderSection('Later', sections.later)}
        </>
      )}

      {/* Detailed Follow-Up Done / Update Type Modal */}
      {modalLead && (
        <FollowUpModal
          lead={modalLead}
          editingFollowUp={modalEditingFu}
          defaultStatus={modalDefaultStatus}
          onClose={() => {
            setModalLead(null);
            setModalEditingFu(null);
          }}
        />
      )}

      {/* Reschedule Modal */}
      {rescheduleLead && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-semibold">Reschedule: {rescheduleLead.name}</h3>
            <form onSubmit={confirmReschedule} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">New Follow-up Date</label>
                <input
                  type="date"
                  required
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setRescheduleLead(null)} className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm">
                  Cancel
                </button>
                <button type="submit" className="flex-1 min-h-[44px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold">
                  Reschedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

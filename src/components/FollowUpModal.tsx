import React, { useMemo, useState } from 'react';
import { addDoc, arrayUnion, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CalendarCheck2, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { DEFAULT_ADVISORS } from '../lib/defaults';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { addDaysIso, buildAdvisorOptions, generateId, todayIso } from '../lib/utils';
import type {
  FollowUpChannel,
  FollowUpStatus,
  Lead,
  LeadFollowUp,
  LeadPriority,
} from '../types/crm';

interface FollowUpModalProps {
  lead: Lead;
  editingFollowUp?: LeadFollowUp | null;
  defaultStatus?: FollowUpStatus;
  onClose: () => void;
}

const CHANNELS: FollowUpChannel[] = ['Call', 'Store Visit', 'WhatsApp', 'Video Call', 'Other'];

export const FollowUpModal: React.FC<FollowUpModalProps> = ({
  lead,
  editingFollowUp,
  defaultStatus = 'Done',
  onClose,
}) => {
  const { profile } = useAuth();
  const { settings, team } = useCRMData();

  const existingList = lead.followUps || [];
  const nextAutoStep = useMemo(() => {
    if (editingFollowUp) return editingFollowUp.stepNumber;
    const maxStep = existingList.reduce((m, f) => Math.max(m, f.stepNumber || 0), 0);
    return Math.min(10, maxStep + 1);
  }, [editingFollowUp, existingList]);

  const advisorOptions = useMemo(
    () =>
      buildAdvisorOptions({
        currentUserName: profile?.name,
        team,
        settingsAdvisors: settings.advisors,
        fallbackAdvisors: DEFAULT_ADVISORS,
        extraNames: [editingFollowUp?.attendedBy, lead.attendedBy],
      }),
    [profile?.name, settings.advisors, team, editingFollowUp?.attendedBy, lead.attendedBy]
  );

  const ruleDays = settings.followupRules[lead.stage] ?? 2;
  const defaultNextDate = addDaysIso(ruleDays === 0 ? 1 : ruleDays, todayIso());

  const [stepNumber, setStepNumber] = useState<number>(nextAutoStep);
  const [channel, setChannel] = useState<FollowUpChannel>(editingFollowUp?.channel || 'Call');
  const [status, setStatus] = useState<FollowUpStatus>(
    editingFollowUp ? (editingFollowUp.status === 'Pending' ? 'Done' : editingFollowUp.status) : defaultStatus
  );
  const [scheduledDate, setScheduledDate] = useState(
    editingFollowUp?.scheduledDate || lead.nextFollowUp || todayIso()
  );
  const [scheduledTime, setScheduledTime] = useState(
    editingFollowUp?.scheduledTime || lead.followUpTime || '11:00'
  );
  const [whatHappened, setWhatHappened] = useState(editingFollowUp?.whatHappened || '');
  const [discountUpdate, setDiscountUpdate] = useState(editingFollowUp?.discountUpdate || '');
  const [leadTypeAfter, setLeadTypeAfter] = useState<LeadPriority>(
    editingFollowUp?.leadTypeAfter || lead.priority
  );
  const [attendedBy, setAttendedBy] = useState<string>(
    editingFollowUp?.attendedBy || profile?.name?.trim() || lead.attendedBy || advisorOptions[0] || DEFAULT_ADVISORS[0]
  );
  const [customAttendedBy, setCustomAttendedBy] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState(
    editingFollowUp?.nextFollowUpDate || defaultNextDate
  );
  const [nextFollowUpTime, setNextFollowUpTime] = useState(
    editingFollowUp?.nextFollowUpTime || '11:00'
  );
  const [scheduleNextPending, setScheduleNextPending] = useState(
    lead.stage !== 'Won' && lead.stage !== 'Lost'
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);

    const nowIso = new Date().toISOString();
    const prevPriority = lead.priority;

    const finalAttendedBy = (
      (attendedBy === '__custom__' ? customAttendedBy : attendedBy).trim() ||
      profile.name ||
      DEFAULT_ADVISORS[0]
    ).slice(0, 80);

    try {
      const entry: LeadFollowUp = {
        id: editingFollowUp?.id || generateId('fu'),
        stepNumber,
        channel,
        status,
        scheduledDate: scheduledDate || todayIso(),
        scheduledTime: scheduledTime || '',
        whatHappened: whatHappened.trim(),
        discountUpdate: discountUpdate.trim(),
        nextFollowUpDate: status === 'Done' && scheduleNextPending ? nextFollowUpDate : '',
        nextFollowUpTime: status === 'Done' && scheduleNextPending ? nextFollowUpTime : '',
        leadTypeBefore: editingFollowUp?.leadTypeBefore || prevPriority,
        leadTypeAfter,
        attendedBy: finalAttendedBy,
        by: profile.uid,
        byName: profile.name,
        at: editingFollowUp?.at || nowIso,
        completedAt: status === 'Done' ? nowIso : '',
      };

      let updatedList: LeadFollowUp[];
      if (editingFollowUp) {
        updatedList = existingList.map((item) => (item.id === editingFollowUp.id ? entry : item));
      } else {
        updatedList = [...existingList, entry];
      }

      // If Done and user wants to auto-create the next Pending follow-up slot (e.g. #2, #3...)
      if (
        status === 'Done' &&
        scheduleNextPending &&
        nextFollowUpDate &&
        updatedList.length < 15
      ) {
        const nextNum = stepNumber + 1;
        const alreadyHasNextPending = updatedList.some(
          (f) => f.stepNumber === nextNum && f.status === 'Pending'
        );
        if (!alreadyHasNextPending) {
          updatedList.push({
            id: generateId('fu'),
            stepNumber: nextNum,
            channel: 'Call',
            status: 'Pending',
            scheduledDate: nextFollowUpDate,
            scheduledTime: nextFollowUpTime || '',
            whatHappened: '',
            leadTypeBefore: leadTypeAfter,
            leadTypeAfter,
            attendedBy: finalAttendedBy,
            by: profile.uid,
            byName: profile.name,
            at: nowIso,
          });
        }
      }

      const trimmedList = updatedList.slice(-15);
      const nextFollowUpTarget =
        status === 'Pending'
          ? scheduledDate
          : scheduleNextPending && nextFollowUpDate
            ? nextFollowUpDate
            : lead.nextFollowUp || todayIso();
      const nextTimeTarget =
        status === 'Pending'
          ? scheduledTime
          : scheduleNextPending && nextFollowUpDate
            ? nextFollowUpTime
            : lead.followUpTime || '';
      const overallStatus: FollowUpStatus =
        status === 'Pending' || (status === 'Done' && scheduleNextPending && Boolean(nextFollowUpDate))
          ? 'Pending'
          : 'Done';

      const summaryNote =
        status === 'Done'
          ? `Follow-up #${stepNumber} (${channel} · Done by ${finalAttendedBy}): ${whatHappened.trim() || 'Completed'}${
              discountUpdate.trim() ? ` | Discount: ${discountUpdate.trim()}` : ''
            }${leadTypeAfter !== prevPriority ? ` | Lead type: ${prevPriority} → ${leadTypeAfter}` : ''}`
          : `Follow-up #${stepNumber} (${channel}) scheduled for ${scheduledDate}${scheduledTime ? ` ${scheduledTime}` : ''}`;

      const updates: Record<string, unknown> = {
        followUps: trimmedList,
        followUpStatus: overallStatus,
        nextFollowUp: nextFollowUpTarget,
        followUpTime: nextTimeTarget,
        priority: leadTypeAfter,
        priorityMode: 'manual',
        attendedBy: finalAttendedBy,
        notes: arrayUnion({
          text: summaryNote,
          at: nowIso,
          by: profile.uid,
          byName: profile.name,
        }),
        updatedAt: serverTimestamp(),
      };

      if (discountUpdate.trim()) {
        updates.discountGiven = discountUpdate.trim().slice(0, 60);
      }

      await updateDoc(doc(db, 'leads', lead.id), updates);

      if (leadTypeAfter !== prevPriority) {
        await addDoc(collection(db, 'leads', lead.id, 'history'), {
          at: nowIso,
          by: profile.uid,
          byName: profile.name,
          type: 'field',
          from: `${prevPriority} (before FU #${stepNumber})`,
          to: `${leadTypeAfter} (after FU #${stepNumber})`,
          createdAt: serverTimestamp(),
        });
      }

      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: status === 'Done' ? 'followup_done' : 'followup_scheduled',
        entity: 'lead',
        entityId: lead.id,
        summary: `${lead.name} — ${summaryNote.slice(0, 180)}`,
      });

      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-red-600" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingFollowUp
                  ? `Follow-Up #${editingFollowUp.stepNumber}: ${lead.name}`
                  : `Log Follow-Up #${stepNumber}: ${lead.name}`}
              </h3>
              <p className="text-xs text-slate-500">
                {lead.service} · Currently {lead.priority}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Step Number & Status */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Follow-Up #</label>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setStepNumber(num)}
                    className={`flex-1 min-h-[38px] rounded-lg border text-xs font-mono font-semibold ${
                      stepNumber === num
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    #{num}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Follow-Up Status</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['Done', 'Pending'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`min-h-[38px] rounded-lg border text-xs font-semibold ${
                      status === st
                        ? st === 'Done'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-amber-600 text-white border-amber-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Channel / Mode */}
          <div>
            <label className="block text-xs font-medium mb-1">Mode (Call / Store Visit / WhatsApp)</label>
            <div className="flex flex-wrap gap-1.5">
              {CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold ${
                    channel === ch
                      ? 'bg-red-600 text-white border-red-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          {/* Date, Time & Attended By */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1">
                {status === 'Done' ? 'Follow-up Date' : 'Scheduled Date'}
              </label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Time</label>
              <input
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Attended By</label>
              <select
                value={attendedBy}
                onChange={(e) => {
                  setAttendedBy(e.target.value);
                  if (e.target.value !== '__custom__') setCustomAttendedBy('');
                }}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-sm"
              >
                {advisorOptions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
                <option value="__custom__">+ Add / Enter Another Name...</option>
              </select>
              {attendedBy === '__custom__' && (
                <input
                  type="text"
                  required
                  value={customAttendedBy}
                  onChange={(e) => setCustomAttendedBy(e.target.value)}
                  placeholder="Enter person's name..."
                  maxLength={80}
                  className="mt-1.5 w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                />
              )}
            </div>
          </div>

          {/* What Happened / Discussion */}
          <div>
            <label className="block text-xs font-medium mb-1">
              What Happened / Discussion {status === 'Done' ? '*' : '(Plan / Agenda)'}
            </label>
            <textarea
              rows={3}
              required={status === 'Done'}
              value={whatHappened}
              onChange={(e) => setWhatHappened(e.target.value)}
              placeholder={
                status === 'Done'
                  ? 'Visited studio, checked PPF 100 gloss sample, discussed delivery date...'
                  : 'Call to share CR 70 quotation & confirm studio visit...'
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-sm"
            />
          </div>

          {/* Discount Update & Lead Type After Follow-Up */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Discount Update</label>
              <input
                type="text"
                value={discountUpdate}
                onChange={(e) => setDiscountUpdate(e.target.value)}
                placeholder="e.g. Offered ₹2,500 off / 10%"
                maxLength={60}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Update Lead Type After Follow-Up
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Hot', 'Warm', 'Cold'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setLeadTypeAfter(p)}
                    className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                      leadTypeAfter === p
                        ? p === 'Hot'
                          ? 'bg-red-600 text-white border-red-600'
                          : p === 'Warm'
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-sky-600 text-white border-sky-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Next Follow-Up Scheduler (when Done) */}
          {status === 'Done' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={scheduleNextPending}
                  onChange={(e) => setScheduleNextPending(e.target.checked)}
                />
                <span>Schedule Next Follow-up (#{stepNumber + 1}) as Pending</span>
              </label>

              {scheduleNextPending && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Next Follow-up Date</label>
                    <input
                      type="date"
                      required={scheduleNextPending}
                      value={nextFollowUpDate}
                      onChange={(e) => setNextFollowUpDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Next Time</label>
                    <input
                      type="time"
                      value={nextFollowUpTime}
                      onChange={(e) => setNextFollowUpTime(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : status === 'Done' ? 'Save & Update Lead' : 'Schedule Follow-Up'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

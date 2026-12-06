import React, { useState } from 'react';
import { addDoc, arrayUnion, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { PhoneCall, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { logActivity } from '../lib/activity';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Lead } from '../types/crm';

interface CallOutcomeModalProps {
  lead: Lead;
  onClose: () => void;
}

export const CallOutcomeModal: React.FC<CallOutcomeModalProps> = ({ lead, onClose }) => {
  const { profile } = useAuth();
  const [outcome, setOutcome] = useState<'Answered' | 'Not reachable' | 'Busy'>('Answered');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    const nowIso = new Date().toISOString();
    const noteText = `Call (${outcome})${note.trim() ? `: ${note.trim()}` : ''}`;

    try {
      await addDoc(collection(db, 'leads', lead.id, 'calls'), {
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
        outcome,
        note: note.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'leads', lead.id), {
        notes: arrayUnion({
          text: noteText,
          at: nowIso,
          by: profile.uid,
          byName: profile.name,
        }),
        updatedAt: serverTimestamp(),
      });

      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'call_logged',
        entity: 'lead',
        entityId: lead.id,
        summary: `${lead.name} — ${noteText}`,
      });

      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leads/${lead.id}/calls`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-red-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Log Call Outcome
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {lead.name} · <span className="font-mono tabular-nums">{lead.phone}</span>
        </p>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(['Answered', 'Not reachable', 'Busy'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setOutcome(opt)}
                className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  outcome === opt
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Call Note (Optional)
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Discussed PPF coverage, asked for price..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Skip
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Call Log'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

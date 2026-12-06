import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { GitMerge, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Lead } from '../types/crm';

interface MergeLeadsModalProps {
  onClose: () => void;
}

export const MergeLeadsModal: React.FC<MergeLeadsModalProps> = ({ onClose }) => {
  const { profile } = useAuth();
  const { leads } = useCRMData();

  const [leadAId, setLeadAId] = useState(leads[0]?.id || '');
  const [leadBId, setLeadBId] = useState(leads[1]?.id || '');

  const [keepName, setKeepName] = useState<'A' | 'B'>('A');
  const [keepPhone, setKeepPhone] = useState<'A' | 'B'>('A');
  const [keepService, setKeepService] = useState<'A' | 'B'>('A');
  const [keepStage, setKeepStage] = useState<'A' | 'B'>('A');
  const [keepCar, setKeepCar] = useState<'A' | 'B'>('A');
  const [merging, setMerging] = useState(false);

  const leadA = useMemo(() => leads.find((l) => l.id === leadAId), [leads, leadAId]);
  const leadB = useMemo(() => leads.find((l) => l.id === leadBId), [leads, leadBId]);

  const handleMerge = async () => {
    if (!profile || !leadA || !leadB || leadA.id === leadB.id) return;
    setMerging(true);

    try {
      // Keep older lead ID based on createdAtIso
      const aTime = new Date(leadA.createdAtIso || 0).getTime();
      const bTime = new Date(leadB.createdAtIso || 0).getTime();
      const primary: Lead = aTime <= bTime ? leadA : leadB;
      const secondary: Lead = primary.id === leadA.id ? leadB : leadA;

      const pick = <T,>(choice: 'A' | 'B', valA: T, valB: T): T => (choice === 'A' ? valA : valB);
      const mergedName = pick(keepName, leadA.name, leadB.name);
      const mergedPhone = pick(keepPhone, leadA.phone, leadB.phone);
      const mergedService = pick(keepService, leadA.service, leadB.service);
      const mergedStage = pick(keepStage, leadA.stage, leadB.stage);
      const mergedCar = pick(keepCar, leadA.car || {}, leadB.car || {});

      const combinedNotes = [...(primary.notes || []), ...(secondary.notes || [])].sort(
        (x, y) => new Date(x.at).getTime() - new Date(y.at).getTime()
      );
      const combinedTags = Array.from(new Set([...(primary.tags || []), ...(secondary.tags || [])])).slice(0, 15);
      const nowIso = new Date().toISOString();

      await updateDoc(doc(db, 'leads', primary.id), {
        name: mergedName,
        phone: mergedPhone,
        service: mergedService,
        stage: mergedStage,
        car: mergedCar,
        tags: combinedTags,
        notes: combinedNotes.slice(-100),
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'leads', primary.id, 'history'), {
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
        type: 'merge',
        from: `${secondary.name} (${secondary.id})`,
        to: `${primary.name} (${primary.id})`,
        createdAt: serverTimestamp(),
      });

      // Soft-delete secondary lead into trash & free its phone if different
      await updateDoc(doc(db, 'leads', secondary.id), {
        deleted: true,
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'trash'), {
        entity: 'lead',
        originalId: secondary.id,
        data: { name: secondary.name, phone: secondary.phone, service: secondary.service },
        deletedAt: nowIso,
        deletedBy: profile.uid,
        deletedByName: profile.name,
        createdAt: serverTimestamp(),
      });

      if (secondary.phone !== mergedPhone) {
        await deleteDoc(doc(db, 'phones', secondary.phone)).catch(() => {});
      }

      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'merge',
        entity: 'lead',
        entityId: primary.id,
        summary: `Merged ${secondary.name} into ${primary.name}`,
      });

      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'leads');
    } finally {
      setMerging(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-red-600" />
            <h2 className="text-base font-semibold">Merge Duplicate Leads</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Lead A</label>
            <select value={leadAId} onChange={(e) => setLeadAId(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
              {leads.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.phone})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Lead B</label>
            <select value={leadBId} onChange={(e) => setLeadBId(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
              {leads.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.phone})</option>)}
            </select>
          </div>
        </div>

        {leadA && leadB && leadA.id !== leadB.id ? (
          <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            {[
              { label: 'Name', valA: leadA.name, valB: leadB.name, state: keepName, set: setKeepName },
              { label: 'Phone', valA: leadA.phone, valB: leadB.phone, state: keepPhone, set: setKeepPhone },
              { label: 'Service', valA: leadA.service, valB: leadB.service, state: keepService, set: setKeepService },
              { label: 'Stage', valA: leadA.stage, valB: leadB.stage, state: keepStage, set: setKeepStage },
              {
                label: 'Car',
                valA: [leadA.car?.make, leadA.car?.model].filter(Boolean).join(' ') || '—',
                valB: [leadB.car?.make, leadB.car?.model].filter(Boolean).join(' ') || '—',
                state: keepCar,
                set: setKeepCar,
              },
            ].map((row) => (
              <div key={row.label} className="grid grid-cols-3 gap-2 items-center py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs">
                <span className="font-medium text-slate-500">{row.label}</span>
                <button
                  type="button"
                  onClick={() => row.set('A')}
                  className={`min-h-[38px] px-2 rounded-md border text-left truncate ${
                    row.state === 'A'
                      ? 'border-red-600 bg-red-50 dark:bg-red-950/30 font-semibold'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {row.valA}
                </button>
                <button
                  type="button"
                  onClick={() => row.set('B')}
                  className={`min-h-[38px] px-2 rounded-md border text-left truncate ${
                    row.state === 'B'
                      ? 'border-red-600 bg-red-50 dark:bg-red-950/30 font-semibold'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {row.valB}
                </button>
              </div>
            ))}
            <p className="text-[11px] text-slate-500 pt-1">
              Notes and tags from both leads will be combined under the older lead ID; the duplicate moves to Recycle Bin.
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Choose two different leads to compare and merge.</p>
        )}

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={merging || !leadA || !leadB || leadA.id === leadB.id}
            onClick={() => void handleMerge()}
            className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {merging ? 'Merging...' : 'Merge Leads'}
          </button>
        </div>
      </div>
    </div>
  );
};

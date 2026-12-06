import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Download, Upload, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { LEAD_SOURCES } from '../lib/defaults';
import { db } from '../lib/firebase';
import { cleanPhone10, exportRowsToExcel, isValidPhone10, todayIso } from '../lib/utils';

interface BulkImportModalProps {
  onClose: () => void;
}

interface ParsedRow {
  raw: Record<string, unknown>;
  name: string;
  phone: string;
  car: string;
  service: string;
  note: string;
  status: 'valid' | 'invalid_phone' | 'duplicate';
  reason?: string;
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({ onClose }) => {
  const { profile } = useAuth();
  const { settings } = useCRMData();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapName, setMapName] = useState('');
  const [mapPhone, setMapPhone] = useState('');
  const [mapCar, setMapCar] = useState('');
  const [mapService, setMapService] = useState('');
  const [mapNote, setMapNote] = useState('');
  const [chosenSource, setChosenSource] = useState('Justdial');

  const [previewRows, setPreviewRows] = useState<ParsedRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: ParsedRow[] } | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    if (json.length === 0) return;

    const cols = Object.keys(json[0]);
    setHeaders(cols);
    setRawRows(json.slice(0, 500));

    // Auto-guess mappings
    const findCol = (keywords: string[]) =>
      cols.find((c) => keywords.some((k) => c.toLowerCase().includes(k))) || '';
    setMapName(findCol(['name', 'customer', 'client']) || cols[0] || '');
    setMapPhone(findCol(['phone', 'mobile', 'contact', 'number']) || cols[1] || '');
    setMapCar(findCol(['car', 'vehicle', 'model']));
    setMapService(findCol(['service', 'enquiry', 'product']));
    setMapNote(findCol(['note', 'remark', 'comment', 'message']));
  };

  const buildPreview = async () => {
    setImporting(true);
    const seenPhones = new Set<string>();
    const checked: ParsedRow[] = [];

    for (const r of rawRows) {
      const name = String(r[mapName] || '').trim();
      const phone = cleanPhone10(String(r[mapPhone] || ''));
      const car = mapCar ? String(r[mapCar] || '').trim() : '';
      const service = mapService ? String(r[mapService] || '').trim() : settings.services[0]?.name || 'PPF';
      const note = mapNote ? String(r[mapNote] || '').trim() : '';

      if (!name || !isValidPhone10(phone)) {
        checked.push({
          raw: r,
          name: name || 'Unnamed',
          phone: String(r[mapPhone] || ''),
          car,
          service,
          note,
          status: 'invalid_phone',
          reason: !name ? 'Missing name' : 'Invalid 10-digit phone',
        });
        continue;
      }

      if (seenPhones.has(phone)) {
        checked.push({
          raw: r,
          name,
          phone,
          car,
          service,
          note,
          status: 'duplicate',
          reason: 'Duplicate inside file',
        });
        continue;
      }
      seenPhones.add(phone);

      const snap = await getDoc(doc(db, 'phones', phone));
      if (snap.exists()) {
        checked.push({
          raw: r,
          name,
          phone,
          car,
          service,
          note,
          status: 'duplicate',
          reason: `Already in CRM (${snap.data().name})`,
        });
      } else {
        checked.push({
          raw: r,
          name,
          phone,
          car,
          service: service || settings.services[0]?.name || 'Car Care',
          note,
          status: 'valid',
        });
      }
    }

    setPreviewRows(checked);
    setImporting(false);
    setStep(2);
  };

  const runImport = async () => {
    if (!profile) return;
    setImporting(true);
    let imported = 0;
    const skipped: ParsedRow[] = [];
    const nowIso = new Date().toISOString();

    for (const row of previewRows) {
      if (row.status !== 'valid') {
        skipped.push(row);
        continue;
      }
      try {
        const notes = row.note
          ? [{ text: row.note, at: nowIso, by: profile.uid, byName: profile.name }]
          : [];
        const leadRef = await addDoc(collection(db, 'leads'), {
          name: row.name.slice(0, 120),
          phone: row.phone,
          whatsapp: row.phone,
          car: { make: '', model: row.car.slice(0, 60), segment: 'large' },
          service: row.service.slice(0, 120),
          source: chosenSource,
          stage: 'New',
          priority: 'Warm',
          priorityMode: 'manual',
          score: 20,
          tags: ['Imported'],
          assignedTo: profile.uid,
          attendedBy: profile.name,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          nextFollowUp: todayIso(),
          followUpStatus: 'Pending',
          followUps: [],
          rescheduleCount: 0,
          deleted: false,
          notes,
        });
        await setDoc(doc(db, 'phones', row.phone), {
          leadId: leadRef.id,
          name: row.name.slice(0, 120),
          createdAt: serverTimestamp(),
        });
        imported += 1;
      } catch {
        skipped.push({ ...row, reason: 'Write failed' });
      }
    }

    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'bulk_import',
      entity: 'lead',
      entityId: 'batch',
      summary: `Imported ${imported} leads from file (${skipped.length} skipped)`,
    });

    setResult({ imported, skipped });
    setImporting(false);
    setStep(3);
  };

  const downloadSkipped = () => {
    if (!result || result.skipped.length === 0) return;
    const rows = result.skipped.map((s) => ({
      ...s.raw,
      Skip_Reason: s.reason || s.status,
    }));
    exportRowsToExcel(rows, 'Skipped', `Skipped_Leads_${todayIso()}.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Bulk Import Leads (.xlsx / .csv)
            </h2>
            <p className="text-xs text-slate-500">Step {step} of 3</p>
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

        {step === 1 && (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <Upload className="w-6 h-6 text-slate-500" />
              <span className="text-sm font-medium">Choose .xlsx or .csv file</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void handleFile(e)} className="hidden" />
            </label>

            {headers.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  Loaded <strong className="font-mono">{rawRows.length}</strong> rows. Map your columns:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Name Column *</label>
                    <select value={mapName} onChange={(e) => setMapName(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Phone Column *</label>
                    <select value={mapPhone} onChange={(e) => setMapPhone(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Car Column</label>
                    <select value={mapCar} onChange={(e) => setMapCar(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                      <option value="">-- Skip --</option>
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Service Column</label>
                    <select value={mapService} onChange={(e) => setMapService(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                      <option value="">-- Default --</option>
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Note Column</label>
                    <select value={mapNote} onChange={(e) => setMapNote(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                      <option value="">-- Skip --</option>
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Source for Imported Leads</label>
                    <select value={chosenSource} onChange={(e) => setChosenSource(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                      {LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void buildPreview()}
                  className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
                >
                  {importing ? 'Checking duplicates...' : 'Preview & Validate Rows'}
                </button>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="font-semibold text-emerald-600">
                Valid: {previewRows.filter((r) => r.status === 'valid').length}
              </span>
              <span className="font-semibold text-amber-600">
                Duplicates: {previewRows.filter((r) => r.status === 'duplicate').length}
              </span>
              <span className="font-semibold text-red-600">
                Invalid Phone/Name: {previewRows.filter((r) => r.status === 'invalid_phone').length}
              </span>
            </div>

            <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
              {previewRows.map((row, idx) => (
                <div
                  key={idx}
                  className={`px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                    row.status === 'valid'
                      ? ''
                      : row.status === 'duplicate'
                        ? 'bg-amber-50 dark:bg-amber-950/30'
                        : 'bg-red-50 dark:bg-red-950/30'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{row.name}</div>
                    <div className="font-mono text-slate-500">{row.phone} · {row.service}</div>
                  </div>
                  <span className="text-[11px] font-medium">
                    {row.status === 'valid' ? 'Ready' : row.reason}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
              >
                Back
              </button>
              <button
                type="button"
                disabled={importing || previewRows.filter((r) => r.status === 'valid').length === 0}
                onClick={() => void runImport()}
                className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {importing ? 'Importing...' : `Import ${previewRows.filter((r) => r.status === 'valid').length} Valid Leads`}
              </button>
            </div>
          </div>
        )}

        {step === 3 && result && (
          <div className="space-y-4 py-2">
            <div className="text-sm">
              Imported <strong className="font-mono">{result.imported}</strong> leads. Skipped{' '}
              <strong className="font-mono">{result.skipped.length}</strong> rows.
            </div>
            {result.skipped.length > 0 && (
              <button
                type="button"
                onClick={downloadSkipped}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
              >
                <Download className="w-4 h-4" />
                Download Skipped Rows (.xlsx)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

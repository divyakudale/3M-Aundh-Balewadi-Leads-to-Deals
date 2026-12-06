import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Download,
  ExternalLink,
  FilePlus2,
  Globe,
  IndianRupee,
  MessageSquare,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateQuotationPdf } from '../lib/quotationPdf';
import {
  addDaysIso,
  formatINR,
  formatSegmentLabel,
  formatShortDate,
  normalizeSegment,
  SEGMENT_LABELS,
  todayIso,
} from '../lib/utils';
import { fillTemplate, openWhatsAppChat } from '../lib/whatsapp';
import type { CarSegment, Payment, Quotation, QuotationItem, ServiceConfig } from '../types/crm';

interface QuotationsPageProps {
  preselectedLeadId?: string | null;
  onClearPreselect: () => void;
}

const QUOTATION_MAKER_URL = 'https://divyakudale.github.io/Quotation-Maker/';
const PRICE_LIST_PDF_URL = `${import.meta.env.BASE_URL}assets/aistudio/Price_List_AB_a220a2dd.pdf`;

export const QuotationsPage: React.FC<QuotationsPageProps> = ({
  preselectedLeadId,
  onClearPreselect,
}) => {
  const { profile } = useAuth();
  const { leads, quotations, payments, settings } = useCRMData();

  const [viewMode, setViewMode] = useState<'crm' | 'maker'>('crm');
  const [builderOpen, setBuilderOpen] = useState(Boolean(preselectedLeadId));
  const [editingQuote, setEditingQuote] = useState<Quotation | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState(preselectedLeadId || leads[0]?.id || '');
  const [segment, setSegment] = useState<CarSegment>('medium');
  const [items, setItems] = useState<QuotationItem[]>([
    {
      description: settings.services[0]?.name || 'Ceramic Classic',
      qty: settings.services[0]?.unit === 'sqft' ? 120 : 1,
      unit: settings.services[0]?.unit || 'job',
      rate: settings.services[0]?.prices.medium || 16000,
      amount:
        (settings.services[0]?.unit === 'sqft' ? 120 : 1) *
        (settings.services[0]?.prices.medium || 16000),
    },
  ]);
  const [discountAmt, setDiscountAmt] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [discountApprover, setDiscountApprover] = useState(profile?.name || '');
  const [validTill, setValidTill] = useState(addDaysIso(10, todayIso()));
  const [builderError, setBuilderError] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline custom service adder
  const [showCustomSvc, setShowCustomSvc] = useState(false);
  const [customSvcName, setCustomSvcName] = useState('');
  const [customSvcRate, setCustomSvcRate] = useState('');
  const [customSvcUnit, setCustomSvcUnit] = useState<'job' | 'sqft' | 'piece'>('job');

  const [paymentModalQuote, setPaymentModalQuote] = useState<Quotation | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<Payment['mode']>('upi');
  const [payType, setPayType] = useState<Payment['type']>('advance');
  const [payNote, setPayNote] = useState('');

  const groupedServices = useMemo(() => {
    const groups = new Map<string, ServiceConfig[]>();
    for (const s of settings.services) {
      const cat = s.category || 'Treatments & Services';
      const arr = groups.get(cat) || [];
      arr.push(s);
      groups.set(cat, arr);
    }
    return Array.from(groups.entries());
  }, [settings.services]);

  const openNewQuote = (leadId?: string) => {
    const targetLead = leads.find((l) => l.id === (leadId || leads[0]?.id));
    const seg: CarSegment = normalizeSegment(targetLead?.car?.segment);
    const svc =
      settings.services.find((s) =>
        (targetLead?.service || '').toLowerCase().includes(s.name.toLowerCase())
      ) || settings.services[0];
    const rate = svc ? svc.prices[seg] : 16000;
    const qty = svc?.unit === 'sqft' ? 120 : 1;

    setEditingQuote(null);
    setSelectedLeadId(targetLead?.id || '');
    setSegment(seg);
    setItems([
      {
        description: svc?.name || 'Car Care Service',
        qty,
        unit: svc?.unit || 'job',
        rate,
        amount: qty * rate,
      },
    ]);
    setDiscountAmt(0);
    setDiscountReason('');
    setDiscountApprover(profile?.name || '');
    setValidTill(addDaysIso(10, todayIso()));
    setBuilderError('');
    setViewMode('crm');
    setBuilderOpen(true);
  };

  useEffect(() => {
    if (preselectedLeadId) {
      openNewQuote(preselectedLeadId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedLeadId]);

  const openEditOrVersion = (q: Quotation) => {
    setEditingQuote(q);
    setSelectedLeadId(q.leadId);
    setItems(q.items.map((i) => ({ ...i })));
    setDiscountAmt(q.discount?.amount || 0);
    setDiscountReason(q.discount?.reason || '');
    setDiscountApprover(q.discount?.approvedBy || profile?.name || '');
    setValidTill(q.validTill);
    setBuilderError('');
    setBuilderOpen(true);
  };

  const subtotal = useMemo(() => items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0), [items]);
  const total = Math.max(0, subtotal - (Number(discountAmt) || 0));

  const addServiceRow = (serviceId: string) => {
    const svc = settings.services.find((s) => s.id === serviceId);
    if (!svc) return;
    const rate = svc.prices[segment] || 0;
    const qty = svc.unit === 'sqft' ? 100 : 1;
    setItems([...items, { description: svc.name, qty, unit: svc.unit, rate, amount: qty * rate }]);
  };

  const handleCreateCustomServiceItem = async () => {
    const name = customSvcName.trim();
    if (!name || !profile) return;
    const rate = Number(customSvcRate) || 0;
    const qty = customSvcUnit === 'sqft' ? 100 : 1;

    await addDoc(collection(db, 'customServices'), {
      name: name.slice(0, 120),
      category: 'Custom Treatments',
      unit: customSvcUnit,
      prices: { small: rate, medium: rate, large: rate, xlarge: rate },
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
    });

    setItems([...items, { description: name, qty, unit: customSvcUnit, rate, amount: qty * rate }]);
    setCustomSvcName('');
    setCustomSvcRate('');
    setShowCustomSvc(false);
  };

  const applyPackage = (pkgId: string) => {
    const pkg = settings.packages.find((p) => p.id === pkgId);
    if (!pkg) return;
    setItems([
      {
        description: `${pkg.name} (${pkg.services.join(' + ')})`,
        qty: 1,
        unit: 'job',
        rate: pkg.price,
        amount: pkg.price,
      },
    ]);
  };

  const saveQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBuilderError('');

    const lead = leads.find((l) => l.id === selectedLeadId);
    if (!lead) {
      setBuilderError('Select a lead.');
      return;
    }
    if (items.length === 0) {
      setBuilderError('Add at least one line item.');
      return;
    }
    if (discountAmt > 0 && (!discountReason.trim() || !discountApprover.trim())) {
      setBuilderError('Discount reason and approver name are required when discount > 0.');
      return;
    }

    setSaving(true);
    try {
      const carLabel =
        [lead.car?.make, lead.car?.model].filter(Boolean).join(' ') || formatSegmentLabel(segment);
      const discountObj =
        discountAmt > 0
          ? { amount: Number(discountAmt), reason: discountReason.trim(), approvedBy: discountApprover.trim() }
          : { amount: 0, reason: '', approvedBy: '' };

      // Editing a Sent quotation creates a new version (old version stays read-only!)
      if (editingQuote && editingQuote.status === 'Draft') {
        await updateDoc(doc(db, 'quotations', editingQuote.id), {
          items,
          subtotal,
          discount: discountObj,
          total,
          validTill,
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'quotation_update',
          entity: 'quotation',
          entityId: editingQuote.id,
          summary: `Updated quotation ${editingQuote.number} for ${lead.name} (${formatINR(total)})`,
        });
      } else {
        const nextVersion = editingQuote ? editingQuote.version + 1 : 1;
        const quoteNum = editingQuote
          ? editingQuote.number
          : `Q-${new Date().getFullYear()}-${String(quotations.length + 1).padStart(4, '0')}`;
        const parentId = editingQuote ? editingQuote.parentId || editingQuote.id : '';

        const newQRef = await addDoc(collection(db, 'quotations'), {
          leadId: lead.id,
          leadName: lead.name,
          leadPhone: lead.phone,
          carLabel,
          number: quoteNum,
          version: nextVersion,
          parentId,
          items,
          subtotal,
          discount: discountObj,
          total,
          validTill,
          status: 'Draft',
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deleted: false,
        });
        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'quotation_create',
          entity: 'quotation',
          entityId: newQRef.id,
          summary: `Created quotation ${quoteNum} v${nextVersion} for ${lead.name} (${formatINR(total)})`,
        });
      }

      setBuilderOpen(false);
      onClearPreselect();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'quotations');
    } finally {
      setSaving(false);
    }
  };

  const handleSendWhatsApp = async (q: Quotation) => {
    if (!profile) return;
    const lead = leads.find((l) => l.id === q.leadId);
    const msg = fillTemplate(settings.templates.quotation_sent || '', {
      name: q.leadName || lead?.name || 'Customer',
      service: q.items[0]?.description || 'Car Care',
      car: q.carLabel || 'vehicle',
      amount: formatINR(q.total),
      link: settings.studio.mapsLink,
      studio: settings.studio.name,
    });
    if (q.leadPhone || lead?.phone) {
      openWhatsAppChat(q.leadPhone || lead?.phone || '', msg);
    }

    const nowIso = new Date().toISOString();
    await updateDoc(doc(db, 'quotations', q.id), {
      status: 'Sent',
      sentAt: nowIso,
      updatedAt: serverTimestamp(),
    });

    if (lead && (lead.stage === 'New' || lead.stage === 'Contacted' || lead.stage === 'Interested')) {
      await updateDoc(doc(db, 'leads', lead.id), {
        stage: 'Quotation Sent',
        nextFollowUp: addDaysIso(settings.followupRules['Quotation Sent'] ?? 2, todayIso()),
        updatedAt: serverTimestamp(),
      });
    }

    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'quotation_sent',
      entity: 'quotation',
      entityId: q.id,
      summary: `Sent quotation ${q.number} v${q.version} (${formatINR(q.total)}) to ${q.leadName || 'Customer'} via WhatsApp`,
    });
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !paymentModalQuote) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;

    await addDoc(collection(db, 'payments'), {
      leadId: paymentModalQuote.leadId,
      quotationId: paymentModalQuote.id,
      amount: amt,
      mode: payMode,
      type: payType,
      at: new Date().toISOString(),
      receivedBy: profile.uid,
      receivedByName: profile.name,
      note: payNote.trim(),
      createdAt: serverTimestamp(),
    });

    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'payment',
      entity: 'quotation',
      entityId: paymentModalQuote.id,
      summary: `Recorded ${payType} payment ${formatINR(amt)} (${payMode}) for ${paymentModalQuote.number}`,
    });

    setPayAmount('');
    setPayNote('');
    setPaymentModalQuote(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Quotations &amp; Payments
          </h1>
          <p className="text-xs text-slate-500">
            3M Aundh Balewadi pricing, Quotation Maker web app, PDF export &amp; advance balance tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={PRICE_LIST_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-red-600" />
            <span>Price List PDF</span>
          </a>
          <button
            type="button"
            onClick={() => openNewQuote()}
            className="min-h-[42px] px-4 rounded-xl bg-red-600 text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New Quote</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher: CRM Quotations vs Integrated Quotation Maker Website */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('crm')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold ${
              viewMode === 'crm'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            CRM Quotations ({quotations.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('maker')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              viewMode === 'maker'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-red-600" />
            <span>Quotation Maker Web</span>
          </button>
        </div>

        <a
          href={QUOTATION_MAKER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
        >
          <span>Open Quotation Maker in New Tab</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {viewMode === 'maker' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              3M Car Care Studio — Aundh Balewadi Quotation Maker
            </span>
            <span className="text-slate-500 font-mono truncate">{QUOTATION_MAKER_URL}</span>
          </div>
          <iframe
            src={QUOTATION_MAKER_URL}
            title="3M Car Care Studio Quotation Maker"
            className="w-full h-[78vh] min-h-[580px] border-0 bg-white"
          />
        </div>
      ) : quotations.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
          No quotations yet. Create your first quotation from a lead, click New Quote, or open Quotation Maker Web.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quotations.map((q) => {
            const paid = payments
              .filter((p) => p.quotationId === q.id)
              .reduce((s, p) => s + p.amount, 0);
            const balance = Math.max(0, q.total - paid);
            const payStatus = paid === 0 ? 'Unpaid' : balance === 0 ? 'Paid' : 'Part paid';

            return (
              <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {q.leadName || 'Lead'} · <span className="font-mono text-xs">{q.number} v{q.version}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {q.carLabel} · Valid till {formatShortDate(q.validTill)}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                    q.status === 'Accepted'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : q.status === 'Expired' || q.status === 'Rejected'
                        ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300'
                        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}>
                    {q.status}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500 block">Total</span>
                    <strong className="font-mono tabular-nums text-sm">{formatINR(q.total)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Paid ({payStatus})</span>
                    <strong className="font-mono tabular-nums text-sm text-emerald-600">{formatINR(paid)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Balance</span>
                    <strong className="font-mono tabular-nums text-sm text-red-600">{formatINR(balance)}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => generateQuotationPdf(q, settings.studio)}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendWhatsApp(q)}
                    className="min-h-[40px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Send WA
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditOrVersion(q)}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    {q.status === 'Draft' ? 'Edit' : `New v${q.version + 1}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentModalQuote(q)}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <IndianRupee className="w-3.5 h-3.5" /> Pay
                  </button>
                  {q.status === 'Sent' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDoc(doc(db, 'quotations', q.id), {
                          status: 'Accepted',
                          updatedAt: serverTimestamp(),
                        });
                        if (profile) {
                          await logActivity({
                            uid: profile.uid,
                            userName: profile.name,
                            action: 'quotation_accepted',
                            entity: 'quotation',
                            entityId: q.id,
                            summary: `Marked quotation ${q.number} (${formatINR(q.total)}) as Accepted for ${q.leadName || 'Customer'}`,
                          });
                        }
                      }}
                      className="min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                    >
                      Accept
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quotation Builder Modal */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-semibold">
                {editingQuote
                  ? editingQuote.status === 'Draft'
                    ? `Edit ${editingQuote.number}`
                    : `Create ${editingQuote.number} v${editingQuote.version + 1}`
                  : 'Create Quotation'}
              </h3>
              <button type="button" onClick={() => setBuilderOpen(false)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={saveQuotation} className="space-y-4">
              {builderError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 p-2.5 text-xs text-red-700">
                  {builderError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Lead</label>
                  <select value={selectedLeadId} onChange={(e) => setSelectedLeadId(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                    {leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Segment</label>
                  <select value={segment} onChange={(e) => setSegment(e.target.value as CarSegment)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                    {(['small', 'medium', 'large', 'xlarge'] as const).map((seg) => (
                      <option key={seg} value={seg}>{SEGMENT_LABELS[seg]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Valid Till</label>
                  <input type="date" value={validTill} onChange={(e) => setValidTill(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm" />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) addServiceRow(e.target.value);
                    e.target.value = '';
                  }}
                  className="min-h-[40px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
                >
                  <option value="">+ Add Service / Treatment ({SEGMENT_LABELS[segment]})</option>
                  {groupedServices.map(([cat, list]) => (
                    <optgroup key={cat} label={cat}>
                      {list.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatINR(s.prices[segment])}/{s.unit})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) applyPackage(e.target.value);
                    e.target.value = '';
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
                >
                  <option value="">Load Studio Combo Package</option>
                  {settings.packages.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} — {formatINR(p.price)}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].description = e.target.value;
                        setItems(next);
                      }}
                      className="col-span-5 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) => {
                        const next = [...items];
                        const qty = Number(e.target.value) || 0;
                        next[idx].qty = qty;
                        next[idx].amount = qty * next[idx].rate;
                        setItems(next);
                      }}
                      className="col-span-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.rate}
                      onChange={(e) => {
                        const next = [...items];
                        const rate = Number(e.target.value) || 0;
                        next[idx].rate = rate;
                        next[idx].amount = next[idx].qty * rate;
                        setItems(next);
                      }}
                      className="col-span-3 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-mono"
                    />
                    <div className="col-span-2 flex items-center justify-end gap-1">
                      <span className="font-mono text-xs">{formatINR(item.amount)}</span>
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="p-1 text-red-500"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setItems([...items, { description: 'Custom Job', qty: 1, unit: 'job', rate: 0, amount: 0 }])}
                    className="text-xs font-semibold text-red-600 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Blank Line
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCustomSvc((v) => !v)}
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Save New Custom Treatment
                  </button>
                </div>

                {showCustomSvc && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={customSvcName}
                      onChange={(e) => setCustomSvcName(e.target.value)}
                      placeholder="Treatment name"
                      className="sm:col-span-2 min-h-[36px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      value={customSvcRate}
                      onChange={(e) => setCustomSvcRate(e.target.value)}
                      placeholder="Rate (INR)"
                      className="min-h-[36px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-mono"
                    />
                    <div className="flex gap-1">
                      <select
                        value={customSvcUnit}
                        onChange={(e) => setCustomSvcUnit(e.target.value as 'job' | 'sqft' | 'piece')}
                        className="min-h-[36px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs"
                      >
                        <option value="job">job</option>
                        <option value="sqft">sqft</option>
                        <option value="piece">pc</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleCreateCustomServiceItem()}
                        className="flex-1 min-h-[36px] rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs mb-1">Discount (INR)</label>
                  <input type="number" min={0} value={discountAmt} onChange={(e) => setDiscountAmt(Number(e.target.value) || 0)} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs mb-1">Discount Reason</label>
                  <input type="text" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="Repeat customer..." className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs" />
                </div>
                <div>
                  <label className="block text-xs mb-1">Approved By</label>
                  <input type="text" value={discountApprover} onChange={(e) => setDiscountApprover(e.target.value)} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs" />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-sm">
                  Total: <strong className="font-mono text-lg tabular-nums">{formatINR(total)}</strong>
                </div>
                <button type="submit" disabled={saving} className="min-h-[44px] px-5 rounded-lg bg-red-600 text-white text-sm font-semibold">
                  {saving ? 'Saving...' : 'Save Quotation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModalQuote && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Record Payment ({paymentModalQuote.number})</h3>
              <button type="button" onClick={() => setPaymentModalQuote(null)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Amount (INR) *</label>
                <input type="number" required min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={payType} onChange={(e) => setPayType(e.target.value as Payment['type'])} className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                  <option value="advance">Advance</option>
                  <option value="balance">Balance</option>
                </select>
                <select value={payMode} onChange={(e) => setPayMode(e.target.value as Payment['mode'])} className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>
              <input type="text" value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Txn ref or note..." className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white text-sm font-semibold">
                Save Payment
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

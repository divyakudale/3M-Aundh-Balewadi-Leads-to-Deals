import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  CalendarCheck2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  MessageSquare,
  Phone,
  Plus,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { FollowUpModal } from '../components/FollowUpModal';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { DEFAULT_ADVISORS, LOST_REASONS, QUOTATION_MAKER_URL } from '../lib/defaults';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchPdfFromFirestore,
  formatFileSize,
  getPdfShareUrl,
  triggerBlobDownload,
} from '../lib/mediaStorage';
import { canAssignLeads, canSoftDelete, formatRoleLabel } from '../lib/permissions';
import {
  addDaysIso,
  buildAdvisorOptions,
  calculateLeadScore,
  exportRowsToExcel,
  formatFullDateTime,
  formatINR,
  formatSegmentLabel,
  formatShortDate,
  formatTime12h,
  todayIso,
} from '../lib/utils';
import { fillTemplate, openWhatsAppChat } from '../lib/whatsapp';
import type { FollowUpStatus, LeadCall, LeadFollowUp, LeadHistory, LeadPriority, MediaItem } from '../types/crm';

interface LeadDetailPageProps {
  leadId: string;
  onBack: () => void;
  onStartCall: (leadId: string) => void;
  onBookAppointment: (leadId: string) => void;
  onSoftDeleteLead: (leadId: string) => void;
}

export const LeadDetailPage: React.FC<LeadDetailPageProps> = ({
  leadId,
  onBack,
  onStartCall,
  onBookAppointment,
  onSoftDeleteLead,
}) => {
  const { profile } = useAuth();
  const { leads, quotations, payments, appointments, team, teamMap, settings, refreshCustomersAndReferrals } =
    useCRMData();

  const lead = useMemo(() => leads.find((l) => l.id === leadId), [leads, leadId]);
  const [calls, setCalls] = useState<LeadCall[]>([]);
  const [history, setHistory] = useState<LeadHistory[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Follow-up modal state
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [editingFollowUp, setEditingFollowUp] = useState<LeadFollowUp | null>(null);
  const [defaultFollowUpStatus, setDefaultFollowUpStatus] = useState<FollowUpStatus>('Done');

  // Inline editable discount & custom template selector
  const [discountDraft, setDiscountDraft] = useState('');
  const [selectedTplKey, setSelectedTplKey] = useState('first_contact');
  const [customAdvisorOpen, setCustomAdvisorOpen] = useState(false);
  const [customAdvisorDraft, setCustomAdvisorDraft] = useState('');

  // Stage transition popups
  const [pendingStage, setPendingStage] = useState<string | null>(null);
  const [lostReason, setLostReason] = useState(LOST_REASONS[0]);
  const [proposedFollowUp, setProposedFollowUp] = useState('');
  const [copiedBilling, setCopiedBilling] = useState(false);

  // Uploaded PDF preview & share modal
  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{
    item: MediaItem;
    title: string;
    fileName: string;
    sizeBytes: number;
    blob: Blob;
    file: File;
    blobUrl: string;
  } | null>(null);

  useEffect(() => {
    setDiscountDraft(lead?.discountGiven || '');
  }, [lead?.discountGiven]);

  const advisorOptions = useMemo(
    () =>
      buildAdvisorOptions({
        currentUserName: profile?.name,
        team,
        settingsAdvisors: settings.advisors,
        fallbackAdvisors: DEFAULT_ADVISORS,
        extraNames: [lead?.attendedBy],
      }),
    [profile?.name, settings.advisors, team, lead?.attendedBy]
  );

  useEffect(() => {
    if (!leadId || !profile?.active) return;
    const loadSub = async () => {
      try {
        const [callsSnap, histSnap] = await Promise.all([
          getDocs(query(collection(db, 'leads', leadId, 'calls'), orderBy('createdAt', 'desc'), limit(50))),
          getDocs(query(collection(db, 'leads', leadId, 'history'), orderBy('createdAt', 'desc'), limit(50))),
        ]);
        const cList: LeadCall[] = [];
        callsSnap.forEach((d) => cList.push({ id: d.id, ...(d.data() as Omit<LeadCall, 'id'>) }));
        setCalls(cList);

        const hList: LeadHistory[] = [];
        histSnap.forEach((d) => hList.push({ id: d.id, ...(d.data() as Omit<LeadHistory, 'id'>) }));
        setHistory(hList);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `leads/${leadId}/history`);
      }
    };
    void loadSub();
  }, [leadId, profile?.active, lead?.updatedAt]);

  if (!lead) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Leads
        </button>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
          Lead not found or you do not have access.
        </div>
      </div>
    );
  }

  const carLabel = [lead.car?.make, lead.car?.model].filter(Boolean).join(' ') || 'Vehicle';
  const segmentLabel = lead.car?.segment ? formatSegmentLabel(lead.car.segment) : '';
  const { score: computedScore, suggestedPriority } = calculateLeadScore(lead, settings.scoreRules);

  const leadQuotes = quotations.filter((q) => q.leadId === lead.id);
  const leadPayments = payments.filter((p) => p.leadId === lead.id);
  const leadAppts = appointments.filter((a) => a.leadId === lead.id);
  const totalPaid = leadPayments.reduce((s, p) => s + (p.amount || 0), 0);
  const latestQuote = [...leadQuotes].sort((a, b) => b.version - a.version)[0];
  const followUpsList = [...(lead.followUps || [])].sort(
    (a, b) => (a.stepNumber || 0) - (b.stepNumber || 0)
  );
  const pendingFollowUpItem = followUpsList.find((f) => f.status === 'Pending');

  const handleStageSelect = (nextStage: string) => {
    if (nextStage === lead.stage) return;
    const ruleDays = settings.followupRules[nextStage] ?? 2;
    setProposedFollowUp(addDaysIso(ruleDays, todayIso()));
    setPendingStage(nextStage);
  };

  const confirmStageChange = async () => {
    if (!profile || !pendingStage) return;
    const nowIso = new Date().toISOString();
    const prevStage = lead.stage;

    try {
      const updates: Record<string, unknown> = {
        stage: pendingStage,
        nextFollowUp: proposedFollowUp || lead.nextFollowUp || todayIso(),
        updatedAt: serverTimestamp(),
      };
      if (pendingStage === 'Lost') {
        updates.lostReason = lostReason;
      }

      // If Won, create Customer record (if not already linked) and update Referral
      let newCustomerId = lead.customerId;
      if (pendingStage === 'Won' && !lead.customerId) {
        const custRef = await addDoc(collection(db, 'customers'), {
          name: lead.name,
          phone: lead.phone,
          cars: [
            {
              make: lead.car?.make || '',
              model: lead.car?.model || '',
              number: '',
            },
          ],
          createdFromLeadId: lead.id,
          referredBy: lead.referredBy || '',
          totalSpent: totalPaid || latestQuote?.total || lead.budget || 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deleted: false,
        });
        newCustomerId = custRef.id;
        updates.customerId = custRef.id;

        await setDoc(doc(db, 'referralNames', custRef.id), { name: lead.name });

        // Mark referral Won if applicable
        if (lead.referredBy) {
          const refSnap = await getDocs(
            query(collection(db, 'referrals'), where('referredLeadId', '==', lead.id), limit(5))
          );
          for (const rd of refSnap.docs) {
            await updateDoc(doc(db, 'referrals', rd.id), { status: 'Won' });
          }
        }
        void refreshCustomersAndReferrals();
      }

      const { score: updatedScore } = calculateLeadScore({ ...lead, stage: pendingStage }, settings.scoreRules);
      updates.score = updatedScore;

      await updateDoc(doc(db, 'leads', lead.id), updates);

      await addDoc(collection(db, 'leads', lead.id, 'history'), {
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
        type: 'stage',
        from: prevStage,
        to: pendingStage === 'Lost' ? `${pendingStage} (${lostReason})` : pendingStage,
        createdAt: serverTimestamp(),
      });

      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'stage_change',
        entity: 'lead',
        entityId: lead.id,
        summary: `${lead.name}: ${prevStage} -> ${pendingStage}${newCustomerId ? ' (Customer created)' : ''}`,
      });

      setPendingStage(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !noteInput.trim()) return;
    setSavingNote(true);
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'leads', lead.id), {
        notes: arrayUnion({
          text: noteInput.trim(),
          at: nowIso,
          by: profile.uid,
          byName: profile.name,
        }),
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'add_note',
        entity: 'lead',
        entityId: lead.id,
        summary: `Added note on ${lead.name}: "${noteInput.trim().slice(0, 120)}"`,
      });
      setNoteInput('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
    } finally {
      setSavingNote(false);
    }
  };

  const resolveMediaUrl = (item: MediaItem) => {
    if (item.fileId) {
      return getPdfShareUrl(item.fileId);
    }
    const rawUrl =
      item.type === 'location'
        ? item.url || settings.studio.mapsLink
        : item.type === 'review'
          ? item.url || settings.studio.reviewLink
          : item.url;
    if (!rawUrl) return '';
    if (rawUrl.startsWith('/') || rawUrl.startsWith('./')) {
      return new URL(rawUrl.replace(/^\//, './'), window.location.href).toString();
    }
    return rawUrl;
  };

  const getTemplateForMedia = (item: MediaItem): string => {
    if (item.type === 'brochure') return settings.templates.brochure || '';
    if (item.type === 'catalogue') return settings.templates.catalogue || '';
    if (item.type === 'video') return settings.templates.videos || '';
    if (item.type === 'location') return settings.templates.location || '';
    if (item.type === 'pricelist') return settings.templates.pricelist || '';
    if (item.type === 'review') return settings.templates.review_request || '';
    return `Hi {name}, sharing ${item.title} from {studio} for your {car} ({service}): {link}`;
  };

  const handleSendMediaWhatsApp = async (item: MediaItem) => {
    if (!profile) return;
    const link = resolveMediaUrl(item);
    const rawTemplate = getTemplateForMedia(item) || settings.templates.first_contact || '';
    const msg = fillTemplate(rawTemplate, {
      name: lead.name,
      service: lead.service,
      car: carLabel,
      link,
      studio: settings.studio.name,
    });

    openWhatsAppChat(lead.whatsapp || lead.phone, msg);

    const nowIso = new Date().toISOString();
    const noteText = `${item.title} sent on ${formatShortDate(todayIso())} via WhatsApp`;
    const updates: Record<string, unknown> = {
      notes: arrayUnion({
        text: noteText,
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
      }),
      updatedAt: serverTimestamp(),
    };

    if (lead.stage === 'New') {
      updates.stage = 'Contacted';
      await addDoc(collection(db, 'leads', lead.id, 'history'), {
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
        type: 'stage',
        from: 'New',
        to: 'Contacted',
        createdAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'leads', lead.id), updates);
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'whatsapp_sent',
      entity: 'lead',
      entityId: lead.id,
      summary: `${lead.name} — ${noteText}`,
    });
  };

  const handleQuickWhatsApp = async (label: string, templateKey: string) => {
    if (!profile) return;
    const rawTemplate = settings.templates[templateKey] || settings.templates.first_contact || '';
    const msg = fillTemplate(rawTemplate, {
      name: lead.name,
      service: lead.service,
      car: carLabel,
      link: settings.studio.mapsLink,
      studio: settings.studio.name,
    });

    openWhatsAppChat(lead.whatsapp || lead.phone, msg);

    const nowIso = new Date().toISOString();
    const noteText = `${label} template sent on ${formatShortDate(todayIso())} via WhatsApp`;
    const updates: Record<string, unknown> = {
      notes: arrayUnion({
        text: noteText,
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
      }),
      updatedAt: serverTimestamp(),
    };

    if (lead.stage === 'New') {
      updates.stage = 'Contacted';
      await addDoc(collection(db, 'leads', lead.id, 'history'), {
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
        type: 'stage',
        from: 'New',
        to: 'Contacted',
        createdAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'leads', lead.id), updates);
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'whatsapp_sent',
      entity: 'lead',
      entityId: lead.id,
      summary: `${lead.name} — ${noteText}`,
    });
  };

  const handleSetPriority = async (priority: LeadPriority, mode: 'manual' | 'auto') => {
    if (!profile) return;
    await updateDoc(doc(db, 'leads', lead.id), {
      priority,
      priorityMode: mode,
      score: computedScore,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'priority_change',
      entity: 'lead',
      entityId: lead.id,
      summary: `Changed ${lead.name} type: ${lead.priority} -> ${priority}`,
    });
  };

  const handleReassign = async (newUid: string) => {
    if (!profile || newUid === lead.assignedTo) return;
    const nowIso = new Date().toISOString();
    await updateDoc(doc(db, 'leads', lead.id), {
      assignedTo: newUid,
      updatedAt: serverTimestamp(),
    });
    await addDoc(collection(db, 'leads', lead.id, 'history'), {
      at: nowIso,
      by: profile.uid,
      byName: profile.name,
      type: 'assign',
      from: teamMap[lead.assignedTo] || lead.assignedTo,
      to: teamMap[newUid] || newUid,
      createdAt: serverTimestamp(),
    });
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'assign',
      entity: 'lead',
      entityId: lead.id,
      summary: `Assigned ${lead.name} to ${teamMap[newUid] || newUid}`,
    });
  };

  const handleSaveDiscount = async () => {
    if (!profile) return;
    const cleaned = discountDraft.trim().slice(0, 60);
    if (cleaned === (lead.discountGiven || '')) return;
    await updateDoc(doc(db, 'leads', lead.id), {
      discountGiven: cleaned,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'discount_update',
      entity: 'lead',
      entityId: lead.id,
      summary: `Updated discount on ${lead.name} to ${cleaned || 'None'}`,
    });
  };

  const handleChangeAttendedBy = async (advisor: string) => {
    if (!profile) return;
    await updateDoc(doc(db, 'leads', lead.id), {
      attendedBy: advisor,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'attended_by_update',
      entity: 'lead',
      entityId: lead.id,
      summary: `Set attended by ${advisor} on ${lead.name}`,
    });
  };

  const handleToggleFollowUpStatus = async (st: FollowUpStatus) => {
    if (!profile) return;
    await updateDoc(doc(db, 'leads', lead.id), {
      followUpStatus: st,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'followup_status',
      entity: 'lead',
      entityId: lead.id,
      summary: `Marked ${lead.name} follow-up status as ${st}`,
    });
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagInput.trim();
    if (!cleaned || (lead.tags || []).includes(cleaned)) return;
    const nextTags = [...(lead.tags || []), cleaned].slice(0, 15);
    await updateDoc(doc(db, 'leads', lead.id), {
      tags: nextTags,
      updatedAt: serverTimestamp(),
    });
    setTagInput('');
  };

  const handleRemoveTag = async (tag: string) => {
    const nextTags = (lead.tags || []).filter((t) => t !== tag);
    await updateDoc(doc(db, 'leads', lead.id), {
      tags: nextTags,
      updatedAt: serverTimestamp(),
    });
  };

  const copyBillingSummary = async () => {
    const itemsText = latestQuote
      ? latestQuote.items.map((i) => `${i.description} (${i.qty} ${i.unit} @ ${i.rate}) = ${i.amount}`).join('\n')
      : `${lead.service} = ${lead.budget || 0}`;
    const summary = `Customer: ${lead.name}\nPhone: ${lead.phone}\nVehicle: ${carLabel}\nItems:\n${itemsText}\nTotal: ${formatINR(latestQuote?.total || lead.budget || totalPaid)}\nPaid: ${formatINR(totalPaid)}`;
    await navigator.clipboard.writeText(summary);
    setCopiedBilling(true);
    setTimeout(() => setCopiedBilling(false), 2000);
  };

  const exportBillingExcel = () => {
    const rows = latestQuote
      ? latestQuote.items.map((i) => ({
          Customer: lead.name,
          Phone: lead.phone,
          Vehicle: carLabel,
          Quote_Number: latestQuote.number,
          Item: i.description,
          Qty: i.qty,
          Unit: i.unit,
          Rate: i.rate,
          Amount: i.amount,
          Total_Quote: latestQuote.total,
          Total_Paid: totalPaid,
        }))
      : [
          {
            Customer: lead.name,
            Phone: lead.phone,
            Vehicle: carLabel,
            Item: lead.service,
            Amount: lead.budget || totalPaid,
            Total_Paid: totalPaid,
          },
        ];
    exportRowsToExcel(rows, 'BillingSummary', `Invoice_Summary_${lead.name.replace(/\s+/g, '_')}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Top Back & Delete Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-red-600"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Leads</span>
        </button>

        {canSoftDelete(profile?.role) && (
          <button
            type="button"
            onClick={() => onSoftDeleteLead(lead.id)}
            className="min-h-[44px] px-3 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete</span>
          </button>
        )}
      </div>

      {/* Primary Header Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {lead.name}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                  (lead.followUpStatus || 'Pending') === 'Done'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900'
                    : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
                }`}
              >
                Follow-up: {lead.followUpStatus || 'Pending'}
              </span>
            </div>
            <div className="mt-1 text-sm text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-mono tabular-nums">+91 {lead.phone}</span>
              <span aria-hidden="true">·</span>
              <span>
                {carLabel} {segmentLabel ? `(${segmentLabel})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span>{lead.source}</span>
            </div>
            <div className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">
              {lead.service}
              {lead.budget ? ` · Budget ${formatINR(lead.budget)}` : ''}
              {lead.discountGiven ? ` · Discount ${lead.discountGiven}` : ''}
            </div>
            <div className="mt-1 text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
              {lead.attendedBy && <span>Attended by: <strong>{lead.attendedBy}</strong></span>}
              {lead.bestTimeToCall && <span>Best time to call: {lead.bestTimeToCall}</span>}
              {lead.nextFollowUp && (
                <span>
                  Next Follow-up: <strong className="font-mono">{formatShortDate(lead.nextFollowUp)}</strong>
                  {lead.followUpTime ? ` ${formatTime12h(lead.followUpTime)}` : ''}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={`tel:+91${lead.phone}`}
              onClick={() => onStartCall(lead.id)}
              className="min-h-[44px] px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2"
            >
              <Phone className="w-4 h-4" />
              <span>Call</span>
            </a>
            <button
              type="button"
              onClick={() => void handleQuickWhatsApp('First Contact', 'first_contact')}
              className="min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <MessageSquare className="w-4 h-4" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>

        {/* Dynamic One-Tap WhatsApp Media, Uploaded PDFs & Editable Templates */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-medium text-slate-500">
            Brochures, Catalogues &amp; 1-Tap WhatsApp Share
          </div>
          <div className="flex flex-wrap gap-2">
            {settings.media.map((item) => (
              <div key={item.id} className="inline-flex items-stretch">
                <button
                  type="button"
                  onClick={() => void handleSendMediaWhatsApp(item)}
                  className={`min-h-[38px] px-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold hover:border-emerald-500 transition-colors inline-flex items-center gap-1.5 ${
                    item.fileId ? 'rounded-l-lg border-r-0' : 'rounded-lg'
                  }`}
                  title={item.fileId ? `Send ${item.title} on WhatsApp` : item.url}
                >
                  {item.fileId && <FileText className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                  <span>{item.title}</span>
                  {item.sizeBytes ? (
                    <span className="text-[10px] font-mono text-slate-400">
                      ({formatFileSize(item.sizeBytes)})
                    </span>
                  ) : null}
                </button>
                {item.fileId && (
                  <button
                    type="button"
                    disabled={loadingPdfId === item.fileId}
                    onClick={async () => {
                      if (!item.fileId) return;
                      setLoadingPdfId(item.fileId);
                      try {
                        const pdf = await fetchPdfFromFirestore(item.fileId);
                        const blobUrl = URL.createObjectURL(pdf.blob);
                        setPreviewPdf({ item, ...pdf, blobUrl });
                      } finally {
                        setLoadingPdfId(null);
                      }
                    }}
                    className="min-h-[38px] px-2.5 rounded-r-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-600 inline-flex items-center gap-1"
                    title="View / Download / Share PDF file"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <select
              aria-label="WhatsApp template"
              value={selectedTplKey}
              onChange={(e) => setSelectedTplKey(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
            >
              {Object.keys(settings.templates).map((k) => (
                <option key={k} value={k}>
                  Template: {k.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                void handleQuickWhatsApp(selectedTplKey.replace(/_/g, ' '), selectedTplKey)
              }
              className="min-h-[38px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Send Template on WhatsApp
            </button>
          </div>
        </div>

        {/* Quick Action Triggers */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingFollowUp(null);
              setDefaultFollowUpStatus('Done');
              setFollowUpModalOpen(true);
            }}
            className="min-h-[44px] px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CalendarCheck2 className="w-4 h-4" />
            <span>Log Follow-Up</span>
          </button>
          <a
            href={QUOTATION_MAKER_URL}
            className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-red-500 transition-colors"
          >
            <FileText className="w-4 h-4 text-red-600" />
            <span>Create Quotation</span>
          </a>
          <button
            type="button"
            onClick={() => onBookAppointment(lead.id)}
            className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CalendarPlus className="w-4 h-4 text-red-600" />
            <span>Book Appointment</span>
          </button>
        </div>
      </div>

      {/* 3–5 Follow-Up Journey Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Customer Follow-Up Journey (3–5 Follow-Ups)
            </h2>
            <p className="text-xs text-slate-500">
              Track every call, store visit &amp; WhatsApp discussion, discount updates, and update lead type after each follow-up.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingFollowUpItem && (
              <button
                type="button"
                onClick={() => {
                  setEditingFollowUp(pendingFollowUpItem);
                  setDefaultFollowUpStatus('Done');
                  setFollowUpModalOpen(true);
                }}
                className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark FU #{pendingFollowUpItem.stepNumber} Done &amp; Update Type
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingFollowUp(null);
                setDefaultFollowUpStatus('Done');
                setFollowUpModalOpen(true);
              }}
              className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Follow-Up
            </button>
          </div>
        </div>

        {/* 5-step progress strip */}
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((stepNum) => {
            const match = followUpsList.find((f) => f.stepNumber === stepNum);
            return (
              <button
                key={stepNum}
                type="button"
                onClick={() => {
                  setEditingFollowUp(match || null);
                  setDefaultFollowUpStatus(match?.status || 'Done');
                  setFollowUpModalOpen(true);
                }}
                className={`rounded-lg border p-2 text-left transition-colors ${
                  match?.status === 'Done'
                    ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                    : match?.status === 'Pending'
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono font-bold">
                  <span>FU #{stepNum}</span>
                  {match?.status === 'Done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : match?.status === 'Pending' ? (
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                  ) : null}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500 truncate">
                  {match ? `${match.channel} · ${match.status}` : 'Not logged'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Detailed follow-up cards */}
        {followUpsList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-500">
            No detailed follow-ups logged yet. Click &ldquo;Add Follow-Up&rdquo; after a call or store visit.
          </div>
        ) : (
          <div className="space-y-2.5">
            {followUpsList.map((fu) => (
              <div
                key={fu.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      Follow-Up #{fu.stepNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-semibold">
                      {fu.channel}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        fu.status === 'Done'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {fu.status}
                    </span>
                    <span className="font-mono text-slate-500">
                      {formatShortDate(fu.scheduledDate)}
                      {fu.scheduledTime ? ` ${formatTime12h(fu.scheduledTime)}` : ''}
                    </span>
                    {fu.attendedBy && (
                      <span className="text-slate-600 dark:text-slate-300">
                        · Attended by <strong>{fu.attendedBy}</strong>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingFollowUp(fu);
                      setDefaultFollowUpStatus(fu.status === 'Pending' ? 'Done' : fu.status);
                      setFollowUpModalOpen(true);
                    }}
                    className="text-red-600 dark:text-red-400 font-semibold hover:underline"
                  >
                    {fu.status === 'Pending' ? 'Complete / Update' : 'Edit'}
                  </button>
                </div>

                {fu.whatHappened && (
                  <p className="text-slate-800 dark:text-slate-100 text-xs leading-relaxed">
                    {fu.whatHappened}
                  </p>
                )}

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  {fu.discountUpdate && (
                    <span>
                      Discount update: <strong className="text-slate-700 dark:text-slate-200">{fu.discountUpdate}</strong>
                    </span>
                  )}
                  {fu.leadTypeAfter && (
                    <span>
                      Lead type:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {fu.leadTypeBefore && fu.leadTypeBefore !== fu.leadTypeAfter
                          ? `${fu.leadTypeBefore} → ${fu.leadTypeAfter}`
                          : fu.leadTypeAfter}
                      </strong>
                    </span>
                  )}
                  {fu.nextFollowUpDate && (
                    <span>
                      Next scheduled: <strong className="font-mono">{formatShortDate(fu.nextFollowUpDate)}</strong>
                      {fu.nextFollowUpTime ? ` ${formatTime12h(fu.nextFollowUpTime)}` : ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Won Deal Billing Summary */}
      {lead.stage === 'Won' && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Won Deal — Billing Summary
              </h2>
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                Copy or export details directly into your billing software without retyping.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void copyBillingSummary()}
                className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedBilling ? 'Copied!' : 'Copy Details'}
              </button>
              <button
                type="button"
                onClick={exportBillingExcel}
                className="min-h-[40px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Quote Total</span>
              <strong className="font-mono text-sm tabular-nums">
                {formatINR(latestQuote?.total || lead.budget || totalPaid)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">Paid</span>
              <strong className="font-mono text-sm tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatINR(totalPaid)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">Balance Due</span>
              <strong className="font-mono text-sm tabular-nums">
                {formatINR(Math.max(0, (latestQuote?.total || lead.budget || 0) - totalPaid))}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">Appointments</span>
              <strong className="font-mono text-sm tabular-nums">{leadAppts.length}</strong>
            </div>
          </div>
        </div>
      )}

      {/* Stage, Priority Score, Assignment & Tags */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Stage Control */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Lifecycle Stage</h2>
          <div className="flex flex-wrap gap-2">
            {settings.stages.map((st) => (
              <button
                key={st.name}
                type="button"
                onClick={() => handleStageSelect(st.name)}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                  lead.stage === st.name
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                }`}
              >
                {st.name}
              </button>
            ))}
          </div>

          {lead.stage === 'Lost' && lead.lostReason && (
            <p className="text-xs text-red-600 dark:text-red-400">
              Lost reason: <strong>{lead.lostReason}</strong>
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Next Follow-up</label>
              <input
                type="date"
                value={lead.nextFollowUp || ''}
                onChange={(e) =>
                  void updateDoc(doc(db, 'leads', lead.id), {
                    nextFollowUp: e.target.value,
                    updatedAt: serverTimestamp(),
                  })
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Follow-Up Status</label>
              <select
                value={lead.followUpStatus || 'Pending'}
                onChange={(e) => void handleToggleFollowUpStatus(e.target.value as FollowUpStatus)}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="Pending">Pending</option>
                <option value="Done">Done</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Attended By</label>
              <select
                value={customAdvisorOpen ? '__custom__' : lead.attendedBy || advisorOptions[0] || DEFAULT_ADVISORS[0]}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setCustomAdvisorOpen(true);
                    setCustomAdvisorDraft('');
                  } else {
                    setCustomAdvisorOpen(false);
                    void handleChangeAttendedBy(e.target.value);
                  }
                }}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                {advisorOptions.map((adv) => (
                  <option key={adv} value={adv}>
                    {adv}
                  </option>
                ))}
                <option value="__custom__">+ Add / Enter Another Name...</option>
              </select>
              {customAdvisorOpen && (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    type="text"
                    value={customAdvisorDraft}
                    onChange={(e) => setCustomAdvisorDraft(e.target.value)}
                    placeholder="Enter person's name..."
                    maxLength={80}
                    className="flex-1 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = customAdvisorDraft.trim().slice(0, 80);
                      if (!trimmed) return;
                      setCustomAdvisorOpen(false);
                      void handleChangeAttendedBy(trimmed);
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomAdvisorOpen(false)}
                    className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Discount Given</label>
              <input
                type="text"
                value={discountDraft}
                onChange={(e) => setDiscountDraft(e.target.value)}
                onBlur={() => void handleSaveDiscount()}
                placeholder="e.g. 10% or ₹2,500"
                maxLength={60}
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              />
            </div>

            {canAssignLeads(profile?.role) && (
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Assigned To</label>
                <select
                  value={lead.assignedTo}
                  onChange={(e) => void handleReassign(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
                >
                  {team
                    .filter((m) => m.active)
                    .map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.name} ({formatRoleLabel(m.role)})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Priority, Score & Tags */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Priority &amp; Score</h2>
            <span className="font-mono text-sm font-bold tabular-nums">
              Score {computedScore}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(['Hot', 'Warm', 'Cold'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => void handleSetPriority(p, 'manual')}
                className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                  lead.priority === p
                    ? 'bg-red-600 text-white border-red-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {suggestedPriority !== lead.priority && (
            <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
              <span>Suggested: <strong>{suggestedPriority}</strong></span>
              <button
                type="button"
                onClick={() => void handleSetPriority(suggestedPriority, 'auto')}
                className="font-semibold text-red-600 hover:underline inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> Accept
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="text-xs font-medium text-slate-500">Tags</div>
            <div className="flex flex-wrap gap-1.5">
              {(lead.tags || []).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => void handleRemoveTag(tag)}
                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:border-red-400"
                  title="Click to remove tag"
                >
                  {tag} ×
                </button>
              ))}
            </div>
            <form onSubmit={handleAddTag} className="flex gap-1.5">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="Add tag..."
                maxLength={40}
                className="flex-1 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
              />
              <button
                type="submit"
                className="min-h-[38px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                Add
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Notes Timeline & Audit History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Notes Timeline</h2>
          <form onSubmit={handleAddNote} className="flex gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Write a note (append-only)..."
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
            />
            <button
              type="submit"
              disabled={savingNote || !noteInput.trim()}
              className="min-h-[44px] px-4 rounded-lg bg-red-600 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="space-y-3 max-h-80 overflow-y-auto">
            {[...(lead.notes || [])].reverse().map((n, i) => (
              <div key={i} className="pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-sm">
                <p className="text-slate-800 dark:text-slate-100">{n.text}</p>
                <div className="mt-1 text-xs text-slate-400">
                  {n.byName} · {formatFullDateTime(n.at)}
                </div>
              </div>
            ))}
            {(!lead.notes || lead.notes.length === 0) && (
              <p className="text-xs text-slate-500">No notes added yet.</p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Calls &amp; Stage History</h2>
          <div className="space-y-2.5 max-h-80 overflow-y-auto text-xs">
            {calls.map((c) => (
              <div key={c.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-900 dark:text-white">Call: {c.outcome}</span>
                {c.note && <span className="text-slate-600 dark:text-slate-300"> — {c.note}</span>}
                <div className="text-slate-400 mt-0.5">{c.byName} · {formatFullDateTime(c.at)}</div>
              </div>
            ))}
            {history.map((h) => (
              <div key={h.id} className="pb-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                <span className="capitalize font-semibold">{h.type}:</span>{' '}
                <span>{h.from ? `${h.from} → ` : ''}{h.to}</span>
                <div className="text-slate-400 mt-0.5">{h.byName} · {formatFullDateTime(h.at)}</div>
              </div>
            ))}
            {calls.length === 0 && history.length === 0 && (
              <p className="text-slate-500">No call or stage history recorded yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Stage Transition Confirmation Modal */}
      {pendingStage && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-base font-semibold">Move to &ldquo;{pendingStage}&rdquo;</h3>

            {pendingStage === 'Lost' && (
              <div>
                <label className="block text-xs font-medium mb-1">Lost Reason *</label>
                <select
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                >
                  {LOST_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">
                Proposed Next Follow-up Date (from stage rule)
              </label>
              <input
                type="date"
                value={proposedFollowUp}
                onChange={(e) => setProposedFollowUp(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingStage(null)}
                className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmStageChange()}
                className="flex-1 min-h-[44px] rounded-lg bg-red-600 text-white text-sm font-semibold"
              >
                Confirm Stage
              </button>
            </div>
          </div>
        </div>
      )}

      {followUpModalOpen && (
        <FollowUpModal
          lead={lead}
          editingFollowUp={editingFollowUp}
          defaultStatus={defaultFollowUpStatus}
          onClose={() => {
            setFollowUpModalOpen(false);
            setEditingFollowUp(null);
          }}
        />
      )}

      {/* Uploaded PDF Viewer & File Share Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6">
          <div className="w-full max-w-4xl h-[88vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {previewPdf.title}
                </div>
                <div className="text-[11px] text-slate-500 font-mono truncate">
                  {previewPdf.fileName} · {formatFileSize(previewPdf.sizeBytes)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {typeof navigator !== 'undefined' &&
                  typeof navigator.canShare === 'function' &&
                  navigator.canShare({ files: [previewPdf.file] }) && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.share({
                            title: previewPdf.title,
                            text: `${previewPdf.title} — ${settings.studio.name}`,
                            files: [previewPdf.file],
                          });
                        } catch {
                          // cancelled
                        }
                      }}
                      className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share PDF File</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => void handleSendMediaWhatsApp(previewPdf.item)}
                  className="min-h-[38px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Send Link on WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(previewPdf.blob, previewPdf.fileName)}
                  className="min-h-[38px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewPdf.blobUrl);
                    setPreviewPdf(null);
                  }}
                  aria-label="Close PDF preview"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              src={previewPdf.blobUrl}
              title={previewPdf.title}
              className="w-full flex-1 bg-white border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
};

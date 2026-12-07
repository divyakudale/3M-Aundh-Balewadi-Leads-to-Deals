import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  Calendar as CalendarIcon,
  Camera,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FastForward,
  History,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { AppointmentReminderState } from '../hooks/useAppointmentReminder';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { detectCarModelMatch, searchCarModelSuggestions } from '../lib/carModels';
import { DEFAULT_ADVISORS } from '../lib/defaults';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { canManageCustomers } from '../lib/permissions';
import {
  addDaysIso,
  buildAdvisorOptions,
  calculateLeadScore,
  cleanPhone10,
  compressImageFile,
  formatINR,
  formatShortDate,
  isValidPhone10,
  sanitizeHttpUrl,
  todayIso,
  toIsoDate,
  tomorrowIso,
} from '../lib/utils';
import { fillTemplate, openWhatsAppChat } from '../lib/whatsapp';
import type { Appointment, AppointmentStatus, Lead } from '../types/crm';

interface AppointmentsPageProps {
  preselectedLeadId?: string | null;
  onClearPreselect: () => void;
  reminderState?: AppointmentReminderState;
}

type RangeTab = 'selected_day' | 'today' | 'tomorrow' | 'this_week' | 'custom_range' | 'all';
type CustomerSource = 'lead' | 'customer' | 'walkin';

const ALL_APPT_STATUSES: AppointmentStatus[] = [
  'Scheduled',
  'Postponed',
  'Preponed',
  'Done',
  'Completed',
  'Cancelled',
  'No-show',
];

const STATUS_BADGE_CLASS: Record<AppointmentStatus, string> = {
  Scheduled: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
  Postponed: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Preponed: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
  Done: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  Cancelled: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
  'No-show': 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
};

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatMonthTitle(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function formatDayWithWeekday(dateIso: string): string {
  if (!dateIso) return '—';
  const d = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateIso;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const AppointmentsPage: React.FC<AppointmentsPageProps> = ({
  preselectedLeadId,
  onClearPreselect,
  reminderState,
}) => {
  const { profile } = useAuth();
  const { leads, customers, appointments, team, settings, refreshCustomersAndReferrals } =
    useCRMData();

  const today = todayIso();
  const tomorrow = tomorrowIso();
  const weekEnd = addDaysIso(7, today);

  // Calendar Month & Day State
  const [selectedDate, setSelectedDate] = useState(today);
  const [calendarYear, setCalendarYear] = useState(() => Number(today.slice(0, 4)));
  const [calendarMonth, setCalendarMonth] = useState(() => Number(today.slice(5, 7)) - 1);

  // Schedule List Range & Filters
  const [rangeTab, setRangeTab] = useState<RangeTab>('selected_day');
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(weekEnd);
  const [statusFilter, setStatusFilter] = useState<'All' | AppointmentStatus>('All');
  const [searchTerm, setSearchTerm] = useState('');

  // Add / Edit Appointment Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [sourceMode, setSourceMode] = useState<CustomerSource>('lead');
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');

  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formCar, setFormCar] = useState('');
  const [showCarSuggestions, setShowCarSuggestions] = useState(false);
  const [formService, setFormService] = useState('');
  const [formCustomService, setFormCustomService] = useState('');
  const [formDate, setFormDate] = useState(today);
  const [formTime, setFormTime] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formStatus, setFormStatus] = useState<AppointmentStatus>('Scheduled');
  const [formBookedBy, setFormBookedBy] = useState(() => profile?.name?.trim() || DEFAULT_ADVISORS[0]);
  const [formCustomBookedBy, setFormCustomBookedBy] = useState('');
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Postpone / Prepone Modal State
  const [rescheduleModal, setRescheduleModal] = useState<{
    appt: Appointment;
    mode: 'Postponed' | 'Preponed';
  } | null>(null);
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('');
  const [reschedReason, setReschedReason] = useState('');
  const [savingResched, setSavingResched] = useState(false);

  // Delete inline confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Intake Checklist & Details Modal
  const [activeAppt, setActiveAppt] = useState<Appointment | null>(null);
  const [damageInput, setDamageInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const advisorOptions = useMemo(
    () =>
      buildAdvisorOptions({
        currentUserName: profile?.name,
        team,
        settingsAdvisors: settings.advisors,
        fallbackAdvisors: DEFAULT_ADVISORS,
        extraNames: [editingAppt?.bookedBy],
      }),
    [editingAppt?.bookedBy, profile?.name, settings.advisors, team]
  );

  const lookupBookerPhone = (personName: string): { uid: string; phone: string } => {
    const trimmed = personName.trim().toLowerCase();
    const t = team.find((m) => m.name.trim().toLowerCase() === trimmed);
    if (t) return { uid: t.uid, phone: t.phone || '' };
    if (profile && profile.name.trim().toLowerCase() === trimmed) {
      return { uid: profile.uid, phone: profile.phone || '' };
    }
    return { uid: '', phone: '' };
  };

  // Sync preselected lead when coming from LeadDetailPage
  useEffect(() => {
    if (!preselectedLeadId) return;
    const lead = leads.find((l) => l.id === preselectedLeadId);
    if (!lead) return;
    openAddModalForDate(selectedDate, 'lead', lead.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedLeadId]);

  const populateFromLead = (leadId: string) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;
    setSelectedLeadId(lead.id);
    setFormName(lead.name);
    setFormPhone(lead.phone);
    setFormCar([lead.car?.make, lead.car?.model].filter(Boolean).join(' '));
    const matchedSvc = settings.services.find((s) => s.name === lead.service);
    if (matchedSvc) {
      setFormService(matchedSvc.name);
      setFormCustomService('');
    } else if (lead.service) {
      setFormService('__custom__');
      setFormCustomService(lead.service);
    } else {
      setFormService('');
      setFormCustomService('');
    }
    setFormAmount(lead.budget ? String(lead.budget) : '');
  };

  const populateFromCustomer = (custId: string) => {
    const cust = customers.find((c) => c.id === custId);
    if (!cust) return;
    setSelectedCustomerId(cust.id);
    setFormName(cust.name);
    setFormPhone(cust.phone);
    const firstCar = cust.cars?.[0];
    setFormCar(firstCar ? [firstCar.make, firstCar.model, firstCar.number].filter(Boolean).join(' ') : '');
    setFormService('');
    setFormCustomService('');
    setFormAmount('');
  };

  const openAddModalForDate = (
    dateStr: string,
    defaultSource: CustomerSource = leads.length > 0 ? 'lead' : 'walkin',
    forcedLeadId?: string
  ) => {
    setEditingAppt(null);
    setFormError('');
    setPickerSearch('');
    setSourceMode(defaultSource);
    setFormDate(dateStr || selectedDate || today);
    setFormTime('');
    setFormNotes('');
    setFormAmount('');
    setFormStatus('Scheduled');

    const defaultAdvisor = profile?.name?.trim() || advisorOptions[0] || DEFAULT_ADVISORS[0];
    setFormBookedBy(defaultAdvisor);
    setFormCustomBookedBy('');

    if (defaultSource === 'lead') {
      const targetId = forcedLeadId || leads[0]?.id || '';
      if (targetId) {
        populateFromLead(targetId);
      } else {
        setSourceMode('walkin');
        setSelectedLeadId('');
        setFormName('');
        setFormPhone('');
        setFormCar('');
        setFormService('');
        setFormCustomService('');
      }
    } else if (defaultSource === 'customer' && customers.length > 0) {
      populateFromCustomer(customers[0].id);
    } else {
      setSelectedLeadId('');
      setSelectedCustomerId('');
      setFormName('');
      setFormPhone('');
      setFormCar('');
      setFormService('');
      setFormCustomService('');
    }

    setFormOpen(true);
  };

  const openEditModal = (appt: Appointment) => {
    setEditingAppt(appt);
    setFormError('');
    setPickerSearch('');
    setSourceMode(appt.customerSource || (appt.leadId ? 'lead' : appt.customerId ? 'customer' : 'walkin'));
    setSelectedLeadId(appt.leadId || '');
    setSelectedCustomerId(appt.customerId || '');
    setFormName(appt.leadName || '');
    setFormPhone(appt.leadPhone || '');
    setFormCar(appt.carLabel || '');

    if (!appt.service) {
      setFormService('');
      setFormCustomService('');
    } else {
      const matchedSvc = settings.services.find((s) => s.name === appt.service);
      if (matchedSvc) {
        setFormService(matchedSvc.name);
        setFormCustomService('');
      } else {
        setFormService('__custom__');
        setFormCustomService(appt.service);
      }
    }

    setFormDate(appt.date || '');
    setFormTime(appt.slotStart || '');
    setFormAmount(appt.amountFinalized ? String(appt.amountFinalized) : '');
    setFormNotes(appt.carNotes || '');
    setFormStatus(appt.status);

    const booker = appt.bookedBy || profile?.name?.trim() || advisorOptions[0] || DEFAULT_ADVISORS[0];
    if (advisorOptions.some((o) => o.toLowerCase() === booker.toLowerCase())) {
      setFormBookedBy(booker);
      setFormCustomBookedBy('');
    } else {
      setFormBookedBy('__custom__');
      setFormCustomBookedBy(booker);
    }
    setFormOpen(true);
  };

  const promoteLeadToWon = async (lead: Lead, amountHint: number): Promise<string> => {
    if (!profile) return lead.customerId || '';
    let resolvedCustomerId = lead.customerId || '';

    if (lead.stage === 'Won' || lead.stage === 'Lost') {
      return resolvedCustomerId;
    }

    const prevStage = lead.stage;
    const nowIso = new Date().toISOString();
    let createdCustomer = false;

    if (!resolvedCustomerId && canManageCustomers(profile.role)) {
      const cleanLeadPhone = cleanPhone10(lead.phone || '');
      const existingCust = isValidPhone10(cleanLeadPhone)
        ? customers.find((c) => !c.deleted && cleanPhone10(c.phone) === cleanLeadPhone)
        : undefined;

      if (existingCust) {
        resolvedCustomerId = existingCust.id;
      } else {
        const custRef = await addDoc(collection(db, 'customers'), {
          name: lead.name.slice(0, 120),
          phone: isValidPhone10(cleanLeadPhone) ? cleanLeadPhone : '',
          cars: [
            {
              make: lead.car?.make || '',
              model: lead.car?.model || '',
              number: '',
            },
          ],
          createdFromLeadId: lead.id,
          referredBy: lead.referredBy || '',
          totalSpent: amountHint > 0 ? amountHint : lead.budget || 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deleted: false,
        });
        resolvedCustomerId = custRef.id;
        createdCustomer = true;

        await setDoc(doc(db, 'referralNames', custRef.id), { name: lead.name.slice(0, 120) });

        if (lead.referredBy) {
          const refSnap = await getDocs(
            query(collection(db, 'referrals'), where('referredLeadId', '==', lead.id), limit(5))
          );
          for (const rd of refSnap.docs) {
            await updateDoc(doc(db, 'referrals', rd.id), { status: 'Won' });
          }
        }
      }
    }

    const { score: updatedScore } = calculateLeadScore(
      { ...lead, stage: 'Won' },
      settings.scoreRules
    );

    const leadUpdates: Record<string, unknown> = {
      stage: 'Won',
      score: updatedScore,
      followUpStatus: 'Done',
      updatedAt: serverTimestamp(),
    };
    if (resolvedCustomerId && resolvedCustomerId !== lead.customerId) {
      leadUpdates.customerId = resolvedCustomerId;
    }

    await updateDoc(doc(db, 'leads', lead.id), leadUpdates);

    await addDoc(collection(db, 'leads', lead.id, 'history'), {
      at: nowIso,
      by: profile.uid,
      byName: profile.name,
      type: 'stage',
      from: prevStage,
      to: 'Won',
      createdAt: serverTimestamp(),
    });

    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'stage_change',
      entity: 'lead',
      entityId: lead.id,
      summary: `${lead.name}: ${prevStage} -> Won (Appointment booked)${createdCustomer ? ' · Customer created' : ''}`,
    });

    if (createdCustomer) {
      void refreshCustomersAndReferrals();
    }

    return resolvedCustomerId;
  };

  const handleSaveAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setFormError('');

    const cleanName = formName.trim();
    const rawPhoneTrimmed = formPhone.trim();
    const phone10 = cleanPhone10(rawPhoneTrimmed);
    const storedPhone = isValidPhone10(phone10)
      ? phone10
      : rawPhoneTrimmed.replace(/[^\d+]/g, '').slice(0, 15);
    const cleanCar = formCar.trim();
    const cleanService = (formService === '__custom__' ? formCustomService : formService).trim();
    const cleanBooker = (formBookedBy === '__custom__' ? formCustomBookedBy : formBookedBy).trim();

    const finalBookerName = (cleanBooker || profile.name || DEFAULT_ADVISORS[0]).slice(0, 80);
    const matchedTeam = lookupBookerPhone(finalBookerName);
    const autoBookerPhone = matchedTeam.phone || editingAppt?.bookedByPhone || '';
    const amountNum = formAmount.trim() ? Math.max(0, Number(formAmount) || 0) : 0;

    setSavingForm(true);
    try {
      if (editingAppt) {
        const slotChanged =
          editingAppt.date !== formDate || editingAppt.slotStart !== formTime;
        const updates: Record<string, unknown> = {
          leadName: cleanName.slice(0, 120),
          leadPhone: storedPhone,
          carLabel: cleanCar.slice(0, 120),
          service: cleanService.slice(0, 200),
          date: formDate,
          slotStart: formTime,
          carNotes: formNotes.trim().slice(0, 400),
          bookedBy: finalBookerName,
          bookedByUid: matchedTeam.uid || editingAppt.bookedByUid || profile.uid,
          bookedByPhone: autoBookerPhone,
          status: formStatus,
          updatedAt: serverTimestamp(),
        };
        if (amountNum >= 0 && formAmount.trim()) {
          updates.amountFinalized = amountNum;
        }
        if (slotChanged) {
          updates.previousDate = editingAppt.date;
          updates.previousSlotStart = editingAppt.slotStart;
          updates.reminderCustomerSentAt = '';
          updates.reminderBookerSentAt = '';
        }

        await updateDoc(doc(db, 'appointments', editingAppt.id), updates);

        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'appointment_edit',
          entity: 'appointment',
          entityId: editingAppt.id,
          summary: `Edited appointment for ${cleanName || 'Customer'} (${formDate || 'Date TBD'} ${formTime || 'Time TBD'}) · ${formStatus}`,
        });

        if (formDate) {
          setSelectedDate(formDate);
          setCalendarYear(Number(formDate.slice(0, 4)));
          setCalendarMonth(Number(formDate.slice(5, 7)) - 1);
          setRangeTab('selected_day');
        } else {
          setRangeTab('all');
        }
        setFormOpen(false);
        setEditingAppt(null);
      } else {
        let linkedLeadId = sourceMode === 'lead' ? selectedLeadId : '';
        let linkedCustomerId = sourceMode === 'customer' ? selectedCustomerId : '';

        if (sourceMode === 'lead') {
          const primaryLead = leads.find((l) => l.id === linkedLeadId);
          if (primaryLead) {
            const custId = await promoteLeadToWon(primaryLead, amountNum);
            linkedCustomerId = custId || primaryLead.customerId || '';
          }
          // Also auto-update any other open leads matching this customer's phone to Won
          if (isValidPhone10(phone10)) {
            const matchingOpenLeads = leads.filter(
              (l) =>
                !l.deleted &&
                l.id !== linkedLeadId &&
                cleanPhone10(l.phone) === phone10 &&
                l.stage !== 'Won' &&
                l.stage !== 'Lost'
            );
            for (const ol of matchingOpenLeads) {
              const cid = await promoteLeadToWon(ol, amountNum);
              if (!linkedCustomerId && cid) linkedCustomerId = cid;
            }
          }
        } else if (sourceMode === 'customer') {
          // If this existing customer also happens to have an open lead, promote it to Won
          if (isValidPhone10(phone10)) {
            const matchingOpenLeads = leads.filter(
              (l) =>
                !l.deleted &&
                cleanPhone10(l.phone) === phone10 &&
                l.stage !== 'Won' &&
                l.stage !== 'Lost'
            );
            for (const ol of matchingOpenLeads) {
              if (!linkedLeadId) linkedLeadId = ol.id;
              await promoteLeadToWon(ol, amountNum);
            }
          }
        } else if (sourceMode === 'walkin') {
          // Walk-in booking: link & mark existing lead Won if phone already exists, otherwise create a new Lead in Won stage (+ Customer if permitted)
          let existingActiveLead: Lead | undefined = isValidPhone10(phone10)
            ? leads.find((l) => !l.deleted && cleanPhone10(l.phone) === phone10)
            : undefined;

          if (!existingActiveLead && isValidPhone10(phone10)) {
            try {
              const phoneIdxSnap = await getDoc(doc(db, 'phones', phone10));
              if (phoneIdxSnap.exists()) {
                const idxData = phoneIdxSnap.data() as { leadId: string };
                const leadSnap = await getDoc(doc(db, 'leads', idxData.leadId));
                if (!leadSnap.exists() || leadSnap.data()?.deleted === true) {
                  await deleteDoc(doc(db, 'phones', phone10)).catch(() => {});
                } else {
                  existingActiveLead = {
                    id: leadSnap.id,
                    ...(leadSnap.data() as Omit<Lead, 'id'>),
                  };
                }
              }
            } catch {
              // Ignore lookup failure if another user owns a private lead
            }
          }

          if (existingActiveLead) {
            linkedLeadId = existingActiveLead.id;
            const cid = await promoteLeadToWon(existingActiveLead, amountNum);
            linkedCustomerId = cid || existingActiveLead.customerId || '';
          } else {
            const matchedCar = detectCarModelMatch(cleanCar);
            const resolvedLeadName = (
              cleanName ||
              (isValidPhone10(phone10) ? `Walk-in ${phone10}` : 'Walk-in Customer')
            ).slice(0, 120);
            const resolvedLeadService = (cleanService || 'Walk-in Enquiry').slice(0, 250);
            const carSegment = matchedCar?.segment || 'medium';
            const carMakeVal = (matchedCar?.company || '').slice(0, 60);
            const carModelVal = cleanCar.slice(0, 60);
            const nowIso = new Date().toISOString();

            const { score } = calculateLeadScore(
              {
                budget: amountNum,
                car: { make: carMakeVal, model: carModelVal, segment: carSegment },
                stage: 'Won',
                notes: [],
                rescheduleCount: 0,
              },
              settings.scoreRules
            );

            let newCustomerId = '';
            if (canManageCustomers(profile.role)) {
              const existingCust = isValidPhone10(phone10)
                ? customers.find((c) => !c.deleted && cleanPhone10(c.phone) === phone10)
                : undefined;

              if (existingCust) {
                newCustomerId = existingCust.id;
              } else {
                const custRef = await addDoc(collection(db, 'customers'), {
                  name: resolvedLeadName,
                  phone: isValidPhone10(phone10) ? phone10 : '',
                  cars:
                    carMakeVal || carModelVal
                      ? [{ make: carMakeVal, model: carModelVal, number: '' }]
                      : [],
                  totalSpent: amountNum,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                  deleted: false,
                });
                newCustomerId = custRef.id;
                await setDoc(doc(db, 'referralNames', custRef.id), { name: resolvedLeadName });
              }
            }

            const newLeadPayload: Record<string, unknown> = {
              name: resolvedLeadName,
              phone: isValidPhone10(phone10) ? phone10 : '',
              car: {
                make: carMakeVal,
                model: carModelVal,
                segment: carSegment,
              },
              service: resolvedLeadService,
              source: 'Walk-in',
              stage: 'Won',
              priority: 'Hot',
              priorityMode: 'manual',
              score,
              tags: ['Walk-in Appointment'],
              assignedTo: profile.uid,
              attendedBy: finalBookerName,
              createdBy: profile.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              nextFollowUp: formDate || today,
              followUpTime: formTime || '',
              followUpStatus: 'Done',
              followUps: [],
              rescheduleCount: 0,
              deleted: false,
              notes: formNotes.trim()
                ? [{ text: formNotes.trim().slice(0, 400), at: nowIso, by: profile.uid, byName: profile.name }]
                : [],
            };
            if (isValidPhone10(phone10)) newLeadPayload.whatsapp = phone10;
            if (amountNum > 0) newLeadPayload.budget = amountNum;
            if (newCustomerId) newLeadPayload.customerId = newCustomerId;

            const newLeadRef = await addDoc(collection(db, 'leads'), newLeadPayload);
            linkedLeadId = newLeadRef.id;
            linkedCustomerId = newCustomerId;

            if (isValidPhone10(phone10)) {
              await setDoc(doc(db, 'phones', phone10), {
                leadId: newLeadRef.id,
                name: resolvedLeadName,
                createdAt: serverTimestamp(),
              }).catch(() => {});
            }

            if (newCustomerId) {
              await updateDoc(doc(db, 'customers', newCustomerId), {
                createdFromLeadId: newLeadRef.id,
                updatedAt: serverTimestamp(),
              }).catch(() => {});
              void refreshCustomersAndReferrals();
            }

            await addDoc(collection(db, 'leads', newLeadRef.id, 'history'), {
              at: nowIso,
              by: profile.uid,
              byName: profile.name,
              type: 'created',
              from: '',
              to: `Won (Walk-in Appointment) · Booked by ${finalBookerName}`,
              createdAt: serverTimestamp(),
            });

            await logActivity({
              uid: profile.uid,
              userName: profile.name,
              action: 'create',
              entity: 'lead',
              entityId: newLeadRef.id,
              summary: `Added walk-in Won lead ${resolvedLeadName}${isValidPhone10(phone10) ? ` (${phone10})` : ''} from Appointment`,
            });
          }
        }

        const payload: Record<string, unknown> = {
          leadId: linkedLeadId,
          customerId: linkedCustomerId,
          customerSource: sourceMode,
          leadName: cleanName.slice(0, 120),
          leadPhone: storedPhone,
          carLabel: cleanCar.slice(0, 120),
          date: formDate,
          slotStart: formTime,
          slotEnd: '',
          bay: 1,
          service: cleanService.slice(0, 200),
          carNotes: formNotes.trim().slice(0, 400),
          bookedBy: finalBookerName,
          bookedByUid: matchedTeam.uid || profile.uid,
          bookedByPhone: autoBookerPhone,
          status: 'Scheduled',
          jobStatus: 'Not started',
          checklist: { existingDamage: [], accessories: '', fuelLevel: 'Half', notes: '' },
          photos: [],
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (amountNum > 0) {
          payload.amountFinalized = amountNum;
        }

        const apptRef = await addDoc(collection(db, 'appointments'), payload);

        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'book_appointment',
          entity: 'appointment',
          entityId: apptRef.id,
          summary: `Booked ${cleanName || 'Customer'}${cleanCar ? ` (${cleanCar})` : ''} on ${formDate || 'Date TBD'} ${formTime || ''} · Booked by ${finalBookerName}`,
        });

        if (formDate) {
          setSelectedDate(formDate);
          setCalendarYear(Number(formDate.slice(0, 4)));
          setCalendarMonth(Number(formDate.slice(5, 7)) - 1);
          setRangeTab('selected_day');
        } else {
          setRangeTab('all');
        }
        setFormOpen(false);
        onClearPreselect();
      }
    } catch (err) {
      try {
        handleFirestoreError(err, editingAppt ? OperationType.UPDATE : OperationType.CREATE, 'appointments');
      } catch (wrapped) {
        setFormError(wrapped instanceof Error ? wrapped.message : 'Failed to save appointment');
      }
    } finally {
      setSavingForm(false);
    }
  };

  const updateApptField = async (appt: Appointment, updates: Partial<Appointment>) => {
    try {
      await updateDoc(doc(db, 'appointments', appt.id), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      if (profile && (updates.status || updates.jobStatus)) {
        const detail = [
          updates.status ? `Status: ${updates.status}` : '',
          updates.jobStatus ? `Job: ${updates.jobStatus}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        void logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'appointment_update',
          entity: 'appointment',
          entityId: appt.id,
          summary: `Updated ${appt.leadName || 'Appointment'} (${appt.date}): ${detail}`,
        });
      }
      if (activeAppt && activeAppt.id === appt.id) {
        setActiveAppt({ ...activeAppt, ...updates });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `appointments/${appt.id}`);
    }
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !rescheduleModal) return;
    if (!reschedDate || !reschedTime) return;
    setSavingResched(true);
    try {
      const { appt, mode } = rescheduleModal;
      await updateDoc(doc(db, 'appointments', appt.id), {
        date: reschedDate,
        slotStart: reschedTime,
        status: mode,
        previousDate: appt.date,
        previousSlotStart: appt.slotStart,
        rescheduleReason: reschedReason.trim().slice(0, 250),
        reminderCustomerSentAt: '',
        reminderBookerSentAt: '',
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'appointment_reschedule',
        entity: 'appointment',
        entityId: appt.id,
        summary: `${mode} ${appt.leadName || 'Appointment'} from ${appt.date} ${appt.slotStart} to ${reschedDate} ${reschedTime}`,
      });
      setSelectedDate(reschedDate);
      setCalendarYear(Number(reschedDate.slice(0, 4)));
      setCalendarMonth(Number(reschedDate.slice(5, 7)) - 1);
      setRescheduleModal(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `appointments/${rescheduleModal.appt.id}`);
    } finally {
      setSavingResched(false);
    }
  };

  const handleDeleteAppointment = async (appt: Appointment) => {
    try {
      await deleteDoc(doc(db, 'appointments', appt.id));
      if (appt.bay && appt.slotStart && appt.date) {
        const legacySlotKey = `${appt.date}_${appt.slotStart.replace(':', '')}_bay${appt.bay}`;
        await deleteDoc(doc(db, 'slotBookings', legacySlotKey)).catch(() => {});
      }
      if (profile) {
        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'appointment_delete',
          entity: 'appointment',
          entityId: appt.id,
          summary: `Deleted appointment for ${appt.leadName || 'Customer'} (${appt.date} ${appt.slotStart})`,
        });
      }
      setConfirmDeleteId(null);
      if (activeAppt?.id === appt.id) setActiveAppt(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `appointments/${appt.id}`);
    }
  };

  const handlePhotoUpload = async (appt: Appointment, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if ((appt.photos?.length || 0) >= 8) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFile(file);
      const storageRef = ref(storage, `checklists/${appt.id}/${Date.now()}.jpg`);
      await uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' });
      const url = await getDownloadURL(storageRef);
      const nextPhotos = [...(appt.photos || []), url].slice(0, 8);
      await updateApptField(appt, { photos: nextPhotos });
    } catch (err) {
      console.error('Photo upload error:', err);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const sendWhatsAppAppt = (appt: Appointment, templateKey: string) => {
    const lead = leads.find((l) => l.id === appt.leadId);
    const car =
      appt.carLabel ||
      (lead ? [lead.car?.make, lead.car?.model].filter(Boolean).join(' ') : 'your vehicle');
    const link =
      templateKey === 'review_request' ? settings.studio.reviewLink : settings.studio.mapsLink;
    const msg = fillTemplate(settings.templates[templateKey] || '', {
      name: appt.leadName || lead?.name || 'Customer',
      car,
      date: formatShortDate(appt.date),
      time: appt.slotStart,
      service: appt.service,
      amount: appt.amountFinalized ? formatINR(appt.amountFinalized) : '',
      link,
      studio: settings.studio.name,
    });
    if (appt.leadPhone || lead?.phone) {
      openWhatsAppChat(appt.leadPhone || lead?.phone || '', msg);
    }
  };

  // Group appointments by date for fast calendar rendering
  const apptsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of appointments) {
      if (!a.date) continue;
      const arr = map.get(a.date) || [];
      arr.push(a);
      map.set(a.date, arr);
    }
    map.forEach((arr, k) => {
      arr.sort((x, y) => (x.slotStart || '').localeCompare(y.slotStart || ''));
      map.set(k, arr);
    });
    return map;
  }, [appointments]);

  // Calendar grid days for (calendarYear, calendarMonth)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calendarYear, calendarMonth, 1);
    const startWeekday = firstOfMonth.getDay(); // 0=Sun
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const cells: {
      dateIso: string;
      dayNum: number;
      weekdayLabel: string;
      inCurrentMonth: boolean;
    }[] = [];

    // Leading days from prev month
    for (let i = startWeekday - 1; i >= 0; i -= 1) {
      const d = new Date(calendarYear, calendarMonth, -i);
      cells.push({
        dateIso: toIsoDate(d),
        dayNum: d.getDate(),
        weekdayLabel: WEEKDAY_LABELS[d.getDay()],
        inCurrentMonth: false,
      });
    }
    // Current month days
    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(calendarYear, calendarMonth, day);
      cells.push({
        dateIso: toIsoDate(d),
        dayNum: day,
        weekdayLabel: WEEKDAY_LABELS[d.getDay()],
        inCurrentMonth: true,
      });
    }
    // Trailing days to complete weeks (35 or 42 cells)
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      for (let i = 1; i <= needed; i += 1) {
        const d = new Date(calendarYear, calendarMonth + 1, i);
        cells.push({
          dateIso: toIsoDate(d),
          dayNum: d.getDate(),
          weekdayLabel: WEEKDAY_LABELS[d.getDay()],
          inCurrentMonth: false,
        });
      }
    }
    return cells;
  }, [calendarYear, calendarMonth]);

  const goMonth = (delta: number) => {
    const next = new Date(calendarYear, calendarMonth + delta, 1);
    setCalendarYear(next.getFullYear());
    setCalendarMonth(next.getMonth());
  };

  const jumpToday = () => {
    const t = todayIso();
    setSelectedDate(t);
    setCalendarYear(Number(t.slice(0, 4)));
    setCalendarMonth(Number(t.slice(5, 7)) - 1);
    setRangeTab('today');
  };

  // Summary counts
  const counts = useMemo(() => {
    const isNotCancelled = (a: Appointment) => a.status !== 'Cancelled' && a.status !== 'No-show';
    return {
      selectedDay: appointments.filter((a) => a.date === selectedDate).length,
      today: appointments.filter((a) => a.date === today && isNotCancelled(a)).length,
      tomorrow: appointments.filter((a) => a.date === tomorrow && isNotCancelled(a)).length,
      thisWeek: appointments.filter(
        (a) => a.date >= today && a.date <= weekEnd && isNotCancelled(a)
      ).length,
      all: appointments.length,
    };
  }, [appointments, selectedDate, today, tomorrow, weekEnd]);

  // Filtered appointment list for Selected Day / Today / Tomorrow / This Week / Custom Range / All
  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (rangeTab === 'selected_day' && a.date !== selectedDate) return false;
        if (rangeTab === 'today' && a.date !== today) return false;
        if (rangeTab === 'tomorrow' && a.date !== tomorrow) return false;
        if (rangeTab === 'this_week' && (a.date < today || a.date > weekEnd)) return false;
        if (rangeTab === 'custom_range') {
          if (customFrom && a.date < customFrom) return false;
          if (customTo && a.date > customTo) return false;
        }
        if (statusFilter !== 'All' && a.status !== statusFilter) return false;
        if (q) {
          const hay = `${a.leadName || ''} ${a.leadPhone || ''} ${a.carLabel || ''} ${a.service || ''} ${a.bookedBy || ''} ${a.carNotes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dCmp = (a.date || '').localeCompare(b.date || '');
        if (dCmp !== 0) return dCmp;
        return (a.slotStart || '').localeCompare(b.slotStart || '');
      });
  }, [
    appointments,
    rangeTab,
    selectedDate,
    today,
    tomorrow,
    weekEnd,
    customFrom,
    customTo,
    statusFilter,
    searchTerm,
  ]);

  const carSuggestions = useMemo(() => searchCarModelSuggestions(formCar, 6), [formCar]);

  const filteredLeadChoices = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter((l) =>
      `${l.name} ${l.phone} ${l.car?.model || ''} ${l.service}`.toLowerCase().includes(q)
    );
  }, [leads, pickerSearch]);

  const filteredCustomerChoices = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      `${c.name} ${c.phone} ${(c.cars || []).map((x) => `${x.make} ${x.model}`).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [customers, pickerSearch]);

  const canUseCustomers = canManageCustomers(profile?.role);

  const rangeHeading =
    rangeTab === 'selected_day'
      ? `Appointments on ${formatDayWithWeekday(selectedDate)}`
      : rangeTab === 'today'
        ? `Today's Appointments (${formatDayWithWeekday(today)})`
        : rangeTab === 'tomorrow'
          ? `Tomorrow's Appointments (${formatDayWithWeekday(tomorrow)})`
          : rangeTab === 'this_week'
            ? `This Week's Appointments (${formatShortDate(today)} – ${formatShortDate(weekEnd)})`
            : rangeTab === 'custom_range'
              ? `Custom Range (${formatShortDate(customFrom)} – ${formatShortDate(customTo)})`
              : 'All Appointments';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Appointments Calendar &amp; Schedule
          </h1>
          <p className="text-xs text-slate-500">
            Click any date to view or book appointments for Leads, Existing Customers, or Walk-in Customers. Auto-WhatsApp reminders trigger 1 hour before each slot.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={jumpToday}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Today ({counts.today})
          </button>
          <button
            type="button"
            onClick={() => openAddModalForDate(selectedDate)}
            className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Appointment</span>
          </button>
        </div>
      </div>

      {/* Quick Range & Follow-up Style Summary Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'today', label: 'Today', count: counts.today },
            { id: 'tomorrow', label: 'Tomorrow', count: counts.tomorrow },
            { id: 'this_week', label: 'This Week', count: counts.thisWeek },
            { id: 'selected_day', label: `Day: ${formatShortDate(selectedDate)}`, count: counts.selectedDay },
            { id: 'custom_range', label: 'Custom Range', count: null },
            { id: 'all', label: 'All', count: counts.all },
          ] as { id: RangeTab; label: string; count: number | null }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setRangeTab(item.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
              rangeTab === item.id
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-red-400'
            }`}
          >
            <span>{item.label}</span>
            {item.count !== null && (
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[11px] ${
                  rangeTab === item.id
                    ? 'bg-white/20 dark:bg-slate-900/15'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Month Calendar Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        {/* Calendar Month Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-red-600" />
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              {formatMonthTitle(calendarYear, calendarMonth)}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => goMonth(-1)}
              aria-label="Previous month"
              className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const t = todayIso();
                setCalendarYear(Number(t.slice(0, 4)));
                setCalendarMonth(Number(t.slice(5, 7)) - 1);
                setSelectedDate(t);
              }}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => goMonth(1)}
              aria-label="Next month"
              className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          {WEEKDAY_LABELS.map((day) => (
            <div
              key={day}
              className="py-2 px-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Day Cells */}
        <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
          {calendarCells.map((cell) => {
            const dayAppts = apptsByDate.get(cell.dateIso) || [];
            const isToday = cell.dateIso === today;
            const isSelected = cell.dateIso === selectedDate;
            return (
              <div
                key={cell.dateIso}
                onClick={() => {
                  setSelectedDate(cell.dateIso);
                  setRangeTab('selected_day');
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedDate(cell.dateIso);
                    setRangeTab('selected_day');
                  }
                }}
                className={`min-h-[76px] md:min-h-[118px] p-1.5 md:p-2 text-left cursor-pointer transition-colors flex flex-col justify-between ${
                  !cell.inCurrentMonth
                    ? 'bg-slate-50/70 dark:bg-slate-950/50 text-slate-400'
                    : 'bg-white dark:bg-slate-900'
                } ${
                  isSelected
                    ? 'ring-2 ring-inset ring-red-600 bg-red-50/30 dark:bg-red-950/20'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span
                      className={`inline-flex items-center justify-center text-xs font-mono font-bold rounded-md px-1.5 py-0.5 ${
                        isToday
                          ? 'bg-red-600 text-white'
                          : isSelected
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                            : cell.inCurrentMonth
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-400'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    <div className="flex items-center gap-1">
                      {dayAppts.length > 0 && (
                        <span className="md:hidden px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 font-mono text-[10px] font-bold">
                          {dayAppts.length}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(cell.dateIso);
                          openAddModalForDate(cell.dateIso);
                        }}
                        title={`Add appointment on ${formatShortDate(cell.dateIso)}`}
                        aria-label={`Add appointment on ${cell.dateIso}`}
                        className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:border-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Desktop Appointment Chips inside day cell */}
                  <div className="hidden md:flex flex-col gap-1">
                    {dayAppts.slice(0, 3).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(cell.dateIso);
                          setActiveAppt(a);
                        }}
                        className={`w-full text-left px-1.5 py-0.5 rounded border text-[10px] leading-tight truncate font-medium ${STATUS_BADGE_CLASS[a.status]}`}
                      >
                        <span className="font-mono font-bold">{a.slotStart || 'TBD'}</span>{' '}
                        <span>{a.leadName || 'Customer'}</span>
                      </button>
                    ))}
                    {dayAppts.length > 3 && (
                      <span className="text-[10px] font-semibold text-red-600 dark:text-red-400 px-1">
                        +{dayAppts.length - 3} more
                      </span>
                    )}
                  </div>
                </div>

                {/* Mobile subtle indicator dots */}
                {dayAppts.length > 0 && (
                  <div className="md:hidden flex flex-wrap gap-0.5 mt-1">
                    {dayAppts.slice(0, 4).map((a) => (
                      <span
                        key={a.id}
                        className={`w-1.5 h-1.5 rounded-full ${
                          a.status === 'Done' || a.status === 'Completed'
                            ? 'bg-emerald-500'
                            : a.status === 'Cancelled' || a.status === 'No-show'
                              ? 'bg-red-500'
                              : a.status === 'Postponed'
                                ? 'bg-amber-500'
                                : 'bg-sky-500'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Appointments List & Range View Section */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {rangeHeading} (<span className="font-mono tabular-nums">{filteredList.length}</span>)
            </h2>
            {rangeTab === 'selected_day' && (
              <p className="text-xs text-slate-500">
                Click &ldquo;+ Book for this Day&rdquo; to schedule a lead, existing customer, or walk-in on {formatShortDate(selectedDate)}.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rangeTab === 'selected_day' && (
              <button
                type="button"
                onClick={() => openAddModalForDate(selectedDate)}
                className="min-h-[38px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Book for {formatShortDate(selectedDate)}</span>
              </button>
            )}

            {rangeTab === 'custom_range' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  type="date"
                  aria-label="From date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-xs"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="To date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-xs"
                />
              </div>
            )}

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | AppointmentStatus)}
              className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium"
            >
              <option value="All">All Statuses</option>
              {ALL_APPT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:flex-initial sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search customer, car, booked by..."
                className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-2.5 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Appointments List Cards */}
        {filteredList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-500">
              No appointments found for this view.
            </p>
            <button
              type="button"
              onClick={() => openAddModalForDate(selectedDate)}
              className="min-h-[40px] px-4 rounded-lg bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Book Appointment on {formatShortDate(selectedDate)}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredList.map((a) => {
              const isDone = a.status === 'Done' || a.status === 'Completed';
              const isConfirmingDelete = confirmDeleteId === a.id;
              const bookerPhone =
                a.bookedByPhone ||
                team.find((m) => m.uid === a.bookedByUid || m.name === a.bookedBy)?.phone ||
                '';

              return (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm"
                >
                  {/* Card Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-base text-slate-900 dark:text-white truncate">
                          {a.leadName || 'Customer'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${STATUS_BADGE_CLASS[a.status]}`}
                        >
                          {a.status}
                        </span>
                        {a.customerSource && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold uppercase text-slate-500">
                            {a.customerSource === 'walkin'
                              ? 'New / Walk-in'
                              : a.customerSource === 'customer'
                                ? 'Existing Customer'
                                : 'CRM Lead'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 dark:text-white">
                          <Clock className="w-3.5 h-3.5 text-red-600" />
                          {a.date ? formatDayWithWeekday(a.date) : 'Date TBD'} · {a.slotStart || 'Time TBD'}
                        </span>
                        {a.leadPhone && (
                          <a
                            href={`tel:+91${cleanPhone10(a.leadPhone)}`}
                            className="inline-flex items-center gap-1 font-mono text-slate-700 dark:text-slate-200 hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            {a.leadPhone}
                          </a>
                        )}
                      </div>
                    </div>

                    {a.amountFinalized && a.amountFinalized > 0 ? (
                      <div className="text-right shrink-0">
                        <div className="text-[10px] uppercase font-bold text-slate-400">Finalized</div>
                        <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          {formatINR(a.amountFinalized)}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Car, Service, Booked By & Notes */}
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800 p-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                        <Car className="w-3.5 h-3.5 text-slate-400" />
                        {a.carLabel || 'Vehicle not specified'} —{' '}
                        <span className="text-red-600 dark:text-red-400">{a.service || 'Service not specified'}</span>
                      </span>
                    </div>
                    {a.bookedBy && (
                      <div className="text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                        Booked by: <strong>{a.bookedBy}</strong>
                        {bookerPhone ? (
                          <span className="font-mono text-[11px] text-slate-400">({bookerPhone})</span>
                        ) : null}
                      </div>
                    )}
                    {a.previousDate && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300">
                        Previously: {formatShortDate(a.previousDate)} {a.previousSlotStart}
                        {a.rescheduleReason ? ` — Reason: ${a.rescheduleReason}` : ''}
                      </div>
                    )}
                    {a.carNotes && (
                      <div className="text-slate-600 dark:text-slate-300">
                        Note: {a.carNotes}
                      </div>
                    )}
                  </div>

                  {/* Reminder Status Strip */}
                  {(a.reminderCustomerSentAt || a.reminderBookerSentAt) && (
                    <div className="flex flex-wrap gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                      {a.reminderCustomerSentAt && <span>✓ Customer 1-hr WA triggered</span>}
                      {a.reminderBookerSentAt && <span>✓ Booker 1-hr WA triggered</span>}
                    </div>
                  )}

                  {/* Quick Actions Row */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {!isDone && a.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => void updateApptField(a, { status: 'Done' })}
                        className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Done</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setReschedDate(addDaysIso(1, a.date));
                        setReschedTime(a.slotStart || '10:30');
                        setReschedReason('');
                        setRescheduleModal({ appt: a, mode: 'Postponed' });
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Postpone</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setReschedDate(a.date);
                        setReschedTime(a.slotStart || '10:30');
                        setReschedReason('');
                        setRescheduleModal({ appt: a, mode: 'Preponed' });
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg border border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Prepone</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(a)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveAppt(a)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Checklist
                    </button>

                    {a.leadPhone && (
                      <button
                        type="button"
                        onClick={() =>
                          reminderState
                            ? void reminderState.sendCustomerReminder(a)
                            : sendWhatsAppAppt(a, 'appointment_reminder')
                        }
                        title="Send reminder on Customer WhatsApp"
                        className="min-h-[34px] px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WA Customer</span>
                      </button>
                    )}

                    {bookerPhone && reminderState && (
                      <button
                        type="button"
                        onClick={() => void reminderState.sendBookerReminder(a)}
                        title={`Send reminder to ${a.bookedBy || 'Booker'} on WhatsApp`}
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WA Booker</span>
                      </button>
                    )}

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          onClick={() => void handleDeleteAppointment(a)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(a.id)}
                        aria-label="Delete appointment"
                        className="min-h-[34px] px-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1 ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Appointment Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {editingAppt ? 'Edit Appointment' : 'Add Appointment'}
                </h3>
                <p className="text-xs text-slate-500">
                  All fields are optional — enter whatever details you have.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingAppt(null);
                  onClearPreselect();
                }}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}

            {/* Source Picker when creating a new appointment */}
            {!editingAppt && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('lead');
                      if (leads[0]) populateFromLead(leads[0].id);
                    }}
                    className={`min-h-[38px] rounded-lg px-2 ${
                      sourceMode === 'lead'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    CRM Lead ({leads.length})
                  </button>
                  <button
                    type="button"
                    disabled={!canUseCustomers}
                    onClick={() => {
                      setSourceMode('customer');
                      if (customers[0]) populateFromCustomer(customers[0].id);
                    }}
                    className={`min-h-[38px] rounded-lg px-2 disabled:opacity-50 ${
                      sourceMode === 'customer'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Customer ({customers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('walkin');
                      setSelectedLeadId('');
                      setSelectedCustomerId('');
                      setFormName('');
                      setFormPhone('');
                      setFormCar('');
                      setFormService('');
                      setFormCustomService('');
                      setFormAmount('');
                    }}
                    className={`min-h-[38px] rounded-lg px-2 ${
                      sourceMode === 'walkin'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    New / Walk-in
                  </button>
                </div>

                {sourceMode === 'lead' && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5">
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Filter CRM leads by name or phone..."
                      className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                    />
                    <select
                      value={selectedLeadId}
                      onChange={(e) => populateFromLead(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium"
                    >
                      {filteredLeadChoices.length === 0 ? (
                        <option value="">No matching leads — switch to New / Walk-in</option>
                      ) : (
                        filteredLeadChoices.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name} ({l.phone || 'No phone'}) — {l.car?.model || 'Car'} · {l.service} [{l.stage}]
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {sourceMode === 'customer' && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5">
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Filter existing customers by name or phone..."
                      className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                    />
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => populateFromCustomer(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium"
                    >
                      {filteredCustomerChoices.length === 0 ? (
                        <option value="">No matching customers found — use New / Walk-in</option>
                      ) : (
                        filteredCustomerChoices.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.phone || 'No phone'})
                            {c.cars?.[0] ? ` — ${c.cars[0].make} ${c.cars[0].model}` : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSaveAppointment} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Optional (e.g. Amit Kulkarni)"
                    maxLength={120}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="Optional (e.g. 9876543210)"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <label className="block text-xs font-medium mb-1">Car</label>
                  <input
                    type="text"
                    value={formCar}
                    onFocus={() => setShowCarSuggestions(true)}
                    onBlur={() => window.setTimeout(() => setShowCarSuggestions(false), 150)}
                    onChange={(e) => {
                      setFormCar(e.target.value);
                      setShowCarSuggestions(true);
                    }}
                    placeholder="Optional (e.g. Hyundai Creta)"
                    maxLength={120}
                    autoComplete="off"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  {showCarSuggestions && formCar.trim().length > 0 && carSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                      {carSuggestions.map((m) => (
                        <button
                          key={`${m.company}-${m.model}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setFormCar(`${m.company} ${m.model}`);
                            setShowCarSuggestions(false);
                          }}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span className="text-slate-500">{m.company}</span>{' '}
                          <span className="font-semibold text-slate-900 dark:text-white">{m.model}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Service</label>
                  <select
                    value={formService}
                    onChange={(e) => setFormService(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  >
                    <option value="">— Optional / Not specified —</option>
                    {settings.services.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                    <option value="__custom__">+ Enter Custom Service...</option>
                  </select>
                  {formService === '__custom__' && (
                    <input
                      type="text"
                      value={formCustomService}
                      onChange={(e) => setFormCustomService(e.target.value)}
                      placeholder="Enter service / treatment"
                      maxLength={200}
                      className="mt-1.5 w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Date</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Time</label>
                  <input
                    type="time"
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Amount Finalized (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="Optional"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-sm"
                  />
                </div>
              </div>

              <div className={editingAppt ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                <div>
                  <label className="block text-xs font-medium mb-1">Booked By</label>
                  <select
                    value={formBookedBy}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormBookedBy(val);
                      if (val !== '__custom__') {
                        setFormCustomBookedBy('');
                      }
                    }}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  >
                    {advisorOptions.map((adv) => (
                      <option key={adv} value={adv}>
                        {adv}
                      </option>
                    ))}
                    <option value="__custom__">+ Enter Custom Name...</option>
                  </select>
                  {formBookedBy === '__custom__' && (
                    <input
                      type="text"
                      value={formCustomBookedBy}
                      onChange={(e) => setFormCustomBookedBy(e.target.value)}
                      placeholder="Who booked this appointment?"
                      maxLength={80}
                      className="mt-1.5 w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
                    />
                  )}
                </div>

                {editingAppt && (
                  <div>
                    <label className="block text-xs font-medium mb-1">Status</label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                    >
                      {ALL_APPT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Note / Remarks</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional — special request, advance detail, or remarks..."
                  maxLength={400}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-sm"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingAppt(null);
                    onClearPreselect();
                  }}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {savingForm
                    ? 'Saving...'
                    : editingAppt
                      ? 'Save Changes'
                      : 'Save Appointment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Postpone / Prepone Modal */}
      {rescheduleModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {rescheduleModal.mode === 'Postponed' ? 'Postpone' : 'Prepone'} Appointment
              </h3>
              <button
                type="button"
                onClick={() => setRescheduleModal(null)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {rescheduleModal.appt.leadName} · Current slot:{' '}
              <strong>
                {formatShortDate(rescheduleModal.appt.date)} at {rescheduleModal.appt.slotStart}
              </strong>
            </p>
            <form onSubmit={handleConfirmReschedule} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">New Date *</label>
                  <input
                    type="date"
                    required
                    value={reschedDate}
                    onChange={(e) => setReschedDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">New Time *</label>
                  <input
                    type="time"
                    required
                    value={reschedTime}
                    onChange={(e) => setReschedTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reason / Remark (optional)</label>
                <input
                  type="text"
                  value={reschedReason}
                  onChange={(e) => setReschedReason(e.target.value)}
                  placeholder="e.g. Customer requested evening slot"
                  maxLength={250}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingResched}
                className="w-full min-h-[44px] rounded-lg bg-red-600 text-white text-sm font-semibold disabled:opacity-60"
              >
                {savingResched
                  ? 'Updating...'
                  : `Confirm ${rescheduleModal.mode === 'Postponed' ? 'Postpone' : 'Prepone'}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Intake Checklist, Status & Job Details Modal */}
      {activeAppt && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold">{activeAppt.leadName || 'Customer'}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {activeAppt.date ? formatShortDate(activeAppt.date) : 'Date TBD'} ·{' '}
                  {activeAppt.slotStart || 'Time TBD'}
                  {activeAppt.carLabel ? ` · ${activeAppt.carLabel}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeAppt;
                    setActiveAppt(null);
                    openEditModal(target);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setActiveAppt(null)}
                  aria-label="Close"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Appointment Status</label>
                <select
                  value={activeAppt.status}
                  onChange={(e) =>
                    void updateApptField(activeAppt, { status: e.target.value as AppointmentStatus })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                >
                  {ALL_APPT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Job Status</label>
                <select
                  value={activeAppt.jobStatus}
                  onChange={(e) =>
                    void updateApptField(activeAppt, {
                      jobStatus: e.target.value as Appointment['jobStatus'],
                    })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                >
                  <option value="Not started">Not started</option>
                  <option value="In progress">In progress</option>
                  <option value="Ready">Ready</option>
                  <option value="Delivered">Delivered</option>
                </select>
              </div>
            </div>

            {activeAppt.jobStatus === 'Ready' && (
              <button
                type="button"
                onClick={() => sendWhatsAppAppt(activeAppt, 'car_ready')}
                className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                Send &ldquo;Your Car is Ready&rdquo; on WhatsApp
              </button>
            )}

            {activeAppt.jobStatus === 'Delivered' && (
              <button
                type="button"
                onClick={() => sendWhatsAppAppt(activeAppt, 'review_request')}
                className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                Request Google Review on WhatsApp
              </button>
            )}

            {/* Service Intake Checklist */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Car Intake Checklist
              </h4>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs mb-1">Accessories in Car</label>
                  <input
                    type="text"
                    value={activeAppt.checklist?.accessories || ''}
                    onChange={(e) =>
                      void updateApptField(activeAppt, {
                        checklist: {
                          existingDamage: activeAppt.checklist?.existingDamage || [],
                          fuelLevel: activeAppt.checklist?.fuelLevel || 'Half',
                          notes: activeAppt.checklist?.notes || '',
                          accessories: e.target.value,
                        },
                      })
                    }
                    placeholder="Dashcam, mats..."
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1">Fuel Level</label>
                  <select
                    value={activeAppt.checklist?.fuelLevel || 'Half'}
                    onChange={(e) =>
                      void updateApptField(activeAppt, {
                        checklist: {
                          existingDamage: activeAppt.checklist?.existingDamage || [],
                          accessories: activeAppt.checklist?.accessories || '',
                          notes: activeAppt.checklist?.notes || '',
                          fuelLevel: e.target.value,
                        },
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  >
                    <option value="Reserve">Reserve</option>
                    <option value="Quarter">1/4</option>
                    <option value="Half">1/2</option>
                    <option value="Three-Quarter">3/4</option>
                    <option value="Full">Full</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs mb-1">Existing Scratches / Dents</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={damageInput}
                    onChange={(e) => setDamageInput(e.target.value)}
                    placeholder="e.g. Front bumper minor scuff"
                    className="flex-1 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!damageInput.trim()) return;
                      const list = [...(activeAppt.checklist?.existingDamage || []), damageInput.trim()];
                      void updateApptField(activeAppt, {
                        checklist: {
                          existingDamage: list,
                          accessories: activeAppt.checklist?.accessories || '',
                          fuelLevel: activeAppt.checklist?.fuelLevel || 'Half',
                          notes: activeAppt.checklist?.notes || '',
                        },
                      });
                      setDamageInput('');
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {(activeAppt.checklist?.existingDamage || []).map((d, idx) => (
                    <li key={idx}>• {d}</li>
                  ))}
                </ul>
              </div>

              {/* Intake Photos (up to 8) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium">
                    Intake Photos ({activeAppt.photos?.length || 0}/8)
                  </span>
                  {(activeAppt.photos?.length || 0) < 8 && (
                    <label className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      <span>{uploadingPhoto ? 'Uploading...' : 'Add Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => void handlePhotoUpload(activeAppt, e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(activeAppt.photos || []).map((url, idx) => {
                    const safe = sanitizeHttpUrl(url);
                    return safe ? (
                      <a
                        key={idx}
                        href={safe}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700"
                      >
                        <img
                          src={safe}
                          alt={`Intake ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </a>
                    ) : null;
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

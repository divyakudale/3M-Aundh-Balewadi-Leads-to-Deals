import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CalendarCheck2, AlertTriangle, Check, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import {
  detectCarModelMatch,
  searchCarModelSuggestions,
  type CarModelEntry,
} from '../lib/carModels';
import { DEFAULT_ADVISORS, LEAD_SOURCES } from '../lib/defaults';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  addDaysIso,
  buildAdvisorOptions,
  buildAppointmentSlots,
  calculateLeadScore,
  cleanPhone10,
  formatINR,
  isValidPhone10,
  SEGMENT_LABELS,
  todayIso,
} from '../lib/utils';
import type { CarSegment, LeadPriority, PublicLead, ServiceConfig } from '../types/crm';

interface AddLeadModalProps {
  onClose: () => void;
  onCreated: (leadId: string) => void;
  onOpenExisting: (leadId: string) => void;
  convertingPublicLead?: PublicLead | null;
}

export const AddLeadModal: React.FC<AddLeadModalProps> = ({
  onClose,
  onCreated,
  onOpenExisting,
  convertingPublicLead,
}) => {
  const { profile } = useAuth();
  const { settings, team, referralNames, slotBookings } = useCRMData();

  // Required fields
  const [name, setName] = useState(convertingPublicLead?.name || '');
  const [phoneInput, setPhoneInput] = useState(convertingPublicLead?.phone || '');
  const [duplicate, setDuplicate] = useState<{ leadId: string; name: string } | null>(null);
  const [checkingPhone, setCheckingPhone] = useState(false);

  const [selectedServices, setSelectedServices] = useState<string[]>(() =>
    convertingPublicLead?.service ? [convertingPublicLead.service] : []
  );
  const [serviceSearch, setServiceSearch] = useState('');
  const [showServicePicker, setShowServicePicker] = useState(false);

  // Custom service/treatment creator
  const [showCustomSvcForm, setShowCustomSvcForm] = useState(false);
  const [customSvcName, setCustomSvcName] = useState('');
  const [customSvcCategory, setCustomSvcCategory] = useState('Custom Treatments');
  const [customSvcUnit, setCustomSvcUnit] = useState<'job' | 'sqft' | 'piece'>('job');
  const [customSvcPrice, setCustomSvcPrice] = useState('');
  const [savingCustomSvc, setSavingCustomSvc] = useState(false);

  const initialModelMatch = useMemo(
    () => detectCarModelMatch(convertingPublicLead?.car || ''),
    [convertingPublicLead?.car]
  );

  const [carModel, setCarModel] = useState(convertingPublicLead?.car || '');
  const [segment, setSegment] = useState<CarSegment>(initialModelMatch?.segment || 'medium');
  const [matchedModel, setMatchedModel] = useState<CarModelEntry | null>(initialModelMatch);
  const [showModelSuggestions, setShowModelSuggestions] = useState(false);
  const [source, setSource] = useState(convertingPublicLead ? 'Self-registered' : 'Walk-in');

  // Optional fields (collapsible)
  const [showMore, setShowMore] = useState(Boolean(convertingPublicLead));
  const [carMake, setCarMake] = useState(initialModelMatch?.company || '');
  const [discountGiven, setDiscountGiven] = useState('');
  const [priority, setPriority] = useState<LeadPriority>('Warm');
  const [nextFollowUp, setNextFollowUp] = useState(
    addDaysIso(settings.followupRules['New'] ?? 0, todayIso())
  );
  const [followUpTime, setFollowUpTime] = useState('11:00');
  const [budget, setBudget] = useState('');
  const [bestTimeToCall, setBestTimeToCall] = useState('');
  const [referredBy, setReferredBy] = useState('');

  const advisorOptions = useMemo(
    () =>
      buildAdvisorOptions({
        currentUserName: profile?.name,
        team,
        settingsAdvisors: settings.advisors,
        fallbackAdvisors: DEFAULT_ADVISORS,
      }),
    [profile?.name, settings.advisors, team]
  );

  const [attendedBy, setAttendedBy] = useState<string>(
    () => profile?.name?.trim() || advisorOptions[0] || DEFAULT_ADVISORS[0]
  );
  const [customAttendedBy, setCustomAttendedBy] = useState('');

  useEffect(() => {
    if (!attendedBy && (profile?.name?.trim() || advisorOptions[0])) {
      setAttendedBy(profile?.name?.trim() || advisorOptions[0]);
    }
  }, [attendedBy, profile?.name, advisorOptions]);

  const [tagsInput, setTagsInput] = useState('');
  const [firstNote, setFirstNote] = useState(convertingPublicLead?.message || '');

  // Optional direct appointment booking
  const apptSlots = useMemo(
    () => buildAppointmentSlots(settings.bays.openTime, settings.bays.closeTime, settings.bays.slotMinutes),
    [settings.bays]
  );
  const bayNumbers = useMemo(
    () => Array.from({ length: Math.max(1, settings.bays.bayCount) }, (_, i) => i + 1),
    [settings.bays.bayCount]
  );
  const [bookAppointment, setBookAppointment] = useState(false);
  const [apptDate, setApptDate] = useState(todayIso());
  const [apptSlotStart, setApptSlotStart] = useState(() => apptSlots[0]?.start || '09:30');
  const [apptBay, setApptBay] = useState(1);
  const [apptEstDelivery, setApptEstDelivery] = useState('');
  const [apptNotes, setApptNotes] = useState('');

  useEffect(() => {
    if (apptSlots.length > 0 && !apptSlots.some((s) => s.start === apptSlotStart)) {
      setApptSlotStart(apptSlots[0].start);
    }
  }, [apptSlots, apptSlotStart]);

  const isSlotTaken = useMemo(() => {
    if (!bookAppointment) return false;
    return slotBookings.some(
      (s) => s.date === apptDate && s.slotStart === apptSlotStart && s.bay === apptBay
    );
  }, [bookAppointment, slotBookings, apptDate, apptSlotStart, apptBay]);

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const groupedServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    const groups = new Map<string, ServiceConfig[]>();
    for (const svc of settings.services) {
      if (q && !`${svc.name} ${svc.category || ''}`.toLowerCase().includes(q)) continue;
      const cat = svc.category || 'Treatments & Services';
      const arr = groups.get(cat) || [];
      arr.push(svc);
      groups.set(cat, arr);
    }
    return Array.from(groups.entries());
  }, [settings.services, serviceSearch]);

  const checkDuplicatePhone = async (rawPhone: string) => {
    const cleaned = cleanPhone10(rawPhone);
    if (!isValidPhone10(cleaned)) {
      setDuplicate(null);
      return null;
    }
    setCheckingPhone(true);
    try {
      const snap = await getDoc(doc(db, 'phones', cleaned));
      if (snap.exists()) {
        const data = snap.data() as { leadId: string; name: string };
        try {
          const leadSnap = await getDoc(doc(db, 'leads', data.leadId));
          if (!leadSnap.exists() || leadSnap.data()?.deleted === true) {
            // Referenced lead was deleted — clean up stale phone index so number can be re-added
            await deleteDoc(doc(db, 'phones', cleaned)).catch(() => {});
            setDuplicate(null);
            return null;
          }
        } catch {
          // If staff cannot read another user's active lead, treat as active duplicate
        }
        setDuplicate(data);
        return data;
      }
      setDuplicate(null);
      return null;
    } catch {
      setDuplicate(null);
      return null;
    } finally {
      setCheckingPhone(false);
    }
  };

  useEffect(() => {
    if (convertingPublicLead?.phone) {
      void checkDuplicatePhone(convertingPublicLead.phone);
    }
  }, [convertingPublicLead]);

  const modelSuggestions = useMemo(
    () => searchCarModelSuggestions(carModel, 8),
    [carModel]
  );

  const handleCarModelChange = (nextVal: string) => {
    setCarModel(nextVal);
    setShowModelSuggestions(true);
    const match = detectCarModelMatch(nextVal);
    if (match) {
      setSegment(match.segment);
      setMatchedModel(match);
      setCarMake((prev) =>
        !prev.trim() || prev === matchedModel?.company ? match.company : prev
      );
    } else {
      setMatchedModel(null);
    }
  };

  const handleSelectModelSuggestion = (entry: CarModelEntry) => {
    setCarModel(entry.model);
    setSegment(entry.segment);
    setCarMake(entry.company);
    setMatchedModel(entry);
    setShowModelSuggestions(false);
  };

  const toggleService = (serviceName: string) => {
    setSelectedServices((prev) =>
      prev.includes(serviceName) ? prev.filter((s) => s !== serviceName) : [...prev, serviceName]
    );
  };

  const handleSaveCustomService = async () => {
    if (!profile) return;
    const trimmed = customSvcName.trim();
    if (!trimmed) return;
    setSavingCustomSvc(true);
    try {
      const rate = Number(customSvcPrice) || 0;
      await addDoc(collection(db, 'customServices'), {
        name: trimmed.slice(0, 120),
        category: customSvcCategory.trim().slice(0, 60) || 'Custom Treatments',
        unit: customSvcUnit,
        prices: { small: rate, medium: rate, large: rate, xlarge: rate },
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      setSelectedServices((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
      setCustomSvcName('');
      setCustomSvcPrice('');
      setShowCustomSvcForm(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'customServices');
    } finally {
      setSavingCustomSvc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError('');

    const cleanName = name.trim();
    const phone10 = cleanPhone10(phoneInput);
    const cleanModel = carModel.trim();
    const serviceStr = selectedServices.join(', ').trim();

    if (!cleanName) {
      setError('Customer name is required.');
      return;
    }
    if (!isValidPhone10(phone10)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!serviceStr) {
      setError('Select or add at least one service / treatment.');
      return;
    }
    if (!cleanModel) {
      setError('Car model is required.');
      return;
    }
    const resolvedAttendedBy = (
      attendedBy === '__custom__' ? customAttendedBy : attendedBy
    ).trim();

    if (!source) {
      setError('Source is required.');
      return;
    }
    if (attendedBy === '__custom__' && !resolvedAttendedBy) {
      setError('Enter the name of the person who attended this customer.');
      return;
    }

    const selectedApptSlot = apptSlots.find((s) => s.start === apptSlotStart) || apptSlots[0];
    if (bookAppointment) {
      if (!apptDate) {
        setError('Select an appointment date.');
        return;
      }
      if (!selectedApptSlot) {
        setError('No appointment time slots configured in studio settings.');
        return;
      }
      if (isSlotTaken) {
        setError('Selected bay and time slot is already booked. Choose another free slot.');
        return;
      }
    }

    const dup = await checkDuplicatePhone(phone10);
    if (dup) {
      setError(`This number already exists: ${dup.name}`);
      return;
    }

    setSaving(true);
    try {
      const slotKey = selectedApptSlot
        ? `${apptDate}_${selectedApptSlot.start.replace(':', '')}_bay${apptBay}`
        : '';

      if (bookAppointment && slotKey) {
        const existingLock = await getDoc(doc(db, 'slotBookings', slotKey));
        if (existingLock.exists()) {
          setError('This bay and time slot was just booked. Pick another free slot.');
          setSaving(false);
          return;
        }
      }

      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15);
      const budgetNum = budget ? Number(budget) : 0;
      const nowIso = new Date().toISOString();
      const notes = firstNote.trim()
        ? [{ text: firstNote.trim(), at: nowIso, by: profile.uid, byName: profile.name }]
        : [];

      const initialStage = bookAppointment ? 'Appointment Booked' : 'New';

      const { score } = calculateLeadScore(
        {
          budget: budgetNum,
          car: { make: carMake.trim(), model: cleanModel, segment },
          stage: initialStage,
          notes,
          rescheduleCount: 0,
        },
        settings.scoreRules
      );

      const scheduledDate = nextFollowUp || todayIso();

      const finalAttendedBy = (resolvedAttendedBy || profile.name || DEFAULT_ADVISORS[0]).slice(0, 80);

      const leadPayload: Record<string, unknown> = {
        name: cleanName.slice(0, 120),
        phone: phone10,
        whatsapp: phone10,
        car: {
          make: carMake.trim().slice(0, 60),
          model: cleanModel.slice(0, 60),
          segment,
        },
        service: serviceStr.slice(0, 250),
        source: source.slice(0, 60),
        stage: initialStage,
        priority,
        priorityMode: 'manual',
        score,
        tags,
        assignedTo: profile.uid,
        attendedBy: finalAttendedBy,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        nextFollowUp: scheduledDate,
        followUpTime: followUpTime || '',
        followUpStatus: 'Pending',
        followUps: [],
        bestTimeToCall: bestTimeToCall.trim().slice(0, 80),
        rescheduleCount: 0,
        deleted: false,
        notes,
      };
      if (budgetNum > 0) leadPayload.budget = budgetNum;
      if (discountGiven.trim()) leadPayload.discountGiven = discountGiven.trim().slice(0, 60);
      if (referredBy) leadPayload.referredBy = referredBy;

      const leadRef = await addDoc(collection(db, 'leads'), leadPayload);

      await setDoc(doc(db, 'phones', phone10), {
        leadId: leadRef.id,
        name: cleanName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      if (bookAppointment && selectedApptSlot && slotKey) {
        const apptRef = await addDoc(collection(db, 'appointments'), {
          leadId: leadRef.id,
          customerId: '',
          leadName: cleanName.slice(0, 120),
          leadPhone: phone10,
          date: apptDate,
          slotStart: selectedApptSlot.start,
          slotEnd: selectedApptSlot.end,
          bay: apptBay,
          service: serviceStr.slice(0, 120),
          carNotes: apptNotes.trim().slice(0, 400),
          status: 'Scheduled',
          jobStatus: 'Not started',
          estimatedDelivery: apptEstDelivery || apptDate,
          checklist: { existingDamage: [], accessories: '', fuelLevel: 'Half', notes: '' },
          photos: [],
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(doc(db, 'slotBookings', slotKey), {
          date: apptDate,
          slotStart: selectedApptSlot.start,
          bay: apptBay,
          appointmentId: apptRef.id,
          createdBy: profile.uid,
        });

        await logActivity({
          uid: profile.uid,
          userName: profile.name,
          action: 'book_appointment',
          entity: 'appointment',
          entityId: apptRef.id,
          summary: `Booked ${cleanName} on ${apptDate} ${selectedApptSlot.start} (Bay ${apptBay})`,
        });
      }

      await addDoc(collection(db, 'leads', leadRef.id, 'history'), {
        at: nowIso,
        by: profile.uid,
        byName: profile.name,
        type: 'created',
        from: '',
        to: bookAppointment && selectedApptSlot
          ? `Appointment Booked (${source}) · ${apptDate} ${selectedApptSlot.start} Bay ${apptBay} · Attended by ${finalAttendedBy}`
          : `New (${source}) · Attended by ${finalAttendedBy}`,
        createdAt: serverTimestamp(),
      });

      if (referredBy) {
        const refCust = referralNames.find((c) => c.id === referredBy);
        await addDoc(collection(db, 'referrals'), {
          referrerCustomerId: referredBy,
          referrerName: refCust?.name || '',
          referredLeadId: leadRef.id,
          referredName: cleanName.slice(0, 120),
          status: 'Pending',
          rewardGiven: false,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (convertingPublicLead) {
        await updateDoc(doc(db, 'publicLeads', convertingPublicLead.id), {
          status: 'Converted',
        });
      }

      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'create',
        entity: 'lead',
        entityId: leadRef.id,
        summary: `Added lead ${cleanName} (${phone10}) for ${serviceStr}`,
      });

      onCreated(leadRef.id);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'leads');
      } catch (wrapped) {
        setError(wrapped instanceof Error ? wrapped.message : 'Failed to create lead');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {convertingPublicLead ? 'Convert Public Enquiry to Lead' : 'Quick Add Lead'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Fields marked with * are required.
            </p>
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Required: Name & Mobile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder="e.g. Rohan Deshmukh"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Mobile No. *
              </label>
              <input
                type="tel"
                required
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (duplicate) setDuplicate(null);
                }}
                onBlur={() => void checkDuplicatePhone(phoneInput)}
                placeholder="98765 43210"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-600"
              />
            </div>
          </div>

          {checkingPhone && (
            <p className="text-xs text-slate-500">Checking duplicate number...</p>
          )}
          {duplicate && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-2.5">
              <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  This number already exists: <strong>{duplicate.name}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenExisting(duplicate.leadId)}
                className="min-h-[36px] px-2.5 py-1 rounded-md bg-amber-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Open Lead
              </button>
            </div>
          )}

          {/* Required: Model, Segment, Source */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Model *
                </label>
                <input
                  type="text"
                  required
                  value={carModel}
                  onFocus={() => setShowModelSuggestions(true)}
                  onBlur={() => {
                    window.setTimeout(() => setShowModelSuggestions(false), 150);
                  }}
                  onChange={(e) => handleCarModelChange(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. Creta, BMW X3"
                  autoComplete="off"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
                {showModelSuggestions && carModel.trim().length > 0 && modelSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {modelSuggestions.map((entry) => (
                      <button
                        key={`${entry.company}-${entry.model}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectModelSuggestion(entry);
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                      >
                        <span className="truncate font-medium text-slate-900 dark:text-white">
                          <span className="text-slate-500 dark:text-slate-400">{entry.company}</span>{' '}
                          {entry.model}
                        </span>
                        <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {SEGMENT_LABELS[entry.segment]}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Segment *
                </label>
                <select
                  required
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as CarSegment)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                >
                  {(['small', 'medium', 'large', 'xlarge'] as const).map((seg) => (
                    <option key={seg} value={seg}>
                      {SEGMENT_LABELS[seg]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Source *
                </label>
                <select
                  required
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {matchedModel && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                Auto-selected {SEGMENT_LABELS[matchedModel.segment]} segment for {matchedModel.company} {matchedModel.model}
              </p>
            )}
          </div>

          {/* Required: Service / Treatment Interested In (PDF + Catalog + Custom Add) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Service / Treatment Interested In *
              </label>
              <button
                type="button"
                onClick={() => setShowCustomSvcForm((v) => !v)}
                className="text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Custom Service/Treatment
              </button>
            </div>

            {/* Selected services chips */}
            {selectedServices.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedServices.map((svcName) => (
                  <button
                    key={svcName}
                    type="button"
                    onClick={() => toggleService(svcName)}
                    className="inline-flex items-center gap-1 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-2 py-1 text-xs font-medium text-red-700 dark:text-red-300"
                    title="Click to remove"
                  >
                    <span>{svcName}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}

            {/* Quick dropdown + searchable browser */}
            <div className="flex gap-2">
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) toggleService(e.target.value);
                }}
                className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              >
                <option value="">
                  {selectedServices.length > 0
                    ? '+ Add another service or treatment...'
                    : 'Select from 3M Price List & Treatments...'}
                </option>
                {groupedServices.map(([cat, list]) => (
                  <optgroup key={cat} label={cat}>
                    {list.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({formatINR(s.prices[segment])}{s.unit === 'sqft' ? '/sq ft' : ''})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowServicePicker((v) => !v)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap"
              >
                {showServicePicker ? 'Hide List' : 'Browse All'}
              </button>
            </div>

            {showServicePicker && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2.5 max-h-56 overflow-y-auto">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search ceramic, PPF, CR 70, IM 70, wash..."
                    className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-2.5 text-xs"
                  />
                </div>
                {groupedServices.map(([cat, list]) => (
                  <div key={cat} className="space-y-1">
                    <div className="text-[11px] font-bold uppercase text-slate-400">{cat}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {list.map((s) => {
                        const checked = selectedServices.includes(s.name);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleService(s.name)}
                            className={`text-left px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                              checked
                                ? 'bg-red-600 text-white border-red-600'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <span className="truncate">{s.name}</span>
                            <span className="font-mono text-[11px] shrink-0 flex items-center gap-1">
                              {formatINR(s.prices[segment])}
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Inline Custom Service / Treatment Adder */}
            {showCustomSvcForm && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Add Custom Service / Treatment (Saved for team)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={customSvcName}
                    onChange={(e) => setCustomSvcName(e.target.value)}
                    placeholder="Treatment name (e.g. Sunroof Film)"
                    className="sm:col-span-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    value={customSvcPrice}
                    onChange={(e) => setCustomSvcPrice(e.target.value)}
                    placeholder="Rate (INR)"
                    className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-center">
                  <input
                    type="text"
                    value={customSvcCategory}
                    onChange={(e) => setCustomSvcCategory(e.target.value)}
                    placeholder="Category"
                    className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                  />
                  <select
                    value={customSvcUnit}
                    onChange={(e) => setCustomSvcUnit(e.target.value as 'job' | 'sqft' | 'piece')}
                    className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                  >
                    <option value="job">Per Job</option>
                    <option value="sqft">Per Sq Ft</option>
                    <option value="piece">Per Piece</option>
                  </select>
                  <button
                    type="button"
                    disabled={savingCustomSvc || !customSvcName.trim()}
                    onClick={() => void handleSaveCustomService()}
                    className="col-span-2 sm:col-span-1 min-h-[36px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
                  >
                    {savingCustomSvc ? 'Adding...' : 'Add & Select'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Toggle Optional Car, Follow-up, Attended By & Appointment Fields */}
          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline py-1"
          >
            {showMore
              ? 'Hide optional car, follow-up & appointment fields'
              : '+ Add attended by, book appointment, follow-up, car & notes'}
          </button>

          {showMore && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Car Make (Brand)
                  </label>
                  <input
                    type="text"
                    value={carMake}
                    onChange={(e) => setCarMake(e.target.value)}
                    placeholder="Hyundai, BMW..."
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Discount Given
                  </label>
                  <input
                    type="text"
                    value={discountGiven}
                    onChange={(e) => setDiscountGiven(e.target.value)}
                    placeholder="e.g. 10% or ₹2,000"
                    maxLength={60}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Priority / Type of Lead
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as LeadPriority)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  >
                    <option value="Hot">Hot</option>
                    <option value="Warm">Warm</option>
                    <option value="Cold">Cold</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Next Follow-up Date
                  </label>
                  <input
                    type="date"
                    value={nextFollowUp}
                    onChange={(e) => setNextFollowUp(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Follow-up Time
                  </label>
                  <input
                    type="time"
                    value={followUpTime}
                    onChange={(e) => setFollowUpTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Budget (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="45000"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Best Time to Call
                  </label>
                  <input
                    type="text"
                    value={bestTimeToCall}
                    onChange={(e) => setBestTimeToCall(e.target.value)}
                    placeholder="After 6 PM"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs text-slate-600 dark:text-slate-400">
                    Attended By
                  </label>
                  <select
                    value={attendedBy}
                    onChange={(e) => {
                      setAttendedBy(e.target.value);
                      if (e.target.value !== '__custom__') setCustomAttendedBy('');
                    }}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  >
                    {advisorOptions.map((adv) => (
                      <option key={adv} value={adv}>
                        {adv}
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
                      placeholder="Enter person's name (e.g. Rahul, Siddesh...)"
                      maxLength={80}
                      autoFocus
                      className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1.5">
                    Referred By Customer
                  </label>
                  <select
                    value={referredBy}
                    onChange={(e) => setReferredBy(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  >
                    <option value="">None</option>
                    {referralNames.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Optional Direct Appointment Booking */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookAppointment}
                    onChange={(e) => setBookAppointment(e.target.checked)}
                    className="rounded border-slate-300 text-red-600 focus:ring-red-600"
                  />
                  <CalendarCheck2 className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Book an Appointment directly for this lead</span>
                </label>

                {bookAppointment && (
                  <div className="space-y-2.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          Appointment Date *
                        </label>
                        <input
                          type="date"
                          required={bookAppointment}
                          value={apptDate}
                          onChange={(e) => setApptDate(e.target.value)}
                          className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          Time Slot *
                        </label>
                        <select
                          value={apptSlotStart}
                          onChange={(e) => setApptSlotStart(e.target.value)}
                          className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                        >
                          {apptSlots.map((slot) => {
                            const taken = slotBookings.some(
                              (s) => s.date === apptDate && s.slotStart === slot.start && s.bay === apptBay
                            );
                            return (
                              <option key={slot.start} value={slot.start}>
                                {slot.start} – {slot.end} {taken ? '(Booked)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          Bay *
                        </label>
                        <select
                          value={apptBay}
                          onChange={(e) => setApptBay(Number(e.target.value))}
                          className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                        >
                          {bayNumbers.map((b) => {
                            const taken = slotBookings.some(
                              (s) => s.date === apptDate && s.slotStart === apptSlotStart && s.bay === b
                            );
                            return (
                              <option key={b} value={b}>
                                Bay {b} {taken ? '(Booked)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>

                    {isSlotTaken ? (
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Bay {apptBay} at {apptSlotStart} on {apptDate} is already booked. Pick another bay or time slot.
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        Bay {apptBay} at {apptSlotStart} on {apptDate} is available — stage will be set to Appointment Booked.
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          Estimated Delivery Date
                        </label>
                        <input
                          type="date"
                          value={apptEstDelivery}
                          onChange={(e) => setApptEstDelivery(e.target.value)}
                          className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          Appointment / Job Notes
                        </label>
                        <input
                          type="text"
                          value={apptNotes}
                          onChange={(e) => setApptNotes(e.target.value)}
                          placeholder="Vehicle drop-off time, special request..."
                          maxLength={400}
                          className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Tags (comma separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="New Delivery, Baner, Urgent"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={firstNote}
                  onChange={(e) => setFirstNote(e.target.value)}
                  placeholder="Customer enquiry details, delivery date..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(duplicate)}
              className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

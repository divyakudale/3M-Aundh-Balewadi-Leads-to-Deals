import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DEFAULT_ADVISORS, DEFAULT_SETTINGS, PDF_AND_CATALOG_SERVICES } from '../lib/defaults';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { canManageCustomers, canViewAllLeads, canViewOwnerDashboard } from '../lib/permissions';
import { cleanPhone10, timestampToIso, todayIso } from '../lib/utils';
import type {
  ActivityLog,
  AllStudioSettings,
  Appointment,
  Customer,
  Lead,
  OwnerReportConfig,
  Payment,
  PublicLead,
  Quotation,
  Referral,
  ServiceConfig,
  TeamMember,
} from '../types/crm';
import { useAuth } from './useAuth';

const DEFAULT_OWNER_REPORT_CONFIG: OwnerReportConfig = {
  ownerWhatsapp: '9090381999',
  reportTime: '18:00',
  autoSendAtSixPm: true,
  lastSentDate: '',
  lastSentAt: '',
};

interface CRMContextValue {
  loading: boolean;
  leads: Lead[];
  appointments: Appointment[];
  slotBookings: { id: string; date: string; slotStart: string; bay: number; appointmentId: string }[];
  quotations: Quotation[];
  payments: Payment[];
  customers: Customer[];
  referrals: Referral[];
  referralNames: { id: string; name: string }[];
  publicLeads: PublicLead[];
  team: TeamMember[];
  teamMap: Record<string, string>;
  settings: AllStudioSettings;
  activityLogs: ActivityLog[];
  ownerReportConfig: OwnerReportConfig;
  saveOwnerReportConfig: (next: Partial<OwnerReportConfig>) => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshCustomersAndReferrals: () => Promise<void>;
}

const CRMContext = createContext<CRMContextValue | null>(null);

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [leadsAssigned, setLeadsAssigned] = useState<Lead[]>([]);
  const [leadsCreated, setLeadsCreated] = useState<Lead[]>([]);
  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [slotBookings, setSlotBookings] = useState<
    { id: string; date: string; slotStart: string; bay: number; appointmentId: string }[]
  >([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [referralNames, setReferralNames] = useState<{ id: string; name: string }[]>([]);
  const [publicLeads, setPublicLeads] = useState<PublicLead[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [customServices, setCustomServices] = useState<ServiceConfig[]>([]);
  const [rawSettings, setRawSettings] = useState<AllStudioSettings>(DEFAULT_SETTINGS);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [ownerReportConfig, setOwnerReportConfig] = useState<OwnerReportConfig>(DEFAULT_OWNER_REPORT_CONFIG);

  const normalizeServicePrices = (rawPrices: Record<string, unknown> | undefined) => {
    const p = rawPrices || {};
    return {
      small: Number(p.small ?? p.hatchback ?? 0),
      medium: Number(p.medium ?? p.sedan ?? 0),
      large: Number(p.large ?? p.suv ?? 0),
      xlarge: Number(p.xlarge ?? p.luxury ?? 0),
    };
  };

  const refreshSettings = useCallback(async () => {
    if (!profile?.active) return;
    try {
      const snap = await getDocs(collection(db, 'settings'));
      const next: AllStudioSettings = { ...DEFAULT_SETTINGS };
      snap.forEach((d) => {
        const data = d.data();
        if (d.id === 'stages' && Array.isArray(data.list)) next.stages = data.list;
        if (d.id === 'followupRules' && data.rules) next.followupRules = data.rules;
        if (d.id === 'services' && Array.isArray(data.list)) {
          const normalized: ServiceConfig[] = data.list.map((item: Record<string, unknown>) => ({
            id: String(item.id || ''),
            name: String(item.name || ''),
            category: item.category ? String(item.category) : undefined,
            unit: (item.unit as ServiceConfig['unit']) || 'job',
            prices: normalizeServicePrices(item.prices as Record<string, unknown>),
          }));
          // If stored services are only the old 8 legacy placeholders, upgrade to full PDF + catalog list
          const isLegacySeed =
            normalized.length <= 8 &&
            normalized.some((s) => s.id === 'ppf_gloss' || s.id === 'interior_germkleen');
          if (isLegacySeed) {
            const existingNames = new Set(PDF_AND_CATALOG_SERVICES.map((s) => s.name.toLowerCase()));
            const extras = normalized.filter((s) => !existingNames.has(s.name.toLowerCase()));
            next.services = [...PDF_AND_CATALOG_SERVICES, ...extras];
          } else {
            next.services = normalized;
          }
        }
        if (d.id === 'packages' && Array.isArray(data.list)) next.packages = data.list;
        if (d.id === 'templates' && data.map) next.templates = data.map;
        if (d.id === 'media' && Array.isArray(data.list)) next.media = data.list;
        if (d.id === 'advisors' && Array.isArray(data.list) && data.list.length > 0) {
          next.advisors = data.list.map(String);
        }
        if (d.id === 'targets' && typeof data.monthlyTarget === 'number') next.monthlyTarget = data.monthlyTarget;
        if (d.id === 'studio' && data.name) {
          const isLegacyStudio =
            data.name === '3M Car Care Studio, Pune' || data.phone === '9822000000';
          if (isLegacyStudio) {
            next.studio = { ...DEFAULT_SETTINGS.studio };
          } else {
            next.studio = {
              name: data.name,
              address: data.address || DEFAULT_SETTINGS.studio.address,
              mapsLink: data.mapsLink || DEFAULT_SETTINGS.studio.mapsLink,
              phone: data.phone || DEFAULT_SETTINGS.studio.phone,
              email: data.email || DEFAULT_SETTINGS.studio.email,
              gstin: data.gstin || DEFAULT_SETTINGS.studio.gstin,
              reviewLink: data.reviewLink || DEFAULT_SETTINGS.studio.reviewLink,
            };
          }
        }
        if (d.id === 'scoreRules' && typeof data.budgetGiven === 'number') {
          next.scoreRules = {
            budgetGiven: data.budgetGiven,
            luxuryCar: data.luxuryCar,
            askedQuotation: data.askedQuotation,
            recentReply: data.recentReply,
            reschedulePenalty: data.reschedulePenalty,
            stalePenalty: data.stalePenalty,
          };
        }
        if (d.id === 'bays' && typeof data.bayCount === 'number') {
          next.bays = {
            bayCount: data.bayCount,
            slotMinutes: data.slotMinutes || 120,
            openTime: data.openTime || '09:30',
            closeTime: data.closeTime || '19:30',
          };
        }
      });
      if (!next.advisors || next.advisors.length === 0) {
        next.advisors = DEFAULT_ADVISORS;
      }
      setRawSettings(next);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'settings');
    }
  }, [profile?.active]);

  const refreshCustomersAndReferrals = useCallback(async () => {
    if (!profile?.active || !canManageCustomers(profile.role)) return;
    try {
      const [custSnap, refSnap] = await Promise.all([
        getDocs(query(collection(db, 'customers'), limit(250))),
        getDocs(query(collection(db, 'referrals'), limit(200))),
      ]);
      const custList: Customer[] = [];
      custSnap.forEach((d) => {
        const data = d.data() as Omit<Customer, 'id'>;
        if (!data.deleted) custList.push({ id: d.id, ...data });
      });
      setCustomers(custList);

      const refList: Referral[] = [];
      refSnap.forEach((d) => refList.push({ id: d.id, ...(d.data() as Omit<Referral, 'id'>) }));
      setReferrals(refList);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'customers');
    }
  }, [profile?.active, profile?.role]);

  useEffect(() => {
    if (!authReady || !profile?.active) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubs: (() => void)[] = [];
    const viewAll = canViewAllLeads(profile.role);

    void refreshSettings();
    void refreshCustomersAndReferrals();

    // Team directory (non-PII)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'team'), limit(100)),
        (snap) => {
          const list: TeamMember[] = [];
          snap.forEach((d) => list.push({ uid: d.id, ...(d.data() as Omit<TeamMember, 'uid'>) }));
          setTeam(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'team')
      )
    );

    // Custom services & treatments
    unsubs.push(
      onSnapshot(
        query(collection(db, 'customServices'), limit(150)),
        (snap) => {
          const list: ServiceConfig[] = [];
          snap.forEach((d) => {
            const data = d.data();
            list.push({
              id: d.id,
              name: String(data.name || ''),
              category: String(data.category || 'Custom Treatments'),
              unit: (data.unit as ServiceConfig['unit']) || 'job',
              prices: normalizeServicePrices(data.prices as Record<string, unknown>),
            });
          });
          setCustomServices(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customServices')
      )
    );

    // Referral display names (non-PII)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'referralNames'), limit(200)),
        (snap) => {
          const list: { id: string; name: string }[] = [];
          snap.forEach((d) => list.push({ id: d.id, name: String(d.data().name || '') }));
          setReferralNames(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'referralNames')
      )
    );

    // Leads subscription (RBAC-enforced query scope)
    if (viewAll) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leads'), limit(400)),
          (snap) => {
            const list: Lead[] = [];
            snap.forEach((d) => {
              const raw = d.data() as Omit<Lead, 'id'>;
              if (!raw.deleted) {
                list.push({
                  id: d.id,
                  ...raw,
                  createdAtIso: timestampToIso(raw.createdAt) || new Date().toISOString(),
                });
              }
            });
            setAllLeads(list);
            setLoading(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leads')
        )
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leads'), where('assignedTo', '==', profile.uid), limit(250)),
          (snap) => {
            const list: Lead[] = [];
            snap.forEach((d) => {
              const raw = d.data() as Omit<Lead, 'id'>;
              if (!raw.deleted) {
                list.push({
                  id: d.id,
                  ...raw,
                  createdAtIso: timestampToIso(raw.createdAt) || new Date().toISOString(),
                });
              }
            });
            setLeadsAssigned(list);
            setLoading(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leads')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leads'), where('createdBy', '==', profile.uid), limit(250)),
          (snap) => {
            const list: Lead[] = [];
            snap.forEach((d) => {
              const raw = d.data() as Omit<Lead, 'id'>;
              if (!raw.deleted) {
                list.push({
                  id: d.id,
                  ...raw,
                  createdAtIso: timestampToIso(raw.createdAt) || new Date().toISOString(),
                });
              }
            });
            setLeadsCreated(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leads')
        )
      );
    }

    // Appointments
    const apptQ = viewAll
      ? query(collection(db, 'appointments'), limit(400))
      : query(collection(db, 'appointments'), where('createdBy', '==', profile.uid), limit(400));
    unsubs.push(
      onSnapshot(
        apptQ,
        (snap) => {
          const list: Appointment[] = [];
          snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<Appointment, 'id'>) }));
          setAppointments(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'appointments')
      )
    );

    // Slot locks
    unsubs.push(
      onSnapshot(
        query(collection(db, 'slotBookings'), limit(300)),
        (snap) => {
          const list: { id: string; date: string; slotStart: string; bay: number; appointmentId: string }[] = [];
          snap.forEach((d) => {
            const data = d.data();
            list.push({
              id: d.id,
              date: String(data.date || ''),
              slotStart: String(data.slotStart || ''),
              bay: Number(data.bay || 1),
              appointmentId: String(data.appointmentId || ''),
            });
          });
          setSlotBookings(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'slotBookings')
      )
    );

    // Quotations (with automatic Expiry flag check on load)
    const quoteQ = viewAll
      ? query(collection(db, 'quotations'), limit(250))
      : query(collection(db, 'quotations'), where('createdBy', '==', profile.uid), limit(250));
    unsubs.push(
      onSnapshot(
        quoteQ,
        (snap) => {
          const today = todayIso();
          const list: Quotation[] = [];
          snap.forEach((d) => {
            const raw = d.data() as Omit<Quotation, 'id'>;
            if (!raw.deleted) {
              const isPastValidity =
                (raw.status === 'Draft' || raw.status === 'Sent') && raw.validTill && raw.validTill < today;
              if (isPastValidity) {
                // Flag expired in UI immediately and persist once
                void updateDoc(doc(db, 'quotations', d.id), {
                  status: 'Expired',
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
                list.push({ id: d.id, ...raw, status: 'Expired' });
              } else {
                list.push({ id: d.id, ...raw });
              }
            }
          });
          setQuotations(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'quotations')
      )
    );

    // Payments
    const payQ = viewAll
      ? query(collection(db, 'payments'), limit(300))
      : query(collection(db, 'payments'), where('receivedBy', '==', profile.uid), limit(200));
    unsubs.push(
      onSnapshot(
        payQ,
        (snap) => {
          const list: Payment[] = [];
          snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) }));
          setPayments(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
      )
    );

    // Public leads (Owner / Manager only)
    if (viewAll) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'publicLeads'), where('status', '==', 'Needs review'), limit(100)),
          (snap) => {
            const list: PublicLead[] = [];
            snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<PublicLead, 'id'>) }));
            setPublicLeads(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'publicLeads')
        )
      );
    }

    // Owner-only live Activity Log & 6 PM WhatsApp Report Config
    if (canViewOwnerDashboard(profile.role)) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'activity'), orderBy('createdAt', 'desc'), limit(350)),
          (snap) => {
            const list: ActivityLog[] = [];
            snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }));
            setActivityLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activity')
        )
      );

      unsubs.push(
        onSnapshot(
          doc(db, 'ownerConfig', 'dailyReport'),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data();
              setOwnerReportConfig({
                ownerWhatsapp: cleanPhone10(String(data.ownerWhatsapp || '')) || DEFAULT_OWNER_REPORT_CONFIG.ownerWhatsapp,
                reportTime: String(data.reportTime || '18:00'),
                autoSendAtSixPm: data.autoSendAtSixPm !== false,
                lastSentDate: String(data.lastSentDate || ''),
                lastSentAt: String(data.lastSentAt || ''),
              });
            } else {
              setOwnerReportConfig(DEFAULT_OWNER_REPORT_CONFIG);
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, 'ownerConfig/dailyReport')
        )
      );
    } else {
      setActivityLogs([]);
      setOwnerReportConfig(DEFAULT_OWNER_REPORT_CONFIG);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, profile?.active, profile?.role, profile?.uid, refreshCustomersAndReferrals, refreshSettings]);

  const saveOwnerReportConfig = useCallback(
    async (next: Partial<OwnerReportConfig>) => {
      if (!canViewOwnerDashboard(profile?.role)) return;
      const merged: OwnerReportConfig = {
        ...ownerReportConfig,
        ...next,
      };
      const phone10 = cleanPhone10(merged.ownerWhatsapp) || DEFAULT_OWNER_REPORT_CONFIG.ownerWhatsapp;
      const payload: Record<string, unknown> = {
        ownerWhatsapp: phone10,
        reportTime: (merged.reportTime || '18:00').slice(0, 10),
        autoSendAtSixPm: Boolean(merged.autoSendAtSixPm),
        updatedAt: serverTimestamp(),
      };
      if (merged.lastSentDate) payload.lastSentDate = merged.lastSentDate.slice(0, 20);
      if (merged.lastSentAt) payload.lastSentAt = merged.lastSentAt.slice(0, 40);
      await setDoc(doc(db, 'ownerConfig', 'dailyReport'), payload);
    },
    [ownerReportConfig, profile?.role]
  );

  const leads = useMemo(() => {
    if (canViewAllLeads(profile?.role)) return allLeads;
    const map = new Map<string, Lead>();
    for (const l of leadsAssigned) map.set(l.id, l);
    for (const l of leadsCreated) map.set(l.id, l);
    return Array.from(map.values());
  }, [allLeads, leadsAssigned, leadsCreated, profile?.role]);

  const teamMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of team) map[m.uid] = m.name;
    return map;
  }, [team]);

  const settings = useMemo<AllStudioSettings>(() => {
    const existingNames = new Set(rawSettings.services.map((s) => s.name.toLowerCase()));
    const mergedCustom = customServices.filter((cs) => !existingNames.has(cs.name.toLowerCase()));
    return {
      ...rawSettings,
      services: [...rawSettings.services, ...mergedCustom],
    };
  }, [rawSettings, customServices]);

  return (
    <CRMContext.Provider
      value={{
        loading,
        leads,
        appointments,
        slotBookings,
        quotations,
        payments,
        customers,
        referrals,
        referralNames,
        publicLeads,
        team,
        teamMap,
        settings,
        activityLogs,
        ownerReportConfig,
        saveOwnerReportConfig,
        refreshSettings,
        refreshCustomersAndReferrals,
      }}
    >
      {children}
    </CRMContext.Provider>
  );
};

export function useCRMData(): CRMContextValue {
  const ctx = useContext(CRMContext);
  if (!ctx) throw new Error('useCRMData must be used inside CRMProvider');
  return ctx;
}

import React, { useEffect, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { AddLeadModal } from './components/AddLeadModal';
import { CallOutcomeModal } from './components/CallOutcomeModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Shell, type NavTab } from './components/Shell';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { CRMProvider, useCRMData } from './hooks/useCRMData';
import { useAppointmentReminder } from './hooks/useAppointmentReminder';
import { useFollowUpNotifier } from './hooks/useFollowUpNotifier';
import { useOwnerSixPmReport } from './hooks/useOwnerSixPmReport';
import { logActivity } from './lib/activity';
import { QUOTATION_MAKER_URL } from './lib/defaults';
import { db } from './lib/firebase';
import { cleanPhone10, isValidPhone10 } from './lib/utils';
import {
  canManageCustomers,
  canManageUsersAndSettings,
  canViewOwnerDashboard,
  canViewReports,
} from './lib/permissions';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { CustomersPage } from './pages/CustomersPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { LeadDetailPage } from './pages/LeadDetailPage';
import { LeadsPage } from './pages/LeadsPage';
import { LoginView } from './pages/LoginView';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { PublicFormView } from './pages/PublicFormView';
import { PublicPdfView } from './pages/PublicPdfView';
import { QrPosterPage } from './pages/QrPosterPage';
import { QuotationsPage } from './pages/QuotationsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { PublicLead } from './types/crm';

const CRMAppInner: React.FC<{
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenPublicForm: () => void;
}> = ({ darkMode, onToggleDarkMode, onOpenPublicForm }) => {
  const { authReady, profile } = useAuth();
  const {
    leads,
    appointments,
    quotations,
    payments,
    team,
    activityLogs,
    settings,
    ownerReportConfig,
    saveOwnerReportConfig,
  } = useCRMData();

  const [activeTab, setActiveTab] = useState<NavTab>('leads');
  const ownerDefaultAppliedRef = useRef<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [showAddLead, setShowAddLead] = useState(false);
  const [convertingPublicLead, setConvertingPublicLead] = useState<PublicLead | null>(null);
  const [preselectLeadForAppt, setPreselectLeadForAppt] = useState<string | null>(null);

  // Post-call popup when returning to app after tapping Call
  const [pendingCallLeadId, setPendingCallLeadId] = useState<string | null>(null);
  const [callOutcomeLeadId, setCallOutcomeLeadId] = useState<string | null>(null);

  // Soft-delete Undo toast (8 seconds)
  const [undoBanner, setUndoBanner] = useState<{ label: string; onUndo: () => void } | null>(null);

  useFollowUpNotifier(leads, Boolean(profile?.active));

  const isOwnerUser = Boolean(profile?.active && canViewOwnerDashboard(profile?.role));

  useEffect(() => {
    if (!profile?.uid) {
      ownerDefaultAppliedRef.current = null;
      return;
    }
    if (ownerDefaultAppliedRef.current !== profile.uid) {
      ownerDefaultAppliedRef.current = profile.uid;
      if (canViewOwnerDashboard(profile.role)) {
        setActiveTab('owner-dashboard');
      } else {
        setActiveTab('leads');
      }
      return;
    }
    if (
      (activeTab === 'settings' && !canManageUsersAndSettings(profile.role)) ||
      (activeTab === 'owner-dashboard' && !canViewOwnerDashboard(profile.role)) ||
      (activeTab === 'customers' && !canManageCustomers(profile.role)) ||
      (activeTab === 'reports' && !canViewReports(profile.role))
    ) {
      setActiveTab('leads');
    }
  }, [profile?.uid, profile?.role, activeTab]);

  const sixPmState = useOwnerSixPmReport({
    enabled: isOwnerUser,
    leads,
    appointments,
    quotations,
    payments,
    activityLogs,
    settings,
    ownerReportConfig,
    saveOwnerReportConfig,
  });

  const appointmentReminderState = useAppointmentReminder({
    enabled: Boolean(profile?.active),
    appointments,
    team,
    settings,
  });

  useEffect(() => {
    const handleFocusReturn = () => {
      if (pendingCallLeadId) {
        setCallOutcomeLeadId(pendingCallLeadId);
        setPendingCallLeadId(null);
      }
    };
    window.addEventListener('focus', handleFocusReturn);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') handleFocusReturn();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', handleFocusReturn);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pendingCallLeadId]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm font-medium text-slate-500">Loading 3M Aundh Balewadi...</div>
      </div>
    );
  }

  if (!profile) {
    return <LoginView onOpenPublicForm={onOpenPublicForm} />;
  }

  const handleOpenLead = (leadId: string) => {
    setSelectedLeadId(leadId);
    setActiveTab('lead-detail');
  };

  const handleSoftDeleteLead = async (leadId: string) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;
    const nowIso = new Date().toISOString();
    const phone10 = cleanPhone10(lead.phone);
    await updateDoc(doc(db, 'leads', leadId), {
      deleted: true,
      updatedAt: serverTimestamp(),
    });
    if (isValidPhone10(phone10)) {
      await deleteDoc(doc(db, 'phones', phone10)).catch(() => {});
    }
    const trashRef = await addDoc(collection(db, 'trash'), {
      entity: 'lead',
      originalId: leadId,
      data: { name: lead.name, phone: lead.phone, service: lead.service },
      deletedAt: nowIso,
      deletedBy: profile.uid,
      deletedByName: profile.name,
      createdAt: serverTimestamp(),
    });
    await logActivity({
      uid: profile.uid,
      userName: profile.name,
      action: 'soft_delete',
      entity: 'lead',
      entityId: leadId,
      summary: `Moved lead ${lead.name} to recycle bin`,
    });

    setActiveTab('leads');
    setSelectedLeadId(null);

    const timer = window.setTimeout(() => setUndoBanner(null), 8000);
    setUndoBanner({
      label: `Deleted ${lead.name}`,
      onUndo: () => {
        window.clearTimeout(timer);
        setUndoBanner(null);
        void updateDoc(doc(db, 'leads', leadId), { deleted: false, updatedAt: serverTimestamp() });
        if (isValidPhone10(phone10)) {
          void setDoc(doc(db, 'phones', phone10), {
            leadId,
            name: lead.name.slice(0, 120),
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        void deleteDoc(doc(db, 'trash', trashRef.id)).catch(() => {});
      },
    });
  };

  const callLead = callOutcomeLeadId ? leads.find((l) => l.id === callOutcomeLeadId) : null;

  return (
    <Shell
      activeTab={activeTab}
      onSelectTab={(tab) => {
        if (tab === 'quotations') {
          window.location.assign(QUOTATION_MAKER_URL);
          return;
        }
        if (tab === 'settings' && !canManageUsersAndSettings(profile.role)) return;
        if (tab === 'owner-dashboard' && !canViewOwnerDashboard(profile.role)) return;
        if (tab === 'customers' && !canManageCustomers(profile.role)) return;
        if (tab === 'reports' && !canViewReports(profile.role)) return;
        setActiveTab(tab);
      }}
      onOpenAddLead={() => {
        setConvertingPublicLead(null);
        setShowAddLead(true);
      }}
      darkMode={darkMode}
      onToggleDarkMode={onToggleDarkMode}
      undoBanner={undoBanner}
      appointmentReminderBanner={{
        items: appointmentReminderState.dueReminders,
        onSendCustomer: (appt) => void appointmentReminderState.sendCustomerReminder(appt),
        onSendBooker: (appt) => void appointmentReminderState.sendBookerReminder(appt),
        onDismiss: appointmentReminderState.dismissReminder,
      }}
      sixPmBanner={
        isOwnerUser
          ? {
              visible: sixPmState.dueBannerVisible,
              onSendWhatsApp: () => void sixPmState.triggerWhatsAppNow(),
              onDismiss: sixPmState.dismissBanner,
            }
          : undefined
      }
    >
      {activeTab === 'owner-dashboard' && isOwnerUser && (
        <OwnerDashboardPage onOpenLead={handleOpenLead} sixPmState={sixPmState} />
      )}

      {activeTab === 'leads' && (
        <LeadsPage
          onOpenLead={handleOpenLead}
          onNavigateFollowups={() => setActiveTab('followups')}
          onNavigateAppointments={() => setActiveTab('appointments')}
          onConvertPublicLead={(pl) => {
            setConvertingPublicLead(pl);
            setShowAddLead(true);
          }}
        />
      )}

      {activeTab === 'lead-detail' && selectedLeadId && (
        <LeadDetailPage
          leadId={selectedLeadId}
          onBack={() => setActiveTab('leads')}
          onStartCall={(id) => setPendingCallLeadId(id)}
          onBookAppointment={(id) => {
            setPreselectLeadForAppt(id);
            setActiveTab('appointments');
          }}
          onSoftDeleteLead={(id) => void handleSoftDeleteLead(id)}
        />
      )}

      {activeTab === 'followups' && (
        <FollowUpsPage
          onOpenLead={handleOpenLead}
          onStartCall={(id) => setPendingCallLeadId(id)}
          onNavigateAppointments={() => setActiveTab('appointments')}
        />
      )}

      {activeTab === 'appointments' && (
        <AppointmentsPage
          preselectedLeadId={preselectLeadForAppt}
          onClearPreselect={() => setPreselectLeadForAppt(null)}
          reminderState={appointmentReminderState}
        />
      )}

      {activeTab === 'quotations' && <QuotationsPage />}

      {activeTab === 'customers' && canManageCustomers(profile.role) && <CustomersPage />}

      {activeTab === 'reports' && canViewReports(profile.role) && <ReportsPage />}

      {activeTab === 'qr' && <QrPosterPage onPreviewPublicForm={onOpenPublicForm} />}

      {activeTab === 'settings' && canManageUsersAndSettings(profile.role) && <SettingsPage />}

      {showAddLead && (
        <AddLeadModal
          convertingPublicLead={convertingPublicLead}
          onClose={() => {
            setShowAddLead(false);
            setConvertingPublicLead(null);
          }}
          onCreated={(id) => {
            setShowAddLead(false);
            setConvertingPublicLead(null);
            handleOpenLead(id);
          }}
          onOpenExisting={(id) => {
            setShowAddLead(false);
            setConvertingPublicLead(null);
            handleOpenLead(id);
          }}
        />
      )}

      {callLead && (
        <CallOutcomeModal lead={callLead} onClose={() => setCallOutcomeLeadId(null)} />
      )}
    </Shell>
  );
};

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('3m_crm_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [publicMode, setPublicMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('public') === '1' || window.location.pathname.endsWith('/form');
  });

  const [pdfFileId, setPdfFileId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('pdf');
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('3m_crm_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  if (pdfFileId) {
    return (
      <ErrorBoundary>
        <PublicPdfView
          fileId={pdfFileId}
          onBackToApp={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('pdf');
            window.history.replaceState({}, '', url.toString());
            setPdfFileId(null);
          }}
        />
      </ErrorBoundary>
    );
  }

  if (publicMode) {
    return (
      <ErrorBoundary>
        <PublicFormView
          onBackToLogin={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('public');
            if (url.pathname.endsWith('/form')) {
              url.pathname = url.pathname.slice(0, -'/form'.length) || '/';
            }
            window.history.replaceState({}, '', url.toString());
            setPublicMode(false);
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <CRMProvider>
          <CRMAppInner
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onOpenPublicForm={() => setPublicMode(true)}
          />
        </CRMProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

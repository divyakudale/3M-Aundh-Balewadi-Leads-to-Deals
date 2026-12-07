import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarClock,
  CalendarDays,
  FileText,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  QrCode,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { QUOTATION_MAKER_URL } from '../lib/defaults';
import { t } from '../lib/i18n';
import {
  canManageCustomers,
  canManageUsersAndSettings,
  canViewOwnerDashboard,
  canViewReports,
  formatRoleLabel,
} from '../lib/permissions';
import { formatTime12h } from '../lib/utils';
import type { DueAppointmentReminder } from '../hooks/useAppointmentReminder';
import type { AppLanguage, Appointment } from '../types/crm';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

export type NavTab =
  | 'owner-dashboard'
  | 'leads'
  | 'lead-detail'
  | 'followups'
  | 'appointments'
  | 'quotations'
  | 'customers'
  | 'reports'
  | 'settings'
  | 'qr';

interface ShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAddLead: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  undoBanner?: { label: string; onUndo: () => void } | null;
  sixPmBanner?: {
    visible: boolean;
    onSendWhatsApp: () => void;
    onDismiss: () => void;
  };
  appointmentReminderBanner?: {
    items: DueAppointmentReminder[];
    onSendCustomer: (appt: Appointment) => void;
    onSendBooker: (appt: Appointment) => void;
    onDismiss: (appt: Appointment) => void;
  };
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  activeTab,
  onSelectTab,
  onOpenAddLead,
  darkMode,
  onToggleDarkMode,
  undoBanner,
  sixPmBanner,
  appointmentReminderBanner,
  children,
}) => {
  const { profile, logout, setLanguage } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );

  const lang: AppLanguage = profile?.language || 'en';
  const showOwnerDashboard = canViewOwnerDashboard(profile?.role);
  const showReports = canViewReports(profile?.role);
  const showCustomers = canManageCustomers(profile?.role);
  const showSettings = canManageUsersAndSettings(profile?.role);

  const requestNotif = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
  };

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; visible: boolean }[] = [
    {
      id: 'owner-dashboard',
      label: t(lang, 'ownerDashboard'),
      icon: <ShieldCheck className="w-4 h-4 text-red-600" />,
      visible: showOwnerDashboard,
    },
    { id: 'leads', label: t(lang, 'leads'), icon: <Users className="w-4 h-4" />, visible: true },
    { id: 'followups', label: t(lang, 'followups'), icon: <CalendarClock className="w-4 h-4" />, visible: true },
    { id: 'appointments', label: t(lang, 'appointments'), icon: <CalendarDays className="w-4 h-4" />, visible: true },
    { id: 'quotations', label: t(lang, 'quotations'), icon: <FileText className="w-4 h-4" />, visible: true },
    { id: 'customers', label: t(lang, 'customers'), icon: <UserCheck className="w-4 h-4" />, visible: showCustomers },
    { id: 'reports', label: t(lang, 'reports'), icon: <BarChart3 className="w-4 h-4" />, visible: showReports },
    { id: 'qr', label: t(lang, 'publicFormQr'), icon: <QrCode className="w-4 h-4" />, visible: true },
    { id: 'settings', label: t(lang, 'settings'), icon: <Settings className="w-4 h-4" />, visible: showSettings },
  ];

  const handleNav = (id: NavTab) => {
    onSelectTab(id);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            3M Aundh Balewadi
          </span>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={onOpenAddLead}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t(lang, 'addLead')}</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
          {navItems
            .filter((i) => i.visible)
            .map((item) => {
              const isActive =
                activeTab === item.id || (item.id === 'leads' && activeTab === 'lead-detail');
              if (item.id === 'quotations') {
                return (
                  <a
                    key={item.id}
                    href={QUOTATION_MAKER_URL}
                    className="w-full min-h-[42px] flex items-center gap-3 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </a>
                );
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`w-full min-h-[42px] flex items-center gap-3 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-2 py-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {profile?.name}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {formatRoleLabel(profile?.role)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => void setLanguage(e.target.value as AppLanguage)}
              className="flex-1 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-xs font-medium"
            >
              <option value="en">English</option>
              <option value="hi">हिंदी</option>
              <option value="mr">मराठी</option>
            </select>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle dark mode"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[40px] flex items-center gap-2 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(lang, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Sticky Top Header (Mobile & Desktop action bar) */}
        <header className="sticky top-0 z-30 h-13 lg:h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              3M Aundh Balewadi
            </span>
            <span className="hidden lg:inline text-sm font-medium text-slate-500 dark:text-slate-400">
              3M Car Care Studio · Aundh Balewadi
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {notifStatus === 'default' && (
              <button
                type="button"
                onClick={() => void requestNotif()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Alerts</span>
              </button>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle dark mode"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {appointmentReminderBanner && appointmentReminderBanner.items.length > 0 && (
            <div className="mb-4 space-y-2">
              {appointmentReminderBanner.items.map((item) => (
                <div
                  key={item.appt.id}
                  className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 shadow-sm"
                >
                  <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-100">
                    <strong>1-Hr Appointment Reminder ({formatTime12h(item.appt.slotStart, 'Time TBD')}):</strong>{' '}
                    {item.appt.leadName || 'Customer'}
                    {item.appt.carLabel ? ` · ${item.appt.carLabel}` : ''} — {item.appt.service}
                    {item.appt.bookedBy ? ` (Booked by ${item.appt.bookedBy})` : ''}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.customerPhone && (
                      <button
                        type="button"
                        onClick={() => appointmentReminderBanner.onSendCustomer(item.appt)}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{item.customerSent ? 'Customer Sent ✓' : 'WhatsApp Customer'}</span>
                      </button>
                    )}
                    {item.bookerPhone && (
                      <button
                        type="button"
                        onClick={() => appointmentReminderBanner.onSendBooker(item.appt)}
                        className="min-h-[36px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>
                          {item.bookerSent
                            ? 'Booker Sent ✓'
                            : `WhatsApp ${item.appt.bookedBy || 'Booker'}`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => appointmentReminderBanner.onDismiss(item.appt)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {sixPmBanner?.visible && showOwnerDashboard && (
            <div className="mb-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="text-xs sm:text-sm text-emerald-950 dark:text-emerald-100">
                <strong>6:00 PM Daily Owner Report Ready:</strong> Today&rsquo;s leads, follow-ups, deals closed &amp; team activity report is compiled for WhatsApp.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={sixPmBanner.onSendWhatsApp}
                  className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Send to Owner WhatsApp
                </button>
                <button
                  type="button"
                  onClick={sixPmBanner.onDismiss}
                  className="min-h-[38px] px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Floating Add Button on Leads & Follow-ups (mobile thumb access) */}
      {(activeTab === 'leads' || activeTab === 'followups') && (
        <button
          type="button"
          onClick={onOpenAddLead}
          aria-label="Quick add lead"
          className="lg:hidden fixed right-4 bottom-20 z-30 w-13 h-13 rounded-full bg-red-600 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Bottom Navigation (5 targets, >=44px hitboxes) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center">
        <button
          type="button"
          onClick={() => handleNav('leads')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'leads' || activeTab === 'lead-detail'
              ? 'text-red-600 dark:text-red-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Users className="w-5 h-5" />
          <span>{t(lang, 'leads')}</span>
        </button>

        <button
          type="button"
          onClick={() => handleNav('followups')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'followups'
              ? 'text-red-600 dark:text-red-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CalendarClock className="w-5 h-5" />
          <span>{t(lang, 'followups')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenAddLead}
          aria-label="Add Lead"
          className="min-h-[48px] flex flex-col items-center justify-center"
        >
          <span className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-sm">
            <Plus className="w-5 h-5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleNav('appointments')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'appointments'
              ? 'text-red-600 dark:text-red-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CalendarDays className="w-5 h-5" />
          <span>{t(lang, 'appointments')}</span>
        </button>

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            moreOpen ||
            ['owner-dashboard', 'quotations', 'customers', 'reports', 'settings', 'qr'].includes(activeTab)
              ? 'text-red-600 dark:text-red-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>{t(lang, 'more')}</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/50">
          <div className="w-full rounded-t-2xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 pb-8 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{profile?.name}</div>
                <div className="text-xs text-slate-500">{formatRoleLabel(profile?.role)}</div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems
                .filter((i) => i.visible && !['leads', 'followups', 'appointments'].includes(i.id))
                .map((item) =>
                  item.id === 'quotations' ? (
                    <a
                      key={item.id}
                      href={QUOTATION_MAKER_URL}
                      onClick={() => setMoreOpen(false)}
                      className="min-h-[48px] flex items-center gap-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </a>
                  ) : (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className="min-h-[48px] flex items-center gap-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  )
                )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => void setLanguage(e.target.value as AppLanguage)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="en">English</option>
                <option value="hi">हिंदी (Hindi)</option>
                <option value="mr">मराठी (Marathi)</option>
              </select>
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-sm font-medium flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>{t(lang, 'signOut')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Undo Toast for Soft Deletes */}
      {undoBanner && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex items-center gap-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-3 shadow-xl text-sm">
          <span>{undoBanner.label}</span>
          <button
            type="button"
            onClick={undoBanner.onUndo}
            className="min-h-[36px] px-2.5 rounded-md bg-red-600 text-white text-xs font-semibold"
          >
            Undo
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
};

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildOwnerDailyReport, formatOwnerDailyWhatsAppMessage } from '../lib/ownerReport';
import { cleanPhone10, todayIso } from '../lib/utils';
import { openWhatsAppChat } from '../lib/whatsapp';
import type {
  ActivityLog,
  AllStudioSettings,
  Appointment,
  Lead,
  OwnerReportConfig,
  Payment,
  Quotation,
} from '../types/crm';

export interface SixPmReportState {
  dueBannerVisible: boolean;
  countdownLabel: string;
  formattedMessage: string;
  triggerWhatsAppNow: () => Promise<boolean>;
  dismissBanner: () => void;
}

function parseReportHourMinute(reportTime?: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec((reportTime || '18:00').trim());
  if (!match) return { hour: 18, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

function formatTime12(hour: number, minute: number): string {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${ampm}`;
}

/**
 * Exact 6:00 PM (18:00) daily WhatsApp report scheduler for the Owner account.
 * Calculates an exact millisecond timeout for 18:00:00 (plus a 15-second sleep/wake check)
 * and prepares + triggers the Owner WhatsApp report once per day.
 */
export function useOwnerSixPmReport(params: {
  enabled: boolean;
  leads: Lead[];
  appointments: Appointment[];
  quotations: Quotation[];
  payments: Payment[];
  activityLogs: ActivityLog[];
  settings: AllStudioSettings;
  ownerReportConfig: OwnerReportConfig;
  saveOwnerReportConfig: (next: Partial<OwnerReportConfig>) => Promise<void>;
}): SixPmReportState {
  const {
    enabled,
    leads,
    appointments,
    quotations,
    payments,
    activityLogs,
    settings,
    ownerReportConfig,
    saveOwnerReportConfig,
  } = params;

  const [dueBannerVisible, setDueBannerVisible] = useState(false);
  const [countdownLabel, setCountdownLabel] = useState('');
  const autoTriggeredTodayRef = useRef<string>('');

  const today = todayIso();
  const report = useMemo(
    () =>
      buildOwnerDailyReport(today, {
        leads,
        appointments,
        quotations,
        payments,
        activityLogs,
      }),
    [today, leads, appointments, quotations, payments, activityLogs]
  );

  const formattedMessage = useMemo(
    () => formatOwnerDailyWhatsAppMessage(report, settings.studio.name),
    [report, settings.studio.name]
  );

  const markSentToday = useCallback(async () => {
    const todayKey = todayIso();
    localStorage.setItem(`3m_owner_6pm_sent_${todayKey}`, '1');
    setDueBannerVisible(false);
    try {
      await saveOwnerReportConfig({
        lastSentDate: todayKey,
        lastSentAt: new Date().toISOString(),
      });
    } catch {
      // Non-blocking persistence
    }
  }, [saveOwnerReportConfig]);

  const triggerWhatsAppNow = useCallback(async () => {
    const targetPhone =
      cleanPhone10(ownerReportConfig.ownerWhatsapp) ||
      cleanPhone10(settings.studio.phone.split(',')[0] || '');
    if (!targetPhone) return false;
    const opened = openWhatsAppChat(targetPhone, formattedMessage);
    if (opened) {
      await markSentToday();
    }
    return opened;
  }, [
    formattedMessage,
    markSentToday,
    ownerReportConfig.ownerWhatsapp,
    settings.studio.phone,
  ]);

  const latestTriggerRef = useRef(triggerWhatsAppNow);
  latestTriggerRef.current = triggerWhatsAppNow;
  const latestMessageRef = useRef(formattedMessage);
  latestMessageRef.current = formattedMessage;

  useEffect(() => {
    if (!enabled) {
      setDueBannerVisible(false);
      setCountdownLabel('');
      return;
    }

    const { hour, minute } = parseReportHourMinute(ownerReportConfig.reportTime);
    const timeLabel = formatTime12(hour, minute);

    const updateCountdown = () => {
      const now = new Date();
      const target = new Date(now);
      target.setHours(hour, minute, 0, 0);
      const diffMs = target.getTime() - now.getTime();
      const todayKey = todayIso();
      const alreadySent =
        ownerReportConfig.lastSentDate === todayKey ||
        localStorage.getItem(`3m_owner_6pm_sent_${todayKey}`) === '1';

      if (alreadySent) {
        setCountdownLabel(`Sent today (${timeLabel})`);
      } else if (diffMs <= 0) {
        setCountdownLabel(`Due now (${timeLabel})`);
      } else {
        const totalMins = Math.ceil(diffMs / 60000);
        const hrs = Math.floor(totalMins / 60);
        const mins = totalMins % 60;
        setCountdownLabel(`Next at ${timeLabel} (in ${hrs}h ${mins}m)`);
      }
    };

    const fireSixPmReport = () => {
      const todayKey = todayIso();
      const alreadySent =
        ownerReportConfig.lastSentDate === todayKey ||
        localStorage.getItem(`3m_owner_6pm_sent_${todayKey}`) === '1';
      if (alreadySent || autoTriggeredTodayRef.current === todayKey) return;

      autoTriggeredTodayRef.current = todayKey;
      setDueBannerVisible(true);

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(`3M Aundh Balewadi — ${timeLabel} Owner Report Ready`, {
          body: 'Tap to send today’s leads, follow-ups, appointments, deals & team activity report on WhatsApp.',
          icon: './pwa-192x192.png',
        });
      }

      if (ownerReportConfig.autoSendAtSixPm) {
        // Attempt direct WhatsApp launch at exact 6:00 PM while keeping the banner visible if browser blocks unclicked popup
        const targetPhone =
          cleanPhone10(ownerReportConfig.ownerWhatsapp) ||
          cleanPhone10(settings.studio.phone.split(',')[0] || '');
        if (targetPhone) {
          openWhatsAppChat(targetPhone, latestMessageRef.current);
        }
      }
    };

    const checkSchedule = () => {
      updateCountdown();
      if (!ownerReportConfig.autoSendAtSixPm) return;
      const now = new Date();
      const target = new Date(now);
      target.setHours(hour, minute, 0, 0);
      if (now.getTime() >= target.getTime()) {
        fireSixPmReport();
      }
    };

    checkSchedule();

    // Schedule exact millisecond timeout for 18:00:00 today
    const now = new Date();
    const exactTarget = new Date(now);
    exactTarget.setHours(hour, minute, 0, 0);
    const msUntilExact = exactTarget.getTime() - now.getTime();
    let exactTimer: number | undefined;
    if (msUntilExact > 0) {
      exactTimer = window.setTimeout(() => {
        checkSchedule();
      }, msUntilExact + 50);
    }

    const interval = window.setInterval(checkSchedule, 15_000);
    return () => {
      if (exactTimer) window.clearTimeout(exactTimer);
      window.clearInterval(interval);
    };
  }, [
    enabled,
    ownerReportConfig.autoSendAtSixPm,
    ownerReportConfig.lastSentDate,
    ownerReportConfig.ownerWhatsapp,
    ownerReportConfig.reportTime,
    settings.studio.phone,
  ]);

  const dismissBanner = useCallback(() => {
    const todayKey = todayIso();
    localStorage.setItem(`3m_owner_6pm_sent_${todayKey}`, '1');
    setDueBannerVisible(false);
  }, []);

  return {
    dueBannerVisible,
    countdownLabel,
    formattedMessage,
    triggerWhatsAppNow,
    dismissBanner,
  };
}

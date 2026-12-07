import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { cleanPhone10, formatINR, formatShortDate, formatTime12h, isValidPhone10 } from '../lib/utils';
import { openWhatsAppChat } from '../lib/whatsapp';
import type { AllStudioSettings, Appointment, TeamMember } from '../types/crm';

export interface DueAppointmentReminder {
  appt: Appointment;
  customerPhone: string;
  bookerPhone: string;
  customerSent: boolean;
  bookerSent: boolean;
  minutesRemaining: number;
}

export interface AppointmentReminderState {
  dueReminders: DueAppointmentReminder[];
  sendCustomerReminder: (appt: Appointment) => Promise<void>;
  sendBookerReminder: (appt: Appointment) => Promise<void>;
  dismissReminder: (appt: Appointment) => void;
  buildCustomerMessage: (appt: Appointment) => string;
  buildBookerMessage: (appt: Appointment) => string;
}

function parseSlotDateTime(dateIso: string, timeStr: string): Date | null {
  if (!dateIso || !timeStr) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]) - 1;
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const d = new Date(year, month, day, hour, minute, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function isActiveAppointmentStatus(status: Appointment['status']): boolean {
  return status === 'Scheduled' || status === 'Postponed' || status === 'Preponed';
}

function slotStorageKey(appt: Appointment, suffix: string): string {
  return `3m_appt_rem_${appt.id}_${appt.date}_${appt.slotStart}_${suffix}`;
}

export function useAppointmentReminder(params: {
  enabled: boolean;
  appointments: Appointment[];
  team: TeamMember[];
  settings: AllStudioSettings;
}): AppointmentReminderState {
  const { enabled, appointments, team, settings } = params;
  const [tick, setTick] = useState(0);
  const autoAttemptedRef = useRef<Set<string>>(new Set());
  const notifiedRef = useRef<Set<string>>(new Set());

  const resolveBookerPhone = useCallback(
    (appt: Appointment): string => {
      const explicit = cleanPhone10(appt.bookedByPhone || '');
      if (isValidPhone10(explicit)) return explicit;
      if (appt.bookedByUid) {
        const byUid = team.find((m) => m.uid === appt.bookedByUid && m.phone);
        if (byUid?.phone && isValidPhone10(cleanPhone10(byUid.phone))) {
          return cleanPhone10(byUid.phone);
        }
      }
      if (appt.bookedBy) {
        const byName = team.find(
          (m) => m.name.toLowerCase() === appt.bookedBy!.trim().toLowerCase() && m.phone
        );
        if (byName?.phone && isValidPhone10(cleanPhone10(byName.phone))) {
          return cleanPhone10(byName.phone);
        }
      }
      return '';
    },
    [team]
  );

  const buildCustomerMessage = useCallback(
    (appt: Appointment) => {
      const name = appt.leadName || 'Customer';
      const car = appt.carLabel ? ` for your *${appt.carLabel}*` : '';
      const serviceLine = appt.service ? `\nService: *${appt.service}*` : '';
      const amountLine =
        appt.amountFinalized && appt.amountFinalized > 0
          ? `\nFinalized Amount: ${formatINR(appt.amountFinalized)}`
          : '';
      const mapLine = settings.studio.mapsLink ? `\nLocation: ${settings.studio.mapsLink}` : '';
      return (
        `Hi ${name},\n\n` +
        `This is a reminder from *${settings.studio.name}* for your appointment today (${formatShortDate(appt.date)}) at *${formatTime12h(appt.slotStart, 'scheduled time')}*${car}.` +
        `${serviceLine}${amountLine}${mapLine}\n\n` +
        `See you soon!`
      );
    },
    [settings.studio.mapsLink, settings.studio.name]
  );

  const buildBookerMessage = useCallback(
    (appt: Appointment) => {
      const booker = appt.bookedBy || 'Team';
      const customer = appt.leadName || 'Customer';
      const phone = appt.leadPhone ? ` (${appt.leadPhone})` : '';
      const car = appt.carLabel ? `\nCar: ${appt.carLabel}` : '';
      const serviceLine = appt.service ? `\nService: ${appt.service}` : '';
      const amountLine =
        appt.amountFinalized && appt.amountFinalized > 0
          ? `\nFinalized Amount: ${formatINR(appt.amountFinalized)}`
          : '';
      const noteLine = appt.carNotes ? `\nNote: ${appt.carNotes}` : '';
      return (
        `Hi ${booker},\n\n` +
        `*1-Hour Appointment Reminder*\n` +
        `Customer: *${customer}*${phone}${car}\n` +
        `Time: *${formatShortDate(appt.date)} at ${formatTime12h(appt.slotStart, 'Time TBD')}*` +
        `${serviceLine}${amountLine}${noteLine}\n\n` +
        `Booked by: ${booker} · ${settings.studio.name}`
      );
    },
    [settings.studio.name]
  );

  const dueReminders = useMemo<DueAppointmentReminder[]>(() => {
    if (!enabled) return [];
    const nowMs = Date.now();
    const list: DueAppointmentReminder[] = [];

    for (const appt of appointments) {
      if (!isActiveAppointmentStatus(appt.status)) continue;
      const slotDt = parseSlotDateTime(appt.date, appt.slotStart);
      if (!slotDt) continue;

      const diffMs = slotDt.getTime() - nowMs;
      // Trigger window: from 60 minutes before slot start until 30 minutes after slot start
      if (diffMs > 60 * 60 * 1000 || diffMs < -30 * 60 * 1000) continue;

      const dismissed = localStorage.getItem(slotStorageKey(appt, 'dismissed')) === '1';
      if (dismissed) continue;

      const customerPhone = cleanPhone10(appt.leadPhone || '');
      const bookerPhone = resolveBookerPhone(appt);

      const customerSent =
        Boolean(appt.reminderCustomerSentAt) ||
        localStorage.getItem(slotStorageKey(appt, 'cust')) === '1';
      const bookerSent =
        Boolean(appt.reminderBookerSentAt) ||
        localStorage.getItem(slotStorageKey(appt, 'booker')) === '1';

      if (customerSent && (bookerSent || !bookerPhone)) continue;

      list.push({
        appt,
        customerPhone,
        bookerPhone,
        customerSent,
        bookerSent,
        minutesRemaining: Math.max(0, Math.round(diffMs / 60000)),
      });
    }

    return list.sort((a, b) => a.minutesRemaining - b.minutesRemaining);
  }, [appointments, enabled, resolveBookerPhone, tick]);

  const sendCustomerReminder = useCallback(
    async (appt: Appointment) => {
      const phone = cleanPhone10(appt.leadPhone || '');
      if (!isValidPhone10(phone)) return;
      const opened = openWhatsAppChat(phone, buildCustomerMessage(appt));
      if (opened) {
        const nowIso = new Date().toISOString();
        localStorage.setItem(slotStorageKey(appt, 'cust'), '1');
        setTick((n) => n + 1);
        await updateDoc(doc(db, 'appointments', appt.id), {
          reminderCustomerSentAt: nowIso,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [buildCustomerMessage]
  );

  const sendBookerReminder = useCallback(
    async (appt: Appointment) => {
      const phone = resolveBookerPhone(appt);
      if (!isValidPhone10(phone)) return;
      const opened = openWhatsAppChat(phone, buildBookerMessage(appt));
      if (opened) {
        const nowIso = new Date().toISOString();
        localStorage.setItem(slotStorageKey(appt, 'booker'), '1');
        setTick((n) => n + 1);
        await updateDoc(doc(db, 'appointments', appt.id), {
          reminderBookerSentAt: nowIso,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [buildBookerMessage, resolveBookerPhone]
  );

  const dismissReminder = useCallback((appt: Appointment) => {
    localStorage.setItem(slotStorageKey(appt, 'dismissed'), '1');
    setTick((n) => n + 1);
  }, []);

  // Automatic 1-hour pre-slot notification & WhatsApp launch attempt
  useEffect(() => {
    if (!enabled) return;

    for (const item of dueReminders) {
      const notifKey = `${item.appt.id}_${item.appt.date}_${item.appt.slotStart}`;
      if (!notifiedRef.current.has(notifKey)) {
        notifiedRef.current.add(notifKey);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(
            `Appointment in ${item.minutesRemaining}m: ${item.appt.leadName || 'Customer'}`,
            {
              body: `${formatTime12h(item.appt.slotStart, 'Time TBD')} · ${item.appt.service}${item.appt.bookedBy ? ` · Booked by ${item.appt.bookedBy}` : ''}`,
              icon: './pwa-192x192.png',
            }
          );
        }
      }

      if (!item.customerSent && isValidPhone10(item.customerPhone)) {
        const custAttemptKey = `${notifKey}_cust`;
        if (!autoAttemptedRef.current.has(custAttemptKey)) {
          autoAttemptedRef.current.add(custAttemptKey);
          void sendCustomerReminder(item.appt);
        }
      }

      if (!item.bookerSent && isValidPhone10(item.bookerPhone)) {
        const bookerAttemptKey = `${notifKey}_booker`;
        if (!autoAttemptedRef.current.has(bookerAttemptKey)) {
          autoAttemptedRef.current.add(bookerAttemptKey);
          // Stagger booker tab slightly if customer tab also attempted
          window.setTimeout(() => {
            void sendBookerReminder(item.appt);
          }, 900);
        }
      }
    }
  }, [dueReminders, enabled, sendBookerReminder, sendCustomerReminder]);

  // Exact timers + 15-second heartbeat for upcoming appointments
  useEffect(() => {
    if (!enabled) return;

    const nowMs = Date.now();
    const timers: number[] = [];

    for (const appt of appointments) {
      if (!isActiveAppointmentStatus(appt.status)) continue;
      const slotDt = parseSlotDateTime(appt.date, appt.slotStart);
      if (!slotDt) continue;
      const triggerAtMs = slotDt.getTime() - 60 * 60 * 1000;
      const waitMs = triggerAtMs - nowMs;
      if (waitMs > 0 && waitMs <= 24 * 60 * 60 * 1000) {
        timers.push(window.setTimeout(() => setTick((n) => n + 1), waitMs + 100));
      }
    }

    const interval = window.setInterval(() => setTick((n) => n + 1), 15_000);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(interval);
    };
  }, [appointments, enabled]);

  return {
    dueReminders,
    sendCustomerReminder,
    sendBookerReminder,
    dismissReminder,
    buildCustomerMessage,
    buildBookerMessage,
  };
}

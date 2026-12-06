import { useEffect, useRef } from 'react';
import { todayIso } from '../lib/utils';
import type { Lead } from '../types/crm';

/**
 * While the app is open, checks every 60 seconds for follow-ups due now
 * and fires a morning summary notification once per day if permitted.
 */
export function useFollowUpNotifier(leads: Lead[], enabled: boolean) {
  const notifiedIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    const checkFollowUps = () => {
      const today = todayIso();
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      // Morning summary once per day
      const summaryKey = `3m_morning_summary_${today}`;
      if (!localStorage.getItem(summaryKey) && now.getHours() >= 9) {
        const active = leads.filter((l) => l.stage !== 'Won' && l.stage !== 'Lost' && l.nextFollowUp);
        const overdue = active.filter((l) => (l.nextFollowUp || '') < today).length;
        const dueToday = active.filter((l) => l.nextFollowUp === today).length;
        if (overdue > 0 || dueToday > 0) {
          new Notification('3M Aundh Balewadi — Daily Summary', {
            body: `${dueToday} follow-ups today, ${overdue} overdue.`,
            icon: './pwa-192x192.png',
          });
        }
        localStorage.setItem(summaryKey, '1');
      }

      // Specific timed follow-ups due now
      for (const lead of leads) {
        if (lead.stage === 'Won' || lead.stage === 'Lost') continue;
        if (lead.nextFollowUp === today && lead.followUpTime && lead.followUpTime <= hhmm) {
          const key = `${lead.id}_${today}_${lead.followUpTime}`;
          if (!notifiedIds.current.has(key)) {
            notifiedIds.current.add(key);
            new Notification(`Follow-up due: ${lead.name}`, {
              body: `${lead.service} · ${lead.phone}`,
              icon: './pwa-192x192.png',
            });
          }
        }
      }
    };

    checkFollowUps();
    const timer = window.setInterval(checkFollowUps, 60_000);
    return () => window.clearInterval(timer);
  }, [leads, enabled]);
}

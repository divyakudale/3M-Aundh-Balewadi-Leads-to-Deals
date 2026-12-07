import React from 'react';
import { useCRMData } from '../hooks/useCRMData';
import { useAuth } from '../hooks/useAuth';
import { canViewAllLeads } from '../lib/permissions';
import { todayIso, tomorrowIso } from '../lib/utils';

interface SummaryBannerProps {
  onNavigateFollowups: (section: 'today' | 'overdue') => void;
  onNavigateAppointments: () => void;
  onOpenPublicReview?: () => void;
}

export const SummaryBanner: React.FC<SummaryBannerProps> = ({
  onNavigateFollowups,
  onNavigateAppointments,
  onOpenPublicReview,
}) => {
  const { leads, appointments, publicLeads } = useCRMData();
  const { profile } = useAuth();

  const today = todayIso();
  const tomorrow = tomorrowIso();

  const activeLeads = leads.filter((l) => l.stage !== 'Won' && l.stage !== 'Lost' && l.nextFollowUp);
  const todayCount = activeLeads.filter((l) => l.nextFollowUp === today).length;
  const overdueCount = activeLeads.filter((l) => (l.nextFollowUp || '') < today).length;
  const tomorrowAppts = appointments.filter(
    (a) => a.date === tomorrow && (a.status === 'Scheduled' || a.status === 'Postponed' || a.status === 'Preponed')
  ).length;
  const pendingPublic = canViewAllLeads(profile?.role) ? publicLeads.length : 0;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => onNavigateFollowups('today')}
          className="min-h-[36px] inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100 hover:text-red-600 dark:hover:text-red-400 transition-colors"
        >
          <span className="font-mono font-semibold tabular-nums">{todayCount}</span>
          <span>follow-ups today</span>
        </button>
        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => onNavigateFollowups('overdue')}
          className={`min-h-[36px] inline-flex items-center gap-1.5 font-medium transition-colors ${
            overdueCount > 0
              ? 'text-red-600 dark:text-red-400 hover:underline'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <span className="font-mono font-semibold tabular-nums">{overdueCount}</span>
          <span>overdue</span>
        </button>
        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
        <button
          type="button"
          onClick={onNavigateAppointments}
          className="min-h-[36px] inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
        >
          <span className="font-mono font-semibold tabular-nums">{tomorrowAppts}</span>
          <span>appointments tomorrow</span>
        </button>
      </div>

      {pendingPublic > 0 && onOpenPublicReview && (
        <button
          type="button"
          onClick={onOpenPublicReview}
          className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
        >
          <span className="font-mono tabular-nums">{pendingPublic}</span> self-registered leads need review
        </button>
      )}
    </div>
  );
};

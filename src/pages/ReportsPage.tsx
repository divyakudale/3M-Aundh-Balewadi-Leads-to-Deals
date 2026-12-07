import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chart, registerables } from 'chart.js';
import { Download } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { canViewStaffPerformance } from '../lib/permissions';
import { formatINR, formatShortDate, formatTime12h, timestampToIso, todayIso } from '../lib/utils';
import { exportRowsToExcel } from '../lib/utils';
import type { LeadFollowUp, LeadPriority } from '../types/crm';

Chart.register(...registerables);

interface FlattenedFollowUp {
  leadId: string;
  leadName: string;
  phone: string;
  service: string;
  stage: string;
  currentPriority: LeadPriority;
  fu: LeadFollowUp;
}

export const ReportsPage: React.FC = () => {
  const { profile } = useAuth();
  const { leads, quotations, payments, team, teamMap, settings } = useCRMData();

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [fuAdvisorFilter, setFuAdvisorFilter] = useState('');
  const [fuStatusFilter, setFuStatusFilter] = useState('');
  const [fuChannelFilter, setFuChannelFilter] = useState('');
  const [fuStepFilter, setFuStepFilter] = useState('');

  const funnelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const serviceCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      const d = (l.createdAtIso || '').slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [leads, dateFrom, dateTo]);

  // Helper to get revenue for a lead (from payments -> accepted quote -> budget)
  const getLeadRevenue = (leadId: string, budget?: number) => {
    const paid = payments.filter((p) => p.leadId === leadId).reduce((s, p) => s + p.amount, 0);
    if (paid > 0) return paid;
    const accQuote = quotations.find((q) => q.leadId === leadId && q.status === 'Accepted');
    if (accQuote) return accQuote.total;
    return budget || 0;
  };

  // 1. Conversion funnel
  const funnelRows = useMemo(() => {
    const stageNames = settings.stages.map((s) => s.name).filter((n) => n !== 'Lost');
    return stageNames.map((stageName, idx) => {
      const count = filteredLeads.filter((l) => {
        if (l.stage === 'Lost') return false;
        const pos = stageNames.indexOf(l.stage);
        return pos >= idx;
      }).length;
      return { stage: stageName, count };
    });
  }, [filteredLeads, settings.stages]);

  // 2. Lead source report ranked by revenue
  const sourceRows = useMemo(() => {
    const map = new Map<string, { source: string; leads: number; won: number; revenue: number }>();
    for (const l of filteredLeads) {
      const cur = map.get(l.source) || { source: l.source, leads: 0, won: 0, revenue: 0 };
      cur.leads += 1;
      if (l.stage === 'Won') {
        cur.won += 1;
        cur.revenue += getLeadRevenue(l.id, l.budget);
      }
      map.set(l.source, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredLeads, payments, quotations]);

  // 3. Lost reason report
  const lostRows = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of filteredLeads) {
      if (l.stage === 'Lost') {
        const r = l.lostReason || 'Unspecified';
        map.set(r, (map.get(r) || 0) + 1);
      }
    }
    return Array.from(map.entries()).map(([reason, count]) => ({ reason, count }));
  }, [filteredLeads]);

  // 4. Service demand
  const serviceRows = useMemo(() => {
    const map = new Map<string, { service: string; enquiries: number; won: number }>();
    for (const l of filteredLeads) {
      const cur = map.get(l.service) || { service: l.service, enquiries: 0, won: 0 };
      cur.enquiries += 1;
      if (l.stage === 'Won') cur.won += 1;
      map.set(l.service, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.enquiries - a.enquiries);
  }, [filteredLeads]);

  // 5. Monthly Target
  const monthPrefix = todayIso().slice(0, 7);
  const wonThisMonth = useMemo(() => {
    return leads.filter(
      (l) => l.stage === 'Won' && (timestampToIso(l.updatedAt) || l.createdAtIso || '').startsWith(monthPrefix)
    ).length;
  }, [leads, monthPrefix]);

  // 6. Average time to close (days)
  const closeStats = useMemo(() => {
    const wonLeads = filteredLeads.filter((l) => l.stage === 'Won');
    const calcDays = (l: typeof wonLeads[number]) => {
      const start = new Date(l.createdAtIso || Date.now()).getTime();
      const endIso = timestampToIso(l.updatedAt) || new Date().toISOString();
      const end = new Date(endIso).getTime();
      return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
    };
    const overall =
      wonLeads.length > 0
        ? Math.round(wonLeads.reduce((s, l) => s + calcDays(l), 0) / wonLeads.length)
        : 0;
    const perSource = new Map<string, { sum: number; count: number }>();
    for (const l of wonLeads) {
      const cur = perSource.get(l.source) || { sum: 0, count: 0 };
      cur.sum += calcDays(l);
      cur.count += 1;
      perSource.set(l.source, cur);
    }
    return {
      overall,
      bySource: Array.from(perSource.entries()).map(([source, v]) => ({
        source,
        avgDays: Math.round(v.sum / v.count),
      })),
    };
  }, [filteredLeads]);

  // 7. Follow-Up Details & Outcomes Report
  const allFollowUpRows = useMemo<FlattenedFollowUp[]>(() => {
    const rows: FlattenedFollowUp[] = [];
    for (const l of filteredLeads) {
      for (const fu of l.followUps || []) {
        rows.push({
          leadId: l.id,
          leadName: l.name,
          phone: l.phone,
          service: l.service,
          stage: l.stage,
          currentPriority: l.priority,
          fu,
        });
      }
    }
    return rows.sort((a, b) => (b.fu.at || '').localeCompare(a.fu.at || ''));
  }, [filteredLeads]);

  const followUpMetrics = useMemo(() => {
    let done = 0;
    let pending = 0;
    let storeVisits = 0;
    let calls = 0;
    let upgradedToHot = 0;
    const byStep = new Map<number, { step: number; total: number; done: number; pending: number }>();
    const byAdvisor = new Map<string, { advisor: string; total: number; done: number; pending: number; visits: number }>();

    for (const row of allFollowUpRows) {
      const { fu } = row;
      if (fu.status === 'Done') done += 1;
      else pending += 1;

      if (fu.channel === 'Store Visit') storeVisits += 1;
      if (fu.channel === 'Call') calls += 1;
      if (fu.leadTypeBefore && fu.leadTypeAfter === 'Hot' && fu.leadTypeBefore !== 'Hot') {
        upgradedToHot += 1;
      }

      const stepKey = Math.min(5, Math.max(1, fu.stepNumber || 1));
      const sEntry = byStep.get(stepKey) || { step: stepKey, total: 0, done: 0, pending: 0 };
      sEntry.total += 1;
      if (fu.status === 'Done') sEntry.done += 1;
      else sEntry.pending += 1;
      byStep.set(stepKey, sEntry);

      const adv = fu.attendedBy || fu.byName || 'Unassigned';
      const aEntry = byAdvisor.get(adv) || { advisor: adv, total: 0, done: 0, pending: 0, visits: 0 };
      aEntry.total += 1;
      if (fu.status === 'Done') aEntry.done += 1;
      else aEntry.pending += 1;
      if (fu.channel === 'Store Visit') aEntry.visits += 1;
      byAdvisor.set(adv, aEntry);
    }

    return {
      total: allFollowUpRows.length,
      done,
      pending,
      storeVisits,
      calls,
      upgradedToHot,
      byStep: [1, 2, 3, 4, 5].map(
        (n) => byStep.get(n) || { step: n, total: 0, done: 0, pending: 0 }
      ),
      byAdvisor: Array.from(byAdvisor.values()).sort((a, b) => b.total - a.total),
    };
  }, [allFollowUpRows]);

  const filteredFollowUpRows = useMemo(() => {
    return allFollowUpRows.filter(({ fu }) => {
      if (fuAdvisorFilter && (fu.attendedBy || fu.byName || '') !== fuAdvisorFilter) return false;
      if (fuStatusFilter && fu.status !== fuStatusFilter) return false;
      if (fuChannelFilter && fu.channel !== fuChannelFilter) return false;
      if (fuStepFilter && String(fu.stepNumber) !== fuStepFilter) return false;
      return true;
    });
  }, [allFollowUpRows, fuAdvisorFilter, fuStatusFilter, fuChannelFilter, fuStepFilter]);

  const followUpAdvisors = useMemo(() => {
    const set = new Set<string>(settings.advisors || []);
    for (const r of allFollowUpRows) {
      if (r.fu.attendedBy) set.add(r.fu.attendedBy);
    }
    return Array.from(set);
  }, [settings.advisors, allFollowUpRows]);

  // 8. Staff Performance (Owner only)
  const staffRows = useMemo(() => {
    if (!canViewStaffPerformance(profile?.role)) return [];
    const today = todayIso();
    return team.map((m) => {
      const handled = filteredLeads.filter((l) => l.assignedTo === m.uid);
      const won = handled.filter((l) => l.stage === 'Won').length;
      const onTime = handled.filter(
        (l) => l.stage !== 'Won' && l.stage !== 'Lost' && (!l.nextFollowUp || l.nextFollowUp >= today)
      ).length;
      return {
        name: m.name,
        role: m.role,
        handled: handled.length,
        onTime,
        won,
      };
    });
  }, [filteredLeads, profile?.role, team]);

  // Render Chart.js canvases
  useEffect(() => {
    const charts: Chart[] = [];
    if (funnelCanvasRef.current) {
      charts.push(
        new Chart(funnelCanvasRef.current, {
          type: 'bar',
          data: {
            labels: funnelRows.map((r) => r.stage),
            datasets: [
              {
                label: 'Leads Reached',
                data: funnelRows.map((r) => r.count),
                backgroundColor: '#DC2626',
                borderRadius: 6,
              },
            ],
          },
          options: { responsive: true, plugins: { legend: { display: false } } },
        })
      );
    }

    if (sourceCanvasRef.current) {
      charts.push(
        new Chart(sourceCanvasRef.current, {
          type: 'bar',
          data: {
            labels: sourceRows.map((r) => r.source),
            datasets: [
              {
                label: 'Revenue (INR)',
                data: sourceRows.map((r) => r.revenue),
                backgroundColor: '#0F172A',
                borderRadius: 6,
              },
            ],
          },
          options: { responsive: true, plugins: { legend: { display: false } } },
        })
      );
    }

    if (lostCanvasRef.current) {
      charts.push(
        new Chart(lostCanvasRef.current, {
          type: 'doughnut',
          data: {
            labels: lostRows.length ? lostRows.map((r) => r.reason) : ['No lost leads'],
            datasets: [
              {
                data: lostRows.length ? lostRows.map((r) => r.count) : [1],
                backgroundColor: ['#DC2626', '#D97706', '#2563EB', '#64748B', '#94A3B8'],
              },
            ],
          },
          options: { responsive: true },
        })
      );
    }

    if (serviceCanvasRef.current) {
      charts.push(
        new Chart(serviceCanvasRef.current, {
          type: 'bar',
          data: {
            labels: serviceRows.slice(0, 6).map((r) => r.service.slice(0, 22)),
            datasets: [
              { label: 'Enquiries', data: serviceRows.slice(0, 6).map((r) => r.enquiries), backgroundColor: '#64748B' },
              { label: 'Won', data: serviceRows.slice(0, 6).map((r) => r.won), backgroundColor: '#16A34A' },
            ],
          },
          options: { responsive: true },
        })
      );
    }

    return () => {
      charts.forEach((c) => c.destroy());
    };
  }, [funnelRows, sourceRows, lostRows, serviceRows]);

  const exportReportsExcel = () => {
    exportRowsToExcel(
      sourceRows.map((r) => ({
        Source: r.source,
        Leads: r.leads,
        Won_Deals: r.won,
        Revenue_INR: r.revenue,
      })),
      'SourceRevenue',
      `3M_Aundh_Balewadi_Reports_${todayIso()}.xlsx`
    );
  };

  const exportFollowUpReportExcel = () => {
    exportRowsToExcel(
      filteredFollowUpRows.map(({ leadName, phone, service, stage, fu }) => ({
        Customer: leadName,
        Mobile: phone,
        Service: service,
        Stage: stage,
        FollowUp_No: `#${fu.stepNumber}`,
        Channel: fu.channel,
        Status: fu.status,
        Date: fu.scheduledDate,
        Time: formatTime12h(fu.scheduledTime),
        Attended_By: fu.attendedBy || fu.byName,
        Discussion_What_Happened: fu.whatHappened || '',
        Discount_Update: fu.discountUpdate || '',
        Lead_Type_Before: fu.leadTypeBefore || '',
        Lead_Type_After: fu.leadTypeAfter || '',
        Next_FollowUp_Date: fu.nextFollowUpDate || '',
        Next_FollowUp_Time: formatTime12h(fu.nextFollowUpTime),
      })),
      'FollowUpReport',
      `3M_Aundh_Balewadi_FollowUp_Report_${todayIso()}.xlsx`
    );
  };

  const targetPct = Math.min(100, Math.round((wonThisMonth / Math.max(1, settings.monthlyTarget)) * 100));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Studio Reports &amp; Analytics
          </h1>
          <p className="text-xs text-slate-500">
            Computed from live leads, quotations &amp; payments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="date" aria-label="From date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs" />
          <input type="date" aria-label="To date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs" />
          <button
            type="button"
            onClick={exportReportsExcel}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>
      </div>

      {/* Monthly Target & Avg Time to Close */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Monthly Won Deals Target</h2>
            <span className="font-mono text-sm font-bold tabular-nums">
              {wonThisMonth} / {settings.monthlyTarget} ({targetPct}%)
            </span>
          </div>
          <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-600 transition-all" style={{ width: `${targetPct}%` }} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Average Time to Close</h2>
            <span className="font-mono text-lg font-bold tabular-nums">{closeStats.overall} days</span>
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-slate-500">
            {closeStats.bySource.map((s) => (
              <span key={s.source}>{s.source}: <strong className="font-mono">{s.avgDays}d</strong></span>
            ))}
          </div>
        </div>
      </div>

      {/* Charts + Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">1. Conversion Funnel</h2>
          <canvas ref={funnelCanvasRef} height={180} />
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-1.5 text-left">Stage</th>
                <th className="py-1.5 text-right">Count</th>
                <th className="py-1.5 text-right">Drop-off</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {funnelRows.map((row, idx) => {
                const prev = idx > 0 ? funnelRows[idx - 1].count : row.count;
                const drop = prev > 0 && idx > 0 ? Math.round(((prev - row.count) / prev) * 100) : 0;
                return (
                  <tr key={row.stage}>
                    <td className="py-1.5 font-medium">{row.stage}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{row.count}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-500">
                      {idx === 0 ? '—' : `${drop}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">2. Lead Source Revenue Ranking</h2>
          <canvas ref={sourceCanvasRef} height={180} />
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-1.5 text-left">Source</th>
                <th className="py-1.5 text-right">Leads</th>
                <th className="py-1.5 text-right">Won</th>
                <th className="py-1.5 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sourceRows.map((r) => (
                <tr key={r.source}>
                  <td className="py-1.5 font-medium">{r.source}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{r.leads}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{r.won}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums font-semibold">{formatINR(r.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">3. Lost Reasons</h2>
          <div className="max-w-[260px] mx-auto">
            <canvas ref={lostCanvasRef} />
          </div>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {lostRows.map((r) => (
                <tr key={r.reason}>
                  <td className="py-1.5 font-medium">{r.reason}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">4. Service Demand</h2>
          <canvas ref={serviceCanvasRef} height={180} />
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-1.5 text-left">Service</th>
                <th className="py-1.5 text-right">Enquiries</th>
                <th className="py-1.5 text-right">Won</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {serviceRows.map((r) => (
                <tr key={r.service}>
                  <td className="py-1.5 font-medium truncate max-w-[200px]">{r.service}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{r.enquiries}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{r.won}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Follow-Up Details & Outcomes Report */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              5. Follow-Up Details &amp; Outcomes Report (Calls, Store Visits &amp; Lead Type Updates)
            </h2>
            <p className="text-xs text-slate-500">
              Detailed log of every customer follow-up (#1 to #5), discount updates, and advisor activity
            </p>
          </div>
          <button
            type="button"
            onClick={exportFollowUpReportExcel}
            className="min-h-[38px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export Follow-Up Report (.xlsx)
          </button>
        </div>

        {/* Follow-up KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-slate-500 block">Total Logged</span>
            <strong className="font-mono text-lg">{followUpMetrics.total}</strong>
          </div>
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3">
            <span className="text-emerald-700 dark:text-emerald-300 block">Done</span>
            <strong className="font-mono text-lg text-emerald-700 dark:text-emerald-300">{followUpMetrics.done}</strong>
          </div>
          <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20 p-3">
            <span className="text-amber-700 dark:text-amber-300 block">Pending</span>
            <strong className="font-mono text-lg text-amber-700 dark:text-amber-300">{followUpMetrics.pending}</strong>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-slate-500 block">Calls</span>
            <strong className="font-mono text-lg">{followUpMetrics.calls}</strong>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-slate-500 block">Store Visits</span>
            <strong className="font-mono text-lg">{followUpMetrics.storeVisits}</strong>
          </div>
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/40 dark:bg-red-950/20 p-3">
            <span className="text-red-700 dark:text-red-300 block">Upgraded → Hot</span>
            <strong className="font-mono text-lg text-red-700 dark:text-red-300">{followUpMetrics.upgradedToHot}</strong>
          </div>
        </div>

        {/* By Step #1..#5 and By Advisor */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-500">By Follow-Up Step (#1–#5)</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 text-left">Step</th>
                  <th className="py-1.5 text-right">Total</th>
                  <th className="py-1.5 text-right">Done</th>
                  <th className="py-1.5 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {followUpMetrics.byStep.map((s) => (
                  <tr key={s.step}>
                    <td className="py-1.5 font-mono font-semibold">Follow-Up #{s.step}</td>
                    <td className="py-1.5 text-right font-mono">{s.total}</td>
                    <td className="py-1.5 text-right font-mono text-emerald-600">{s.done}</td>
                    <td className="py-1.5 text-right font-mono text-amber-600">{s.pending}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-500">By Attended Advisor</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 text-left">Advisor</th>
                  <th className="py-1.5 text-right">Total</th>
                  <th className="py-1.5 text-right">Done</th>
                  <th className="py-1.5 text-right">Pending</th>
                  <th className="py-1.5 text-right">Store Visits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {followUpMetrics.byAdvisor.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-3 text-center text-slate-400">No follow-ups logged yet.</td>
                  </tr>
                ) : (
                  followUpMetrics.byAdvisor.map((a) => (
                    <tr key={a.advisor}>
                      <td className="py-1.5 font-semibold">{a.advisor}</td>
                      <td className="py-1.5 text-right font-mono">{a.total}</td>
                      <td className="py-1.5 text-right font-mono text-emerald-600">{a.done}</td>
                      <td className="py-1.5 text-right font-mono text-amber-600">{a.pending}</td>
                      <td className="py-1.5 text-right font-mono">{a.visits}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Follow-Up Filter Bar + Table */}
        <div className="flex flex-wrap gap-2">
          <select value={fuAdvisorFilter} onChange={(e) => setFuAdvisorFilter(e.target.value)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Advisors</option>
            {followUpAdvisors.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select value={fuStatusFilter} onChange={(e) => setFuStatusFilter(e.target.value)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Status</option>
            <option value="Done">Done</option>
            <option value="Pending">Pending</option>
          </select>
          <select value={fuChannelFilter} onChange={(e) => setFuChannelFilter(e.target.value)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Channels</option>
            <option value="Call">Call</option>
            <option value="Store Visit">Store Visit</option>
            <option value="WhatsApp">WhatsApp</option>
            <option value="Video Call">Video Call</option>
            <option value="Other">Other</option>
          </select>
          <select value={fuStepFilter} onChange={(e) => setFuStepFilter(e.target.value)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Follow-Up Steps</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={String(n)}>Follow-Up #{n}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2 text-left">Customer</th>
                <th className="py-2 px-2 text-left">FU # &amp; Mode</th>
                <th className="py-2 px-2 text-left">Status</th>
                <th className="py-2 px-2 text-left">Date / Advisor</th>
                <th className="py-2 px-2 text-left">What Happened / Discussion</th>
                <th className="py-2 px-2 text-left">Discount Update</th>
                <th className="py-2 px-2 text-left">Lead Type</th>
                <th className="py-2 px-2 text-left">Next Follow-Up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredFollowUpRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-4 text-center text-slate-400">
                    No follow-up logs match this filter.
                  </td>
                </tr>
              ) : (
                filteredFollowUpRows.slice(0, 100).map(({ leadId, leadName, phone, fu }) => (
                  <tr key={`${leadId}_${fu.id}`}>
                    <td className="py-2 px-2">
                      <div className="font-semibold text-slate-900 dark:text-white">{leadName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{phone}</div>
                    </td>
                    <td className="py-2 px-2">
                      <span className="font-mono font-bold">#{fu.stepNumber}</span> · {fu.channel}
                    </td>
                    <td className="py-2 px-2">
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          fu.status === 'Done'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {fu.status}
                      </span>
                    </td>
                    <td className="py-2 px-2">
                      <div className="font-mono">{formatShortDate(fu.scheduledDate)} {formatTime12h(fu.scheduledTime)}</div>
                      <div className="text-slate-500">{fu.attendedBy || fu.byName}</div>
                    </td>
                    <td className="py-2 px-2 max-w-[240px]">
                      <div className="line-clamp-2 text-slate-700 dark:text-slate-200">{fu.whatHappened || '—'}</div>
                    </td>
                    <td className="py-2 px-2">{fu.discountUpdate || '—'}</td>
                    <td className="py-2 px-2 font-medium">
                      {fu.leadTypeBefore && fu.leadTypeAfter && fu.leadTypeBefore !== fu.leadTypeAfter
                        ? `${fu.leadTypeBefore} → ${fu.leadTypeAfter}`
                        : fu.leadTypeAfter || '—'}
                    </td>
                    <td className="py-2 px-2 font-mono">
                      {fu.nextFollowUpDate ? `${formatShortDate(fu.nextFollowUpDate)} ${formatTime12h(fu.nextFollowUpTime)}`.trim() : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Staff Performance (Owner only) */}
      {canViewStaffPerformance(profile?.role) && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">6. Staff Performance (Owner Only)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  <th className="py-2 text-left">Team Member</th>
                  <th className="py-2 text-left">Role</th>
                  <th className="py-2 text-right">Leads Handled</th>
                  <th className="py-2 text-right">On-Time Follow-ups</th>
                  <th className="py-2 text-right">Won Deals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staffRows.map((s) => (
                  <tr key={teamMap[s.name] || s.name}>
                    <td className="py-2 font-semibold">{s.name}</td>
                    <td className="py-2 capitalize text-slate-500">{s.role}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{s.handled}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{s.onTime}</td>
                    <td className="py-2 text-right font-mono tabular-nums font-bold text-emerald-600">{s.won}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { Download, Filter, GitMerge, Search, Upload, X } from 'lucide-react';
import { BulkImportModal } from '../components/BulkImportModal';
import { MergeLeadsModal } from '../components/MergeLeadsModal';
import { SummaryBanner } from '../components/SummaryBanner';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { DEFAULT_ADVISORS, LEAD_SOURCES } from '../lib/defaults';
import { db } from '../lib/firebase';
import { canAssignLeads, canViewAllLeads } from '../lib/permissions';
import { exportLeadsToExcel, formatSegmentLabel, formatShortDate } from '../lib/utils';
import type { Lead, PublicLead } from '../types/crm';

interface LeadsPageProps {
  onOpenLead: (leadId: string) => void;
  onNavigateFollowups: (section: 'today' | 'overdue') => void;
  onNavigateAppointments: () => void;
  onConvertPublicLead: (publicLead: PublicLead) => void;
}

export const LeadsPage: React.FC<LeadsPageProps> = ({
  onOpenLead,
  onNavigateFollowups,
  onNavigateAppointments,
  onConvertPublicLead,
}) => {
  const { profile } = useAuth();
  const { leads, publicLeads, team, teamMap, settings, loading } = useCRMData();

  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [stageFilter, setStageFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState(
    !canViewAllLeads(profile?.role) && profile?.uid ? profile.uid : ''
  );
  const [attendedByFilter, setAttendedByFilter] = useState('');
  const [fuStatusFilter, setFuStatusFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'followup' | 'name' | 'score'>('newest');

  const [showImport, setShowImport] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const [showPublicReview, setShowPublicReview] = useState(false);

  const advisorOptions = useMemo(() => {
    const base = settings.advisors && settings.advisors.length > 0 ? settings.advisors : DEFAULT_ADVISORS;
    const set = new Set<string>(base);
    for (const l of leads) {
      if (l.attendedBy) set.add(l.attendedBy);
    }
    return Array.from(set);
  }, [settings.advisors, leads]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      for (const tag of l.tags || []) set.add(tag);
    }
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const res = leads.filter((l) => {
      if (q) {
        const carText = `${l.car?.make || ''} ${l.car?.model || ''} ${l.car?.segment || ''}`.toLowerCase();
        const hit =
          l.name.toLowerCase().includes(q) ||
          l.phone.includes(q) ||
          carText.includes(q) ||
          l.service.toLowerCase().includes(q) ||
          (l.attendedBy || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (stageFilter && l.stage !== stageFilter) return false;
      if (priorityFilter && l.priority !== priorityFilter) return false;
      if (serviceFilter && !l.service.toLowerCase().includes(serviceFilter.toLowerCase())) return false;
      if (sourceFilter && l.source !== sourceFilter) return false;
      if (assigneeFilter && l.assignedTo !== assigneeFilter) return false;
      if (attendedByFilter && (l.attendedBy || '') !== attendedByFilter) return false;
      if (fuStatusFilter && (l.followUpStatus || 'Pending') !== fuStatusFilter) return false;
      if (tagFilter && !(l.tags || []).includes(tagFilter)) return false;
      if (dateFrom && (l.createdAtIso || '').slice(0, 10) < dateFrom) return false;
      if (dateTo && (l.createdAtIso || '').slice(0, 10) > dateTo) return false;
      return true;
    });

    res.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'score') return (b.score || 0) - (a.score || 0);
      if (sortBy === 'followup') {
        return (a.nextFollowUp || '9999-12-31').localeCompare(b.nextFollowUp || '9999-12-31');
      }
      return (b.createdAtIso || '').localeCompare(a.createdAtIso || '');
    });

    return res;
  }, [
    leads,
    search,
    stageFilter,
    priorityFilter,
    serviceFilter,
    sourceFilter,
    assigneeFilter,
    attendedByFilter,
    fuStatusFilter,
    tagFilter,
    dateFrom,
    dateTo,
    sortBy,
  ]);

  const handleExportExcel = () => {
    exportLeadsToExcel(filteredLeads, teamMap);
    if (profile) {
      void logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'export_excel',
        entity: 'lead',
        entityId: 'filtered',
        summary: `Exported ${filteredLeads.length} leads to Excel`,
      });
    }
  };

  const dismissPublicLead = async (id: string) => {
    await updateDoc(doc(db, 'publicLeads', id), { status: 'Dismissed' });
  };

  const priorityBadgeClass = (p: Lead['priority']) => {
    if (p === 'Hot') return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900';
    if (p === 'Warm') return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900';
    return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900';
  };

  return (
    <div>
      <SummaryBanner
        onNavigateFollowups={onNavigateFollowups}
        onNavigateAppointments={onNavigateAppointments}
        onOpenPublicReview={() => setShowPublicReview(true)}
      />

      {/* Search & Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, car, service, advisor..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
              showFilters
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
          </button>

          <select
            aria-label="Sort leads"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium"
          >
            <option value="newest">Sort: Newest</option>
            <option value="followup">Sort: Follow-up Date</option>
            <option value="score">Sort: Lead Score</option>
            <option value="name">Sort: Name</option>
          </select>

          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Excel</span>
          </button>

          {canAssignLeads(profile?.role) && (
            <>
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Import</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMerge(true)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Merge</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable Filter Grid */}
      {showFilters && (
        <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Stages</option>
            {settings.stages.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>

          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Lead Types</option>
            <option value="Hot">Hot</option>
            <option value="Warm">Warm</option>
            <option value="Cold">Cold</option>
          </select>

          <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Services</option>
            {settings.services.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>

          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Sources</option>
            {LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>

          <select value={attendedByFilter} onChange={(e) => setAttendedByFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Advisors</option>
            {advisorOptions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>

          <select value={fuStatusFilter} onChange={(e) => setFuStatusFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Follow-up Status</option>
            <option value="Pending">Pending</option>
            <option value="Done">Done</option>
          </select>

          {canViewAllLeads(profile?.role) && (
            <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
              <option value="">All CRM Logins</option>
              {team.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
            </select>
          )}

          <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs">
            <option value="">All Tags</option>
            {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>

          <input type="date" aria-label="Created from" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs" />
          <input type="date" aria-label="Created to" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs" />

          <button
            type="button"
            onClick={() => {
              setStageFilter('');
              setPriorityFilter('');
              setServiceFilter('');
              setSourceFilter('');
              setAssigneeFilter('');
              setAttendedByFilter('');
              setFuStatusFilter('');
              setTagFilter('');
              setDateFrom('');
              setDateTo('');
            }}
            className="text-xs font-semibold text-red-600 text-left px-1"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Result Count */}
      <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
        <span>
          Showing <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{filteredLeads.length}</strong> leads
        </span>
      </div>

      {/* Loading / Empty */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No leads match this filter.</p>
          <p className="mt-1 text-xs text-slate-500">Add a new lead with the + button or clear active filters.</p>
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="lg:hidden space-y-2.5">
            {filteredLeads.map((lead) => {
              const carText = [lead.car?.make, lead.car?.model].filter(Boolean).join(' ');
              const segLabel = lead.car?.segment ? formatSegmentLabel(lead.car.segment) : '';
              const fuCount = (lead.followUps || []).length;
              const fuStatus = lead.followUpStatus || 'Pending';
              const lastNote = lead.notes && lead.notes.length > 0 ? lead.notes[lead.notes.length - 1].text : '';
              return (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => onOpenLead(lead.id)}
                  className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{lead.name}</div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                        <span className="font-mono tabular-nums">{lead.phone}</span>
                        {carText && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {carText}
                              {segLabel ? ` (${segLabel})` : ''}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${priorityBadgeClass(lead.priority)}`}>
                      {lead.priority}
                    </span>
                  </div>

                  <div className="mt-2 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium text-slate-800 dark:text-slate-100">{lead.stage}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[200px]">{lead.service}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      FU #{Math.max(1, fuCount)} ({fuStatus}) {formatShortDate(lead.nextFollowUp)}
                    </span>
                  </div>

                  {(lead.attendedBy || lead.discountGiven) && (
                    <div className="mt-1 text-[11px] text-slate-500 flex flex-wrap gap-x-3">
                      {lead.attendedBy && <span>Advisor: <strong>{lead.attendedBy}</strong></span>}
                      {lead.discountGiven && <span>Discount: <strong>{lead.discountGiven}</strong></span>}
                    </div>
                  )}

                  {lastNote && (
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {lastNote}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-semibold">Lead</th>
                  <th className="py-3 px-4 font-semibold">Vehicle, Segment &amp; Service</th>
                  <th className="py-3 px-4 font-semibold">Stage</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Follow-up</th>
                  <th className="py-3 px-4 font-semibold">Discount</th>
                  <th className="py-3 px-4 font-semibold">Attended By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLeads.map((lead) => {
                  const carText = [lead.car?.make, lead.car?.model].filter(Boolean).join(' ') || '—';
                  const segLabel = lead.car?.segment ? formatSegmentLabel(lead.car.segment) : '';
                  const fuCount = (lead.followUps || []).length;
                  const fuStatus = lead.followUpStatus || 'Pending';
                  return (
                    <tr
                      key={lead.id}
                      onClick={() => onOpenLead(lead.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{lead.name}</div>
                        <div className="text-xs font-mono tabular-nums text-slate-500">
                          {lead.phone} · {lead.source}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800 dark:text-slate-200">
                          {carText} {segLabel ? <span className="text-xs text-slate-500">({segLabel})</span> : null}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[240px]">{lead.service}</div>
                      </td>
                      <td className="py-3 px-4 font-medium">{lead.stage}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${priorityBadgeClass(lead.priority)}`}>
                          {lead.priority}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-mono tabular-nums">{formatShortDate(lead.nextFollowUp)}</div>
                        <div className={`text-[11px] font-semibold ${fuStatus === 'Done' ? 'text-emerald-600' : 'text-amber-600'}`}>
                          FU #{Math.max(1, fuCount)} · {fuStatus}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {lead.discountGiven || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {lead.attendedBy || teamMap[lead.assignedTo] || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Public Leads Review Modal */}
      {showPublicReview && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-semibold">Self-Registered Enquiries ({publicLeads.length})</h3>
              <button type="button" onClick={() => setShowPublicReview(false)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            {publicLeads.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No pending public enquiries.</p>
            ) : (
              publicLeads.map((pl) => (
                <div key={pl.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{pl.name}</span>
                    <span className="font-mono text-xs text-slate-500">{pl.phone}</span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {pl.service} {pl.car ? `· ${pl.car}` : ''}
                  </div>
                  {pl.message && <p className="text-xs text-slate-500">{pl.message}</p>}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPublicReview(false);
                        onConvertPublicLead(pl);
                      }}
                      className="flex-1 min-h-[40px] rounded-lg bg-red-600 text-white text-xs font-semibold"
                    >
                      Convert to Lead
                    </button>
                    <button
                      type="button"
                      onClick={() => void dismissPublicLead(pl.id)}
                      className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {showImport && <BulkImportModal onClose={() => setShowImport(false)} />}
      {showMerge && <MergeLeadsModal onClose={() => setShowMerge(false)} />}
    </div>
  );
};

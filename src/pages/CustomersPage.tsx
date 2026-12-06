import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Gift, MessageSquare, Plus, Star, Wrench, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { addDaysIso, formatINR, formatShortDate, todayIso } from '../lib/utils';
import { fillTemplate, openWhatsAppChat } from '../lib/whatsapp';
import type { Customer, CustomerService } from '../types/crm';

export const CustomersPage: React.FC = () => {
  const { profile } = useAuth();
  const { customers, referrals, settings, refreshCustomersAndReferrals } = useCRMData();

  const [tab, setTab] = useState<'list' | 'reminders' | 'wishes' | 'referrals'>('list');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [servicesMap, setServicesMap] = useState<Record<string, CustomerService[]>>({});

  // Log completed service modal
  const [logServiceModal, setLogServiceModal] = useState<Customer | null>(null);
  const [svcName, setSvcName] = useState(settings.services[0]?.name || '');
  const [svcCar, setSvcCar] = useState('');
  const [svcAmount, setSvcAmount] = useState('');
  const [svcDate, setSvcDate] = useState(todayIso());
  const [svcDueMonths, setSvcDueMonths] = useState(6);

  // Wishes multi-select queue
  const [wishSelected, setWishSelected] = useState<string[]>([]);
  const [wishMessage, setWishMessage] = useState(settings.templates.wishes || '');

  useEffect(() => {
    const loadAllServices = async () => {
      if (!profile?.active || customers.length === 0) return;
      const map: Record<string, CustomerService[]> = {};
      await Promise.all(
        customers.slice(0, 80).map(async (c) => {
          try {
            const snap = await getDocs(query(collection(db, 'customers', c.id, 'services'), limit(30)));
            const list: CustomerService[] = [];
            snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<CustomerService, 'id'>) }));
            map[c.id] = list;
          } catch {
            map[c.id] = [];
          }
        })
      );
      setServicesMap(map);
    };
    void loadAllServices();
  }, [customers, profile?.active]);

  const dueReminders = customers.flatMap((c) => {
    const svcs = servicesMap[c.id] || [];
    const cutoff = addDaysIso(30, todayIso());
    return svcs
      .filter((s) => s.nextServiceDue && !s.reminderSent && s.nextServiceDue <= cutoff)
      .map((s) => ({ customer: c, service: s }));
  });

  const handleLogService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logServiceModal) return;
    const amt = Number(svcAmount) || 0;
    const dueDate = svcDueMonths > 0 ? addDaysIso(svcDueMonths * 30, svcDate) : '';

    try {
      await addDoc(collection(db, 'customers', logServiceModal.id, 'services'), {
        date: svcDate,
        service: svcName,
        car: svcCar.trim() || `${logServiceModal.cars[0]?.make || ''} ${logServiceModal.cars[0]?.model || ''}`.trim() || 'Vehicle',
        amount: amt,
        nextServiceDue: dueDate,
        reminderSent: false,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'customers', logServiceModal.id), {
        totalSpent: increment(amt),
        updatedAt: serverTimestamp(),
      });
      await refreshCustomersAndReferrals();
      setLogServiceModal(null);
      setSvcAmount('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `customers/${logServiceModal.id}/services`);
    }
  };

  const sendReviewRequest = (c: Customer) => {
    const car = c.cars[0] ? `${c.cars[0].make} ${c.cars[0].model}`.trim() : 'your vehicle';
    const msg = fillTemplate(settings.templates.review_request || '', {
      name: c.name,
      car,
      link: settings.studio.reviewLink,
      studio: settings.studio.name,
    });
    openWhatsAppChat(c.phone, msg);
  };

  const sendReminder = async (customer: Customer, service: CustomerService) => {
    const msg = fillTemplate(settings.templates.service_reminder || '', {
      name: customer.name,
      car: service.car || 'your vehicle',
      service: service.service,
      studio: settings.studio.name,
    });
    openWhatsAppChat(customer.phone, msg);
    await updateDoc(doc(db, 'customers', customer.id, 'services', service.id), {
      reminderSent: true,
    });
    setServicesMap((prev) => ({
      ...prev,
      [customer.id]: (prev[customer.id] || []).map((s) =>
        s.id === service.id ? { ...s, reminderSent: true } : s
      ),
    }));
  };

  const sendNextWish = () => {
    if (wishSelected.length === 0) return;
    const [nextId, ...rest] = wishSelected;
    const cust = customers.find((c) => c.id === nextId);
    if (cust) {
      const msg = fillTemplate(wishMessage, {
        name: cust.name,
        studio: settings.studio.name,
      });
      openWhatsAppChat(cust.phone, msg);
    }
    setWishSelected(rest);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Customers &amp; Retention
          </h1>
          <p className="text-xs text-slate-500">
            Service history, maintenance reminders, wishes &amp; referrals
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'list', label: `Customers (${customers.length})` },
            { id: 'reminders', label: `Reminders (${dueReminders.length})` },
            { id: 'wishes', label: 'Wishes' },
            { id: 'referrals', label: `Referrals (${referrals.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'list' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {customers.length === 0 ? (
            <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No customers yet. Moving a lead to &ldquo;Won&rdquo; automatically creates a customer profile.
            </div>
          ) : (
            customers.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => setSelectedCustomer(c)} className="text-left">
                    <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                    <div className="text-xs font-mono text-slate-500">{c.phone}</div>
                  </button>
                  <span className="font-mono text-sm font-bold tabular-nums text-emerald-600">
                    {formatINR(c.totalSpent)}
                  </span>
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {c.cars.map((car) => `${car.make} ${car.model}`).join(', ') || 'Vehicle not specified'}
                  {c.birthday ? ` · Birthday ${formatShortDate(c.birthday)}` : ''}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setLogServiceModal(c)}
                    className="flex-1 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Wrench className="w-3.5 h-3.5" /> Log Service
                  </button>
                  <button
                    type="button"
                    onClick={() => sendReviewRequest(c)}
                    className="flex-1 min-h-[40px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Star className="w-3.5 h-3.5" /> Review Link
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'reminders' && (
        <div className="space-y-3">
          {dueReminders.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No maintenance reminders due within the next 30 days.
            </div>
          ) : (
            dueReminders.map(({ customer, service }) => (
              <div key={`${customer.id}_${service.id}`} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sm">{customer.name} · {service.car}</div>
                  <div className="text-xs text-slate-500">
                    {service.service} · Due {formatShortDate(service.nextServiceDue)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void sendReminder(customer, service)}
                  className="min-h-[42px] px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" /> Send Reminder
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'wishes' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Greeting Template</label>
            <textarea
              rows={2}
              value={wishMessage}
              onChange={(e) => setWishMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-sm"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Select customers below to open WhatsApp one by one ({wishSelected.length} queued)
            </span>
            <button
              type="button"
              disabled={wishSelected.length === 0}
              onClick={sendNextWish}
              className="min-h-[42px] px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
            >
              Send Next ({wishSelected.length})
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
            {customers.map((c) => {
              const checked = wishSelected.includes(c.id);
              return (
                <label key={c.id} className="flex items-center justify-between py-2.5 cursor-pointer text-sm">
                  <div>
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 text-xs text-slate-500 font-mono">{c.phone}</span>
                    {c.birthday && <span className="ml-2 text-xs text-amber-600">Bday {formatShortDate(c.birthday)}</span>}
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setWishSelected((prev) =>
                        checked ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                      )
                    }
                    className="w-5 h-5 accent-red-600"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'referrals' && (
        <div className="space-y-2.5">
          {referrals.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No referrals tracked yet. Select &ldquo;Referred by Customer&rdquo; when adding a lead.
            </div>
          ) : (
            referrals.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sm flex items-center gap-2">
                    <Gift className="w-4 h-4 text-red-600" />
                    <span>{r.referrerName || 'Customer'} → {r.referredName || 'Lead'}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Lead Status: <strong>{r.status}</strong>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={r.rewardGiven}
                    onChange={(e) =>
                      void updateDoc(doc(db, 'referrals', r.id), {
                        rewardGiven: e.target.checked,
                      })
                    }
                    className="w-5 h-5 accent-emerald-600"
                  />
                  <span>Reward Given</span>
                </label>
              </div>
            ))
          )}
        </div>
      )}

      {/* Customer Detail Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">{selectedCustomer.name}</h3>
                <p className="text-xs font-mono text-slate-500">{selectedCustomer.phone}</p>
              </div>
              <button type="button" onClick={() => setSelectedCustomer(null)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Birthday (for Wishes)</label>
              <input
                type="date"
                value={selectedCustomer.birthday || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  void updateDoc(doc(db, 'customers', selectedCustomer.id), {
                    birthday: val,
                    updatedAt: serverTimestamp(),
                  });
                  setSelectedCustomer({ ...selectedCustomer, birthday: val });
                }}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Service History</h4>
              <div className="space-y-2">
                {(servicesMap[selectedCustomer.id] || []).map((s) => (
                  <div key={s.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs flex justify-between">
                    <div>
                      <div className="font-semibold">{s.service}</div>
                      <div className="text-slate-500">{s.car} · {formatShortDate(s.date)}</div>
                    </div>
                    <div className="font-mono font-bold">{formatINR(s.amount)}</div>
                  </div>
                ))}
                {(servicesMap[selectedCustomer.id] || []).length === 0 && (
                  <p className="text-xs text-slate-500">No services logged yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Log Service Modal */}
      {logServiceModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Log Service — {logServiceModal.name}</h3>
              <button type="button" onClick={() => setLogServiceModal(null)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleLogService} className="space-y-3">
              <select value={svcName} onChange={(e) => setSvcName(e.target.value)} className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm">
                {settings.services.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
              <input type="text" value={svcCar} onChange={(e) => setSvcCar(e.target.value)} placeholder="Vehicle (e.g. Creta MH12AB1234)" className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" required min={0} value={svcAmount} onChange={(e) => setSvcAmount(e.target.value)} placeholder="Amount (INR)" className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
                <input type="date" value={svcDate} onChange={(e) => setSvcDate(e.target.value)} className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs mb-1">Next Maintenance Due (months)</label>
                <input type="number" min={0} max={36} value={svcDueMonths} onChange={(e) => setSvcDueMonths(Number(e.target.value) || 0)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm" />
              </div>
              <button type="submit" className="w-full min-h-[44px] rounded-lg bg-red-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5">
                <Plus className="w-4 h-4" /> Save Service Record
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Camera, Check, MessageSquare, Plus, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCRMData } from '../hooks/useCRMData';
import { logActivity } from '../lib/activity';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { compressImageFile, formatShortDate, sanitizeHttpUrl, todayIso, tomorrowIso } from '../lib/utils';
import { fillTemplate, openWhatsAppChat } from '../lib/whatsapp';
import type { Appointment } from '../types/crm';

interface AppointmentsPageProps {
  preselectedLeadId?: string | null;
  onClearPreselect: () => void;
}

function buildSlots(openTime: string, closeTime: string, slotMinutes: number): { start: string; end: string }[] {
  const [oh, om] = openTime.split(':').map(Number);
  const [ch, cm] = closeTime.split(':').map(Number);
  let cur = (oh || 9) * 60 + (om || 30);
  const endLimit = (ch || 19) * 60 + (cm || 30);
  const slots: { start: string; end: string }[] = [];
  const step = Math.max(30, slotMinutes || 120);

  while (cur + step <= endLimit) {
    const sh = String(Math.floor(cur / 60)).padStart(2, '0');
    const sm = String(cur % 60).padStart(2, '0');
    const eh = String(Math.floor((cur + step) / 60)).padStart(2, '0');
    const em = String((cur + step) % 60).padStart(2, '0');
    slots.push({ start: `${sh}:${sm}`, end: `${eh}:${em}` });
    cur += step;
  }
  return slots;
}

export const AppointmentsPage: React.FC<AppointmentsPageProps> = ({
  preselectedLeadId,
  onClearPreselect,
}) => {
  const { profile } = useAuth();
  const { leads, appointments, slotBookings, settings } = useCRMData();

  const [selectedDate, setSelectedDate] = useState(todayIso());
  const [bookingModal, setBookingModal] = useState<{
    open: boolean;
    slotStart: string;
    slotEnd: string;
    bay: number;
  }>({
    open: Boolean(preselectedLeadId),
    slotStart: '09:30',
    slotEnd: '11:30',
    bay: 1,
  });

  const [bookLeadId, setBookLeadId] = useState(preselectedLeadId || leads[0]?.id || '');
  const [bookService, setBookService] = useState(settings.services[0]?.name || '');
  const [bookNotes, setBookNotes] = useState('');
  const [bookEstDelivery, setBookEstDelivery] = useState('');
  const [bookError, setBookError] = useState('');
  const [saving, setSaving] = useState(false);

  const [activeAppt, setActiveAppt] = useState<Appointment | null>(null);
  const [damageInput, setDamageInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const slots = useMemo(
    () => buildSlots(settings.bays.openTime, settings.bays.closeTime, settings.bays.slotMinutes),
    [settings.bays]
  );
  const bayNumbers = useMemo(
    () => Array.from({ length: Math.max(1, settings.bays.bayCount) }, (_, i) => i + 1),
    [settings.bays.bayCount]
  );

  const tomorrow = tomorrowIso();
  const tomorrowList = useMemo(
    () => appointments.filter((a) => a.date === tomorrow && a.status === 'Scheduled'),
    [appointments, tomorrow]
  );

  const getBookingForCell = (slotStart: string, bay: number) => {
    const lock = slotBookings.find(
      (s) => s.date === selectedDate && s.slotStart === slotStart && s.bay === bay
    );
    if (!lock) return null;
    const appt = appointments.find((a) => a.id === lock.appointmentId);
    return { lock, appt };
  };

  const handleBookSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBookError('');
    const lead = leads.find((l) => l.id === bookLeadId);
    if (!lead) {
      setBookError('Select a lead to book.');
      return;
    }

    const slotKey = `${selectedDate}_${bookingModal.slotStart.replace(':', '')}_bay${bookingModal.bay}`;
    setSaving(true);
    try {
      const existingLock = await getDoc(doc(db, 'slotBookings', slotKey));
      if (existingLock.exists()) {
        setBookError('This bay and time slot was just booked. Pick another free slot.');
        setSaving(false);
        return;
      }

      const apptRef = await addDoc(collection(db, 'appointments'), {
        leadId: lead.id,
        customerId: lead.customerId || '',
        leadName: lead.name,
        leadPhone: lead.phone,
        date: selectedDate,
        slotStart: bookingModal.slotStart,
        slotEnd: bookingModal.slotEnd,
        bay: bookingModal.bay,
        service: bookService || lead.service,
        carNotes: bookNotes.trim().slice(0, 400),
        status: 'Scheduled',
        jobStatus: 'Not started',
        estimatedDelivery: bookEstDelivery || selectedDate,
        checklist: { existingDamage: [], accessories: '', fuelLevel: 'Half', notes: '' },
        photos: [],
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'slotBookings', slotKey), {
        date: selectedDate,
        slotStart: bookingModal.slotStart,
        bay: bookingModal.bay,
        appointmentId: apptRef.id,
        createdBy: profile.uid,
      });

      // Automatically move lead to Appointment Booked
      const nowIso = new Date().toISOString();
      if (lead.stage !== 'Appointment Booked' && lead.stage !== 'Won') {
        await updateDoc(doc(db, 'leads', lead.id), {
          stage: 'Appointment Booked',
          updatedAt: serverTimestamp(),
        });
        await addDoc(collection(db, 'leads', lead.id, 'history'), {
          at: nowIso,
          by: profile.uid,
          byName: profile.name,
          type: 'stage',
          from: lead.stage,
          to: 'Appointment Booked',
          createdAt: serverTimestamp(),
        });
      }

      await logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'book_appointment',
        entity: 'appointment',
        entityId: apptRef.id,
        summary: `Booked ${lead.name} on ${selectedDate} ${bookingModal.slotStart} (Bay ${bookingModal.bay})`,
      });

      setBookingModal({ ...bookingModal, open: false });
      onClearPreselect();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'appointments');
    } finally {
      setSaving(false);
    }
  };

  const updateApptField = async (appt: Appointment, updates: Partial<Appointment>) => {
    await updateDoc(doc(db, 'appointments', appt.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    if (updates.status === 'Cancelled' || updates.status === 'No-show') {
      const slotKey = `${appt.date}_${appt.slotStart.replace(':', '')}_bay${appt.bay}`;
      await deleteDoc(doc(db, 'slotBookings', slotKey)).catch(() => {});
    }
    if (profile && (updates.status || updates.jobStatus)) {
      const detail = [
        updates.status ? `Status: ${updates.status}` : '',
        updates.jobStatus ? `Job: ${updates.jobStatus}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      void logActivity({
        uid: profile.uid,
        userName: profile.name,
        action: 'appointment_update',
        entity: 'appointment',
        entityId: appt.id,
        summary: `Updated ${appt.leadName || 'Appointment'} (${appt.date}): ${detail}`,
      });
    }
    setActiveAppt({ ...appt, ...updates });
  };

  const handlePhotoUpload = async (appt: Appointment, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if ((appt.photos?.length || 0) >= 8) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFile(file);
      const storageRef = ref(storage, `checklists/${appt.id}/${Date.now()}.jpg`);
      await uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' });
      const url = await getDownloadURL(storageRef);
      const nextPhotos = [...(appt.photos || []), url].slice(0, 8);
      await updateApptField(appt, { photos: nextPhotos });
    } catch (err) {
      console.error('Photo upload error:', err);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const sendWhatsAppAppt = (appt: Appointment, templateKey: string) => {
    const lead = leads.find((l) => l.id === appt.leadId);
    const car = lead ? [lead.car?.make, lead.car?.model].filter(Boolean).join(' ') : 'your vehicle';
    const link =
      templateKey === 'review_request' ? settings.studio.reviewLink : settings.studio.mapsLink;
    const msg = fillTemplate(settings.templates[templateKey] || '', {
      name: appt.leadName || lead?.name || 'Customer',
      car,
      date: formatShortDate(appt.date),
      time: appt.slotStart,
      service: appt.service,
      link,
      studio: settings.studio.name,
    });
    if (appt.leadPhone || lead?.phone) {
      openWhatsAppChat(appt.leadPhone || lead?.phone || '', msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Appointments &amp; Bay Slots
          </h1>
          <p className="text-xs text-slate-500">
            {settings.bays.bayCount} studio bays · Double booking automatically blocked
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-sm font-medium"
          />
          <button
            type="button"
            onClick={() =>
              setBookingModal({ open: true, slotStart: slots[0]?.start || '09:30', slotEnd: slots[0]?.end || '11:30', bay: 1 })
            }
            className="min-h-[44px] px-4 rounded-xl bg-red-600 text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Book</span>
          </button>
        </div>
      </div>

      {/* Tomorrow's Reminders */}
      {tomorrowList.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
            Tomorrow&apos;s Reminders ({tomorrowList.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {tomorrowList.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 px-3 py-2">
                <div className="min-w-0 text-xs">
                  <div className="font-semibold truncate">{a.leadName || 'Customer'} · Bay {a.bay}</div>
                  <div className="text-slate-500 font-mono">{a.slotStart} · {a.service}</div>
                </div>
                <button
                  type="button"
                  onClick={() => sendWhatsAppAppt(a, 'appointment_reminder')}
                  className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Remind</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bay x Slot Matrix */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4 font-semibold">Time Slot</th>
              {bayNumbers.map((b) => (
                <th key={b} className="py-3 px-4 font-semibold">Bay {b}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {slots.map((slot) => (
              <tr key={slot.start}>
                <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                  {slot.start} – {slot.end}
                </td>
                {bayNumbers.map((bay) => {
                  const hit = getBookingForCell(slot.start, bay);
                  return (
                    <td key={bay} className="py-2.5 px-3 min-w-[170px]">
                      {hit ? (
                        <button
                          type="button"
                          onClick={() => hit.appt && setActiveAppt(hit.appt)}
                          className="w-full text-left rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-2.5 hover:border-red-500 transition-colors"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {hit.appt?.leadName || 'Booked'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{hit.appt?.service || 'Reserved'}</div>
                          <div className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                            {hit.appt?.jobStatus || 'Scheduled'}
                          </div>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setBookingModal({
                              open: true,
                              slotStart: slot.start,
                              slotEnd: slot.end,
                              bay,
                            })
                          }
                          className="w-full min-h-[44px] rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 hover:border-red-500 hover:text-red-600 transition-colors font-medium"
                        >
                          + Available
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Book Appointment Modal */}
      {bookingModal.open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                Book Bay {bookingModal.bay} · {bookingModal.slotStart}
              </h3>
              <button type="button" onClick={() => setBookingModal({ ...bookingModal, open: false })} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            {bookError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {bookError}
              </div>
            )}
            <form onSubmit={handleBookSlot} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Lead *</label>
                <select value={bookLeadId} onChange={(e) => setBookLeadId(e.target.value)} className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm">
                  {leads.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.phone})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Bay</label>
                  <select value={bookingModal.bay} onChange={(e) => setBookingModal({ ...bookingModal, bay: Number(e.target.value) })} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm">
                    {bayNumbers.map((b) => <option key={b} value={b}>Bay {b}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Slot</label>
                  <select
                    value={bookingModal.slotStart}
                    onChange={(e) => {
                      const s = slots.find((x) => x.start === e.target.value);
                      if (s) setBookingModal({ ...bookingModal, slotStart: s.start, slotEnd: s.end });
                    }}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                  >
                    {slots.map((s) => <option key={s.start} value={s.start}>{s.start} – {s.end}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Service</label>
                <select value={bookService} onChange={(e) => setBookService(e.target.value)} className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm">
                  {settings.services.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Estimated Delivery Date</label>
                <input type="date" value={bookEstDelivery || selectedDate} onChange={(e) => setBookEstDelivery(e.target.value)} className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Car / Job Notes</label>
                <textarea rows={2} value={bookNotes} onChange={(e) => setBookNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-sm" />
              </div>
              <button type="submit" disabled={saving} className="w-full min-h-[44px] rounded-lg bg-red-600 text-white text-sm font-semibold">
                {saving ? 'Booking...' : 'Confirm Bay Booking'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Intake Checklist & Job Status Modal */}
      {activeAppt && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold">{activeAppt.leadName}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {formatShortDate(activeAppt.date)} · {activeAppt.slotStart} · Bay {activeAppt.bay}
                </p>
              </div>
              <button type="button" onClick={() => setActiveAppt(null)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Appointment Status</label>
                <select
                  value={activeAppt.status}
                  onChange={(e) => void updateApptField(activeAppt, { status: e.target.value as Appointment['status'] })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                >
                  <option value="Scheduled">Scheduled</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                  <option value="No-show">No-show</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Job Status</label>
                <select
                  value={activeAppt.jobStatus}
                  onChange={(e) => void updateApptField(activeAppt, { jobStatus: e.target.value as Appointment['jobStatus'] })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm"
                >
                  <option value="Not started">Not started</option>
                  <option value="In progress">In progress</option>
                  <option value="Ready">Ready</option>
                  <option value="Delivered">Delivered</option>
                </select>
              </div>
            </div>

            {activeAppt.jobStatus === 'Ready' && (
              <button
                type="button"
                onClick={() => sendWhatsAppAppt(activeAppt, 'car_ready')}
                className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                Send &ldquo;Your Car is Ready&rdquo; on WhatsApp
              </button>
            )}

            {activeAppt.jobStatus === 'Delivered' && (
              <button
                type="button"
                onClick={() => sendWhatsAppAppt(activeAppt, 'review_request')}
                className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                Request Google Review on WhatsApp
              </button>
            )}

            {/* Service Intake Checklist */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Car Intake Checklist
              </h4>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs mb-1">Accessories in Car</label>
                  <input
                    type="text"
                    value={activeAppt.checklist?.accessories || ''}
                    onChange={(e) =>
                      void updateApptField(activeAppt, {
                        checklist: {
                          existingDamage: activeAppt.checklist?.existingDamage || [],
                          fuelLevel: activeAppt.checklist?.fuelLevel || 'Half',
                          notes: activeAppt.checklist?.notes || '',
                          accessories: e.target.value,
                        },
                      })
                    }
                    placeholder="Dashcam, mats..."
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs mb-1">Fuel Level</label>
                  <select
                    value={activeAppt.checklist?.fuelLevel || 'Half'}
                    onChange={(e) =>
                      void updateApptField(activeAppt, {
                        checklist: {
                          existingDamage: activeAppt.checklist?.existingDamage || [],
                          accessories: activeAppt.checklist?.accessories || '',
                          notes: activeAppt.checklist?.notes || '',
                          fuelLevel: e.target.value,
                        },
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  >
                    <option value="Reserve">Reserve</option>
                    <option value="Quarter">1/4</option>
                    <option value="Half">1/2</option>
                    <option value="Three-Quarter">3/4</option>
                    <option value="Full">Full</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs mb-1">Existing Scratches / Dents</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={damageInput}
                    onChange={(e) => setDamageInput(e.target.value)}
                    placeholder="e.g. Front bumper minor scuff"
                    className="flex-1 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!damageInput.trim()) return;
                      const list = [...(activeAppt.checklist?.existingDamage || []), damageInput.trim()];
                      void updateApptField(activeAppt, {
                        checklist: {
                          existingDamage: list,
                          accessories: activeAppt.checklist?.accessories || '',
                          fuelLevel: activeAppt.checklist?.fuelLevel || 'Half',
                          notes: activeAppt.checklist?.notes || '',
                        },
                      });
                      setDamageInput('');
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {(activeAppt.checklist?.existingDamage || []).map((d, idx) => (
                    <li key={idx}>• {d}</li>
                  ))}
                </ul>
              </div>

              {/* Intake Photos (up to 8) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium">
                    Intake Photos ({activeAppt.photos?.length || 0}/8)
                  </span>
                  {(activeAppt.photos?.length || 0) < 8 && (
                    <label className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      <span>{uploadingPhoto ? 'Uploading...' : 'Add Photo'}</span>
                      <input type="file" accept="image/*" capture="environment" onChange={(e) => void handlePhotoUpload(activeAppt, e)} className="hidden" />
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(activeAppt.photos || []).map((url, idx) => {
                    const safe = sanitizeHttpUrl(url);
                    return safe ? (
                      <a key={idx} href={safe} target="_blank" rel="noopener noreferrer" className="aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                        <img src={safe} alt={`Intake ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      </a>
                    ) : null;
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

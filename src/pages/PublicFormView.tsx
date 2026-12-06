import React, { useRef, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, ArrowLeft } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../lib/defaults';
import { db } from '../lib/firebase';
import { t } from '../lib/i18n';
import { cleanPhone10, isValidPhone10 } from '../lib/utils';
import type { AppLanguage } from '../types/crm';

interface PublicFormViewProps {
  onBackToLogin?: () => void;
}

const RATE_LIMIT_KEY = '3m_public_form_submits';

export const PublicFormView: React.FC<PublicFormViewProps> = ({ onBackToLogin }) => {
  const [lang, setLang] = useState<AppLanguage>('en');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [car, setCar] = useState('');
  const [service, setService] = useState(DEFAULT_SETTINGS.services[0].name);
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const openedAtRef = useRef<number>(Date.now());
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const checkRateLimit = (): boolean => {
    try {
      const raw = localStorage.getItem(RATE_LIMIT_KEY);
      const now = Date.now();
      const entries: number[] = raw ? JSON.parse(raw) : [];
      const recent = entries.filter((ts) => now - ts < 60 * 60 * 1000);
      return recent.length < 3;
    } catch {
      return true;
    }
  };

  const recordSubmission = () => {
    try {
      const raw = localStorage.getItem(RATE_LIMIT_KEY);
      const now = Date.now();
      const entries: number[] = raw ? JSON.parse(raw) : [];
      const recent = entries.filter((ts) => now - ts < 60 * 60 * 1000);
      recent.push(now);
      localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(recent));
    } catch {
      // ignore localStorage failure
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Honeypot & minimum fill-time spam defense
    if (honeypot.trim() !== '') {
      setSubmitted(true);
      return;
    }
    if (Date.now() - openedAtRef.current < 2500) {
      setError('Please take a moment to complete your details.');
      return;
    }
    if (!checkRateLimit()) {
      setError('Submission limit reached for this device. Please call the studio directly.');
      return;
    }

    const cleanName = name.trim();
    const phone10 = cleanPhone10(phone);
    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (!isValidPhone10(phone10)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'publicLeads'), {
        name: cleanName.slice(0, 100),
        phone: phone10,
        car: car.trim().slice(0, 120),
        service: service.slice(0, 100),
        message: message.trim().slice(0, 500),
        language: lang,
        status: 'Needs review',
        createdAt: serverTimestamp(),
      });
      recordSubmission();
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit enquiry right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700"
              aria-label="Back to CRM"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <span className="font-display font-bold text-base">3M Car Care Studio · Aundh Balewadi</span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(['en', 'hi', 'mr'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold transition-colors ${
                lang === l
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {l === 'en' ? 'EN' : l === 'hi' ? 'हिंदी' : 'मराठी'}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="h-36 relative">
            <img
              src="./src/assets/images/studio_detailing_bay_1796549793429.jpg"
              alt="3M Car Care Studio · Aundh Balewadi"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent flex items-end p-5">
              <h1 className="font-display text-lg font-bold text-white">
                {t(lang, 'publicTitle')}
              </h1>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {submitted ? (
              <div className="py-6 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t(lang, 'thankYouTitle')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {t(lang, 'thankYouBody')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setName('');
                    setPhone('');
                    setCar('');
                    setMessage('');
                  }}
                  className="mt-2 min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
                >
                  Submit Another Vehicle
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(lang, 'publicSubtitle')}
                </p>

                {error && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                {/* Honeypot field hidden from human users */}
                <div className="hidden" aria-hidden="true">
                  <label>
                    Company Fax
                    <input
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'yourName')} *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'mobileNumber')} *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'carModel')}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={car}
                    onChange={(e) => setCar(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'serviceInterest')} *
                  </label>
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    {Array.from(
                      DEFAULT_SETTINGS.services.reduce((map, s) => {
                        const cat = s.category || 'Treatments';
                        const list = map.get(cat) || [];
                        list.push(s);
                        map.set(cat, list);
                        return map;
                      }, new Map<string, typeof DEFAULT_SETTINGS.services>())
                    ).map(([cat, list]) => (
                      <optgroup key={cat} label={cat}>
                        {list.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="Full Detailing Package">Full Detailing Package</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'messageOptional')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting ? '...' : t(lang, 'submitEnquiry')}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

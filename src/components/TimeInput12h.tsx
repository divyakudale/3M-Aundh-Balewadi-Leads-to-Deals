import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface TimeInput12hProps {
  value: string; // canonical "HH:mm" (24-hr) or ""
  onChange: (next24h: string) => void;
  ariaLabel?: string;
  allowClear?: boolean;
  compact?: boolean;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function parse24h(raw: string): { hour12: string; minute: string; period: 'AM' | 'PM' } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((raw || '').trim());
  if (!match) return null;
  const h24 = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h24) || Number.isNaN(m) || h24 < 0 || h24 > 23 || m < 0 || m > 59) return null;
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour12: String(h12),
    minute: String(m).padStart(2, '0'),
    period,
  };
}

function to24h(hour12Str: string, minuteStr: string, period: 'AM' | 'PM'): string {
  const h12 = Number(hour12Str);
  const m = Number(minuteStr);
  if (Number.isNaN(h12) || Number.isNaN(m)) return '';
  let h24 = h12 % 12;
  if (period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const TimeInput12h: React.FC<TimeInput12hProps> = ({
  value,
  onChange,
  ariaLabel = 'Time (12-hour AM/PM)',
  allowClear = false,
  compact = false,
}) => {
  const parsed = parse24h(value);
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(parsed?.period || 'AM');

  useEffect(() => {
    if (parsed) setDraftPeriod(parsed.period);
  }, [parsed?.period]);

  const hourVal = parsed?.hour12 || '';
  const minVal = parsed?.minute || '';
  const periodVal = parsed?.period || draftPeriod;

  const handleHourChange = (nextH: string) => {
    if (!nextH) {
      if (allowClear) onChange('');
      return;
    }
    const useMin = minVal || '00';
    onChange(to24h(nextH, useMin, periodVal));
  };

  const handleMinuteChange = (nextM: string) => {
    if (!nextM) {
      if (allowClear) onChange('');
      return;
    }
    const useHour = hourVal || '10';
    onChange(to24h(useHour, nextM, periodVal));
  };

  const handlePeriodChange = (nextP: 'AM' | 'PM') => {
    setDraftPeriod(nextP);
    if (hourVal) {
      onChange(to24h(hourVal, minVal || '00', nextP));
    }
  };

  const heightCls = compact ? 'min-h-[38px]' : 'min-h-[42px]';
  const textCls = compact ? 'text-xs' : 'text-sm';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`w-full ${heightCls} rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 flex items-center justify-between gap-0.5 font-mono ${textCls}`}
    >
      <div className="flex items-center gap-0.5 min-w-0 flex-1">
        <select
          aria-label={`${ariaLabel} hour`}
          value={hourVal}
          onChange={(e) => handleHourChange(e.target.value)}
          className="bg-transparent py-1 px-1 outline-none font-semibold text-slate-900 dark:text-white cursor-pointer"
        >
          <option value="">Hr</option>
          {HOURS_12.map((h) => (
            <option key={h} value={String(h)}>
              {h}
            </option>
          ))}
        </select>

        <span className="text-slate-400 font-bold select-none">:</span>

        <select
          aria-label={`${ariaLabel} minute`}
          value={minVal}
          onChange={(e) => handleMinuteChange(e.target.value)}
          className="bg-transparent py-1 px-1 outline-none font-semibold text-slate-900 dark:text-white cursor-pointer"
        >
          <option value="">Min</option>
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <select
          aria-label={`${ariaLabel} AM/PM`}
          value={periodVal}
          onChange={(e) => handlePeriodChange(e.target.value as 'AM' | 'PM')}
          className="bg-slate-100 dark:bg-slate-800 rounded px-1.5 py-1 outline-none font-sans font-bold text-xs text-slate-800 dark:text-slate-100 cursor-pointer ml-0.5"
        >
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>

      {allowClear && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Clear time"
          aria-label="Clear time"
          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

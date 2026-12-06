import React, { useEffect } from 'react';
import { FileText } from 'lucide-react';
import { QUOTATION_MAKER_URL } from '../lib/defaults';

export const QuotationsPage: React.FC = () => {
  useEffect(() => {
    window.location.assign(QUOTATION_MAKER_URL);
  }, []);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 mx-auto flex items-center justify-center">
          <FileText className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Opening Quotation Maker...
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Redirecting to your 3M Car Care Studio Quotation Maker app in this tab.
          </p>
        </div>
        <a
          href={QUOTATION_MAKER_URL}
          className="w-full min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
        >
          <FileText className="w-4 h-4" />
          <span>Open Quotation Maker</span>
        </a>
      </div>
    </div>
  );
};

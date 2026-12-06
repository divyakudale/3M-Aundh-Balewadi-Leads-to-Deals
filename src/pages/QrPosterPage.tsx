import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, ExternalLink, Printer } from 'lucide-react';
import { useCRMData } from '../hooks/useCRMData';

interface QrPosterPageProps {
  onPreviewPublicForm: () => void;
}

export const QrPosterPage: React.FC<QrPosterPageProps> = ({ onPreviewPublicForm }) => {
  const { settings } = useCRMData();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  const basePath = window.location.pathname.endsWith('/')
    ? window.location.pathname
    : `${window.location.pathname}/`;
  const publicUrl = `${window.location.origin}${basePath}?public=1`;

  useEffect(() => {
    if (!canvasRef.current) return;
    void QRCode.toCanvas(canvasRef.current, publicUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  }, [publicUrl]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const link = document.createElement('a');
    link.download = '3M-Aundh-Balewadi-Enquiry-QR.png';
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Public Enquiry Form &amp; Studio QR
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Print this QR poster for the studio counter or share the link in your Instagram bio.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col items-center text-center print:border-0">
          <div className="text-xs font-semibold text-red-600 uppercase tracking-wider">
            {settings.studio.name}
          </div>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
            Scan for PPF, Ceramic &amp; Detailing Quotes
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            English · हिंदी · मराठी
          </p>

          <div className="mt-5 p-3 rounded-xl bg-white border border-slate-200">
            <canvas ref={canvasRef} />
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 max-w-xs break-all font-mono">
            {publicUrl}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 print:hidden">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Share &amp; Print</h3>
          <button
            type="button"
            onClick={handleDownload}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
          >
            <Download className="w-4 h-4" />
            Download QR PNG
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
          >
            <Printer className="w-4 h-4" />
            Print Counter Poster
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
          >
            <Copy className="w-4 h-4" />
            {copied ? 'Copied Link!' : 'Copy Instagram Bio Link'}
          </button>
          <button
            type="button"
            onClick={onPreviewPublicForm}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-sm font-semibold"
          >
            <ExternalLink className="w-4 h-4" />
            Open Public Form Preview
          </button>
        </div>
      </div>
    </div>
  );
};

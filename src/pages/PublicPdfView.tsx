import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, Share2 } from 'lucide-react';
import {
  fetchPdfFromFirestore,
  formatFileSize,
  triggerBlobDownload,
} from '../lib/mediaStorage';

interface PublicPdfViewProps {
  fileId: string;
  onBackToApp: () => void;
}

export const PublicPdfView: React.FC<PublicPdfViewProps> = ({ fileId, onBackToApp }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pdfData, setPdfData] = useState<{
    title: string;
    fileName: string;
    sizeBytes: number;
    blob: Blob;
    file: File;
    blobUrl: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetchPdfFromFirestore(fileId);
        if (!active) return;
        createdUrl = URL.createObjectURL(res.blob);
        setPdfData({ ...res, blobUrl: createdUrl });
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load PDF document.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [fileId]);

  const canShareFile =
    Boolean(pdfData) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfData!.file] });

  const handleShare = async () => {
    if (!pdfData) return;
    try {
      await navigator.share({
        title: pdfData.title,
        text: `${pdfData.title} — 3M Car Care Studio · Aundh Balewadi`,
        files: [pdfData.file],
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="sticky top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToApp}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>App</span>
            </button>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-red-600">
                3M Car Care Studio · Aundh Balewadi
              </div>
              <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {pdfData?.title || 'Brochure / Catalogue PDF'}
              </h1>
            </div>
          </div>

          {pdfData && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline text-xs text-slate-500 font-mono">
                {formatFileSize(pdfData.sizeBytes)}
              </span>
              {canShareFile && (
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-emerald-600" />
                  <span>Share PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerBlobDownload(pdfData.blob, pdfData.fileName)}
                className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Download PDF</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 flex flex-col">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center space-y-2">
            <FileText className="w-8 h-8 text-red-600 animate-pulse" />
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Loading PDF document...
            </div>
          </div>
        ) : error ? (
          <div className="max-w-md mx-auto my-12 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-red-600">{error}</p>
            <button
              type="button"
              onClick={onBackToApp}
              className="min-h-[42px] px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              Go to Studio App
            </button>
          </div>
        ) : pdfData ? (
          <div className="flex-1 flex flex-col gap-3">
            <div className="sm:hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{pdfData.fileName}</div>
                <div className="text-[11px] text-slate-500">
                  Tap Download PDF to open on your phone
                </div>
              </div>
              <button
                type="button"
                onClick={() => triggerBlobDownload(pdfData.blob, pdfData.fileName)}
                className="shrink-0 min-h-[40px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                Download
              </button>
            </div>

            <iframe
              src={pdfData.blobUrl}
              title={pdfData.title}
              className="w-full flex-1 min-h-[75vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
            />
          </div>
        ) : null}
      </main>
    </div>
  );
};

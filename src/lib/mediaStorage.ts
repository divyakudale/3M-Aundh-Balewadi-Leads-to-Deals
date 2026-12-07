import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { MediaItem } from '../types/crm';

const CHUNK_CHAR_SIZE = 500_000;
const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB (~40 chunks safely under 60 chunk rule limit)

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read PDF file.'));
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64: string, mimeType = 'application/pdf'): Blob {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getPdfShareUrl(fileId: string): string {
  const url = new URL(window.location.href);
  url.search = `?pdf=${encodeURIComponent(fileId)}`;
  url.hash = '';
  return url.toString();
}

export async function uploadPdfToFirestore(params: {
  file: File;
  title?: string;
  type: MediaItem['type'];
  uid: string;
  onProgress?: (pct: number) => void;
}): Promise<MediaItem> {
  const { file, title, type, uid, onProgress } = params;

  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error(`"${file.name}" is not a PDF file. Please select a .pdf file.`);
  }
  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty.`);
  }
  if (file.size > MAX_PDF_BYTES) {
    throw new Error(`"${file.name}" is larger than 15 MB. Please compress the PDF under 15 MB and try again.`);
  }

  onProgress?.(5);
  const base64 = await fileToBase64(file);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += CHUNK_CHAR_SIZE) {
    chunks.push(base64.slice(i, i + CHUNK_CHAR_SIZE));
  }

  const fileId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanFileName = file.name.slice(0, 180) || 'document.pdf';
  const derivedTitle =
    (title || '').trim() ||
    cleanFileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() ||
    'Studio PDF';
  const cleanTitle = derivedTitle.slice(0, 120);

  await setDoc(doc(db, 'mediaFiles', fileId), {
    title: cleanTitle,
    type,
    fileName: cleanFileName,
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    chunkCount: chunks.length,
    uploadedBy: uid,
    createdAt: serverTimestamp(),
  });

  onProgress?.(15);

  // Upload chunks in small batches for speed without flooding connections
  const batchSize = 3;
  for (let start = 0; start < chunks.length; start += batchSize) {
    const slice = chunks.slice(start, start + batchSize);
    await Promise.all(
      slice.map((data, offset) => {
        const index = start + offset;
        return setDoc(doc(db, 'mediaFiles', fileId, 'chunks', `chunk_${index}`), {
          index,
          data,
          uploadedBy: uid,
          createdAt: serverTimestamp(),
        });
      })
    );
    const done = Math.min(chunks.length, start + slice.length);
    onProgress?.(15 + Math.round((done / chunks.length) * 85));
  }

  return {
    id: `media_${fileId}`,
    title: cleanTitle,
    type,
    url: `?pdf=${fileId}`,
    fileId,
    fileName: cleanFileName,
    sizeBytes: file.size,
  };
}

export async function fetchPdfFromFirestore(fileId: string): Promise<{
  title: string;
  fileName: string;
  sizeBytes: number;
  blob: Blob;
  file: File;
}> {
  const metaSnap = await getDoc(doc(db, 'mediaFiles', fileId));
  if (!metaSnap.exists()) {
    throw new Error('PDF file not found or was deleted.');
  }
  const meta = metaSnap.data() as {
    title?: string;
    fileName?: string;
    sizeBytes?: number;
    chunkCount?: number;
  };
  const chunkCount = Number(meta.chunkCount || 0);
  if (chunkCount <= 0) {
    throw new Error('PDF data is empty.');
  }

  const chunkSnaps = await Promise.all(
    Array.from({ length: chunkCount }, (_, i) =>
      getDoc(doc(db, 'mediaFiles', fileId, 'chunks', `chunk_${i}`))
    )
  );

  const parts: string[] = [];
  for (let i = 0; i < chunkSnaps.length; i += 1) {
    const cSnap = chunkSnaps[i];
    if (!cSnap.exists()) {
      throw new Error(`Missing PDF chunk #${i + 1}. Please re-upload this PDF.`);
    }
    parts.push(String(cSnap.data().data || ''));
  }

  const blob = base64ToBlob(parts.join(''), 'application/pdf');
  const fileName = String(meta.fileName || '3M_Brochure.pdf');
  const file = new File([blob], fileName, { type: 'application/pdf' });

  return {
    title: String(meta.title || fileName),
    fileName,
    sizeBytes: Number(meta.sizeBytes || blob.size),
    blob,
    file,
  };
}

export async function deletePdfFromFirestore(fileId: string): Promise<void> {
  if (!fileId) return;
  try {
    const metaSnap = await getDoc(doc(db, 'mediaFiles', fileId));
    if (metaSnap.exists()) {
      const chunkCount = Number(metaSnap.data().chunkCount || 0);
      await Promise.all(
        Array.from({ length: chunkCount }, (_, i) =>
          deleteDoc(doc(db, 'mediaFiles', fileId, 'chunks', `chunk_${i}`)).catch(() => {})
        )
      );
      await deleteDoc(doc(db, 'mediaFiles', fileId)).catch(() => {});
    }
  } catch {
    // Ignore cleanup failures if document already removed
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

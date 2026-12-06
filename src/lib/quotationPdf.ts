import { jsPDF } from 'jspdf';
import type { Quotation, StudioConfig } from '../types/crm';
import { formatShortDate } from './utils';

function formatPdfCurrency(amount: number): string {
  return `Rs. ${Number(amount || 0).toLocaleString('en-IN')}`;
}

export function generateQuotationPdf(q: Quotation, studio: StudioConfig): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 86, 'F');
  doc.setFillColor(220, 38, 38);
  doc.rect(0, 86, pageWidth, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(studio.name || '3M Car Care Studio · Aundh Balewadi', 40, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    doc.splitTextToSize(
      studio.address || 'Sr.No 157/158 Kalamkar Corner, near Jupiter Hospital, Baner, Pune 411045',
      300
    ),
    40,
    46
  );
  const contactParts = [
    studio.phone ? `Phone: ${studio.phone}` : '',
    studio.email ? studio.email : '',
    studio.gstin ? `GSTIN: ${studio.gstin}` : '',
  ].filter(Boolean);
  doc.text(contactParts.join('  |  '), 40, 74);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('QUOTATION', pageWidth - 40, 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${q.number} (v${q.version})`, pageWidth - 40, 56, { align: 'right' });
  doc.text(`Valid till: ${formatShortDate(q.validTill)}`, pageWidth - 40, 70, { align: 'right' });

  // Customer info block
  let y = 122;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Prepared For', 40, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  y += 18;
  doc.text(`Customer: ${q.leadName || 'Valued Guest'}`, 40, y);
  y += 15;
  doc.text(`Mobile: +91 ${q.leadPhone || ''}`, 40, y);
  y += 15;
  doc.text(`Vehicle: ${q.carLabel || '—'}`, 40, y);
  y += 15;
  doc.text(`Status: ${q.status}`, 40, y);

  // Table header
  y += 30;
  doc.setFillColor(241, 245, 249);
  doc.rect(40, y - 14, pageWidth - 80, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Service / Description', 48, y);
  doc.text('Qty', 330, y, { align: 'right' });
  doc.text('Unit', 380, y, { align: 'center' });
  doc.text('Rate', 455, y, { align: 'right' });
  doc.text('Amount', pageWidth - 48, y, { align: 'right' });

  // Line items
  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  for (const item of q.items) {
    if (y > 700) {
      doc.addPage();
      y = 60;
    }
    const descLines = doc.splitTextToSize(item.description || '', 260);
    doc.text(descLines, 48, y);
    doc.text(String(item.qty), 330, y, { align: 'right' });
    doc.text(item.unit, 380, y, { align: 'center' });
    doc.text(formatPdfCurrency(item.rate), 455, y, { align: 'right' });
    doc.text(formatPdfCurrency(item.amount), pageWidth - 48, y, { align: 'right' });
    y += Math.max(20, descLines.length * 14 + 6);
    doc.setDrawColor(226, 232, 240);
    doc.line(40, y - 10, pageWidth - 40, y - 10);
  }

  // Totals
  y += 12;
  doc.setFontSize(10.5);
  doc.text('Subtotal:', 420, y);
  doc.text(formatPdfCurrency(q.subtotal), pageWidth - 48, y, { align: 'right' });

  if (q.discount && q.discount.amount > 0) {
    y += 18;
    doc.setTextColor(220, 38, 38);
    doc.text(`Discount (${q.discount.reason || 'Studio Offer'}):`, 420, y, { align: 'right' });
    doc.text(`-${formatPdfCurrency(q.discount.amount)}`, pageWidth - 48, y, { align: 'right' });
    doc.setTextColor(15, 23, 42);
  }

  y += 24;
  doc.setFillColor(15, 23, 42);
  doc.rect(340, y - 16, pageWidth - 380, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Total Payable:', 352, y + 2);
  doc.text(formatPdfCurrency(q.total), pageWidth - 48, y + 2, { align: 'right' });

  // Terms & Warranty notes
  y += 50;
  doc.setTextColor(71, 85, 103);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Terms & Studio Notes', 40, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  y += 14;
  doc.text('1. Prices quoted are valid until the validity date mentioned above.', 40, y);
  y += 13;
  doc.text('2. Booking confirmation requires an advance payment to lock your bay slot.', 40, y);
  y += 13;
  doc.text('3. 3M warranty terms apply strictly per selected film/coating package upon full invoice settlement.', 40, y);

  doc.save(`${q.number}_v${q.version}.pdf`);
}

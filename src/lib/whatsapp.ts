import { cleanPhone10, sanitizeHttpUrl } from './utils';

export interface TemplateVars {
  name?: string;
  service?: string;
  car?: string;
  date?: string;
  time?: string;
  amount?: string;
  link?: string;
  studio?: string;
}

export function fillTemplate(template: string, vars: TemplateVars): string {
  let safeLink = '';
  if (vars.link) {
    if ((vars.link.startsWith('/') || vars.link.startsWith('./')) && typeof window !== 'undefined') {
      safeLink = new URL(vars.link.replace(/^\//, './'), window.location.href).toString();
    } else {
      safeLink = sanitizeHttpUrl(vars.link) || vars.link;
    }
  }
  return template
    .replace(/\{name\}/g, vars.name || 'Customer')
    .replace(/\{service\}/g, vars.service || 'Car Care')
    .replace(/\{car\}/g, vars.car || 'your vehicle')
    .replace(/\{date\}/g, vars.date || '')
    .replace(/\{time\}/g, vars.time || '')
    .replace(/\{amount\}/g, vars.amount || '')
    .replace(/\{link\}/g, safeLink)
    .replace(/\{studio\}/g, vars.studio || '3M Car Care Studio · Aundh Balewadi')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildWhatsAppUrl(phoneRaw: string, message: string): string {
  const phone10 = cleanPhone10(phoneRaw);
  if (!phone10) return '';
  return `https://wa.me/91${phone10}?text=${encodeURIComponent(message)}`;
}

export function openWhatsAppChat(phoneRaw: string, message: string): boolean {
  const url = buildWhatsAppUrl(phoneRaw, message);
  if (!url) return false;
  // Use anchor click instead of window.open so iframe environments handle navigation gracefully
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}

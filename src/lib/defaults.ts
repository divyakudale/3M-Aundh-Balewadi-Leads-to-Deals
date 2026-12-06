import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { AllStudioSettings, ServiceConfig } from '../types/crm';
import { db } from './firebase';

export const DEFAULT_ADVISORS = ['OK', 'Saurabh', 'Laxman', 'Divya'];
export const QUOTATION_MAKER_URL = 'https://divyakudale.github.io/Quotation-Maker/';

export const PDF_AND_CATALOG_SERVICES: ServiceConfig[] = [
  // Ceramic & Graphene (from PDF + Quotation Maker)
  {
    id: 'ceramic_classic',
    category: 'Ceramic & Graphene',
    name: 'Ceramic Classic',
    unit: 'job',
    prices: { small: 14000, medium: 16000, large: 18000, xlarge: 20000 },
  },
  {
    id: 'ceramic_coating',
    category: 'Ceramic & Graphene',
    name: 'Ceramic Coating',
    unit: 'job',
    prices: { small: 20000, medium: 23000, large: 26000, xlarge: 29000 },
  },
  {
    id: 'graphene_plan_1',
    category: 'Ceramic & Graphene',
    name: 'Graphene Shield Coating - Plan 1',
    unit: 'job',
    prices: { small: 24000, medium: 27000, large: 31000, xlarge: 34000 },
  },
  {
    id: 'graphene_plan_2',
    category: 'Ceramic & Graphene',
    name: 'Graphene Shield Coating - Plan 2',
    unit: 'job',
    prices: { small: 32000, medium: 37000, large: 42000, xlarge: 47000 },
  },

  // Paint Protection Film (from PDF + Quotation Maker)
  {
    id: 'ppf_50_gloss_5y',
    category: 'PPF (Paint Protection Film)',
    name: 'PPF 50 Gloss - 5 Years',
    unit: 'sqft',
    prices: { small: 590, medium: 590, large: 590, xlarge: 590 },
  },
  {
    id: 'ppf_100_gloss_7y',
    category: 'PPF (Paint Protection Film)',
    name: 'PPF 100 Gloss - 7 Years',
    unit: 'sqft',
    prices: { small: 725, medium: 725, large: 725, xlarge: 725 },
  },
  {
    id: 'ppf_150_gloss_10y',
    category: 'PPF (Paint Protection Film)',
    name: 'PPF 150 Gloss - 10 Years',
    unit: 'sqft',
    prices: { small: 1200, medium: 1200, large: 1200, xlarge: 1200 },
  },
  {
    id: 'ppf_matte_10y',
    category: 'PPF (Paint Protection Film)',
    name: 'PPF Matte Finish - 10 Years',
    unit: 'sqft',
    prices: { small: 1000, medium: 1000, large: 1000, xlarge: 1000 },
  },

  // CR 70 Sunfilm (Crystalline Solar Film - from PDF)
  {
    id: 'cr70_front',
    category: 'CR 70 Sunfilm',
    name: 'CR 70 Front',
    unit: 'job',
    prices: { small: 12600, medium: 13700, large: 14200, xlarge: 15200 },
  },
  {
    id: 'cr70_front_4w',
    category: 'CR 70 Sunfilm',
    name: 'CR 70 Front + 4W',
    unit: 'job',
    prices: { small: 32600, medium: 35700, large: 37800, xlarge: 41200 },
  },
  {
    id: 'cr70_rear',
    category: 'CR 70 Sunfilm',
    name: 'CR 70 Rear',
    unit: 'job',
    prices: { small: 9800, medium: 10400, large: 11200, xlarge: 12400 },
  },
  {
    id: 'cr70_rear_4w',
    category: 'CR 70 Sunfilm',
    name: 'CR 70 Rear + 4W',
    unit: 'job',
    prices: { small: 27800, medium: 30400, large: 31500, xlarge: 34600 },
  },
  {
    id: 'cr70_full_car',
    category: 'CR 70 Sunfilm',
    name: 'CR 70 Full Car',
    unit: 'job',
    prices: { small: 42400, medium: 46100, large: 49000, xlarge: 53600 },
  },
  {
    id: 'cr70_single_window',
    category: 'CR 70 Sunfilm',
    name: 'CR 70 Single Window',
    unit: 'piece',
    prices: { small: 5000, medium: 5500, large: 5900, xlarge: 6500 },
  },

  // IM 70 Sunfilm (from PDF)
  {
    id: 'im70_front',
    category: 'IM 70 Sunfilm',
    name: 'IM 70 Front',
    unit: 'job',
    prices: { small: 7000, medium: 7500, large: 8000, xlarge: 8500 },
  },
  {
    id: 'im70_front_4w',
    category: 'IM 70 Sunfilm',
    name: 'IM 70 Front + 4W',
    unit: 'job',
    prices: { small: 19000, medium: 19500, large: 20000, xlarge: 20500 },
  },
  {
    id: 'im70_rear',
    category: 'IM 70 Sunfilm',
    name: 'IM 70 Rear',
    unit: 'job',
    prices: { small: 5000, medium: 5000, large: 5000, xlarge: 5000 },
  },
  {
    id: 'im70_rear_4w',
    category: 'IM 70 Sunfilm',
    name: 'IM 70 Rear + 4W',
    unit: 'job',
    prices: { small: 17000, medium: 17000, large: 17000, xlarge: 17000 },
  },
  {
    id: 'im70_full_car',
    category: 'IM 70 Sunfilm',
    name: 'IM 70 Full Car',
    unit: 'job',
    prices: { small: 24000, medium: 24500, large: 25000, xlarge: 25500 },
  },
  {
    id: 'im70_single_window',
    category: 'IM 70 Sunfilm',
    name: 'IM 70 Single Window',
    unit: 'piece',
    prices: { small: 3000, medium: 3000, large: 3000, xlarge: 3000 },
  },

  // Interior Treatments (from Quotation Maker)
  {
    id: 'int_premium',
    category: 'Interior',
    name: 'Int - Premium',
    unit: 'job',
    prices: { small: 2100, medium: 2800, large: 3500, xlarge: 4200 },
  },
  {
    id: 'int_premium_plus',
    category: 'Interior',
    name: 'Int - Premium Plus',
    unit: 'job',
    prices: { small: 3500, medium: 4500, large: 5500, xlarge: 6500 },
  },
  {
    id: 'int_antibacterial',
    category: 'Interior',
    name: 'Int - Antibacterial',
    unit: 'job',
    prices: { small: 2800, medium: 3600, large: 4900, xlarge: 6000 },
  },
  {
    id: 'int_antibacterial_plus',
    category: 'Interior',
    name: 'Int - Antibacterial Plus',
    unit: 'job',
    prices: { small: 4000, medium: 5100, large: 6900, xlarge: 8400 },
  },

  // Exterior Treatments (from Quotation Maker)
  {
    id: 'ext_uv',
    category: 'Exterior',
    name: 'UV Treatment',
    unit: 'job',
    prices: { small: 1600, medium: 1800, large: 2100, xlarge: 2400 },
  },
  {
    id: 'ext_gloss_boost_neo',
    category: 'Exterior',
    name: 'Gloss Boost Neo',
    unit: 'job',
    prices: { small: 8800, medium: 11600, large: 13800, xlarge: 15400 },
  },
  {
    id: 'ext_gloss_boost',
    category: 'Exterior',
    name: 'Gloss Boost',
    unit: 'job',
    prices: { small: 12000, medium: 14000, large: 16500, xlarge: 18000 },
  },
  {
    id: 'ext_paint_sealant_advance',
    category: 'Exterior',
    name: 'Paint Sealant Advance',
    unit: 'job',
    prices: { small: 6200, medium: 8100, large: 10000, xlarge: 11900 },
  },
  {
    id: 'ext_ceramic_glass_new',
    category: 'Exterior',
    name: 'Ceramic Glass Shield New',
    unit: 'job',
    prices: { small: 2700, medium: 3100, large: 3500, xlarge: 3800 },
  },
  {
    id: 'ext_ceramic_glass_old',
    category: 'Exterior',
    name: 'Ceramic Glass Shield OLD',
    unit: 'job',
    prices: { small: 5000, medium: 5500, large: 6000, xlarge: 6500 },
  },
  {
    id: 'ext_glass_polish_front',
    category: 'Exterior',
    name: 'Glass Polish Front',
    unit: 'job',
    prices: { small: 1500, medium: 1800, large: 2000, xlarge: 2200 },
  },
  {
    id: 'ext_glass_polish_fr',
    category: 'Exterior',
    name: 'Glass Polish F + R',
    unit: 'job',
    prices: { small: 2900, medium: 3000, large: 3500, xlarge: 4000 },
  },
  {
    id: 'ext_carpet_vac',
    category: 'Exterior',
    name: 'Carpet Vacuuming & Cleaning',
    unit: 'job',
    prices: { small: 200, medium: 200, large: 200, xlarge: 200 },
  },
  {
    id: 'ext_seat_cleaning',
    category: 'Exterior',
    name: '1 Seat Cleaning',
    unit: 'piece',
    prices: { small: 300, medium: 500, large: 500, xlarge: 500 },
  },
  {
    id: 'ext_superb',
    category: 'Exterior',
    name: 'Exterior - Superb',
    unit: 'job',
    prices: { small: 4000, medium: 5000, large: 6000, xlarge: 6500 },
  },
  {
    id: 'ext_alloy_wheel',
    category: 'Exterior',
    name: 'Alloy Wheel Cleaning',
    unit: 'job',
    prices: { small: 1400, medium: 1400, large: 1600, xlarge: 1600 },
  },
  {
    id: 'ext_trizact',
    category: 'Exterior',
    name: 'Exterior - Trizact',
    unit: 'job',
    prices: { small: 13700, medium: 13700, large: 15600, xlarge: 17800 },
  },

  // Anti-Rust & Engine (from Quotation Maker)
  {
    id: 'antirust_2y',
    category: 'Anti-Rust & Engine',
    name: 'Anti-Rust Coating 2Y',
    unit: 'job',
    prices: { small: 2500, medium: 3100, large: 4300, xlarge: 4600 },
  },
  {
    id: 'antirust_5y',
    category: 'Anti-Rust & Engine',
    name: 'Anti-Rust Coating 5Y',
    unit: 'job',
    prices: { small: 5100, medium: 5900, large: 7100, xlarge: 7400 },
  },
  {
    id: 'silencer_coating',
    category: 'Anti-Rust & Engine',
    name: 'Silencer Coating',
    unit: 'job',
    prices: { small: 1500, medium: 1500, large: 1500, xlarge: 1500 },
  },
  {
    id: 'rodent_coating',
    category: 'Anti-Rust & Engine',
    name: 'Rodent Coating',
    unit: 'job',
    prices: { small: 1400, medium: 1400, large: 1400, xlarge: 1400 },
  },
  {
    id: 'hrs_treatment',
    category: 'Anti-Rust & Engine',
    name: 'HRS',
    unit: 'job',
    prices: { small: 2000, medium: 2000, large: 2300, xlarge: 2600 },
  },
  {
    id: 'nomad_mats',
    category: 'Anti-Rust & Engine',
    name: '3M Nomad Mats (per sq ft)',
    unit: 'sqft',
    prices: { small: 400, medium: 400, large: 400, xlarge: 400 },
  },
  {
    id: 'five_point_correction',
    category: 'Anti-Rust & Engine',
    name: '5 Point Correction',
    unit: 'job',
    prices: { small: 600, medium: 700, large: 800, xlarge: 900 },
  },
  {
    id: 'ac_vent_front',
    category: 'Anti-Rust & Engine',
    name: 'A/C Vent Cleaning - Front',
    unit: 'job',
    prices: { small: 1600, medium: 1600, large: 1600, xlarge: 1600 },
  },
  {
    id: 'ac_vent_fr',
    category: 'Anti-Rust & Engine',
    name: 'A/C Vent Cleaning - Front & Rear',
    unit: 'job',
    prices: { small: 2800, medium: 2800, large: 2800, xlarge: 2800 },
  },

  // Wash & Combo (from Quotation Maker)
  {
    id: 'wash_weekday',
    category: 'Wash & Combo',
    name: 'Wash (Mon to Fri)',
    unit: 'job',
    prices: { small: 500, medium: 600, large: 700, xlarge: 800 },
  },
  {
    id: 'wash_weekend',
    category: 'Wash & Combo',
    name: 'Wash (Sat to Sun)',
    unit: 'job',
    prices: { small: 700, medium: 800, large: 1000, xlarge: 1200 },
  },
  {
    id: 'combo_ext_superb_int_prem',
    category: 'Wash & Combo',
    name: 'Exterior Superb & Interior Premium Combo',
    unit: 'job',
    prices: { small: 6000, medium: 7000, large: 7500, xlarge: 8500 },
  },
];

export const DEFAULT_SETTINGS: AllStudioSettings = {
  stages: [
    { name: 'New', color: '#2563EB' },
    { name: 'Contacted', color: '#0284C7' },
    { name: 'Interested', color: '#D97706' },
    { name: 'Quotation Sent', color: '#7C3AED' },
    { name: 'Negotiation', color: '#EA580C' },
    { name: 'Appointment Booked', color: '#0D9488' },
    { name: 'Won', color: '#16A34A' },
    { name: 'Lost', color: '#DC2626' },
  ],
  followupRules: {
    New: 0,
    Contacted: 1,
    Interested: 2,
    'Quotation Sent': 2,
    Negotiation: 1,
    'Appointment Booked': 1,
    Won: 180,
    Lost: 30,
  },
  services: PDF_AND_CATALOG_SERVICES,
  packages: [
    {
      id: 'pkg_new_car_shield',
      name: 'New Car Protection Combo (PPF + Ceramic + Interior)',
      services: ['PPF 100 Gloss - 7 Years', 'Ceramic Classic', 'Int - Premium'],
      price: 58000,
    },
    {
      id: 'pkg_monsoon_ab',
      name: 'Aundh Balewadi Monsoon Care (Anti-Rust 5Y + Exterior Superb + Interior)',
      services: ['Anti-Rust Coating 5Y', 'Exterior - Superb', 'Int - Premium'],
      price: 11500,
    },
    {
      id: 'pkg_ppf_cr70',
      name: 'Full Protection + CR 70 Full Car Cabin Package',
      services: ['PPF 150 Gloss - 10 Years', 'CR 70 Full Car'],
      price: 145000,
    },
  ],
  templates: {
    first_contact:
      'Hello {name}, thank you for enquiring at {studio} for {service} for your {car}. When is a good time for a quick 2-minute call?',
    brochure:
      'Hello {name}, here is the {studio} brochure for {service}: {link}. Let us know if you would like a custom estimate for your {car}.',
    catalogue:
      'Hi {name}, sharing our complete 3M Car Care service catalogue for your {car}: {link} — {studio}.',
    videos:
      'Hi {name}, check out our studio installation & gloss test video at {studio}: {link}',
    location:
      'Hi {name}, here is our {studio} Google Maps pin for easy navigation: {link}',
    pricelist:
      'Hi {name}, here is the {studio} segment-wise price guide for {car}: {link}',
    quotation_sent:
      'Hello {name}, we have prepared quotation {amount} for {service} ({car}) at {studio}. Details: {link}',
    quotation_followup:
      'Hi {name}, following up on the {service} quotation for your {car} from {studio}. Happy to answer any questions or book a studio inspection.',
    appointment_confirm:
      'Confirmed! Your {car} is booked at {studio} on {date} at {time} for {service}. Maps: {link}',
    appointment_reminder:
      'Reminder from {studio}: We look forward to seeing your {car} tomorrow ({date}) at {time} for {service}. Maps: {link}',
    car_ready:
      'Good news {name}! Your {car} is ready for delivery at {studio}. Please let us know what time you will arrive.',
    post_service:
      'Thank you for choosing {studio} for your {car}, {name}! Follow wash-care tips for 7 days and call us anytime.',
    review_request:
      'Hi {name}, we loved working on your {car} at {studio}! Could you spare 30 seconds to share your Google review? {link}',
    service_reminder:
      'Hi {name}, your {car} is due for its {service} maintenance check at {studio}. Reply to reserve a bay slot this week.',
    wishes:
      'Warm wishes from the entire {studio} team, {name}! Wishing you and your family joyful miles ahead.',
  },
  media: [
    {
      id: 'media_pricelist_pdf',
      title: 'Aundh Balewadi Price List (PDF)',
      type: 'pricelist',
      url: './assets/aistudio/Price_List_AB_a220a2dd.pdf',
    },
    {
      id: 'media_quotation_maker',
      title: '3M Quotation Maker Web App',
      type: 'catalogue',
      url: 'https://divyakudale.github.io/Quotation-Maker/',
    },
    {
      id: 'media_brochure',
      title: '3M PPF & Ceramic Official Brochure',
      type: 'brochure',
      url: 'https://www.3mindia.in/3M/en_IN/car-care-in/',
    },
    {
      id: 'media_catalogue',
      title: '3M Aundh Balewadi Service Catalogue',
      type: 'catalogue',
      url: 'https://www.3mindia.in/3M/en_IN/car-care-in/services/',
    },
    {
      id: 'media_video',
      title: 'PPF Self-Healing & Gloss Demo',
      type: 'video',
      url: 'https://www.3mindia.in/3M/en_IN/car-care-in/',
    },
    {
      id: 'media_location',
      title: '3M Car Care Studio · Aundh Balewadi — Maps Pin',
      type: 'location',
      url: 'https://maps.google.com/?q=Sr.No+157/158+Kalamkar+Corner+near+Jupiter+Hospital+Baner+Pune+411045',
    },
    {
      id: 'media_review',
      title: 'Google Review Link',
      type: 'review',
      url: 'https://g.page/r/3M-Car-Care-Aundh-Balewadi/review',
    },
  ],
  advisors: DEFAULT_ADVISORS,
  monthlyTarget: 25,
  studio: {
    name: '3M Car Care Studio · Aundh Balewadi',
    address: 'Sr.No 157/158 Kalamkar Corner, near Jupiter Hospital, Opposite Rutupurna Society, Baner, Pune 411045',
    mapsLink: 'https://maps.google.com/?q=Sr.No+157/158+Kalamkar+Corner+near+Jupiter+Hospital+Baner+Pune+411045',
    phone: '9090381999, 7066771999',
    email: '3mcarcareaundh.balewadi@gmail.com',
    gstin: '27ABBFK2867K1ZZ',
    reviewLink: 'https://g.page/r/3M-Car-Care-Aundh-Balewadi/review',
  },
  scoreRules: {
    budgetGiven: 20,
    luxuryCar: 15,
    askedQuotation: 20,
    recentReply: 15,
    reschedulePenalty: -15,
    stalePenalty: -20,
  },
  bays: {
    bayCount: 3,
    slotMinutes: 120,
    openTime: '09:30',
    closeTime: '19:30',
  },
};

export const LEAD_SOURCES = [
  'Walk-in',
  'Instagram',
  'Google',
  'Justdial',
  'Reference',
  'Call',
  'Self-registered',
  'Other',
];

export const LOST_REASONS = [
  'Price',
  'Went elsewhere',
  'No response',
  'Not needed now',
  'Other',
];

export async function ensureDefaultSettings(): Promise<void> {
  const ref = doc(db, 'settings', 'stages');
  const snap = await getDoc(ref);
  if (snap.exists()) return;

  const ts = serverTimestamp();
  await Promise.all([
    setDoc(doc(db, 'settings', 'stages'), { list: DEFAULT_SETTINGS.stages, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'followupRules'), { rules: DEFAULT_SETTINGS.followupRules, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'services'), { list: DEFAULT_SETTINGS.services, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'packages'), { list: DEFAULT_SETTINGS.packages, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'templates'), { map: DEFAULT_SETTINGS.templates, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'media'), { list: DEFAULT_SETTINGS.media, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'advisors'), { list: DEFAULT_SETTINGS.advisors, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'targets'), { monthlyTarget: DEFAULT_SETTINGS.monthlyTarget, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'studio'), { ...DEFAULT_SETTINGS.studio, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'scoreRules'), { ...DEFAULT_SETTINGS.scoreRules, updatedAt: ts }),
    setDoc(doc(db, 'settings', 'bays'), { ...DEFAULT_SETTINGS.bays, updatedAt: ts }),
  ]);
}

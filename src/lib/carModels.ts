import type { CarSegment } from '../types/crm';

export interface CarModelEntry {
  company: string;
  model: string;
  segment: CarSegment;
}

export const CAR_MODEL_SEGMENTS: CarModelEntry[] = [
  // Maruti Suzuki
  { company: 'Maruti Suzuki', model: 'Alto K10', segment: 'small' },
  { company: 'Maruti Suzuki', model: 'S-Presso', segment: 'small' },
  { company: 'Maruti Suzuki', model: 'Celerio', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Wagon R', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Eeco', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Swift', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Dzire', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Baleno', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Ignis', segment: 'small' },
  { company: 'Maruti Suzuki', model: 'Brezza', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'S-Cross', segment: 'large' },
  { company: 'Maruti Suzuki', model: 'Fronx', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Grand Vitara', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'Victoris', segment: 'large' },
  { company: 'Maruti Suzuki', model: 'Ertiga', segment: 'large' },
  { company: 'Maruti Suzuki', model: 'XL6', segment: 'large' },
  { company: 'Maruti Suzuki', model: 'Invicto', segment: 'large' },
  { company: 'Maruti Suzuki', model: 'Jimny', segment: 'medium' },
  { company: 'Maruti Suzuki', model: 'e Vitara', segment: 'medium' },

  // Tata Motors
  { company: 'Tata Motors', model: 'Tiago', segment: 'medium' },
  { company: 'Tata Motors', model: 'Tiago EV', segment: 'medium' },
  { company: 'Tata Motors', model: 'Tigor', segment: 'medium' },
  { company: 'Tata Motors', model: 'Tigor EV', segment: 'medium' },
  { company: 'Tata Motors', model: 'Altroz', segment: 'medium' },
  { company: 'Tata Motors', model: 'Aeiris', segment: 'medium' },
  { company: 'Tata Motors', model: 'Punch', segment: 'medium' },
  { company: 'Tata Motors', model: 'Punch EV', segment: 'medium' },
  { company: 'Tata Motors', model: 'Nexon', segment: 'medium' },
  { company: 'Tata Motors', model: 'Nexon EV', segment: 'medium' },
  { company: 'Tata Motors', model: 'Curvv', segment: 'large' },
  { company: 'Tata Motors', model: 'Curvv EV', segment: 'large' },
  { company: 'Tata Motors', model: 'Harrier', segment: 'large' },
  { company: 'Tata Motors', model: 'Harrier EV', segment: 'large' },
  { company: 'Tata Motors', model: 'Safari', segment: 'xlarge' },
  { company: 'Tata Motors', model: 'Sierra', segment: 'large' },
  { company: 'Tata Motors', model: 'Sierra EV', segment: 'large' },

  // Mahindra
  { company: 'Mahindra', model: 'Bolero', segment: 'large' },
  { company: 'Mahindra', model: 'Bolero Neo', segment: 'medium' },
  { company: 'Mahindra', model: 'Bolero Neo Plus', segment: 'medium' },
  { company: 'Mahindra', model: 'Thar', segment: 'medium' },
  { company: 'Mahindra', model: 'Thar ROXX', segment: 'large' },
  { company: 'Mahindra', model: 'Scorpio Classic', segment: 'large' },
  { company: 'Mahindra', model: 'Scorpio-N', segment: 'large' },
  { company: 'Mahindra', model: 'XUV 3XO', segment: 'medium' },
  { company: 'Mahindra', model: 'XUV700', segment: 'xlarge' },
  { company: 'Mahindra', model: 'XUV 7XO', segment: 'xlarge' },
  { company: 'Mahindra', model: 'XUV 3XO EV', segment: 'medium' },
  { company: 'Mahindra', model: 'XUV400 EV', segment: 'medium' },
  { company: 'Mahindra', model: 'BE 6', segment: 'large' },
  { company: 'Mahindra', model: 'XEV 9e', segment: 'xlarge' },
  { company: 'Mahindra', model: 'XEV 9S', segment: 'xlarge' },
  { company: 'Mahindra', model: 'Marazzo', segment: 'xlarge' },

  // Hyundai
  { company: 'Hyundai', model: 'Grand i10 Nios', segment: 'medium' },
  { company: 'Hyundai', model: 'i20', segment: 'medium' },
  { company: 'Hyundai', model: 'i20 N Line', segment: 'medium' },
  { company: 'Hyundai', model: 'Aura', segment: 'medium' },
  { company: 'Hyundai', model: 'Exter', segment: 'medium' },
  { company: 'Hyundai', model: 'Venue', segment: 'medium' },
  { company: 'Hyundai', model: 'Venue N Line', segment: 'medium' },
  { company: 'Hyundai', model: 'Verna', segment: 'medium' },
  { company: 'Hyundai', model: 'Creta', segment: 'large' },
  { company: 'Hyundai', model: 'Creta N Line', segment: 'large' },
  { company: 'Hyundai', model: 'Alcazar', segment: 'large' },
  { company: 'Hyundai', model: 'Tucson', segment: 'large' },
  { company: 'Hyundai', model: 'Ioniq 5', segment: 'large' },
  { company: 'Hyundai', model: 'Ioniq 6', segment: 'large' },
  { company: 'Hyundai', model: 'Kona Electric', segment: 'medium' },

  // Kia
  { company: 'Kia', model: 'Sonet', segment: 'medium' },
  { company: 'Kia', model: 'Seltos', segment: 'large' },
  { company: 'Kia', model: 'Syros', segment: 'medium' },
  { company: 'Kia', model: 'Carens', segment: 'large' },
  { company: 'Kia', model: 'Carens Clavis', segment: 'large' },
  { company: 'Kia', model: 'Carens Clavis EV', segment: 'large' },
  { company: 'Kia', model: 'EV6', segment: 'large' },
  { company: 'Kia', model: 'EV9', segment: 'xlarge' },
  { company: 'Kia', model: 'Carnival', segment: 'xlarge' },
  { company: 'Kia', model: 'EV3', segment: 'medium' },

  // Toyota
  { company: 'Toyota', model: 'Glanza', segment: 'medium' },
  { company: 'Toyota', model: 'Taisor', segment: 'medium' },
  { company: 'Toyota', model: 'Urban Cruiser Hyryder', segment: 'medium' },
  { company: 'Toyota', model: 'Innova Crysta', segment: 'xlarge' },
  { company: 'Toyota', model: 'Innova Hycross', segment: 'xlarge' },
  { company: 'Toyota', model: 'Rumion', segment: 'large' },
  { company: 'Toyota', model: 'Fortuner', segment: 'xlarge' },
  { company: 'Toyota', model: 'Legender', segment: 'xlarge' },
  { company: 'Toyota', model: 'Hilux', segment: 'xlarge' },
  { company: 'Toyota', model: 'Camry', segment: 'xlarge' },
  { company: 'Toyota', model: 'Vellfire', segment: 'xlarge' },
  { company: 'Toyota', model: 'Land Cruiser 300', segment: 'xlarge' },
  { company: 'Toyota', model: 'Land Cruiser Prado', segment: 'xlarge' },
  { company: 'Toyota', model: 'Urban Cruiser Ebella', segment: 'medium' },

  // Honda
  { company: 'Honda', model: 'Amaze', segment: 'medium' },
  { company: 'Honda', model: 'City', segment: 'medium' },
  { company: 'Honda', model: 'City e:HEV', segment: 'medium' },
  { company: 'Honda', model: 'Elevate', segment: 'large' },
  { company: 'Honda', model: 'Civic', segment: 'large' },
  { company: 'Honda', model: 'Accord', segment: 'large' },

  // MG Motor
  { company: 'MG Motor', model: 'Comet EV', segment: 'small' },
  { company: 'MG Motor', model: 'Windsor EV', segment: 'large' },
  { company: 'MG Motor', model: 'ZS EV', segment: 'medium' },
  { company: 'MG Motor', model: 'Hector', segment: 'large' },
  { company: 'MG Motor', model: 'Hector Plus', segment: 'xlarge' },
  { company: 'MG Motor', model: 'Astor', segment: 'medium' },
  { company: 'MG Motor', model: 'Gloster', segment: 'xlarge' },
  { company: 'MG Motor', model: 'Majestor', segment: 'xlarge' },
  { company: 'MG Motor', model: 'Cyberster', segment: 'medium' },
  { company: 'MG Motor', model: 'M9', segment: 'xlarge' },

  // Volkswagen
  { company: 'Volkswagen', model: 'Polo', segment: 'medium' },
  { company: 'Volkswagen', model: 'Taigun', segment: 'medium' },
  { company: 'Volkswagen', model: 'Virtus', segment: 'medium' },
  { company: 'Volkswagen', model: 'Tiguan', segment: 'xlarge' },
  { company: 'Volkswagen', model: 'T-Roc', segment: 'large' },
  { company: 'Volkswagen', model: 'Golf GTI', segment: 'medium' },
  { company: 'Volkswagen', model: 'Tayron R-Line', segment: 'large' },

  // Škoda
  { company: 'Škoda', model: 'Kylaq', segment: 'medium' },
  { company: 'Škoda', model: 'Kushaq', segment: 'medium' },
  { company: 'Škoda', model: 'Karoq', segment: 'medium' },
  { company: 'Škoda', model: 'Slavia', segment: 'medium' },
  { company: 'Škoda', model: 'Kodiaq', segment: 'xlarge' },
  { company: 'Škoda', model: 'Octavia RS', segment: 'large' },
  { company: 'Škoda', model: 'Superb', segment: 'large' },

  // Jeep
  { company: 'Jeep', model: 'Compass', segment: 'large' },
  { company: 'Jeep', model: 'Meridian', segment: 'xlarge' },
  { company: 'Jeep', model: 'Wrangler', segment: 'large' },
  { company: 'Jeep', model: 'Grand Cherokee', segment: 'xlarge' },
  { company: 'Jeep', model: 'Avenger', segment: 'large' },

  // Volvo
  { company: 'Volvo', model: 'XC40', segment: 'medium' },
  { company: 'Volvo', model: 'XC60', segment: 'large' },
  { company: 'Volvo', model: 'XC90', segment: 'xlarge' },
  { company: 'Volvo', model: 'EX30', segment: 'medium' },
  { company: 'Volvo', model: 'EX40', segment: 'medium' },
  { company: 'Volvo', model: 'EC40', segment: 'medium' },
  { company: 'Volvo', model: 'EX90', segment: 'xlarge' },
  { company: 'Volvo', model: 'S90', segment: 'large' },

  // Renault
  { company: 'Renault', model: 'Kwid', segment: 'medium' },
  { company: 'Renault', model: 'Triber', segment: 'medium' },
  { company: 'Renault', model: 'Kiger', segment: 'medium' },
  { company: 'Renault', model: 'Duster', segment: 'large' },
  { company: 'Renault', model: 'Bigster', segment: 'large' },

  // Nissan
  { company: 'Nissan', model: 'Magnite', segment: 'medium' },
  { company: 'Nissan', model: 'X-Trail', segment: 'medium' },
  { company: 'Nissan', model: 'Gravite', segment: 'medium' },
  { company: 'Nissan', model: 'Tekton', segment: 'medium' },

  // Citroën
  { company: 'Citroën', model: 'C3', segment: 'small' },
  { company: 'Citroën', model: 'ë-C3', segment: 'small' },
  { company: 'Citroën', model: 'Aircross', segment: 'medium' },
  { company: 'Citroën', model: 'Basalt', segment: 'medium' },
  { company: 'Citroën', model: 'C5 Aircross', segment: 'large' },

  // BYD
  { company: 'BYD', model: 'Atto 3', segment: 'medium' },
  { company: 'BYD', model: 'Seal', segment: 'large' },
  { company: 'BYD', model: 'Sealion 7', segment: 'large' },
  { company: 'BYD', model: 'eMAX 7', segment: 'large' },
  { company: 'BYD', model: 'Seal 6', segment: 'large' },

  // Mercedes-Benz
  { company: 'Mercedes-Benz', model: 'A-Class Limousine', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'C-Class', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'E-Class', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'S-Class', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'Mercedes-Maybach S-Class', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'EQA', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'EQB', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'EQE SUV', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'EQS', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'EQS SUV', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'GLA', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'GLB', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'GLC', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'GLE', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'GLS', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'Mercedes-Maybach GLS', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'G-Class', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'AMG A 45 S', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'AMG C 43', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'AMG CLE 53', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'AMG GLC 43', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'AMG GLE 53', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'AMG G 63', segment: 'xlarge' },
  { company: 'Mercedes-Benz', model: 'AMG GT 63', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'CLE Cabriolet', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'CLE Coupe', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'SL Roadster', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'AMG GT Coupe', segment: 'large' },
  { company: 'Mercedes-Benz', model: 'V-Class', segment: 'xlarge' },

  // BMW
  { company: 'BMW', model: '2 Series Gran Coupe', segment: 'large' },
  { company: 'BMW', model: '3 Series Long Wheelbase', segment: 'large' },
  { company: 'BMW', model: '5 Series Long Wheelbase', segment: 'large' },
  { company: 'BMW', model: '7 Series', segment: 'xlarge' },
  { company: 'BMW', model: 'i4', segment: 'large' },
  { company: 'BMW', model: 'i5', segment: 'large' },
  { company: 'BMW', model: 'i7', segment: 'xlarge' },
  { company: 'BMW', model: 'Z4', segment: 'large' },
  { company: 'BMW', model: 'X1', segment: 'large' },
  { company: 'BMW', model: 'X3', segment: 'large' },
  { company: 'BMW', model: 'X5', segment: 'xlarge' },
  { company: 'BMW', model: 'X7', segment: 'xlarge' },
  { company: 'BMW', model: 'XM', segment: 'xlarge' },
  { company: 'BMW', model: 'iX1', segment: 'large' },
  { company: 'BMW', model: 'iX', segment: 'xlarge' },
  { company: 'BMW', model: 'M2', segment: 'large' },
  { company: 'BMW', model: 'M340i', segment: 'large' },
  { company: 'BMW', model: 'M4', segment: 'large' },
  { company: 'BMW', model: 'M5', segment: 'xlarge' },
  { company: 'BMW', model: 'M8', segment: 'large' },
  { company: 'BMW', model: 'X3 M50', segment: 'large' },
  { company: 'BMW', model: 'X6', segment: 'xlarge' },

  // Audi
  { company: 'Audi', model: 'A4', segment: 'large' },
  { company: 'Audi', model: 'A6', segment: 'large' },
  { company: 'Audi', model: 'A8 L', segment: 'xlarge' },
  { company: 'Audi', model: 'Q3', segment: 'large' },
  { company: 'Audi', model: 'Q3 Sportback', segment: 'large' },
  { company: 'Audi', model: 'Q5', segment: 'large' },
  { company: 'Audi', model: 'Q7', segment: 'xlarge' },
  { company: 'Audi', model: 'Q8', segment: 'xlarge' },
  { company: 'Audi', model: 'Q8 e-tron', segment: 'xlarge' },
  { company: 'Audi', model: 'Q8 Sportback e-tron', segment: 'xlarge' },
  { company: 'Audi', model: 'e-tron GT', segment: 'large' },
  { company: 'Audi', model: 'RS e-tron GT', segment: 'large' },
  { company: 'Audi', model: 'S5 Sportback', segment: 'large' },
  { company: 'Audi', model: 'RS Q8', segment: 'xlarge' },
  { company: 'Audi', model: 'Q6 e-tron', segment: 'large' },

  // Jaguar
  { company: 'Jaguar', model: 'F-Pace', segment: 'large' },
  { company: 'Jaguar', model: 'F-Type', segment: 'large' },
  { company: 'Jaguar', model: 'XE', segment: 'large' },
  { company: 'Jaguar', model: 'XF', segment: 'large' },
  { company: 'Jaguar', model: 'I-Pace', segment: 'large' },

  // Lexus
  { company: 'Lexus', model: 'ES', segment: 'xlarge' },
  { company: 'Lexus', model: 'LS', segment: 'xlarge' },
  { company: 'Lexus', model: 'LM', segment: 'xlarge' },
  { company: 'Lexus', model: 'NX', segment: 'large' },
  { company: 'Lexus', model: 'RX', segment: 'xlarge' },
  { company: 'Lexus', model: 'LX', segment: 'xlarge' },
  { company: 'Lexus', model: 'LC 500h', segment: 'large' },
  { company: 'Lexus', model: 'UX', segment: 'large' },
  { company: 'Lexus', model: 'LBX', segment: 'large' },

  // Land Rover
  { company: 'Land Rover', model: 'Range Rover', segment: 'xlarge' },
  { company: 'Land Rover', model: 'Range Rover Sport', segment: 'xlarge' },
  { company: 'Land Rover', model: 'Range Rover Velar', segment: 'large' },
  { company: 'Land Rover', model: 'Range Rover Evoque', segment: 'large' },
  { company: 'Land Rover', model: 'Defender 90', segment: 'large' },
  { company: 'Land Rover', model: 'Defender 110', segment: 'xlarge' },
  { company: 'Land Rover', model: 'Defender 130', segment: 'xlarge' },
  { company: 'Land Rover', model: 'Discovery', segment: 'xlarge' },
  { company: 'Land Rover', model: 'Discovery Sport', segment: 'large' },

  // Porsche
  { company: 'Porsche', model: '911 Carrera', segment: 'large' },
  { company: 'Porsche', model: '911 Carrera GTS', segment: 'large' },
  { company: 'Porsche', model: '911 Turbo', segment: 'large' },
  { company: 'Porsche', model: '911 GT3', segment: 'large' },
  { company: 'Porsche', model: '718 Boxster', segment: 'large' },
  { company: 'Porsche', model: '718 Cayman', segment: 'large' },
  { company: 'Porsche', model: 'Macan', segment: 'large' },
  { company: 'Porsche', model: 'Macan Electric', segment: 'large' },
  { company: 'Porsche', model: 'Cayenne', segment: 'xlarge' },
  { company: 'Porsche', model: 'Cayenne Coupe', segment: 'xlarge' },
  { company: 'Porsche', model: 'Panamera', segment: 'xlarge' },
  { company: 'Porsche', model: 'Taycan', segment: 'large' },
  { company: 'Porsche', model: 'Taycan Cross Turismo', segment: 'large' },

  // MINI
  { company: 'MINI', model: 'Cooper 3-Door', segment: 'small' },
  { company: 'MINI', model: 'Cooper 5-Door', segment: 'small' },
  { company: 'MINI', model: 'Cooper Convertible', segment: 'small' },
  { company: 'MINI', model: 'Countryman', segment: 'large' },
  { company: 'MINI', model: 'Countryman Electric', segment: 'large' },
  { company: 'MINI', model: 'Aceman', segment: 'small' },
  { company: 'MINI', model: 'John Cooper Works (JCW) Cooper', segment: 'small' },
  { company: 'MINI', model: 'John Cooper Works (JCW) Countryman', segment: 'large' },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeWords(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ALIAS_MODEL_HINTS: Record<string, string> = {
  alto: 'Alto K10',
  spresso: 'S-Presso',
  scorpio: 'Scorpio-N',
  innova: 'Innova Crysta',
  hyryder: 'Urban Cruiser Hyryder',
  taisor: 'Taisor',
  maybach: 'Mercedes-Maybach S-Class',
  gwagon: 'G-Class',
  cooper: 'Cooper 3-Door',
  mini: 'Cooper 3-Door',
  defender: 'Defender 110',
  octavia: 'Octavia RS',
  '3series': '3 Series Long Wheelbase',
  '5series': '5 Series Long Wheelbase',
  '911': '911 Carrera',
};

const INDEXED_MODELS = CAR_MODEL_SEGMENTS.map((entry) => ({
  entry,
  compactModel: normalizeText(entry.model),
  compactFull: normalizeText(`${entry.company} ${entry.model}`),
  wordsModel: normalizeWords(entry.model),
  wordsFull: normalizeWords(`${entry.company} ${entry.model}`),
})).sort((a, b) => b.compactModel.length - a.compactModel.length);

export function detectCarModelMatch(input: string): CarModelEntry | null {
  const compact = normalizeText(input);
  if (compact.length < 2) return null;

  // 1. Exact compact match on model or "Company Model"
  for (const item of INDEXED_MODELS) {
    if (item.compactModel === compact || item.compactFull === compact) {
      return item.entry;
    }
  }

  // 2. Alias / common shorthand match (e.g. "Innova", "Scorpio", "Alto", "3 Series")
  const aliasTarget = ALIAS_MODEL_HINTS[compact];
  if (aliasTarget) {
    const found = CAR_MODEL_SEGMENTS.find((e) => e.model === aliasTarget);
    if (found) return found;
  }

  // 3. Input contains full model name as whole word(s), e.g. "Hyundai Creta SX" or "BMW X3 xDrive"
  const inputWords = ` ${normalizeWords(input)} `;
  for (const item of INDEXED_MODELS) {
    if (item.wordsModel.length >= 2 && inputWords.includes(` ${item.wordsModel} `)) {
      return item.entry;
    }
  }

  // 4. Compact containment for inputs like "XUV 700" or "Toyota Fortuner 4x4"
  if (compact.length >= 3) {
    for (const item of INDEXED_MODELS) {
      if (item.compactModel.length >= 3 && compact.includes(item.compactModel)) {
        return item.entry;
      }
    }
  }

  return null;
}

export function searchCarModelSuggestions(input: string, maxResults = 8): CarModelEntry[] {
  const words = normalizeWords(input);
  const compact = normalizeText(input);
  if (!compact) return [];

  const matches: { entry: CarModelEntry; score: number }[] = [];
  for (const item of INDEXED_MODELS) {
    if (item.compactModel === compact || item.compactFull === compact) {
      matches.push({ entry: item.entry, score: 100 });
    } else if (item.compactModel.startsWith(compact)) {
      matches.push({ entry: item.entry, score: 90 - item.compactModel.length * 0.1 });
    } else if (item.wordsFull.includes(words) || item.compactFull.includes(compact)) {
      matches.push({ entry: item.entry, score: 60 - item.compactModel.length * 0.1 });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, maxResults).map((m) => m.entry);
}

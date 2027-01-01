export type UnitFamily =
  | 'mass'
  | 'volume'
  | 'length'
  | 'count'
  | 'bks'
  | 'dus'
  | 'sak'
  | 'tabung'
  | 'ikat'
  | 'botol'
  | 'kaleng'
  | 'lembar'
  | 'roll';

interface UnitDef {
  family: UnitFamily;
  toBase: number;
}

const UNIT_ALIASES: Record<string, string> = {
  mg: 'mg',
  miligram: 'mg',
  miligrams: 'mg',
  g: 'g',
  gr: 'g',
  grm: 'g',
  gram: 'g',
  grams: 'g',
  ons: 'ons',
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',

  ml: 'ml',
  mlt: 'ml',
  mili: 'ml',
  mililiter: 'ml',
  mililiters: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  cc: 'ml',
  cl: 'cl',
  centiliter: 'cl',
  l: 'l',
  lt: 'l',
  ltr: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',

  mm: 'mm',
  milimeter: 'mm',
  cm: 'cm',
  sentimeter: 'cm',
  m: 'm',
  meter: 'm',
  meters: 'm',
  km: 'km',
  kilometer: 'km',

  pcs: 'pcs',
  pc: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  buah: 'pcs',
  bh: 'pcs',
  biji: 'pcs',
  bj: 'pcs',
  lusin: 'lusin',
  dozen: 'lusin',
  doz: 'lusin',
  lusinan: 'lusin',

  bks: 'bks',
  bungkus: 'bks',
  pack: 'bks',
  packs: 'bks',
  pak: 'bks',
  dus: 'dus',
  dos: 'dus',
  karton: 'dus',
  krt: 'dus',
  kardus: 'dus',
  box: 'dus',
  boxes: 'dus',
  sak: 'sak',
  karung: 'sak',
  tabung: 'tabung',
  ikat: 'ikat',
  botol: 'botol',
  kaleng: 'kaleng',
  lembar: 'lembar',
  sheet: 'lembar',
  roll: 'roll',
  rol: 'roll',
  gulung: 'roll',
};

const UNITS: Record<string, UnitDef> = {
  mg: { family: 'mass', toBase: 0.001 },
  g: { family: 'mass', toBase: 1 },
  ons: { family: 'mass', toBase: 100 },
  kg: { family: 'mass', toBase: 1000 },

  ml: { family: 'volume', toBase: 1 },
  cl: { family: 'volume', toBase: 10 },
  l: { family: 'volume', toBase: 1000 },

  mm: { family: 'length', toBase: 0.001 },
  cm: { family: 'length', toBase: 0.01 },
  m: { family: 'length', toBase: 1 },
  km: { family: 'length', toBase: 1000 },

  pcs: { family: 'count', toBase: 1 },
  lusin: { family: 'count', toBase: 12 },

  bks: { family: 'bks', toBase: 1 },
  dus: { family: 'dus', toBase: 1 },
  sak: { family: 'sak', toBase: 1 },
  tabung: { family: 'tabung', toBase: 1 },
  ikat: { family: 'ikat', toBase: 1 },
  botol: { family: 'botol', toBase: 1 },
  kaleng: { family: 'kaleng', toBase: 1 },
  lembar: { family: 'lembar', toBase: 1 },
  roll: { family: 'roll', toBase: 1 },
};

/** Huruf kecil, tanpa tanda baca, lalu dipetakan ke nama satuan baku. */
export function normalizeUnit(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._-]+/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
  if (!cleaned) return '';
  return UNIT_ALIASES[cleaned] ?? cleaned;
}

/** Banyaknya satuan `to` dalam 1 satuan `from`, atau null bila tak sekeluarga. */
export function unitsPer(from: string | null | undefined, to: string | null | undefined): number | null {
  const a = normalizeUnit(from);
  const b = normalizeUnit(to);
  if (!a || !b) return null;
  if (a === b) return 1;
  const defA = UNITS[a];
  const defB = UNITS[b];
  if (!defA || !defB || defA.family !== defB.family) return null;
  return defA.toBase / defB.toBase;
}

/** Konversi jumlah; null bila satuan tidak dapat dikonversi. */
export function convertQty(
  qty: number,
  from: string | null | undefined,
  to: string | null | undefined
): number | null {
  if (!Number.isFinite(qty)) return null;
  const factor = unitsPer(from, to);
  return factor === null ? null : qty * factor;
}

/** Harga per satuan `from` menjadi harga per satuan `to`; null bila tak dapat dikonversi. */
export function convertPrice(
  pricePerFrom: number,
  from: string | null | undefined,
  to: string | null | undefined
): number | null {
  if (!Number.isFinite(pricePerFrom)) return null;
  const factor = unitsPer(from, to);
  return factor === null ? null : pricePerFrom / factor;
}

export function canConvert(from: string | null | undefined, to: string | null | undefined): boolean {
  return unitsPer(from, to) !== null;
}

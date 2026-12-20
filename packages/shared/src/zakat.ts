/**
 * Zakat arithmetic shared by the web calculator (and available to any future
 * client). It is deliberately an estimate: gold and silver prices come from
 * the server's once/twice-daily market-price snapshot (never typed in by the
 * member), and the madhhab is an explicit choice.
 *
 * Hanafi: 20 dinars = 7.5 tola = 87.48 g gold; 200 dirhams = 52.5 tola =
 * 612.36 g silver. Gold, silver (including jewelry), cash and trade wealth
 * are combined, debts due now are deducted, and nisab is tested at the start
 * and end of the hawl.
 *
 * Shafi‘i: 20 dinars ≈ 85 g gold and 200 dirhams ≈ 595 g silver (common
 * contemporary conversions). Gold, silver and cash/trade wealth are assessed
 * separately; debts are not deducted (relied-upon view); customary jewelry
 * worn regularly is exempt within limits; wealth must remain above nisab
 * throughout the hawl.
 */

export const ZAKAT_RATE = 0.025;
export const ZAKAT_HAWL_DAYS = 354;

export const ZAKAT_MADHHABS = ['HANAFI', 'SHAFII'] as const;
export type ZakatMadhhab = (typeof ZAKAT_MADHHABS)[number];

export const ZAKAT_MADHHAB_LABELS: Record<ZakatMadhhab, string> = {
  HANAFI: 'Hanafi',
  SHAFII: 'Shafi‘i'
};

export const ZAKAT_CASH_BASES = ['silver', 'gold'] as const;
export type ZakatCashBasis = (typeof ZAKAT_CASH_BASES)[number];

export const ZAKAT_NISAB_GRAMS: Record<ZakatMadhhab, { gold: number; silver: number }> = {
  HANAFI: { gold: 87.48, silver: 612.36 },
  SHAFII: { gold: 85, silver: 595 }
};

/** What the member enters. Money figures are in the currency they are viewing. */
export interface ZakatFigures {
  cash: number;
  bank: number;
  goldGrams: number;
  silverGrams: number;
  goldJewelryGrams: number;
  silverJewelryGrams: number;
  longTermShares: number;
  tradingShares: number;
  businessInventory: number;
  owed: number;
  debtsDue: number;
}

export const ZAKAT_FIGURE_KEYS = [
  'cash',
  'bank',
  'goldGrams',
  'silverGrams',
  'goldJewelryGrams',
  'silverJewelryGrams',
  'longTermShares',
  'tradingShares',
  'businessInventory',
  'owed',
  'debtsDue'
] as const satisfies readonly (keyof ZakatFigures)[];

export function emptyZakatFigures(): ZakatFigures {
  return {
    cash: 0,
    bank: 0,
    goldGrams: 0,
    silverGrams: 0,
    goldJewelryGrams: 0,
    silverJewelryGrams: 0,
    longTermShares: 0,
    tradingShares: 0,
    businessInventory: 0,
    owed: 0,
    debtsDue: 0
  };
}

export interface ZakatPrices {
  /** Latest daily gold price per gram, in the member's currency. */
  goldPerGram: number;
  /** Latest daily silver price per gram, in the member's currency. */
  silverPerGram: number;
}

export type ZakatPotKey = 'combined' | 'money' | 'gold' | 'silver';

export interface ZakatPot {
  key: ZakatPotKey;
  label: string;
  /** Value subject to Zakat in this pot (after exempt jewelry where relevant). */
  subject: number;
  nisab: number;
  reached: boolean;
  due: number;
  /** Plain wording of the nisab threshold, e.g. "85 g gold". */
  basis: string;
}

export interface ZakatResult {
  madhhab: ZakatMadhhab;
  /** False until both metal prices are present and the figures make sense. */
  ready: boolean;
  /** Messages explaining why no estimate can be shown yet. */
  problems: string[];
  goldValue: number;
  silverValue: number;
  /** Total zakatable assets before any deduction. */
  assets: number;
  /** Debts deducted (Hanafi only; always 0 for Shafi‘i). */
  liabilities: number;
  /** Assets less deducted debts. */
  net: number;
  /** Headline nisab: the combined (lower) nisab for Hanafi, or the cash/trade nisab for Shafi‘i. */
  nisab: number;
  nisabLabel: string;
  reached: boolean;
  /** Total Zakat due: 2.5% of each pot that reached its nisab. */
  payable: number;
  pots: ZakatPot[];
}

function money(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function pot(
  key: ZakatPotKey,
  label: string,
  subject: number,
  nisab: number,
  basis: string
): ZakatPot {
  const reached = subject > 0 && subject >= nisab;
  return {
    key,
    label,
    subject,
    nisab,
    reached,
    due: reached ? subject * ZAKAT_RATE : 0,
    basis
  };
}

function formatGrams(grams: number): string {
  return `${grams.toLocaleString('en-US', { maximumFractionDigits: 2 })} g`;
}

export function calculateZakat(input: {
  madhhab: ZakatMadhhab;
  cashBasis: ZakatCashBasis;
  figures: ZakatFigures;
  prices: ZakatPrices;
}): ZakatResult {
  const { madhhab, cashBasis } = input;
  const figures: ZakatFigures = {
    cash: money(input.figures.cash),
    bank: money(input.figures.bank),
    goldGrams: money(input.figures.goldGrams),
    silverGrams: money(input.figures.silverGrams),
    goldJewelryGrams: money(input.figures.goldJewelryGrams),
    silverJewelryGrams: money(input.figures.silverJewelryGrams),
    longTermShares: money(input.figures.longTermShares),
    tradingShares: money(input.figures.tradingShares),
    businessInventory: money(input.figures.businessInventory),
    owed: money(input.figures.owed),
    debtsDue: money(input.figures.debtsDue)
  };
  const goldPrice = money(input.prices.goldPerGram);
  const silverPrice = money(input.prices.silverPerGram);

  const problems: string[] = [];
  if (goldPrice <= 0) problems.push('The daily gold price is not available yet. Try again shortly.');
  if (silverPrice <= 0) problems.push('The daily silver price is not available yet. Try again shortly.');
  if (madhhab === 'SHAFII' && figures.goldJewelryGrams > figures.goldGrams) {
    problems.push('Exempt gold jewelry cannot be more than the gold you entered.');
  }
  if (madhhab === 'SHAFII' && figures.silverJewelryGrams > figures.silverGrams) {
    problems.push('Exempt silver jewelry cannot be more than the silver you entered.');
  }

  const goldValue = figures.goldGrams * goldPrice;
  const silverValue = figures.silverGrams * silverPrice;
  const grams = ZAKAT_NISAB_GRAMS[madhhab];
  const ready = problems.length === 0;

  if (!ready) {
    return {
      madhhab,
      ready,
      problems,
      goldValue,
      silverValue,
      assets: 0,
      liabilities: 0,
      net: 0,
      nisab: 0,
      nisabLabel: '',
      reached: false,
      payable: 0,
      pots: []
    };
  }

  if (madhhab === 'HANAFI') {
    const assets =
      figures.cash +
      figures.bank +
      figures.owed +
      figures.longTermShares +
      figures.tradingShares +
      figures.businessInventory +
      goldValue +
      silverValue;
    const liabilities = figures.debtsDue;
    const net = Math.max(0, assets - liabilities);
    const goldNisab = grams.gold * goldPrice;
    const silverNisab = grams.silver * silverPrice;
    const lowerIsGold = goldNisab <= silverNisab;
    const nisab = lowerIsGold ? goldNisab : silverNisab;
    const basis = `${formatGrams(grams[lowerIsGold ? 'gold' : 'silver'])} ${lowerIsGold ? 'gold' : 'silver'} — the lower of the two nisabs`;
    const combined = pot('combined', 'Combined zakatable wealth', net, nisab, basis);
    return {
      madhhab,
      ready,
      problems: [],
      goldValue,
      silverValue,
      assets,
      liabilities,
      net,
      nisab,
      nisabLabel: basis,
      reached: combined.reached,
      payable: combined.due,
      pots: [combined]
    };
  }

  // Shafi‘i: each kind of wealth stands on its own; debts are not deducted.
  const goldSubjectGrams = Math.max(0, figures.goldGrams - figures.goldJewelryGrams);
  const silverSubjectGrams = Math.max(0, figures.silverGrams - figures.silverJewelryGrams);
  const goldSubject = goldSubjectGrams * goldPrice;
  const silverSubject = silverSubjectGrams * silverPrice;
  const moneySubject =
    figures.cash +
    figures.bank +
    figures.owed +
    figures.longTermShares +
    figures.tradingShares +
    figures.businessInventory;
  const cashGrams = cashBasis === 'gold' ? grams.gold : grams.silver;
  const cashPrice = cashBasis === 'gold' ? goldPrice : silverPrice;
  const cashNisab = cashGrams * cashPrice;
  const cashBasisLabel = `${formatGrams(cashGrams)} ${cashBasis}`;
  const goldNisab = grams.gold * goldPrice;
  const silverNisab = grams.silver * silverPrice;

  const pots: ZakatPot[] = [
    pot('money', 'Cash, receivables & trade', moneySubject, cashNisab, cashBasisLabel)
  ];
  if (figures.goldGrams > 0) {
    pots.push(pot('gold', 'Gold', goldSubject, goldNisab, `${formatGrams(grams.gold)} gold`));
  }
  if (figures.silverGrams > 0) {
    pots.push(pot('silver', 'Silver', silverSubject, silverNisab, `${formatGrams(grams.silver)} silver`));
  }

  const assets = moneySubject + goldSubject + silverSubject;
  const payable = pots.reduce((sum, item) => sum + item.due, 0);
  return {
    madhhab,
    ready,
    problems: [],
    goldValue,
    silverValue,
    assets,
    liabilities: 0,
    net: assets,
    nisab: cashNisab,
    nisabLabel: `Cash & trade on the ${cashBasis} nisab (${formatGrams(cashGrams)}); gold and silver assessed separately`,
    reached: pots.some((item) => item.reached),
    payable,
    pots
  };
}

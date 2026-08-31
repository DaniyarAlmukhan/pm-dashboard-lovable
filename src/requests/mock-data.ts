import { REGIONS, oblastNameOf } from 'utils/kz-regions.utils';
import {
  PmAirSummary,
  PmAspect,
  PmEnforcementSummary,
  PmRegionObject,
  PmViolation,
  PmWasteArcs,
  PmWasteCode,
  PmWasteFilter,
  PmWasteMap,
} from './pm-overview.request';
import { WasteSummaryMetrics, WasteSummaryResponse, WasteSummaryRow } from './waste-summary.request';
import { FlowStatus, WasteReconciliationResponse } from './waste-reconciliation.request';

/* ── детерминированный псевдослучайный генератор ────────────────────────────
   Значения не меняются между вызовами с одним и тем же ключом (год/область/показатель) —
   иначе цифры на экране «мигали» бы при каждом ререндере/смене фильтра. */

const hashSeed = (key: string): number => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const rngFor = (key: string): (() => number) => {
  let a = hashSeed(key) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const round = (v: number): number => Math.round(v);

export const YEARS = [2026, 2025, 2024];

export const pickYear = (requested: number | undefined): number =>
  requested && YEARS.includes(requested) ? requested : YEARS[0];

/** Условный вес индустриальной нагрузки области — только чтобы карта не была плоской. */
const WEIGHT_BY_KATO: Record<string, number> = {
  '350000000': 1, // Карагандинская
  '550000000': 0.85, // Павлодарская
  '630000000': 0.8, // Восточно-Казахстанская
  '230000000': 0.75, // Атырауская
  '470000000': 0.6, // Мангистауская
  '150000000': 0.55, // Актюбинская
  '610000000': 0.5, // Туркестанская
  '190000000': 0.5, // Алматинская
  '390000000': 0.45, // Костанайская
  '270000000': 0.45, // ЗКО
  '100000000': 0.4, // Абайская
  '110000000': 0.4, // Акмолинская
  '620000000': 0.35, // Ұлытау
  '750000000': 0.35, // г.Алматы
  '310000000': 0.35, // Жамбылская
  '710000000': 0.3, // г.Астана
  '590000000': 0.3, // СКО
  '430000000': 0.3, // Кызылординская
  '790000000': 0.3, // г.Шымкент
  '330000000': 0.25, // Жетісу
};

const weightOf = (kato: string): number => WEIGHT_BY_KATO[kato] ?? 0.4;

/* ── «Воздух» ────────────────────────────────────────────────────────────── */

export const genAirSummary = (year: number | undefined): PmAirSummary => {
  const selectedYear = pickYear(year);
  const rows = REGIONS.map(r => {
    const w = weightOf(r.kato);
    const rnd = rngFor(`air:${r.kato}:${selectedYear}`);
    const gross = round(w * (6000 + rnd() * 42000));
    const limit = round(gross * (1.05 + rnd() * 0.12));
    const excess = round(gross * (0.01 + rnd() * 0.05));
    const captured = round(gross * (0.28 + rnd() * 0.35));
    const recycled = round(captured * (0.15 + rnd() * 0.3));
    const objects = Math.round(4 + w * 22 + rnd() * 8);
    return {
      oblastName: oblastNameOf(r.kato),
      grossTons: gross,
      limitTons: limit,
      excessTons: excess,
      capturedTons: captured,
      recycledTons: recycled,
      objects,
    };
  });
  return { availableYears: YEARS, selectedYear, rows };
};

/* ── «Штрафы и проверки» ─────────────────────────────────────────────────── */

export const genEnforcementSummary = (): PmEnforcementSummary => {
  const fines = REGIONS.map(r => {
    const w = weightOf(r.kato);
    const rnd = rngFor(`fine:${r.kato}`);
    const imposed = round(w * (8_000_000 + rnd() * 60_000_000));
    const collected = round(imposed * (0.35 + rnd() * 0.45));
    const protocols = Math.round(3 + w * 18 + rnd() * 6);
    const unpaidCount = Math.round(protocols * (0.1 + rnd() * 0.25));
    return { oblastName: oblastNameOf(r.kato), imposed, collected, protocols, unpaidCount };
  });
  const inspections = REGIONS.map(r => {
    const w = weightOf(r.kato);
    const rnd = rngFor(`insp:${r.kato}`);
    const total = Math.round(5 + w * 30 + rnd() * 10);
    const violations = Math.round(total * (0.2 + rnd() * 0.3));
    const prescriptions = Math.round(violations * (0.6 + rnd() * 0.3));
    return { oblastName: oblastNameOf(r.kato), total, prescriptions, violations };
  });
  return { fines, inspections };
};

/* ── «Отходы»: сводка формы ──────────────────────────────────────────────── */

const emptyMetrics = (): WasteSummaryMetrics => ({
  beginBalanceTons: 0,
  generatedTons: 0,
  receivedTotalTons: 0,
  utilizedTotalTons: 0,
  reusedTons: 0,
  revisedTons: 0,
  secondaryMaterialTons: 0,
  neutralizedTons: 0,
  destroyedTons: 0,
  buriedTons: 0,
  transferredTons: 0,
  endBalanceTons: 0,
  utilizationPct: null,
  objectsCount: 0,
});

const addMetrics = (a: WasteSummaryMetrics, b: WasteSummaryMetrics): WasteSummaryMetrics => ({
  beginBalanceTons: a.beginBalanceTons + b.beginBalanceTons,
  generatedTons: a.generatedTons + b.generatedTons,
  receivedTotalTons: a.receivedTotalTons + b.receivedTotalTons,
  utilizedTotalTons: a.utilizedTotalTons + b.utilizedTotalTons,
  reusedTons: a.reusedTons + b.reusedTons,
  revisedTons: a.revisedTons + b.revisedTons,
  secondaryMaterialTons: a.secondaryMaterialTons + b.secondaryMaterialTons,
  neutralizedTons: a.neutralizedTons + b.neutralizedTons,
  destroyedTons: a.destroyedTons + b.destroyedTons,
  buriedTons: a.buriedTons + b.buriedTons,
  transferredTons: a.transferredTons + b.transferredTons,
  endBalanceTons: a.endBalanceTons + b.endBalanceTons,
  utilizationPct: null,
  objectsCount: a.objectsCount + b.objectsCount,
});

const genRegionWasteMetrics = (kato: string, year: number): WasteSummaryMetrics => {
  const w = weightOf(kato);
  const rnd = rngFor(`waste:${kato}:${year}`);
  const generatedTons = round(w * (4000 + rnd() * 28000));
  const receivedTotalTons = round(generatedTons * (0.15 + rnd() * 0.25));
  const beginBalanceTons = round(generatedTons * (0.4 + rnd() * 0.4));
  const reusedTons = round(generatedTons * (0.08 + rnd() * 0.1));
  const revisedTons = round(generatedTons * (0.05 + rnd() * 0.08));
  const secondaryMaterialTons = round(revisedTons * (0.3 + rnd() * 0.2));
  const utilizedTotalTons = round(reusedTons + revisedTons + generatedTons * (0.05 + rnd() * 0.05));
  const neutralizedTons = round(generatedTons * (0.02 + rnd() * 0.03));
  const destroyedTons = round(generatedTons * (0.01 + rnd() * 0.02));
  const buriedTons = round(generatedTons * (0.1 + rnd() * 0.15));
  const transferredTons = round(generatedTons * (0.1 + rnd() * 0.2));
  const endBalanceTons = round(
    Math.max(0, beginBalanceTons + generatedTons + receivedTotalTons - utilizedTotalTons -
      neutralizedTons - destroyedTons - buriedTons - transferredTons),
  );
  const objectsCount = Math.round(3 + w * 16 + rnd() * 6);
  return {
    beginBalanceTons,
    generatedTons,
    receivedTotalTons,
    utilizedTotalTons,
    reusedTons,
    revisedTons,
    secondaryMaterialTons,
    neutralizedTons,
    destroyedTons,
    buriedTons,
    transferredTons,
    endBalanceTons,
    utilizationPct: generatedTons > 0 ? (utilizedTotalTons / generatedTons) * 100 : null,
    objectsCount,
  };
};

export const genWasteSummary = (year: number | undefined): WasteSummaryResponse => {
  const selectedYear = pickYear(year);
  const rows: WasteSummaryRow[] = REGIONS.map(r => {
    const metrics = genRegionWasteMetrics(r.kato, selectedYear);
    return {
      key: r.kato,
      label: oblastNameOf(r.kato),
      objectId: null,
      metrics,
      reportsCount: metrics.objectsCount,
      expectedCount: metrics.objectsCount + Math.round(metrics.objectsCount * 0.1),
      missingCount: Math.round(metrics.objectsCount * 0.1),
      coveragePct: 90,
    };
  });
  const country: WasteSummaryRow = {
    key: 'KZ',
    label: 'КАЗАХСТАН',
    objectId: null,
    metrics: rows.reduce((sum, r) => addMetrics(sum, r.metrics), emptyMetrics()),
    reportsCount: rows.reduce((s, r) => s + (r.reportsCount ?? 0), 0),
    expectedCount: rows.reduce((s, r) => s + (r.expectedCount ?? 0), 0),
    missingCount: rows.reduce((s, r) => s + (r.missingCount ?? 0), 0),
    coveragePct: 90,
  };
  return {
    availableYears: YEARS,
    selectedYear,
    dimension: 'REGION',
    country,
    rows,
    reports: {
      total: country.reportsCount ?? 0,
      received: country.reportsCount ?? 0,
      accepted: Math.round((country.reportsCount ?? 0) * 0.9),
      returned: Math.round((country.reportsCount ?? 0) * 0.03),
      notSubmitted: country.missingCount ?? 0,
    },
  };
};

/* ── «Отходы»: сверка передач (только для счётчиков статусов в панели «extra») ── */

const FLOW_STATUSES: FlowStatus[] = ['MATCH', 'MISMATCH', 'SENDER_ONLY', 'RECEIVER_ONLY'];

export const genWasteReconciliation = (year: number | undefined): WasteReconciliationResponse => {
  const selectedYear = pickYear(year);
  const rnd = rngFor(`recon:${selectedYear}`);
  const flows = Array.from({ length: 140 }, (_, i) => {
    const roll = rnd();
    const status: FlowStatus =
      roll < 0.6 ? 'MATCH' : roll < 0.78 ? 'MISMATCH' : roll < 0.9 ? 'SENDER_ONLY' : 'RECEIVER_ONLY';
    const sentTons = status === 'RECEIVER_ONLY' ? null : round(20 + rnd() * 900);
    const recvTons =
      status === 'SENDER_ONLY' ? null : round((sentTons ?? 20 + rnd() * 900) * (status === 'MISMATCH' ? 0.6 + rnd() * 0.3 : 1));
    return {
      senderBin: `9006${String(100000 + Math.floor(rnd() * 899999))}`,
      receiverBin: `8907${String(100000 + Math.floor(rnd() * 899999))}`,
      wasteCode: null,
      contractNumber: null,
      sentTons,
      recvTons,
      status,
      counterpartyReports: status === 'MATCH' ? null : rnd() > 0.5,
      senderObjectId: null,
      receiverObjectId: null,
      receiversForWaste: null,
    };
  });
  return {
    availableYears: YEARS,
    selectedYear,
    selectedQuarter: null,
    source: 'INVENTORY',
    parties: [],
    wastes: {},
    flows,
    withoutRecipient: [],
  };
};

export const genPmWasteMap = (year: number | undefined, _filter: PmWasteFilter): PmWasteMap => ({
  reconciliation: genWasteReconciliation(year),
  summary: genWasteSummary(year),
});

/* ── дуги передач между областями ────────────────────────────────────────── */

export const genWasteArcs = (year: number | undefined, _filter: PmWasteFilter): PmWasteArcs => {
  const selectedYear = pickYear(year);
  const rnd = rngFor(`arcs:${selectedYear}`);
  const sorted = REGIONS.slice().sort((a, b) => weightOf(b.kato) - weightOf(a.kato));
  const arcs = [];
  const statusCounts: Record<string, number> = { MATCH: 0, MISMATCH: 0, SENDER_ONLY: 0, RECEIVER_ONLY: 0 };
  const pairCount = 46;
  for (let i = 0; i < pairCount; i += 1) {
    const from = sorted[i % sorted.length];
    const to = sorted[(i * 3 + 5) % sorted.length];
    if (from.kato === to.kato) continue;
    const roll = rnd();
    const status: FlowStatus =
      roll < 0.55 ? 'MATCH' : roll < 0.75 ? 'MISMATCH' : roll < 0.88 ? 'SENDER_ONLY' : 'RECEIVER_ONLY';
    const w = (weightOf(from.kato) + weightOf(to.kato)) / 2;
    const sentTons = round(80 + w * 3000 * rnd());
    const recvTons = round(sentTons * (status === 'MISMATCH' ? 0.55 + rnd() * 0.3 : 0.95 + rnd() * 0.05));
    const count = Math.round(2 + w * 10 + rnd() * 6);
    statusCounts[status] += count;
    arcs.push({
      fromOblast: oblastNameOf(from.kato),
      toOblast: oblastNameOf(to.kato),
      status,
      count,
      tons: Math.max(sentTons, recvTons),
      sentTons,
      recvTons,
      parties: [
        {
          senderBin: `9006${String(100000 + Math.floor(rnd() * 899999))}`,
          senderName: `ТОО «${from.name}-Ресурс»`,
          receiverBin: `8907${String(100000 + Math.floor(rnd() * 899999))}`,
          receiverName: `ТОО «${to.name}-Втормет»`,
          tons: Math.round(sentTons * (0.4 + rnd() * 0.3)),
        },
      ],
    });
  }
  arcs.sort((a, b) => a.tons - b.tons);
  return {
    availableYears: YEARS,
    selectedYear,
    arcs,
    statusCounts,
    offMapCounts: { MATCH: 3, MISMATCH: 1, SENDER_ONLY: 0, RECEIVER_ONLY: 2 },
  };
};

/* ── дерево видов отхода ─────────────────────────────────────────────────── */

const WASTE_CODES: { code: string; name: string }[] = [
  { code: '01 01 01', name: 'Отходы от разработки рудных полезных ископаемых' },
  { code: '01 03 99', name: 'Отходы обогащения, не оговорённые в других группах' },
  { code: '01 05 05*', name: 'Буровые растворы и отходы, содержащие нефть' },
  { code: '05 01 03*', name: 'Донные осадки нефтеперерабатывающих резервуаров' },
  { code: '06 01 01*', name: 'Серная кислота и сернистая кислота' },
  { code: '10 01 01', name: 'Зола, шлак и пыль котлов (кроме указанных в 10 01 04)' },
  { code: '10 02 02', name: 'Необработанный шлак чёрной металлургии' },
  { code: '12 01 01', name: 'Черновые опилки и стружка чёрных металлов' },
  { code: '13 02 05*', name: 'Нехлорированные машинные, моторные и смазочные масла' },
  { code: '15 01 01', name: 'Бумажная и картонная упаковка' },
  { code: '15 01 02', name: 'Пластмассовая упаковка' },
  { code: '16 01 06', name: 'Транспортные средства, не содержащие жидкостей и опасных компонентов' },
  { code: '17 01 01', name: 'Бетон' },
  { code: '17 04 05', name: 'Железо и сталь' },
  { code: '19 08 05', name: 'Осадки очистки бытовых сточных вод' },
  { code: '20 01 01', name: 'Бумага и картон (коммунальные)' },
  { code: '20 03 01', name: 'Смешанные коммунальные отходы' },
];

export const genWasteCodeOptions = (year: number | undefined): PmWasteCode[] => {
  const selectedYear = pickYear(year);
  const rnd = rngFor(`codes:${selectedYear}`);
  return WASTE_CODES.map(c => ({ ...c, tons: round(50 + rnd() * 12000) }));
};

/* ── предприятия ──────────────────────────────────────────────────────────── */

const COMPANY_SUFFIXES = ['Ресурс', 'Пром', 'Металл', 'Энерго', 'Втормет', 'Экология', 'Групп', 'Сервис'];

interface CompanySeed {
  objectId: number;
  companyBin: string;
  companyName: string;
  name: string;
  kato: string;
  latitude: number;
  longitude: number;
  reportedByOthers: boolean;
}

let companyPoolCache: CompanySeed[] | null = null;

const companyPool = (): CompanySeed[] => {
  if (companyPoolCache) return companyPoolCache;
  const pool: CompanySeed[] = [];
  let objectId = 1000;
  REGIONS.forEach(r => {
    const w = weightOf(r.kato);
    const rnd = rngFor(`companies:${r.kato}`);
    const count = Math.round(4 + w * 12);
    for (let i = 0; i < count; i += 1) {
      objectId += 1;
      const suffix = COMPANY_SUFFIXES[Math.floor(rnd() * COMPANY_SUFFIXES.length)];
      pool.push({
        objectId,
        companyBin: `${9 - (objectId % 3)}0${String(100000 + Math.floor(rnd() * 899999))}`,
        companyName: `ТОО «${r.name}-${suffix}-${i + 1}»`,
        name: `Площадка №${i + 1}`,
        kato: r.kato,
        latitude: r.lat + (rnd() - 0.5) * 0.9,
        longitude: r.lng + (rnd() - 0.5) * 1.4,
        reportedByOthers: rnd() > 0.88,
      });
    }
  });
  companyPoolCache = pool;
  return pool;
};

/** Величина по среде: чем ранжируется список — за какое направление ни спросили, показатель один. */
const objectValue = (seed: CompanySeed, aspect: PmAspect): number => {
  const w = weightOf(seed.kato);
  const rnd = rngFor(`objval:${seed.objectId}:${aspect}`);
  if (aspect === 'AIR') return round(w * (200 + rnd() * 6000));
  if (aspect === 'FINES') return round(w * (500_000 + rnd() * 9_000_000));
  return round(w * (100 + rnd() * 4500)); // WASTE
};

export const genRegionObjects = (
  aspect: PmAspect,
  oblastName: string | undefined,
  _year: number | undefined,
  _filter: PmWasteFilter,
  search: string | undefined,
): PmRegionObject[] => {
  let pool = companyPool();
  if (oblastName) {
    const kato = REGIONS.find(r => oblastNameOf(r.kato) === oblastName)?.kato;
    pool = pool.filter(c => c.kato === kato);
  }
  const q = search?.trim().toLowerCase();
  if (q) {
    pool = pool.filter(
      c => c.companyName.toLowerCase().includes(q) || c.companyBin.includes(q),
    );
  }
  return pool
    .map(c => ({
      objectId: c.objectId,
      name: c.name,
      companyBin: c.companyBin,
      companyName: c.companyName,
      latitude: c.latitude,
      longitude: c.longitude,
      value: objectValue(c, aspect),
      reportedByOthers: c.reportedByOthers,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, oblastName ? 40 : 60);
};

export const genViolations = (): PmViolation[] => [];

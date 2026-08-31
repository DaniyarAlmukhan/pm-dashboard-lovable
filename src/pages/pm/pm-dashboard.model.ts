import { WasteSummaryRow } from 'requests/waste-summary.request';
import {
  PmAirSummary,
  PmEnforcementSummary,
} from 'requests/pm-overview.request';
import { RegionPoint, regionOf } from 'utils/kz-regions.utils';

/* ── направления экрана ─────────────────────────────────────────────────────
   Пять сред. Три считаются по данным платформы, две ждут своих модулей: у АСМ
   приборный учёт ещё не отдаёт показатели, водного раздела в платформе нет. Пустые
   вкладки показаны намеренно — экран отвечает и на вопрос «чего в платформе пока нет». */

export type PmTabKey = 'waste' | 'air' | 'fine' | 'asm' | 'water';

/** Как показывать величину: тонны, тенге, доля или счётные единицы. */
export type PmUnit = 'tons' | 'tenge' | 'percent' | 'count';

export interface PmMetricDef {
  key: string;
  labelKey: string;
  unit: PmUnit;
  /** Показатель рисует не заливку, а дуги передач (только отходы). */
  flow?: boolean;
}

export interface PmTabDef {
  key: PmTabKey;
  labelKey: string;
  /** Цвет-акцент направления: он же красит карту, индикатор вкладки и полосы рейтинга. */
  tint: string;
  /** Есть ли за вкладкой данные платформы. */
  live: boolean;
  metrics: PmMetricDef[];
}

const WASTE_METRICS: PmMetricDef[] = [
  // Движение первым и по умолчанию: экран отвечает не «сколько отхода образовано», а «куда
  // он поехал» — показатели формы объясняют объёмы, а сами передачи видны только дугами.
  { key: 'flow', labelKey: 'pm.metric.flow', unit: 'tons', flow: true },
  { key: 'gen', labelKey: 'pm.metric.gen', unit: 'tons' },
  { key: 'recv', labelKey: 'pm.metric.recv', unit: 'tons' },
  { key: 'reuse', labelKey: 'pm.metric.reuse', unit: 'tons' },
  { key: 'rev', labelKey: 'pm.metric.rev', unit: 'tons' },
  { key: 'util', labelKey: 'pm.metric.util', unit: 'tons' },
  { key: 'destr', labelKey: 'pm.metric.destr', unit: 'tons' },
  { key: 'bury', labelKey: 'pm.metric.bury', unit: 'tons' },
  { key: 'transf', labelKey: 'pm.metric.transf', unit: 'tons' },
];

const AIR_METRICS: PmMetricDef[] = [
  { key: 'gross', labelKey: 'pm.metric.gross', unit: 'tons' },
  { key: 'excess', labelKey: 'pm.metric.excess', unit: 'tons' },
  { key: 'captured', labelKey: 'pm.metric.captured', unit: 'tons' },
  { key: 'recycled', labelKey: 'pm.metric.recycled', unit: 'tons' },
  { key: 'objects', labelKey: 'pm.metric.objects', unit: 'count' },
];

const FINE_METRICS: PmMetricDef[] = [
  { key: 'imposed', labelKey: 'pm.metric.imposed', unit: 'tenge' },
  { key: 'collected', labelKey: 'pm.metric.collected', unit: 'tenge' },
  { key: 'rate', labelKey: 'pm.metric.rate', unit: 'percent' },
  { key: 'protocols', labelKey: 'pm.metric.protocols', unit: 'count' },
  { key: 'inspections', labelKey: 'pm.metric.inspections', unit: 'count' },
];

export const PM_TABS: PmTabDef[] = [
  { key: 'waste', labelKey: 'pm.aspect.WASTE', tint: 'var(--pm-waste)', live: true, metrics: WASTE_METRICS },
  { key: 'air', labelKey: 'pm.aspect.AIR', tint: 'var(--pm-air)', live: true, metrics: AIR_METRICS },
  { key: 'fine', labelKey: 'pm.aspect.FINE', tint: 'var(--pm-fine)', live: true, metrics: FINE_METRICS },
  { key: 'asm', labelKey: 'pm.aspect.ASM', tint: 'var(--pm-asm)', live: false, metrics: [] },
  { key: 'water', labelKey: 'pm.aspect.WATER', tint: 'var(--pm-water)', live: false, metrics: [] },
];

export const tabOf = (key: string | null): PmTabDef =>
  PM_TABS.find(t => t.key === key) ?? PM_TABS[0];

/* ── форматирование ─────────────────────────────────────────────────────── */

const nf = (d: number) =>
  new Intl.NumberFormat('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });

/**
 * Крупные величины сворачиваются до тысяч и миллионов: колонка рейтинга и подписи на карте
 * узкие, и «139 745 027 т» в них не помещается, а нули всё равно никто не считает.
 */
export const fmtTons = (v: number): string => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${nf(1).format(v / 1e6)} млн т`;
  if (a >= 1e3) return `${nf(1).format(v / 1e3)} тыс т`;
  return `${nf(0).format(v)} т`;
};

export const fmtTenge = (v: number): string => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${nf(1).format(v / 1e9)} млрд ₸`;
  if (a >= 1e6) return `${nf(1).format(v / 1e6)} млн ₸`;
  if (a >= 1e3) return `${nf(1).format(v / 1e3)} тыс ₸`;
  return `${nf(0).format(v)} ₸`;
};

export const fmtCount = (v: number): string => nf(0).format(v);

export const fmtPercent = (v: number): string => `${nf(1).format(v)} %`;

export const formatBy = (unit: PmUnit, v: number): string => {
  switch (unit) {
    case 'tons':
      return fmtTons(v);
    case 'tenge':
      return fmtTenge(v);
    case 'percent':
      return fmtPercent(v);
    default:
      return fmtCount(v);
  }
};

/* ── строки областей ────────────────────────────────────────────────────── */

/**
 * Область со всеми показателями активной вкладки. Вкладки считаются из разных источников,
 * но экран у них один: карта, рейтинг и панель работают с этой строкой, а не с четырьмя
 * разными ответами. Иначе каждая вкладка тащила бы за собой свою раскладку экрана.
 */
export interface PmRegionRow {
  kato: string;
  name: string;
  oblastName: string;
  values: Record<string, number>;
}

/** Итог по стране: сумма показанных областей плюс то, что в них не попало. */
export interface PmTotals {
  values: Record<string, number>;
  /** Величина без области — на карту не попадает, но в итог страны входит. */
  offMap: Record<string, number>;
}

/**
 * Сводит строки источника к областям карты. Строка, чью область не удалось привязать к КАТО,
 * идёт в {@link PmTotals.offMap}, а не приписывается соседней: показать чужую величину как
 * свою хуже, чем показать её отдельной оговоркой.
 *
 * <p>Складываются все ключи строки, а не только показатели-переключатели: панели показывают
 * и то, что в ряд чипов не вынесено, — число протоколов рядом со взысканной суммой, объекты
 * рядом с выбросом.
 */
const collect = <T>(
  source: T[],
  oblastOf: (row: T) => string | null | undefined,
  valuesOf: (row: T) => Record<string, number>,
): { rows: PmRegionRow[]; totals: PmTotals } => {
  const byKato = new Map<string, PmRegionRow>();
  const totals: PmTotals = { values: {}, offMap: {} };

  const add = (target: Record<string, number>, source2: Record<string, number>) => {
    Object.entries(source2).forEach(([k, v]) => {
      target[k] = (target[k] ?? 0) + v;
    });
  };

  source.forEach(row => {
    const values = valuesOf(row);
    add(totals.values, values);
    const region: RegionPoint | null = regionOf(oblastOf(row));
    if (!region) {
      add(totals.offMap, values);
      return;
    }
    const prev = byKato.get(region.kato);
    if (prev) add(prev.values, values);
    else {
      byKato.set(region.kato, {
        kato: region.kato,
        name: region.name,
        oblastName: oblastOf(row) ?? '',
        values: { ...values },
      });
    }
  });

  return { rows: Array.from(byKato.values()), totals };
};

/** Доли считаются после сложения: взыскаемость страны — не среднее взыскаемостей областей. */
const withRate = (values: Record<string, number>): Record<string, number> => {
  const imposed = values.imposed ?? 0;
  return { ...values, rate: imposed > 0 ? ((values.collected ?? 0) / imposed) * 100 : 0 };
};

export const wasteRows = (
  rows: WasteSummaryRow[],
  country: WasteSummaryRow | null,
): { rows: PmRegionRow[]; totals: PmTotals } => {
  const valuesOf = (r: WasteSummaryRow): Record<string, number> => ({
    gen: r.metrics.generatedTons,
    recv: r.metrics.receivedTotalTons,
    reuse: r.metrics.reusedTons,
    rev: r.metrics.revisedTons,
    util: r.metrics.utilizedTotalTons,
    destr: r.metrics.destroyedTons,
    bury: r.metrics.buriedTons,
    transf: r.metrics.transferredTons,
    flow: r.metrics.transferredTons,
  });
  const built = collect(rows, r => r.label, valuesOf);
  // Итог берётся из ответа, а не складывается из областей: страна включает объекты
  // с незаполненной областью, и сумма по карте меньше неё на их долю.
  if (country) {
    const countryValues = valuesOf(country);
    built.totals.values = countryValues;
    WASTE_METRICS.forEach(m => {
      const onMap = built.rows.reduce((s, r) => s + (r.values[m.key] ?? 0), 0);
      built.totals.offMap[m.key] = Math.max(0, (countryValues[m.key] ?? 0) - onMap);
    });
  }
  return built;
};

export const airRows = (summary: PmAirSummary): { rows: PmRegionRow[]; totals: PmTotals } =>
  collect(summary.rows, r => r.oblastName, r => ({
    gross: r.grossTons,
    excess: r.excessTons,
    captured: r.capturedTons,
    recycled: r.recycledTons,
    limit: r.limitTons,
    objects: r.objects,
  }));

/**
 * Штрафы и проверки сводятся в одну строку области: вкладка показывает их вместе, и держать
 * их порознь значило бы дважды искать одну и ту же область в двух списках.
 */
export const enforcementRows = (
  summary: PmEnforcementSummary,
): { rows: PmRegionRow[]; totals: PmTotals } => {
  const fines = collect(summary.fines, r => r.oblastName, r => ({
    imposed: r.imposed,
    collected: r.collected,
    protocols: r.protocols,
    unpaid: r.unpaidCount,
    inspections: 0,
    prescriptions: 0,
    violations: 0,
  }));
  const inspections = collect(summary.inspections, r => r.oblastName, r => ({
    inspections: r.total,
    prescriptions: r.prescriptions,
    violations: r.violations,
  }));

  const byKato = new Map(fines.rows.map(r => [r.kato, { ...r, values: { ...r.values } }]));
  inspections.rows.forEach(row => {
    const prev = byKato.get(row.kato);
    if (prev) {
      Object.entries(row.values).forEach(([k, v]) => {
        prev.values[k] = (prev.values[k] ?? 0) + v;
      });
    } else byKato.set(row.kato, row);
  });

  const rows = Array.from(byKato.values()).map(r => ({ ...r, values: withRate(r.values) }));
  // Проверки приходят своим разрезом, их ключи не пересекаются со штрафными и просто
  // дописываются к ним.
  const totals: PmTotals = {
    values: withRate({ ...fines.totals.values, ...inspections.totals.values }),
    offMap: { ...fines.totals.offMap, ...inspections.totals.offMap },
  };
  return { rows, totals };
};

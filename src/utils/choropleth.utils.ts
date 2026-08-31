import { RegionPoint, regionOf } from './kz-regions.utils';

/* ── закраска карты по областям ─────────────────────────────────────────────
   Общая машинка для всех экранов с картой РК: объёмы отходов, превышения по средам,
   штрафы. Ступень и доля считаются одинаково, иначе одна и та же область на соседних
   экранах красилась бы по-разному при одном и том же положении в стране. */

/** Ступень закраски региона: 0 — данных нет, 1..5 — от светлого к тёмному. */
export interface ChoroplethRegion {
  kato: string;
  name: string;
  value: number;
  /** Доля от итога по стране — см. {@link buildChoropleth} о выборе знаменателя. */
  share: number;
  step: number;
}

/** Области с данными по выбранному показателю, по коду КАТО. */
export type Choropleth = Map<string, ChoroplethRegion>;

const STEPS = 5;

const nfMapShare = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 2 });

/**
 * Доля для подписей на карте. Меряется страной, а области покрыты ею неравномерно:
 * по одним показателям карта держит пятую часть объёма, по другим — доли процента.
 * Общий формат с порогом «<0,1 %» превратил бы половину карты в одинаковые прочерки,
 * поэтому здесь фиксируется не число знаков, а значащие цифры: 18 %, 1,6 %, 0,011 %
 * читаются одинаково внятно и остаются сравнимыми между собой.
 */
export const fmtMapShare = (share: number): string => {
  if (!Number.isFinite(share) || share <= 0) return '0 %';
  const p = share * 100;
  if (p < 0.001) return '<0,001 %';
  return `${nfMapShare.format(p)} %`;
};

/**
 * Границы ступеней — квантили ненулевых значений, а не равные доли максимума.
 * Величины по областям расходятся на порядки: при линейной шкале одна Карагандинская
 * область забирала бы тёмный край, а остальные слились бы в один светлый тон,
 * и карта перестала бы различать то, ради чего её красят.
 */
const quantileBreaks = (values: number[]): number[] => {
  const sorted = values.filter(v => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [];
  // Областей с данными меньше числа ступеней — границами становятся сами значения:
  // общая формула свела бы их в один тон, и карта показала бы разные величины одинаковыми.
  if (sorted.length < STEPS) return sorted.slice(0, -1);
  return Array.from({ length: STEPS - 1 }, (_, i) => {
    const q = (i + 1) / STEPS;
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  });
};

/** Строка для закраски: область в том виде, в каком её пишет источник, и величина. */
export interface ChoroplethInput {
  oblastName: string | null | undefined;
  value: number;
}

/**
 * Раскладка величин по областям на карту. Строку, чью область не удалось привязать к КАТО,
 * на карту не переносим и к соседнему региону не приписываем: показать чужую величину как свою
 * хуже, чем не показать её вовсе.
 *
 * Доли считаются от итога по стране, а не от суммы показанных областей. Итог по стране
 * включает записи с пустой областью, которых на карте нет, поэтому доли в сумме дают
 * меньше 100 % — ровно ту часть страны, которую карта и показывает. Знаменатель по сумме
 * карты давал бы области 96 % там, где от страны у неё 18 %.
 *
 * @param countryTotal итог по стране; 0 или null — доли не определены и остаются нулевыми
 */
export const buildChoropleth = (
  rows: ChoroplethInput[],
  countryTotal: number | null,
): Choropleth => {
  const byKato: Choropleth = new Map();

  // Одна область приходит несколькими строками (объекты, находки, штрафы) — величины
  // складываются: закраска области считается по всей области, а не по последней строке.
  const summed = new Map<string, { region: RegionPoint; value: number }>();
  rows.forEach(row => {
    const region = regionOf(row.oblastName);
    if (!region) return;
    const prev = summed.get(region.kato);
    if (prev) prev.value += row.value;
    else summed.set(region.kato, { region, value: row.value });
  });

  const mapped = Array.from(summed.values());
  const breaks = quantileBreaks(mapped.map(m => m.value));

  mapped.forEach(({ region, value }) => {
    const step = value > 0 ? breaks.reduce((s, b) => (value > b ? s + 1 : s), 1) : 0;
    byKato.set(region.kato, {
      kato: region.kato,
      name: region.name,
      value,
      share: countryTotal ? value / countryTotal : 0,
      step: Math.min(STEPS, step),
    });
  });

  return byKato;
};

/**
 * Доля показателя, не попавшая на карту: величина записей, у которых область не заполнена
 * либо не опознана. Такие записи не входят ни в одну заливку, поэтому проценты областей
 * в сумме дают меньше 100 %, и без явной цифры карта читается как полная картина страны.
 *
 * null — итога нет или он нулевой: доля от нуля не определена, показывать нечего.
 */
export const offMapShare = (
  choropleth: Choropleth | null,
  countryTotal: number | null,
): number | null => {
  if (!choropleth || !countryTotal || !(countryTotal > 0)) return null;
  let onMap = 0;
  choropleth.forEach(r => {
    onMap += r.value;
  });
  // Отрицательный остаток означал бы, что сумма областей превысила страну — это не «вне карты»,
  // а расхождение источников; показывать его долей нельзя.
  const off = countryTotal - onMap;
  return off > 0 ? off / countryTotal : 0;
};

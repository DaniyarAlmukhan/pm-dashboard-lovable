import regionLabelsRaw from 'constants/kz_region_labels.json';

/* ── регионы ────────────────────────────────────────────────────────────────
   Центроид области берётся из тех же меток, что и основная карта приложения.
   Имена в отчётах пишутся иначе, чем в метках («ЗАПАДНО-КАЗАХСТАНСКАЯ ОБЛАСТЬ»
   против «ЗКО»), поэтому соответствие задано явной таблицей по коду КАТО.
   Fuzzy-сопоставление здесь недопустимо: промах привяжет данные к чужому региону,
   и на карте появится величина, которой там не было. */

export interface RegionPoint {
  kato: string;
  name: string;
  lat: number;
  lng: number;
}

interface RegionLabel {
  kato: string;
  name_ru: string;
  label_lat: number;
  label_lng: number;
}

const REGION_LABELS = regionLabelsRaw as RegionLabel[];

/** Название области в отчётах (верхний регистр) → код КАТО метки региона. */
const OBLAST_NAME_TO_KATO: Record<string, string> = {
  'ОБЛАСТЬ АБАЙ': '100000000',
  'АКМОЛИНСКАЯ ОБЛАСТЬ': '110000000',
  'АКТЮБИНСКАЯ ОБЛАСТЬ': '150000000',
  'АЛМАТИНСКАЯ ОБЛАСТЬ': '190000000',
  'АТЫРАУСКАЯ ОБЛАСТЬ': '230000000',
  'ЗАПАДНО-КАЗАХСТАНСКАЯ ОБЛАСТЬ': '270000000',
  'ЖАМБЫЛСКАЯ ОБЛАСТЬ': '310000000',
  'ОБЛАСТЬ ЖЕТІСУ': '330000000',
  'КАРАГАНДИНСКАЯ ОБЛАСТЬ': '350000000',
  'КОСТАНАЙСКАЯ ОБЛАСТЬ': '390000000',
  'КЫЗЫЛОРДИНСКАЯ ОБЛАСТЬ': '430000000',
  'МАНГИСТАУСКАЯ ОБЛАСТЬ': '470000000',
  'ПАВЛОДАРСКАЯ ОБЛАСТЬ': '550000000',
  'СЕВЕРО-КАЗАХСТАНСКАЯ ОБЛАСТЬ': '590000000',
  'ТУРКЕСТАНСКАЯ ОБЛАСТЬ': '610000000',
  'ОБЛАСТЬ ҰЛЫТАУ': '620000000',
  'ВОСТОЧНО-КАЗАХСТАНСКАЯ ОБЛАСТЬ': '630000000',
  'Г.АСТАНА': '710000000',
  'Г.АЛМАТЫ': '750000000',
  'Г.ШЫМКЕНТ': '790000000',
};

export const REGIONS: RegionPoint[] = REGION_LABELS.map(r => ({
  kato: r.kato,
  name: r.name_ru,
  lat: r.label_lat,
  lng: r.label_lng,
}));

const REGION_BY_KATO = new Map(REGIONS.map(r => [r.kato, r]));

export const regionByKato = (kato: string): RegionPoint | null => REGION_BY_KATO.get(kato) ?? null;

/** Область отчёта → точка на карте; null, если область не распознана (на карту не попадёт). */
export const regionOf = (oblastName: string | null | undefined): RegionPoint | null => {
  if (!oblastName) return null;
  const kato = OBLAST_NAME_TO_KATO[oblastName.trim().toUpperCase()];
  return kato ? REGION_BY_KATO.get(kato) ?? null : null;
};

const KATO_TO_OBLAST_NAME = new Map(
  Object.entries(OBLAST_NAME_TO_KATO).map(([name, kato]) => [kato, name]),
);

/**
 * КАТО → название области в написании справочников («КАРАГАНДИНСКАЯ ОБЛАСТЬ»). Нужно там, где
 * область уходит обратно в запрос: по областям режут именно этим полем, и подставить вместо
 * него короткое имя метки («Карагандинская») значило бы не найти ни строки.
 */
export const oblastNameOf = (kato: string): string => KATO_TO_OBLAST_NAME.get(kato) ?? '';

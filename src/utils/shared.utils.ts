export const isEmpty = (value?: string | number | boolean | null) => {
  return value === '' || value === undefined || value === null;
};

/**
 * Validate a chatId coming from URL query params. Accepts only positive integers
 * and returns them as a string (the format useChat expects). Anything malformed,
 * zero, negative, or non-numeric collapses to null so callers can redirect cleanly
 * instead of sending garbage to the backend.
 */
export const parseChatIdParam = (raw: string | null): string | null => {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? String(parsed) : null;
};

/**
 * Escape user-supplied content before injecting it into innerHTML / Leaflet divIcon templates.
 * Keep this in sync with the duplicate in pages/app/map/map.utils.ts (kept for circular-import reasons).
 */
export const escapeHtml = (str: string): string =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * In-memory cache for per-object environmental summaries used by the map cluster
 * tooltips. Bound to imperative Leaflet event handlers, so a React-hook based
 * solution like SWR does not fit (hooks can't be called from `marker.on(...)`).
 *
 * TTL prevents stale data when the user revisits the map within the same session
 * after data on the backend has changed. On logout the auth context calls clear()
 * directly to avoid leaking environmental data across user roles.
 */
// Not on SWR: used from imperative Leaflet event handlers (marker.on('mouseover', ...)),
// where React hooks cannot be called. TTL is the compromise to guard against stale data.
// If ClusterLayer is ever rewritten on top of react-leaflet <Marker> components, this
// cache can be migrated to useSWRImmutable(['env', id], ...) for shared cache semantics.
type EnvSummary = { sources: number; discharges: number; waste: number };
const ENV_CACHE_TTL_MS = 5 * 60 * 1000;
const _envCache = new Map<number, { value: EnvSummary; expiresAt: number }>();

export const envCache = {
  get(id: number): EnvSummary | undefined {
    const entry = _envCache.get(id);
    if (!entry) return undefined;
    if (entry.expiresAt < Date.now()) {
      _envCache.delete(id);
      return undefined;
    }
    return entry.value;
  },
  set(id: number, value: EnvSummary): void {
    _envCache.set(id, { value, expiresAt: Date.now() + ENV_CACHE_TTL_MS });
  },
  clear(): void {
    _envCache.clear();
  },
};

export const KZ_REGIONS: string[] = [
  'Акмолинская область',
  'Актюбинская область',
  'Алматинская область',
  'Атырауская область',
  'Восточно-Казахстанская область',
  'Жамбылская область',
  'Западно-Казахстанская область',
  'Карагандинская область',
  'Костанайская область',
  'Кызылординская область',
  'Мангистауская область',
  'Павлодарская область',
  'Северо-Казахстанская область',
  'Туркестанская область',
  'Область Абай',
  'Область Жетісу',
  'Область Ұлытау',
  'г. Астана',
  'г. Алматы',
  'г. Шымкент',
];

/** Алиасы для сокращённых названий регионов */
const REGION_ALIASES: Record<string, string[]> = {
  'вко': ['восточно-казахстан'],
  'зко': ['западно-казахстан'],
  'ско': ['северо-казахстан'],
  'восточно-казахстан': ['вко'],
  'западно-казахстан': ['зко'],
  'северо-казахстан': ['ско'],
  'улытау': ['ұлытау', 'ulytau'],
  'ұлытау': ['улытау', 'ulytau'],
  'жетісу': ['жетису'],
  'жетису': ['жетісу'],
};

/** Нормализует название региона — убирает "область", "ская" и т.д. */
export function normRegion(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*(область|обл\.?|ская|ский)\s*/g, '')
    .replace(/\.\s+/g, '.') // «г. Алматы» = «Г.АЛМАТЫ»: пробел/точка после «г.» не влияют на фильтр
    .trim();
}

/** Проверяет совпадение двух названий регионов с учётом алиасов */
const GLOBAL_ROLES = ['ROLE_ADMIN', 'ROLE_KERK_SUPERVISOR'];

/** Проверяет, привязан ли пользователь к конкретному региону (не глобальная роль) */
export function isRegionLocked(userRegion: string | null, roles: string[]): boolean {
  return !!userRegion && !roles.some(r => GLOBAL_ROLES.includes(r));
}

const LEGAL_FORM_ABBR: [RegExp, string][] = [
  [/товарищество с ограниченной ответственностью/gi, 'ТОО'],
  [/акционерное общество/gi, 'АО'],
  [/открытое акционерное общество/gi, 'ОАО'],
  [/закрытое акционерное общество/gi, 'ЗАО'],
  [/государственное учреждение/gi, 'ГУ'],
  [/республиканское государственное предприятие/gi, 'РГП'],
  [/государственное коммунальное предприятие/gi, 'ГКП'],
  [/государственное казённое предприятие/gi, 'ГКП'],
  [/производственный кооператив/gi, 'ПК'],
  [/индивидуальный предприниматель/gi, 'ИП'],
];

/** Заменяет полные названия ОПФ на аббревиатуры для отображения в UI */
export function abbreviateCompanyName(name: string | null | undefined): string {
  if (!name) return '—';
  let result = name;
  for (const [pattern, abbr] of LEGAL_FORM_ABBR) {
    result = result.replace(pattern, abbr);
  }
  // Убираем кавычки вокруг аббревиатуры если были: "ТОО "Name"" → ТОО "Name"
  return result.trim();
}

export function regionsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const na = normRegion(a);
  const nb = normRegion(b);
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const aliasesA = REGION_ALIASES[na] || [];
  const aliasesB = REGION_ALIASES[nb] || [];
  for (const al of aliasesA) {
    if (al === nb || al.includes(nb) || nb.includes(al)) return true;
  }
  for (const al of aliasesB) {
    if (al === na || al.includes(na) || na.includes(al)) return true;
  }
  return false;
}

/**
 * Названия областей приходят из справочника капсом («ОБЛАСТЬ АБАЙ»). Просто опустить регистр
 * и поднять первую букву каждого слова нельзя: получится «Карагандинская Область». Поэтому
 * сначала ищем каноническое написание в KZ_REGIONS по нормализованному ключу, и только если
 * не нашли — падаем в обычное предложение с сохранением дефисных частей.
 */
const CANONICAL_REGION_BY_NORM: Map<string, string> = new Map(
  KZ_REGIONS.map(name => [normRegion(name), name]),
);

export function titleCaseRegion(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const canonical = CANONICAL_REGION_BY_NORM.get(normRegion(value));
  if (canonical) return canonical;
  const lower = value.toLocaleLowerCase('ru-RU');
  // Заглавная — только в начале строки и после дефиса («восточно-казахстанская»).
  return lower.replace(/(^|-)(\p{L})/gu, (_m, sep, ch) => sep + ch.toLocaleUpperCase('ru-RU'));
}

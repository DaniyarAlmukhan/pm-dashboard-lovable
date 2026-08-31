import api from './api';
import { WasteReconciliationResponse } from './waste-reconciliation.request';
import { WasteSummaryResponse } from './waste-summary.request';

/** Природная среда экрана руководителя проекта — вкладки карты. */
export type PmAspect = 'AIR' | 'WATER' | 'WASTE' | 'FINES';

export const PM_ASPECTS: PmAspect[] = ['AIR', 'WATER', 'WASTE', 'FINES'];

/**
 * Одно нарушение в общем виде. Что именно считается нарушением, решает бэкенд: у воздуха
 * и воды это превышение норматива в отчёте ПЭК, у отходов — контрольные равенства формы
 * инвентаризации, у штрафов — само постановление.
 */
export interface PmViolation {
  /** Область в написании источника («КАРАГАНДИНСКАЯ ОБЛАСТЬ»); null — область не заполнена. */
  oblastName: string | null;
  companyBin: string | null;
  companyName: string | null;
  /** Объект нарушения; null у штрафов — они выписаны юрлицу, а не объекту. */
  objectName: string | null;
  /** Вид находки либо статья постановления. */
  detail: string | null;
  /** Сумма взыскания; null у всех сред, кроме штрафов. */
  amount: number | null;
}

export const getPmViolations = (
  aspect: PmAspect,
  oblastName?: string,
  year?: number,
): Promise<PmViolation[]> =>
  api.get('/v1/analytics/pm-violations', { params: { aspect, oblastName, year } })
    .then(r => r.data);

/**
 * Карта движения отходов вкладки «Отходы»: сверка передач и сводка формы по областям.
 *
 * <p>Одним ответом, а не двумя запросами: год выбирает сверка (последний, за который есть
 * отчёты), и сводку нужно спросить ровно за него — иначе на стыке годов заливка одного года
 * легла бы поверх дуг другого.
 */
export interface PmWasteMap {
  reconciliation: WasteReconciliationResponse;
  summary: WasteSummaryResponse;
}

/** Опасные / неопасные; `ALL` не передаётся — фильтр снят. */
export type PmHazard = 'HAZARDOUS' | 'NON_HAZARDOUS';

export interface PmWasteFilter {
  /** Выбранные виды отхода (объединение, OR); пусто — все виды. */
  wasteCodes?: string[];
  hazard?: PmHazard;
}

/**
 * Коды уходят одним параметром через запятую, а не повторяющимся `wasteCodes=`. Выбор целой
 * группы классификатора — это триста с лишним кодов: повторяющимся параметром строка запроса
 * переваливала за 8 КБ, и сервер отвечал 400 ещё до контроллера. Список Spring разбирает
 * по запятой сам.
 *
 * <p>Пустой список не отправляем вовсе: он означал бы отход с пустым кодом, а не «все виды».
 */
const codesParam = (codes?: string[]): string | undefined =>
  codes && codes.length > 0 ? codes.join(',') : undefined;

/** Сводка по областям и периоды. Передачи отдаёт {@link getPmWasteArcs} — уже дугами. */
export const getPmWasteMap = (
  oblastName?: string,
  year?: number,
  filter: PmWasteFilter = {},
): Promise<PmWasteMap> =>
  api
    .get('/v1/analytics/pm-waste-map', {
      params: {
        oblastName,
        year,
        wasteCodes: codesParam(filter.wasteCodes),
        hazard: filter.hazard,
      },
    })
    .then(r => r.data);

/**
 * Дуга передач между двумя областями с одним статусом сверки. Сворачивает сервер: на карте
 * остаётся около тысячи линий из семнадцати тысяч передач.
 */
/** Стороны одной передачи внутри дуги: без имён линия не говорит, кто кому вёз. */
export interface PmArcParty {
  senderBin: string | null;
  senderName: string | null;
  receiverBin: string | null;
  receiverName: string | null;
  tons: number;
}

export interface PmArc {
  fromOblast: string;
  toOblast: string;
  status: 'MATCH' | 'MISMATCH' | 'SENDER_ONLY' | 'RECEIVER_ONLY';
  count: number;
  /** Объём дуги: большее из двух заявлений по каждой передаче. */
  tons: number;
  sentTons: number;
  recvTons: number;
  /** Самые крупные передачи дуги — кто кому и сколько. */
  parties: PmArcParty[];
}

export interface PmWasteArcs {
  availableYears: number[];
  selectedYear: number | null;
  /** По возрастанию объёма: толстые дуги рисуются последними и не тонут под тонкими. */
  arcs: PmArc[];
  /** Сколько передач каждого статуса — по всем, а не по видимым. */
  statusCounts: Record<string, number>;
  /**
   * Сколько передач каждого статуса на карту не попало: у стороны не распознана область.
   * Без этой цифры счётчик расходился бы с числом линий, и расхождение выглядело бы ошибкой.
   */
  offMapCounts: Record<string, number>;
}

export const getPmWasteArcs = (
  oblastName?: string,
  year?: number,
  filter: PmWasteFilter = {},
): Promise<PmWasteArcs> =>
  api
    .get('/v1/analytics/pm-waste-arcs', {
      params: {
        oblastName,
        year,
        wasteCodes: codesParam(filter.wasteCodes),
        hazard: filter.hazard,
      },
    })
    .then(r => r.data);

/** Вид отхода за период — строка дерева фильтра. */
export interface PmWasteCode {
  code: string;
  name: string;
  tons: number;
}

export const getPmWasteCodes = (oblastName?: string, year?: number): Promise<PmWasteCode[]> =>
  api.get('/v1/analytics/pm-waste-codes', { params: { oblastName, year } }).then(r => r.data);

/** Выбросы области за год — вкладка «Воздух». Величины в тоннах. */
export interface PmAirRegion {
  oblastName: string;
  grossTons: number;
  limitTons: number;
  /**
   * Превышение считается построчно, а не разницей сумм: запас по одному веществу иначе
   * гасил бы превышение по другому, и область с нарушением выглядела бы чистой.
   */
  excessTons: number;
  capturedTons: number;
  recycledTons: number;
  objects: number;
}

export interface PmAirSummary {
  /** Годы с отчётами, от свежего к старому. */
  availableYears: number[];
  selectedYear: number | null;
  rows: PmAirRegion[];
}

export const getPmAirSummary = (oblastName?: string, year?: number): Promise<PmAirSummary> =>
  api.get('/v1/analytics/pm-air-summary', { params: { oblastName, year } }).then(r => r.data);

/** Штрафы области. Суммы в тенге. */
export interface PmFineRegion {
  oblastName: string;
  imposed: number;
  collected: number;
  protocols: number;
  unpaidCount: number;
}

/** Проверки области. */
export interface PmInspectionRegion {
  oblastName: string;
  total: number;
  prescriptions: number;
  violations: number;
}

export interface PmEnforcementSummary {
  fines: PmFineRegion[];
  inspections: PmInspectionRegion[];
}

export const getPmEnforcementSummary = (oblastName?: string): Promise<PmEnforcementSummary> =>
  api.get('/v1/analytics/pm-enforcement-summary', { params: { oblastName } }).then(r => r.data);

/**
 * Объект области с координатами — точка на приближённой карте.
 *
 * <p>`value` меряется тем же, чем и вкладка: тонны выброса, тонны образованного отхода либо
 * сумма взысканий предприятия. У штрафов сумма стоит на каждом объекте предприятия — делить
 * взыскание между площадками не по чему.
 */
export interface PmRegionObject {
  objectId: number;
  name: string;
  companyBin: string | null;
  companyName: string | null;
  latitude: number;
  longitude: number;
  value: number;
  /**
   * Предприятие известно только по формам контрагентов — своей в системе нет.
   *
   * <p>Это факт о базе, а не о предприятии: форм загружено меньше, чем названо контрагентов,
   * и «его формы у нас нет» не значит «оно не отчитывалось». Величины у такого предприятия
   * нет — ноль здесь читался бы как заявленный ноль, которого никто не заявлял.
   */
  reportedByOthers?: boolean;
}

/**
 * Предприятия среза: без области — крупнейшие по стране, с областью — её.
 *
 * <p>`search` ищет сервер, а не список на экране: строк приходит четыре сотни крупнейших,
 * и предприятие поменьше в них просто не попадает — искать его среди уже показанных значило бы
 * не находить как раз то, ради чего ищут.
 */
export const getPmRegionObjects = (
  aspect: PmAspect,
  oblastName?: string,
  year?: number,
  filter: PmWasteFilter = {},
  search?: string,
): Promise<PmRegionObject[]> =>
  api
    .get('/v1/analytics/pm-region-objects', {
      params: {
        aspect,
        oblastName,
        year,
        wasteCodes: codesParam(filter.wasteCodes),
        hazard: filter.hazard,
        q: search && search.trim() ? search.trim() : undefined,
      },
    })
    .then(r => r.data);

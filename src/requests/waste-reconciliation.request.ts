import api from './api';

/**
 * Отчётность, из которой построен экран.
 *
 * - `PEK` — квартальные отчёты ПЭК: обе стороны передачи лежат внутри самой ПЭК-отчётности.
 * - `INVENTORY` — годовая инвентаризация (форма приказа №14). Встречной стороны у неё нет:
 *   графа 8 «получено всего» — одно число без разбивки по отправителям, поэтому бэкенд
 *   ищет подтверждение приёма в ПЭК-отчёте контрагента.
 */
export type WasteSource = 'PEK' | 'INVENTORY';

/**
 * Сверка передач отходов: две стороны одной передачи заполняют разные предприятия
 * (отправитель — свою таблицу движения, получатель — таблицу 1.5 «отходы сторонних
 * организаций»), бэкенд сводит их по ключу «отправитель + получатель + код отхода + период».
 *
 * `sentTons` / `recvTons` приходят как есть: null означает «сторона не заявляла», а не ноль.
 *
 * Набор статусов общий для обоих источников: статус отвечает только на вопрос «кто заявил».
 * Поднадзорен ли контрагент, чьего заявления нет, — отдельная ось `counterpartyReports`:
 * без неё передача получателю, который отчитываться не обязан, читалась бы как сокрытие приёма.
 */
export type FlowStatus = 'MATCH' | 'MISMATCH' | 'SENDER_ONLY' | 'RECEIVER_ONLY';

export interface ReconciledFlow {
  senderBin: string;
  receiverBin: string;
  wasteCode: string | null;
  /**
   * Договор, по которому сопоставлены стороны: строка сверки — одна поставка, а не годовой
   * итог пары. `null` — номер в отчёте не указан (и всегда у источника ПЭК, там номера нет).
   */
  contractNumber: string | null;
  sentTons: number | null;
  recvTons: number | null;
  status: FlowStatus;
  /**
   * Сдаёт ли отчётность сторона, чьего заявления не хватает. Ось независимая от статуса:
   * статус говорит, кто заявил, а это поле — можно ли было ждать встречной записи.
   * `null` — заявили обе стороны, вопрос неуместен.
   */
  counterpartyReports: boolean | null;
  /**
   * Объекты, в чьих формах приказа №14 лежат заявления сторон. По ним открывается сам отчёт
   * с графой-источником — число в сверке проверяемо до строки формы, а не только на слово.
   * `null` — сторона передачу не заявляла (открывать нечего) либо источник ПЭК, где формы нет.
   */
  senderObjectId: number | null;
  receiverObjectId: number | null;
  /**
   * Сколько разных контрагентов (по БИН/ИИН, а не по паре «БИН + договор») стоит по этому коду
   * отхода в той форме приказа №14, из которой взято число потока: у отправителя, когда он
   * заявил передачу, — в строках отгрузки, иначе у получателя — в строках приёма. Считается по
   * одной форме, то есть по одному объекту, а не по всем площадкам юрлица. Ровно один — объём
   * формы сопоставляется со строкой сверки напрямую.
   *
   * `null` — считать не по чему: источник ПЭК, где формы приказа №14 нет, либо форма нужной
   * стороны со строками контрагентов не найдена. Это «неизвестно», а не «получателей несколько».
   */
  receiversForWaste: number | null;
}

/**
 * Словарь «код отхода → название». Названия длинные и повторяются в тысячах потоков,
 * поэтому в строках их нет: имя резолвится по коду.
 */
export type WasteNameMap = Record<string, string>;

/** Передача заявлена, но получатель в отчёте не указан — сверять не с кем. */
export interface TransferWithoutRecipient {
  senderBin: string;
  wasteCode: string | null;
  tons: number;
}

/** Участник сверки: координаты — представительного объекта компании, могут быть null. */
export interface FlowParty {
  bin: string;
  name: string;
  oblastName: string | null;
  latitude: number | null;
  longitude: number | null;
  objectId: number | null;
  generatedTons: number;
}

export interface WasteReconciliationResponse {
  availableYears: number[];
  selectedYear: number | null;
  selectedQuarter: number | null;
  /** Источник, которым посчитан ответ: список лет у ПЭК и инвентаризации разный. */
  source: WasteSource;
  parties: FlowParty[];
  wastes: WasteNameMap;
  flows: ReconciledFlow[];
  withoutRecipient: TransferWithoutRecipient[];
}

/** Операция обращения с отходом, которая движением между предприятиями не является. */
export interface TreatmentRow {
  objectId: number;
  objectName: string;
  companyBin: string;
  companyName: string | null;
  oblastName: string | null;
  operationTypeId: number | null;
  operationType: string | null;
  wasteCode: string | null;
  wasteName: string | null;
  tons: number;
}

export interface WasteTreatmentResponse {
  availableYears: number[];
  selectedYear: number | null;
  selectedQuarter: number | null;
  source: WasteSource;
  rows: TreatmentRow[];
}

/**
 * Вид внутренней проверки. `LIMIT` бывает только у ПЭК — лимита хранения форма приказа №14
 * не содержит; три последних — только у инвентаризации, это контрольные равенства формы.
 */
export type InternalFindingKind =
  | 'LIMIT'
  | 'BALANCE'
  | 'IMPORT_OVER_RECEIVED'
  | 'EXPORT_OVER_TRANSFERRED'
  | 'NEGATIVE_VALUE';

/** `factTons` — что заявлено в отчёте, `refTons` — с чем сравнивали (лимит либо расчётный остаток). */
export interface InternalFinding {
  kind: InternalFindingKind;
  objectId: number;
  objectName: string;
  companyBin: string;
  companyName: string | null;
  oblastName: string | null;
  wasteCode: string | null;
  wasteName: string | null;
  factTons: number | null;
  refTons: number | null;
}

export interface WasteInternalFindingsResponse {
  availableYears: number[];
  selectedYear: number | null;
  selectedQuarter: number | null;
  source: WasteSource;
  findings: InternalFinding[];
}

/**
 * `quarter` действует только при `source: 'PEK'`. Инвентаризация годовая, и квартальный
 * фильтр по ней бэкенд игнорирует — иначе выбор квартала опустошал бы экран.
 */
export interface WasteFlowPeriodParams {
  oblastName?: string;
  year?: number;
  quarter?: number;
  minTons?: number;
  source?: WasteSource;
}

export const getWasteReconciliation = (
  params: WasteFlowPeriodParams = {},
): Promise<WasteReconciliationResponse> =>
  api.get('/v1/analytics/waste-reconciliation', { params }).then(r => r.data);

export const getWasteTreatment = (
  params: WasteFlowPeriodParams = {},
): Promise<WasteTreatmentResponse> =>
  api.get('/v1/analytics/waste-treatment', { params }).then(r => r.data);

export const getWasteInternalFindings = (
  params: WasteFlowPeriodParams = {},
): Promise<WasteInternalFindingsResponse> =>
  api.get('/v1/analytics/waste-internal-findings', { params }).then(r => r.data);

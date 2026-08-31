import api from './api';
import { WasteCategory, WasteHazard } from './inventory.request';

/**
 * Списковые параметры уходят повторяющимся именем — `wasteCodes=A&wasteCodes=B`. По умолчанию
 * axios дописывает к имени скобки (`wasteCodes[]=A`), и такой параметр до бэкенда не доезжает:
 * там ждут ровно `wasteCodes`, а всё остальное молча читается как «фильтр снят».
 */
const LIST_PARAMS = { indexes: null };

export type WasteSummaryDimension = 'REGION' | 'ENTERPRISE' | 'WASTE_CODE' | 'HAZARD_CLASS' | 'FACILITY_TYPE';

export interface WasteSummaryMetrics {
  /** Графа 6 — наличие на начало периода. */
  beginBalanceTons: number;
  generatedTons: number;
  /** Графа 8 — получено всего со стороны. Входит в контрольное равенство формы. */
  receivedTotalTons: number;
  /**
   * Утилизировано: графы 15+16 и 16-1 у неопасных. Повторное использование и переработка —
   * отдельные показатели и сюда не входят, иначе одни тонны читались бы в строке дважды.
   */
  utilizedTotalTons: number;
  reusedTons: number;
  revisedTons: number;
  /**
   * Графа 16-1 — вторичное сырьё. Расшифровка «в том числе» к утилизации: у неопасных отходов
   * эти тонны уже входят в utilizedTotalTons (у опасных графа не заполняется), поэтому колонки
   * нельзя складывать.
   */
  secondaryMaterialTons: number;
  /** Графа 18 — обезврежено. Самостоятельный способ обращения, в утилизацию не входит. */
  neutralizedTons: number;
  /** Графа 20 — уничтожено (сожжено). */
  destroyedTons: number;
  buriedTons: number;
  transferredTons: number;
  /** Графа 27 — наличие на конец периода. */
  endBalanceTons: number;
  utilizationPct: number | null;
  /** Объекты со строками отходов за период. Это не число отчётов — см. reports в ответе. */
  objectsCount: number;
}

export interface WasteSummaryRow {
  key: string;
  label: string;
  objectId: number | null;
  metrics: WasteSummaryMetrics;
  /** Отчётов из analytic.waste_inventory_report — приходит для разреза по областям и для итога. */
  reportsCount: number | null;
  expectedCount: number | null;
  missingCount: number | null;
  coveragePct: number | null;
}

/** Отчёты за период: сколько сдано и в каких статусах. Источник — таблица отчётов. */
export interface WasteSummaryReports {
  total: number;
  received: number;
  accepted: number;
  returned: number;
  notSubmitted: number;
}

export interface WasteSummaryResponse {
  availableYears: number[];
  selectedYear: number | null;
  dimension: WasteSummaryDimension;
  country: WasteSummaryRow;
  rows: WasteSummaryRow[];
  reports: WasteSummaryReports;
}

export type WasteSummaryReportStatus = 'NOT_SUBMITTED' | 'RECEIVED' | 'ACCEPTED' | 'RETURNED';

export interface WasteSummaryCompositionEnterprise {
  objectId: number;
  companyBin: string;
  companyName: string;
  objectName: string;
  metrics: WasteSummaryMetrics;
  sharePct: number | null;
  /** Статус отчёта предприятия за период — критерий «состав показателя со статусами отчётов». */
  reportStatus: WasteSummaryReportStatus | null;
  reportVersion: number | null;
}

export interface WasteSummaryMissingEnterprise {
  objectId: number;
  companyBin: string;
  companyName: string;
  objectName: string;
}

export interface WasteSummaryComposition {
  dimension: WasteSummaryDimension;
  key: string;
  totals: WasteSummaryMetrics;
  enterprises: WasteSummaryCompositionEnterprise[];
  missingEnterprises: WasteSummaryMissingEnterprise[];
}

export interface WasteSummaryParams {
  dimension?: WasteSummaryDimension;
  year?: number;
  oblastName?: string;
  /**
   * Выбранные виды отхода (объединение, OR); пустой список не передаём — фильтр снят.
   * Массив уходит повторяющимся параметром — см. {@link LIST_PARAMS}.
   */
  wasteCodes?: string[];
  /** Коммунальные / промышленные; «все отходы» — параметр не передаётся вовсе. */
  category?: WasteCategory;
  /**
   * Опасные / неопасные; «все отходы» — параметр не передаётся вовсе. Спрашивает его только
   * «Движение отходов»: заливка карты по областям берётся отсюда и обязана отвечать тем же
   * фильтрам, что и плитки шапки. На «Инвентаризации отходов» такого переключателя нет.
   */
  hazard?: WasteHazard;
}

export const getWasteSummary = (params: WasteSummaryParams = {}): Promise<WasteSummaryResponse> =>
  api
    .get('/v1/analytics/waste-summary', { params, paramsSerializer: LIST_PARAMS })
    .then(r => r.data);

/**
 * Состав строки обзора. Фильтры отхода те же, что у обзора: без них модалка сложилась бы
 * в сумму шире той цифры, из которой её открыли.
 */
export const getWasteSummaryComposition = (
  dimension: WasteSummaryDimension,
  key: string,
  year?: number,
  oblastName?: string,
  wasteCodes?: string[],
  category?: WasteCategory,
): Promise<WasteSummaryComposition> =>
  api
    .get('/v1/analytics/waste-summary/composition', {
      params: { dimension, key, year, oblastName, wasteCodes, category },
      paramsSerializer: LIST_PARAMS,
    })
    .then(r => r.data);

/** Имя из Content-Disposition: сервер уже собрал его с годом и областью, RFC 5987 (filename*=UTF-8''…). */
const fileNameFromDisposition = (disposition: string | undefined, fallback: string): string => {
  if (!disposition) return fallback;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // Битая кодировка в заголовке не повод ронять скачивание — берём запасное имя.
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain ? plain[1].trim() : fallback;
};

/**
 * Книга одного разреза обзора за период — ровно та таблица, которая открыта на экране. Разрез
 * передаётся вместе с фильтрами: книга обязана повторять экран, а не весь год и не все четыре
 * разбивки сразу, среди которых получателю файла пришлось бы искать нужную.
 */
export const downloadWasteSummaryExcel = async (
  dimension: WasteSummaryDimension,
  year?: number,
  oblastName?: string,
  wasteCodes?: string[],
  category?: WasteCategory,
): Promise<void> => {
  const res = await api.get('/v1/analytics/waste-summary/export', {
    params: { dimension, year, oblastName, wasteCodes, category },
    paramsSerializer: LIST_PARAMS,
    responseType: 'blob',
  });
  const url = URL.createObjectURL(res.data as Blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileNameFromDisposition(
    res.headers['content-disposition'],
    // Разрез и в запасном имени: иначе выгрузки разных вкладок затирали бы друг друга.
    `waste-summary_${dimension.toLowerCase()}_${year ?? 'all'}.xlsx`,
  );
  link.click();
  URL.revokeObjectURL(url);
};

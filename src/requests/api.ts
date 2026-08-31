import {
  genAirSummary,
  genEnforcementSummary,
  genPmWasteMap,
  genRegionObjects,
  genViolations,
  genWasteArcs,
  genWasteCodeOptions,
} from './mock-data';

/**
 * Заглушка вместо основного `requests/api.ts`: там axios-инстанс с auth-refresh/maintenance,
 * которых у прототипа нет и быть не должно — Lovable рисует экран, а не ходит в реальный бэкенд.
 * Формой ответа (`{ data }`) и сигнатурой `.get/.post` повторяет ровно то, что нужно
 * request-файлам PM-модуля (`res.data`), остальное не поддерживается.
 */

export interface MockResponse<T> {
  data: T;
  headers: Record<string, string>;
}

export interface MockRequestConfig {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params?: any;
  /** Не используется моком — только чтобы вызовы waste-summary/reconciliation типизировались. */
  paramsSerializer?: unknown;
  responseType?: string;
}

const delay = <T>(value: T, ms = 260): Promise<T> =>
  new Promise(resolve => setTimeout(() => resolve(value), ms));

const ok = <T>(data: T): MockResponse<T> => ({ data, headers: {} });

const num = (v: unknown): number | undefined => {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const str = (v: unknown): string | undefined => (v == null || v === '' ? undefined : String(v));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const get = <T = any>(url: string, config: MockRequestConfig = {}): Promise<MockResponse<T>> => {
  const p: Record<string, unknown> = config.params ?? {};

  if (url === '/v1/analytics/pm-air-summary') {
    return delay(ok(genAirSummary(num(p.year)) as unknown as T));
  }
  if (url === '/v1/analytics/pm-enforcement-summary') {
    return delay(ok(genEnforcementSummary() as unknown as T));
  }
  if (url === '/v1/analytics/pm-waste-map') {
    const filter = { wasteCodes: str(p.wasteCodes)?.split(','), hazard: p.hazard as never };
    return delay(ok(genPmWasteMap(num(p.year), filter) as unknown as T));
  }
  if (url === '/v1/analytics/pm-waste-arcs') {
    const filter = { wasteCodes: str(p.wasteCodes)?.split(','), hazard: p.hazard as never };
    return delay(ok(genWasteArcs(num(p.year), filter) as unknown as T));
  }
  if (url === '/v1/analytics/pm-waste-codes') {
    return delay(ok(genWasteCodeOptions(num(p.year)) as unknown as T));
  }
  if (url === '/v1/analytics/pm-region-objects') {
    const filter = { wasteCodes: str(p.wasteCodes)?.split(','), hazard: p.hazard as never };
    return delay(
      ok(
        genRegionObjects(
          p.aspect as never,
          str(p.oblastName),
          num(p.year),
          filter,
          str(p.q),
        ) as unknown as T,
      ),
    );
  }
  if (url === '/v1/analytics/pm-violations') {
    return delay(ok(genViolations() as unknown as T));
  }

  // eslint-disable-next-line no-console
  console.warn(`[mock api] GET ${url} не реализован — прототип использует только эндпоинты PM-экрана.`);
  return Promise.reject(new Error(`Mock API: unhandled GET ${url}`));
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const post = <T = any>(url: string, _body?: unknown): Promise<MockResponse<T>> => {
  if (url === '/v1/pm-chat') {
    return delay(
      ok(
        ({
          text:
            'Это дизайн-прототип без бэкенда — ассистент здесь не отвечает по-настоящему. ' +
            'В боевой версии он смотрит на то же, что и вы: направление, показатель, период и область.',
          actions: [],
          refs: [],
        }) as unknown as T,
      ),
      500,
    );
  }
  // eslint-disable-next-line no-console
  console.warn(`[mock api] POST ${url} не реализован.`);
  return Promise.reject(new Error(`Mock API: unhandled POST ${url}`));
};

const api = { get, post };

export default api;

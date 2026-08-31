import api from './api';

/* ── ИИ-панель экрана «Обзор эмиссий» ───────────────────────────────────────
   Отдельный канал от чата карты: у экрана свой срез (направление, показатель,
   период, область, вид отхода), и класть его в контекст карты значило бы
   тянуть в один эндпоинт два разных набора полей. */

export interface PmChatHistoryItem {
  /** Кто сказал: «user» — вопрос пользователя, «ai» — ответ модели. */
  role: 'user' | 'ai';
  text: string;
}

/**
 * Срез экрана на момент вопроса. Модель отвечает «по тому, что перед глазами»: без этих
 * полей она не знает, о каком направлении и периоде спрашивают, и «кто больше всех»
 * пришлось бы уточнять вопросом вместо ответа.
 */
export interface PmChatContext {
  /** Направление экрана: waste | air | fine | asm | water. */
  tab: string;
  /** Ключ выбранного показателя (gen, gross, imposed …); null — у направления показателей нет. */
  metric: string | null;
  /** Подпись показателя на языке интерфейса — чтобы модель называла его так же, как экран. */
  metricLabel: string | null;
  /** Период среза; null — у источника период один и выбирать нечего. */
  year: number | null;
  /** КАТО выбранной области; null — смотрят страну целиком. */
  regionKato: string | null;
  /**
   * Область в написании источника («КАРАГАНДИНСКАЯ ОБЛАСТЬ»). Именно этим полем по областям
   * режут запросы бэкенда — короткое имя метки с карты там не нашло бы ни строки.
   */
  regionName: string | null;
  /** Коды видов отхода из фильтра; пусто — фильтр снят. */
  wasteCodes: string[];
  /** Опасность отхода: HAZARDOUS | NON_HAZARDOUS; null — фильтр снят. */
  hazard: string | null;
}

/** Что модель просит сделать с экраном: показать область, сменить срез или увести на страницу. */
export type PmChatActionType =
  | 'select_region'
  | 'clear_region'
  | 'set_tab'
  | 'set_metric'
  | 'navigate';

export interface PmChatAction {
  type: PmChatActionType;
  /** Название области в написании источника — для select_region. */
  oblast?: string | null;
  /** Ключ направления — для set_tab. */
  tab?: string | null;
  /** Ключ показателя — для set_metric. */
  metric?: string | null;
  /** Внутренний путь приложения — для navigate. */
  path?: string | null;
}

/** Упоминание в ответе, которое можно открыть: область на карте либо карточка предприятия. */
export interface PmChatRef {
  kind: 'region' | 'enterprise';
  /** Подпись ссылки в тексте ответа. */
  label: string;
  oblast?: string | null;
  bin?: string | null;
}

export interface PmChatResponse {
  text: string;
  actions: PmChatAction[];
  refs: PmChatRef[];
}

export interface PmChatRequest {
  message: string;
  history: PmChatHistoryItem[];
  context: PmChatContext;
}

export const sendPmChat = (payload: PmChatRequest): Promise<PmChatResponse> =>
  api.post('/v1/pm-chat', payload).then(res => res.data);

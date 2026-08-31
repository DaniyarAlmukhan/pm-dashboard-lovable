import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown, { Components } from 'react-markdown';
import { RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { PmChatAction, PmChatContext, PmChatRef, sendPmChat } from 'requests/pm-chat.request';
import { regionOf } from 'utils/kz-regions.utils';
import { PM_TABS } from '../pm-dashboard.model';
import './pm-ai-panel.style.scss';

/**
 * Ассистент «Обзора эмиссий»: кнопка справа снизу и выдвижная панель разговора.
 *
 * <p>Панель — прямой потомок {@code .pm-dash} и позиционируется абсолютно внутри него. Так она
 * по построению останавливается у верха рабочей области: {@code .pm-dash} начинается ровно под
 * шапкой приложения. Через {@code position: fixed} высоту шапки пришлось бы вычитать числом —
 * и это число разошлось бы с вёрсткой при первой же правке шапки.
 *
 * <p>Экран под панелью не сжимается: карта и колонка панелей остаются на своих местах, ассистент
 * ложится поверх правого края карты. Двигай он раскладку — открытие ассистента перерисовывало бы
 * карту и сбивало её масштаб, а спрашивают как раз о том, что сейчас видно.
 *
 * <p>Ответ приходит с разбором: {@code actions} — что сделать с экраном (выбрать область, сменить
 * вкладку), {@code refs} — какие области и предприятия в тексте названы. Первое исполняет
 * родитель, второе становится кликабельным прямо в тексте ответа.
 */

interface IProps {
  context: PmChatContext;
  onAction: (action: PmChatAction) => void;
  onOpenRef: (ref: PmChatRef) => void;
}

/**
 * Сообщение ленты. Ссылки хранятся при своём сообщении, а не общим списком на весь разговор:
 * иначе метки из старого ответа подсвечивались бы в новом, где речь уже о другой области.
 *
 * <p>Там же остаются и применённые действия: экран ассистент переключает молча, и через
 * несколько реплик уже не восстановить, чей это был выбор — свой или его. Строка под ответом
 * оставляет след, а клик по ней возвращает срез, если его успели поменять руками.
 */
interface PmAiMessage {
  role: 'user' | 'ai';
  text: string;
  refs: PmChatRef[];
  actions: PmChatAction[];
}

/** Подготовленный поиск меток по тексту ответа: одно выражение на все ссылки сообщения. */
interface RefMatcher {
  pattern: RegExp;
  byLabel: Map<string, PmChatRef>;
}

/** Метка приходит с сервера обычной строкой и может содержать скобки, точки, «+». */
const escapeForRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Собирает выражение для разметки текста ссылками.
 *
 * <p>Метки идут от длинной к короткой: у чередования в JS выигрывает первая подошедшая ветка,
 * поэтому «Абайская область» обязана стоять раньше «Абай» — иначе на пересечении победила бы
 * короткая, и в тексте осталось бы висеть « область» без ссылки.
 *
 * <p>Односимвольные метки отбрасываем: такая ссылка нашлась бы в каждом втором слове.
 */
const buildMatcher = (refs: PmChatRef[]): RefMatcher | null => {
  const usable = (refs || []).filter(
    (ref: PmChatRef) => typeof ref?.label === 'string' && ref.label.trim().length > 1,
  );
  if (usable.length === 0) return null;

  const ordered = [...usable].sort((a, b) => b.label.length - a.label.length);
  const byLabel = new Map<string, PmChatRef>();
  ordered.forEach(ref => {
    const key = ref.label.toLowerCase();
    // Первая метка выигрывает: сервер иногда присылает область и её центр под одним именем,
    // и открывать по клику логичнее то, что названо в разборе раньше.
    if (!byLabel.has(key)) byLabel.set(key, ref);
  });

  return {
    pattern: new RegExp(`(${ordered.map(ref => escapeForRegExp(ref.label)).join('|')})`, 'gi'),
    byLabel,
  };
};

/** Ссылки, которых в тексте ответа не нашлось: их придётся показать отдельными фишками. */
const orphanRefsOf = (message: PmAiMessage): PmChatRef[] => {
  const haystack = (message.text || '').toLowerCase();
  return (message.refs || []).filter(
    (ref: PmChatRef) =>
      typeof ref?.label === 'string' && !haystack.includes(ref.label.toLowerCase()),
  );
};

interface IAnswerProps {
  text: string;
  refs: PmChatRef[];
  onOpenRef: (ref: PmChatRef) => void;
  /** Подпись кнопки-ссылки: у области и у предприятия она разная. */
  refTitle: (ref: PmChatRef) => string;
}

/**
 * Тело ответа: разметка Markdown, в которой названные сущности стали кнопками.
 *
 * <p>Линковка честная — режем сам текст по вхождениям меток, а не дописываем список ссылок под
 * ответом. Реестр ссылок под текстом заставлял бы читать ответ дважды: сперва «в Павлодарской
 * области», потом искать её же в перечне ниже.
 *
 * <p>Подменяем не текстовые узлы, а блочные элементы: {@code react-markdown} 9 разрешает свои
 * компоненты только для элементов, текстовых узлов среди них нет. Обход детей рекурсивный,
 * поэтому метка находится и внутри жирного начертания, и в ячейке таблицы, а перечислять все
 * инлайновые теги в {@code components} не нужно.
 */
const PmAiAnswer: React.FC<IAnswerProps> = ({ text, refs, onOpenRef, refTitle }) => {
  const matcher = useMemo(() => buildMatcher(refs), [refs]);

  const linkify = useCallback(
    (node: React.ReactNode): React.ReactNode => {
      if (!matcher) return node;

      if (typeof node === 'string') {
        // split с одной захватывающей группой отдаёт куски и сами метки вперемешку:
        // чётные позиции — обычный текст, нечётные — совпадения.
        const parts = node.split(matcher.pattern);
        if (parts.length === 1) return node;

        return parts.map((part, index) => {
          if (!part) return null;
          const ref = index % 2 === 1 ? matcher.byLabel.get(part.toLowerCase()) : undefined;
          if (!ref) return <React.Fragment key={index}>{part}</React.Fragment>;
          return (
            <button
              key={index}
              type="button"
              className="pm-ai__ref"
              title={refTitle(ref)}
              onClick={() => onOpenRef(ref)}
            >
              {part}
            </button>
          );
        });
      }

      if (Array.isArray(node)) {
        return node.map((child, index) => (
          <React.Fragment key={index}>{linkify(child)}</React.Fragment>
        ));
      }

      if (React.isValidElement(node)) {
        // Код и готовые ссылки не трогаем: в первом метка — часть значения, во второй кнопка
        // внутри ссылки дала бы вложенные друг в друга интерактивные элементы.
        if (node.type === 'code' || node.type === 'pre' || node.type === 'a') return node;
        const children = (node.props as { children?: React.ReactNode }).children;
        if (children === undefined) return node;
        return React.cloneElement(node, undefined, linkify(children));
      }

      return node;
    },
    [matcher, onOpenRef, refTitle],
  );

  const components = useMemo<Components>(() => {
    // node от react-markdown в DOM отдавать нельзя — React ругается на неизвестный атрибут.
    const wrap = (tag: string): React.FC<Record<string, unknown>> => {
      const Wrapped: React.FC<Record<string, unknown>> = props => {
        const { children, ...rest } = props;
        delete rest.node;
        return React.createElement(tag, rest, linkify(children as React.ReactNode));
      };
      Wrapped.displayName = `PmAiMd(${tag})`;
      return Wrapped;
    };

    // Заголовки сводим к одному размеру: в ленте шириной в колонку разница между h1 и h3
    // читается не как уровень, а как случайный скачок кегля.
    return {
      p: wrap('p'),
      li: wrap('li'),
      td: wrap('td'),
      th: wrap('th'),
      h1: wrap('h4'),
      h2: wrap('h4'),
      h3: wrap('h4'),
      h4: wrap('h4'),
    } as Components;
  }, [linkify]);

  return (
    <div className="pm-ai__md">
      <ReactMarkdown components={components}>{text}</ReactMarkdown>
    </div>
  );
};

/**
 * Подпись применённого действия для строки под ответом.
 *
 * <p>Названия берутся из тех же источников, что и подписи на экране: область — из справочника
 * (сервер присылает её написанием источника, «ПАВЛОДАРСКАЯ ОБЛАСТЬ», и капс в ленте читался бы
 * криком), направление и показатель — из модели вкладок. Сочинять их здесь заново значило бы
 * завести второй список названий, который разойдётся с первым.
 *
 * <p>Действие, которое нечем назвать, подписи не получает и в ленте не показывается: строка
 * «переключено на что-то» не объясняет ничего.
 */
const actionLabel = (
  action: PmChatAction,
  t: (key: string, options?: Record<string, unknown>) => unknown,
): string | null => {
  if (!action) return null;
  switch (action.type) {
    case 'select_region': {
      const region = regionOf(action.oblast);
      return region ? String(t('pm.ai.did.region', { name: region.name })) : null;
    }
    case 'clear_region':
      return String(t('pm.ai.did.clearRegion'));
    case 'set_tab': {
      const tab = PM_TABS.find(x => x.key === action.tab);
      return tab ? String(t('pm.ai.did.tab', { name: t(tab.labelKey) })) : null;
    }
    case 'set_metric': {
      const metric = PM_TABS.flatMap(x => x.metrics).find(m => m.key === action.metric);
      return metric ? String(t('pm.ai.did.metric', { name: t(metric.labelKey) })) : null;
    }
    // Переход уводит со страницы целиком: возвращать его строкой в ленте нечего — экран,
    // на котором она висела, к этому моменту уже сменился.
    default:
      return null;
  }
};

const PmAiPanel: React.FC<IProps> = ({ context, onAction, onOpenRef }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<PmAiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Прокручиваем саму ленту, а не ведём к сообщению scrollIntoView: панель лежит абсолютно
  // внутри экрана, и браузер подтянул бы к нему всех прокручиваемых предков — вместе с картой.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, loading, isOpen]);

  // Esc закрывает панель — привычный выход для всего, что перекрывает экран. Слушатель живёт
  // только при открытой панели: закрытая не должна перехватывать Esc у карты и фильтров.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  const refTitle = useCallback(
    (ref: PmChatRef): string =>
      String(t(ref?.kind === 'enterprise' ? 'pm.ai.openEnterprise' : 'pm.ai.openRegion')),
    [t],
  );

  const handleSend = (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || loading) return;

    // История уходит без только что набранной реплики: она передаётся отдельным полем message
    // и в history оказалась бы вторым экземпляром того же вопроса.
    const history = messages.map(m => ({ role: m.role, text: m.text }));

    setMessages(prev => [...prev, { role: 'user', text: message, refs: [], actions: [] }]);
    setInput('');
    setLoading(true);

    sendPmChat({ message, history, context })
      .then(res => {
        const actions = Array.isArray(res?.actions) ? res.actions : [];
        setMessages(prev => [
          ...prev,
          {
            role: 'ai',
            text: res?.text || '',
            refs: Array.isArray(res?.refs) ? res.refs : [],
            actions,
          },
        ]);
        if (Array.isArray(res?.actions)) {
          // Каждое действие в своей защите и в порядке прихода: они рассчитаны друг на друга
          // (сперва вкладка, затем показатель), и упавшее первым не должно отменить остальные.
          res.actions.forEach((action: PmChatAction) => {
            try {
              onAction(action);
            } catch (err) {
              console.error('PmChat action failed', action, err);
            }
          });
        }
      })
      .catch(err => {
        console.error('PmChat request failed', err);
        // Отказ показываем сообщением в ленте: разговор остаётся на месте, и вопрос можно
        // повторить, не собирая его заново.
        setMessages(prev => [
          ...prev,
          { role: 'ai', text: String(t('pm.ai.error')), refs: [], actions: [] },
        ]);
      })
      .finally(() => setLoading(false));
  };

  /**
   * Подсказки называют то, что выбрано на экране, а не отсылают к нему словами.
   *
   * <p>«Лидирует по этому показателю» и «в этом срезе» требовали от читателя догадаться, о чём
   * речь, — а показатель у него прямо перед глазами и у него есть имя. Подставляем это имя:
   * вопрос читается целиком, и заодно видно, что ассистент действительно смотрит на экран.
   *
   * <p>У воды и приборного учёта показателей нет вовсе — там вопрос про величину повис бы с
   * пустым именем, поэтому для них своя пара подсказок. Средняя подсказка зовёт туда, где
   * пользователь сейчас не находится: из страны — в область, из области — обратно в страну.
   */
  const suggestions = useMemo(() => {
    const metric = context?.metricLabel;
    const jump = context?.regionKato
      ? String(t('pm.ai.suggestCountry'))
      : String(t('pm.ai.suggestRegion'));
    return metric
      ? [
          String(t('pm.ai.suggestLeader', { metric })),
          jump,
          String(t('pm.ai.suggestTop', { metric })),
        ]
      : [String(t('pm.ai.suggestData')), jump, String(t('pm.ai.suggestViolations'))];
  }, [context?.metricLabel, context?.regionKato, t]);

  return (
    <>
      <button
        type="button"
        className={`pm-ai-fab${isOpen ? ' pm-ai-fab--on' : ''}`}
        onClick={() => setIsOpen(open => !open)}
        title={String(t(isOpen ? 'pm.ai.close' : 'pm.ai.open'))}
        aria-label={String(t(isOpen ? 'pm.ai.close' : 'pm.ai.open'))}
        aria-expanded={isOpen}
      >
        {isOpen ? <X size={20} /> : <Sparkles size={20} />}
      </button>

      {/* Панель остаётся в разметке и закрытой: уезжает и возвращается она переходом, а
          размонтирование показывало бы её появление рывком и теряло бы разговор. */}
      <aside className={`pm-ai${isOpen ? ' pm-ai--on' : ''}`} aria-hidden={!isOpen}>
        <header className="pm-ai__head">
          <Sparkles size={16} className="pm-ai__head-icon" />
          <h3 className="pm-ai__title">{t('pm.ai.title')}</h3>
          <button
            type="button"
            className="pm-ai__close"
            onClick={() => setIsOpen(false)}
            title={String(t('pm.ai.close'))}
            aria-label={String(t('pm.ai.close'))}
          >
            <X size={16} />
          </button>
        </header>

        <div className="pm-ai__list" ref={listRef}>
          {messages.length === 0 && (
            <div className="pm-ai__welcome">
              <p className="pm-ai__welcome-text">{t('pm.ai.welcome')}</p>
              {/* Подсказка уходит сразу по клику, а не подставляется в поле: дописывать в ней
                  нечего — это законченный вопрос. */}
              <div className="pm-ai__suggests">
                {suggestions.map((suggest, index) => (
                  <button
                    key={index}
                    type="button"
                    className="pm-ai__suggest"
                    onClick={() => handleSend(suggest)}
                    disabled={loading}
                  >
                    {suggest}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => {
            const orphans = message.role === 'ai' ? orphanRefsOf(message) : [];
            // Действие без подписи (переход на другую страницу) в ленте не показываем —
            // отсюда пары «действие, строка», а не отдельный проход по actions.
            const applied =
              message.role === 'ai'
                ? (message.actions || [])
                    .map(action => ({ action, label: actionLabel(action, t) }))
                    .filter(item => item.label)
                : [];
            return (
              <div key={index} className={`pm-ai__msg pm-ai__msg--${message.role}`}>
                <div className="pm-ai__bubble">
                  {message.role === 'ai' ? (
                    <PmAiAnswer
                      text={message.text}
                      refs={message.refs}
                      onOpenRef={onOpenRef}
                      refTitle={refTitle}
                    />
                  ) : (
                    message.text
                  )}
                </div>

                {/* След того, что ассистент сделал с экраном. Кнопкой, а не подписью: срез
                    после ответа часто крутят руками, и вернуться к показанному — самое
                    частое, чего от этой строки хотят. */}
                {applied.length > 0 && (
                  <div className="pm-ai__deeds">
                    {applied.map((item, deedIndex) => (
                      <button
                        key={deedIndex}
                        type="button"
                        className="pm-ai__deed"
                        title={String(t('pm.ai.did.repeat'))}
                        onClick={() => {
                          try {
                            onAction(item.action);
                          } catch (err) {
                            console.error('PmChat action replay failed', item.action, err);
                          }
                        }}
                      >
                        <RotateCcw size={12} className="pm-ai__deed-icon" />
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Модель могла назвать область иначе, чем она подписана в разборе. Такую
                    ссылку показываем фишкой под ответом — иначе клик по ней пропал бы вовсе. */}
                {orphans.length > 0 && (
                  <div className="pm-ai__chips">
                    {orphans.map((ref, refIndex) => (
                      <button
                        key={refIndex}
                        type="button"
                        className="pm-ai__chip"
                        title={refTitle(ref)}
                        onClick={() => onOpenRef(ref)}
                      >
                        {ref.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="pm-ai__msg pm-ai__msg--ai">
              <div className="pm-ai__bubble pm-ai__bubble--typing">
                <span className="pm-ai__dot" />
                <span className="pm-ai__dot" />
                <span className="pm-ai__dot" />
              </div>
            </div>
          )}
        </div>

        <div className="pm-ai__form">
          <input
            ref={inputRef}
            className="pm-ai__input"
            type="text"
            value={input}
            placeholder={String(t('pm.ai.placeholder'))}
            disabled={loading}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleSend();
            }}
          />
          <button
            type="button"
            className="pm-ai__send"
            onClick={() => handleSend()}
            disabled={loading || !input.trim()}
            title={String(t('pm.ai.send'))}
            aria-label={String(t('pm.ai.send'))}
          >
            <Send size={16} />
          </button>
        </div>
      </aside>
    </>
  );
};

export default PmAiPanel;

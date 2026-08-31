import React from 'react';

/**
 * Панель предприятий: список по убыванию показателя с полосой доли и поиском.
 *
 * <p>Полоса меряется максимумом списка, а не итогом страны: по большинству показателей одно
 * предприятие забирает заметную долю объёма, и от страны все прочие полосы были бы
 * неразличимой чертой у левого края.
 *
 * <p>Ищет сервер, а не этот список: строк приходит четыре сотни крупнейших, и предприятие
 * поменьше в них не попадает — фильтруй мы уже показанное, ровно оно бы и не находилось.
 */

export interface PmRankItem {
  /** Уникальный ключ строки: КАТО области либо идентификатор объекта. */
  key: string;
  /** КАТО области; null — строка про предприятие, а не про область. */
  kato: string | null;
  /** БИН предприятия — по нему открывается паспорт. */
  bin?: string | null;
  name: string;
  sub?: string;
  value: number;
  label: string;
}

interface Props {
  title: string;
  hint: string;
  items: PmRankItem[];
  /** Выделенная строка: выбранная область либо ничего. */
  selectedKey: string | null;
  /** Клик по строке; строка без цели приходит как неактивная и сюда не попадает. */
  onSelect: (item: PmRankItem) => void;
  /** Блок под списком: разбор вкладки — статусы сверки, проверки, чего ждать от модуля. */
  extra?: React.ReactNode;
  searchPlaceholder?: string;
  /** Текущий запрос и его изменение: поле контролируемое, ищет сервер. */
  query?: string;
  onQueryChange?: (value: string) => void;
  /** Идёт запрос поиска — список ещё от прежнего запроса. */
  searching?: boolean;
  /** Показать, что по запросу не нашлось ничего: пустой список сам по себе не объясняет. */
  emptyText?: string;
}

const PmRankPanel: React.FC<Props> = ({
  title,
  hint,
  items,
  selectedKey,
  onSelect,
  extra,
  searchPlaceholder,
  query = '',
  onQueryChange,
  searching = false,
  emptyText,
}) => {
  const max = Math.max(...items.map(i => i.value), 1);
  const visible = items;

  return (
    <section className="pm-panel pm-rank">
      <h3>{title}</h3>
      <p className="pm-hint">{hint}</p>
      {onQueryChange && (
        <input
          className={`pm-rank__search${searching ? ' pm-rank__search--busy' : ''}`}
          type="search"
          value={query}
          placeholder={searchPlaceholder}
          onChange={e => onQueryChange(e.target.value)}
        />
      )}
      {/* Список и разбор под ним листаются вместе, внутри границ карточки: заголовок
          остаётся на месте, а карточка — целой, сколько бы строк в ней ни было. */}
      <div className="pm-rank__body">
      {visible.length === 0 && emptyText && <p className="pm-rank__empty">{emptyText}</p>}
      <div className="pm-rows">
        {visible.map(item => (
          <button
            key={item.key}
            type="button"
            className={`pm-row${item.key === selectedKey ? ' pm-row--on' : ''}`}
            disabled={!item.kato && !item.bin}
            onClick={() => onSelect(item)}
          >
            {/* Полное название — подсказкой: в колонке оно обрезается многоточием. */}
            <span className="pm-row__nm" title={item.name}>
              {item.name}
              {item.sub && <i className="pm-row__sub">{item.sub}</i>}
            </span>
            <span className="pm-row__v">{item.label}</span>
            <span className="pm-row__track">
              {/* Ширина полосы — единственное, что здесь нельзя задать классом: она своя
                  у каждой строки и меняется со сменой показателя. */}
              <span
                className="pm-row__fill"
                style={{ width: `${Math.max(1, (item.value / max) * 100).toFixed(1)}%` }}
              />
            </span>
          </button>
        ))}
      </div>
        {extra && <div className="pm-extra">{extra}</div>}
      </div>
    </section>
  );
};

export default PmRankPanel;

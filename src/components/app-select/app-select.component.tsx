import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import './app-select.style.scss';

export interface AppSelectOption {
  value: string;
  label: string;
  /** Вторичная строка справа (например БИН) — участвует в поиске при searchable. */
  sub?: string;
  /**
   * Пункт виден, но выбрать его нельзя — так показывают значения, которые в системе уже
   * объявлены, но пока не на чем фильтровать (данных под них ещё нет).
   */
  disabled?: boolean;
}

interface IProps {
  options: AppSelectOption[];
  /** null — выбрано «все»/пусто (значение placeholder). */
  value: string | null;
  onChange: (value: string | null) => void;
  /** Текст пустого значения («Все …») — и как placeholder, и как первый пункт списка. */
  placeholder: string;
  /** Поиск по опциям — для длинных справочников (сотни предприятий). Короткие списки — без него. */
  searchable?: boolean;
  /** Показывать крестик очистки у выбранного значения (default true). */
  allowClear?: boolean;
  disabled?: boolean;
  /**
   * Пустое значение вообще возможно. false — в списке нет пункта «все» и нет крестика очистки:
   * у фильтров вроде года или квартала «ничего не выбрано» не бывает, период всегда какой-то.
   */
  allowEmpty?: boolean;
  title?: string;
  /** id поля — чтобы вызывающий мог связать с ним свою <label htmlFor>. */
  id?: string;
  /** Дополнительный класс на корень — обычно для ширины (app-select--wide и т.п.). */
  className?: string;
  'data-tour'?: string;
}

/**
 * Единый селект-фильтр приложения с кастомным выпадающим списком (нативный <select> нельзя
 * стилизовать — список рисует ОС). searchable=true добавляет поиск по опциям для длинных
 * справочников. Клавиатура: ↑/↓ — навигация, Enter — выбор, Esc — закрыть.
 *
 * Отличать от {@code components/select} (обёртка нативного select для Formik-форм).
 */
const AppSelect: React.FC<IProps> = ({
  options,
  value,
  onChange,
  placeholder,
  searchable = false,
  allowClear = true,
  disabled = false,
  allowEmpty = true,
  title,
  id,
  className,
  'data-tour': dataTour,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  // 0 — пункт «все»; далее пункты filtered по индексу+1.
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Буфер type-ahead для НЕпоискового режима: набор букв прыгает к опции, как у нативного <select>.
  const typeahead = useRef<{ buf: string; at: number }>({ buf: '', at: 0 });

  const selected = useMemo(() => options.find(o => o.value === value) ?? null, [options, value]);
  // 0 — пункт «все»; без него отсчёт начинается с первой настоящей опции.
  const firstIdx = allowEmpty ? 0 : 1;

  // Фильтр применяется только в режиме поиска; иначе список всегда полный.
  const filtered = useMemo(() => {
    if (!searchable) return options;
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      o => o.label.toLowerCase().includes(q) || (o.sub ?? '').toLowerCase().includes(q),
    );
  }, [options, query, searchable]);

  // Клик вне — закрыть
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Держим активный пункт в зоне видимости при навигации с клавиатуры
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  const openList = () => {
    if (disabled) return;
    setQuery('');
    // Открываемся на текущем выборе, чтобы он сразу был подсвечен.
    const idx = options.findIndex(o => o.value === value);
    setActiveIdx(value == null || idx < 0 ? firstIdx : idx + 1);
    setOpen(true);
  };

  const toggle = () => (open ? setOpen(false) : openList());

  const pick = (v: string | null) => {
    onChange(v);
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    // Type-ahead для непоискового режима (в поисковом печать идёт в query): набор букв прыгает к
    // первой опции с таким началом. Буфер накапливается, пока паузы между нажатиями < 800 мс.
    if (!searchable && e.key.length === 1 && e.key !== ' ' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const now = Date.now();
      const buf = (now - typeahead.current.at < 800 ? typeahead.current.buf : '') + e.key;
      typeahead.current = { buf, at: now };
      const q = buf.toLowerCase();
      const hit = options.findIndex(o => o.label.toLowerCase().startsWith(q));
      if (hit >= 0) {
        if (!open) setOpen(true);
        setActiveIdx(hit + 1);
      }
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openList();
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, firstIdx));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIdx === 0 && allowEmpty) pick(null);
      else {
        const opt = filtered[activeIdx - 1];
        if (opt && !opt.disabled) pick(opt.value);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const showClear = allowClear && allowEmpty && selected != null && !open && !disabled;

  return (
    <div
      ref={rootRef}
      className={`app-select${disabled ? ' app-select--disabled' : ''}${className ? ` ${className}` : ''}`}
      data-tour={dataTour}
    >
      <input
        ref={inputRef}
        id={id}
        className="app-select__input"
        // В режиме поиска при открытии поле редактируемое (query); иначе всегда только чтение.
        readOnly={!searchable || !open}
        value={searchable && open ? query : selected?.label ?? ''}
        placeholder={selected && !open ? undefined : placeholder}
        disabled={disabled}
        title={title}
        // Клик: для searchable — только открыть (повторный клик в поле не закрывает, там идёт набор;
        // закрытие — Esc/клик-вне/выбор). Для обычного — toggle. onFocus не вешаем: вместе с onClick
        // он даёт «открыл-и-сразу-закрыл» на первом клике (focus коммитит open=true, click его гасит).
        onClick={() => (searchable ? (!open && openList()) : toggle())}
        onChange={e => {
          if (!searchable) return;
          setQuery(e.target.value);
          // Подсвечиваем первое совпадение (не пункт «все»), чтобы Enter выбирал его, а не сбрасывал.
          setActiveIdx(e.target.value.trim() ? 1 : firstIdx);
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete={searchable ? 'list' : 'none'}
      />
      {showClear ? (
        <button
          type="button"
          className="app-select__clear"
          onMouseDown={e => {
            e.preventDefault();
            pick(null);
          }}
          aria-label="clear"
        >
          <X size={14} />
        </button>
      ) : (
        <span className={`app-select__chev${open ? ' app-select__chev--open' : ''}`}>
          <ChevronDown size={14} />
        </span>
      )}
      {open && (
        <div ref={listRef} className="app-select__list" role="listbox">
          {allowEmpty && (
            <div
              data-idx={0}
              className={`app-select__opt app-select__opt--all${activeIdx === 0 ? ' app-select__opt--active' : ''}`}
              role="option"
              aria-selected={value === null}
              onMouseEnter={() => setActiveIdx(0)}
              onMouseDown={e => {
                e.preventDefault();
                pick(null);
              }}
            >
              {placeholder}
            </div>
          )}
          {filtered.length === 0 && <div className="app-select__none">—</div>}
          {filtered.map((o, idx) => (
            <div
              key={o.value}
              data-idx={idx + 1}
              className={`app-select__opt${idx + 1 === activeIdx ? ' app-select__opt--active' : ''}${
                o.value === value ? ' app-select__opt--selected' : ''
              }${o.disabled ? ' app-select__opt--disabled' : ''}`}
              role="option"
              aria-selected={o.value === value}
              aria-disabled={o.disabled || undefined}
              onMouseEnter={() => setActiveIdx(idx + 1)}
              onMouseDown={e => {
                // Неактивный пункт клик не закрывает: список остаётся открытым, как у нативного select.
                e.preventDefault();
                if (o.disabled) return;
                pick(o.value);
              }}
            >
              <span className="app-select__opt-label">{o.label}</span>
              {o.sub && <span className="app-select__opt-sub">{o.sub}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AppSelect;

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  wasteCodeKey,
  wasteGroupLabel,
  wasteGroupOf,
  wasteSubgroupLabel,
  wasteSubgroupOf,
} from 'constants/waste-classifier.constant';
import './waste-code-tree-select.style.scss';

export interface WasteCodeOption {
  /** Код отхода в том виде, в каком он лежит в данных, — его же и возвращает onChange. */
  code: string;
  name: string;
  tons: number;
}

interface IProps {
  options: WasteCodeOption[];
  /** Выбранные коды; пустой массив — фильтр снят («Все виды»). */
  value: string[];
  onChange: (codes: string[]) => void;
  /** Подпись пустого выбора — она же в первом пункте списка («Все виды»). */
  placeholder: string;
  /** Формат объёма — у страниц он свой, компонент числа не форматирует. */
  formatTons: (tons: number) => string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

interface CodeNode {
  /** Нормализованный код — им сверяется выбор: «20 03 99» и «200399» это один отход. */
  key: string;
  /** Написания кода в данных: выбор возвращается в них, а не в нормализованном виде. */
  raw: string[];
  name: string;
  tons: number;
}

interface SubgroupNode {
  key: string;
  label: string;
  tons: number;
  codes: CodeNode[];
}

interface GroupNode {
  key: string;
  label: string;
  tons: number;
  subgroups: SubgroupNode[];
}

/** Ветка для кодов, у которых номера группы нет вовсе: прятать их нельзя — они есть в данных. */
const UNGROUPED = '~';

/** Место списка на экране: считается от поля, потому что сам список лежит в body. */
interface ListBox {
  left: number;
  width: number;
  /** Задано одно из двух: сверху вниз от поля либо снизу вверх, если внизу не помещается. */
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const LIST_GAP = 4; // зазор между полем и списком
const LIST_EDGE = 8; // минимальный отступ списка от края экрана
const LIST_MIN_WIDTH = 352; // 22rem — три уровня дерева с объёмом в строке уже колонки фильтров
const LIST_MIN_HEIGHT = 220; // ниже этого список смысла не имеет: лучше раскрыть его вверх

const codesOf = (group: GroupNode): CodeNode[] => group.subgroups.flatMap(s => s.codes);

/**
 * Иерархический мультиселект видов отхода по классификатору (приказ №314): группа → подгруппа →
 * код. Чекбокс есть на каждом уровне: отметка группы или подгруппы берёт всё вложенное, частичный
 * выбор показывается промежуточным состоянием. Фильтрация данных идёт по объединению выбранных
 * кодов, поэтому наружу отдаётся плоский список кодов, а не выбранные ветки.
 *
 * Сам список рендерится порталом в body с {@code position: fixed}: в потоке документа его резала
 * боковая панель фильтров с прокруткой, и от дерева было видно две-три строки. Если снизу места
 * не хватает, список раскрывается вверх.
 *
 * Отличать от {@code components/app-select} — тот одиночный и деревьев не строит.
 */
const WasteCodeTreeSelect: React.FC<IProps> = ({
  options,
  value,
  onChange,
  placeholder,
  formatTons,
  disabled = false,
  id,
  className,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [expandedSubs, setExpandedSubs] = useState<Set<string>>(new Set());
  const [box, setBox] = useState<ListBox | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedKeys = useMemo(() => new Set(value.map(wasteCodeKey)), [value]);

  /** Дерево строится по нормализованному коду: иначе одно и то же попало бы в две ветки. */
  const groups = useMemo<GroupNode[]>(() => {
    const byGroup = new Map<string, Map<string, Map<string, CodeNode>>>();

    options.forEach(option => {
      const key = wasteCodeKey(option.code);
      if (!key) return;
      const groupKey = wasteGroupOf(option.code) || UNGROUPED;
      const subKey = wasteSubgroupOf(option.code) || `${groupKey}${UNGROUPED}`;

      let subgroups = byGroup.get(groupKey);
      if (!subgroups) {
        subgroups = new Map();
        byGroup.set(groupKey, subgroups);
      }
      let codes = subgroups.get(subKey);
      if (!codes) {
        codes = new Map();
        subgroups.set(subKey, codes);
      }
      const existing = codes.get(key);
      if (existing) {
        // Два написания одного кода — одна строка дерева: тонны складываются, выбор берёт оба.
        existing.tons += option.tons;
        if (!existing.raw.includes(option.code)) existing.raw.push(option.code);
        if (!existing.name && option.name) existing.name = option.name;
      } else {
        codes.set(key, { key, raw: [option.code], name: option.name, tons: option.tons });
      }
    });

    const subgroupLabelOf = (subKey: string): string =>
      /^\d{4}$/.test(subKey) ? wasteSubgroupLabel(subKey) : (t('wasteTree.ungrouped') as string);

    return Array.from(byGroup.entries())
      .map(([groupKey, subgroupsMap]) => {
        const subgroups = Array.from(subgroupsMap.entries())
          .map(([subKey, codesMap]) => {
            const codes = Array.from(codesMap.values()).sort((a, b) => a.key.localeCompare(b.key));
            return {
              key: subKey,
              label: subgroupLabelOf(subKey),
              tons: codes.reduce((sum, c) => sum + c.tons, 0),
              codes,
            };
          })
          .sort((a, b) => a.key.localeCompare(b.key));
        return {
          key: groupKey,
          label:
            groupKey === UNGROUPED ? (t('wasteTree.ungrouped') as string) : wasteGroupLabel(groupKey),
          tons: subgroups.reduce((sum, s) => sum + s.tons, 0),
          subgroups,
        };
      })
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [options, t]);

  /** Поиск сужает дерево, но не трогает выбор: найденное отмечается поверх уже выбранного. */
  const visibleGroups = useMemo<GroupNode[]>(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return groups;
    const matches = (code: CodeNode) =>
      code.name.toLocaleLowerCase().includes(needle) ||
      code.raw.some(raw => raw.toLocaleLowerCase().includes(needle)) ||
      code.key.toLocaleLowerCase().includes(needle);

    return groups
      .map(group => {
        const groupMatched = group.label.toLocaleLowerCase().includes(needle);
        const subgroups = group.subgroups
          .map(sub => {
            const subMatched = groupMatched || sub.label.toLocaleLowerCase().includes(needle);
            const codes = subMatched ? sub.codes : sub.codes.filter(matches);
            return { ...sub, codes };
          })
          .filter(sub => sub.codes.length > 0);
        return { ...group, subgroups };
      })
      .filter(group => group.subgroups.length > 0);
  }, [groups, query]);

  const searching = query.trim().length > 0;

  // Клик вне — закрыть; так же ведёт себя app-select, и два фильтра рядом не расходятся в поведении.
  // Список лежит в body, поэтому «внутри» — это ещё и он: иначе меню закрывалось бы от своих же строк.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  /**
   * Координаты списка считаются от поля и обновляются при прокрутке и изменении размера окна:
   * список закреплён за viewport, и без пересчёта он «отклеился» бы от своего поля. Высоту
   * ограничивает только экран — раскрытие вложенных групп не двигает список и не режет его
   * нижним краем, длинное дерево прокручивается внутри.
   */
  useEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const el = rootRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - LIST_GAP - LIST_EDGE;
      const above = r.top - LIST_GAP - LIST_EDGE;
      const up = below < LIST_MIN_HEIGHT && above > below;
      const width = Math.max(r.width, LIST_MIN_WIDTH);
      setBox({
        left: Math.max(LIST_EDGE, Math.min(r.left, window.innerWidth - width - LIST_EDGE)),
        width,
        top: up ? undefined : r.bottom + LIST_GAP,
        bottom: up ? window.innerHeight - r.top + LIST_GAP : undefined,
        maxHeight: Math.max(LIST_MIN_HEIGHT, up ? above : below),
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  /**
   * Открываем свёрнутым — кроме веток с уже выбранными кодами: иначе после перезагрузки страницы
   * пришлось бы искать собственный выбор по всему классификатору.
   */
  const openList = () => {
    if (disabled) return;
    setQuery('');
    const nextGroups = new Set<string>();
    const nextSubs = new Set<string>();
    groups.forEach(group => {
      group.subgroups.forEach(sub => {
        if (sub.codes.some(c => selectedKeys.has(c.key))) {
          nextGroups.add(group.key);
          nextSubs.add(sub.key);
        }
      });
    });
    setExpandedGroups(nextGroups);
    setExpandedSubs(nextSubs);
    setOpen(true);
  };

  const emit = (nextKeys: Set<string>) => {
    const known = new Set<string>();
    const next: string[] = [];
    groups.forEach(group =>
      codesOf(group).forEach(code => {
        known.add(code.key);
        if (nextKeys.has(code.key)) next.push(...code.raw);
      }),
    );
    // Выбранное, чего нет в текущем списке (например, за этот год такого отхода не сдавали),
    // молча не выбрасываем: пользователь этот код не снимал.
    value.forEach(code => {
      const key = wasteCodeKey(code);
      if (!known.has(key) && nextKeys.has(key)) next.push(code);
    });
    onChange(next);
  };

  const toggleCodes = (codes: CodeNode[], on: boolean) => {
    const next = new Set(selectedKeys);
    codes.forEach(code => (on ? next.add(code.key) : next.delete(code.key)));
    emit(next);
  };

  const toggleExpanded = (set: Set<string>, apply: (next: Set<string>) => void, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    apply(next);
  };

  /** Состояние чекбокса ветки: все вложенные, часть (indeterminate) или ничего. */
  const branchState = (codes: CodeNode[]): { checked: boolean; indeterminate: boolean } => {
    const selected = codes.filter(c => selectedKeys.has(c.key)).length;
    return { checked: selected > 0 && selected === codes.length, indeterminate: selected > 0 && selected < codes.length };
  };

  const selectedNames = useMemo(() => {
    const names: string[] = [];
    groups.forEach(group =>
      codesOf(group).forEach(code => {
        if (selectedKeys.has(code.key)) names.push(code.name || code.raw[0]);
      }),
    );
    return names;
  }, [groups, selectedKeys]);

  const summary = (): string => {
    const count = selectedKeys.size;
    if (count === 0) return '';
    // Названия берутся из текущего списка: выбранного кода может в нём не быть (другой год,
    // другой тип опасности) — тогда честнее показать число, чем короткий список без него.
    if (selectedNames.length < count) return t('wasteTree.selected', { count }) as string;
    if (count === 1) return selectedNames[0];
    return t('wasteTree.andMore', { name: selectedNames[0], count: count - 1 }) as string;
  };

  const checkbox = (
    checked: boolean,
    indeterminate: boolean,
    onToggle: (on: boolean) => void,
    label: string,
  ) => (
    <input
      type="checkbox"
      className="wcts__check"
      checked={checked}
      aria-label={label}
      ref={el => {
        if (el) el.indeterminate = indeterminate;
      }}
      onChange={e => onToggle(e.target.checked)}
      onClick={e => e.stopPropagation()}
    />
  );

  return (
    <div
      ref={rootRef}
      className={`wcts${disabled ? ' wcts--disabled' : ''}${className ? ` ${className}` : ''}`}
    >
      <button
        type="button"
        id={id}
        className="wcts__field"
        disabled={disabled}
        aria-expanded={open}
        title={selectedNames.join(', ') || placeholder}
        onClick={() => (open ? setOpen(false) : openList())}
      >
        <span className={`wcts__value${selectedKeys.size === 0 ? ' wcts__value--empty' : ''}`}>
          {selectedKeys.size === 0 ? placeholder : summary()}
        </span>
      </button>

      {selectedKeys.size > 0 && !disabled && (
        <button
          type="button"
          className="wcts__clear"
          aria-label={t('wasteTree.clear') as string}
          title={t('wasteTree.clear') as string}
          onClick={() => onChange([])}
        >
          <X size={14} />
        </button>
      )}
      {(selectedKeys.size === 0 || disabled) && (
        <span className={`wcts__chev${open ? ' wcts__chev--open' : ''}`}>
          <ChevronDown size={14} />
        </span>
      )}

      {open && box && createPortal(
        <div
          ref={listRef}
          className="wcts__list"
          role="tree"
          style={{
            left: box.left,
            top: box.top,
            bottom: box.bottom,
            width: box.width,
            maxHeight: box.maxHeight,
          }}
        >
          <label className="wcts__search">
            <Search size={14} className="wcts__search-icon" />
            <input
              className="wcts__search-input"
              value={query}
              placeholder={t('wasteTree.searchPlaceholder') as string}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') setOpen(false);
              }}
            />
          </label>

          {/* «Все виды» остаётся сверху быстрым сбросом — тем же пунктом, что и в остальных фильтрах. */}
          <button
            type="button"
            className={`wcts__all${selectedKeys.size === 0 ? ' wcts__all--on' : ''}`}
            onClick={() => onChange([])}
          >
            {placeholder}
          </button>

          {visibleGroups.length === 0 && <div className="wcts__none">{t('wasteTree.noMatch')}</div>}

          {visibleGroups.map(group => {
            const groupCodes = codesOf(group);
            const groupState = branchState(groupCodes);
            const groupOpen = searching || expandedGroups.has(group.key);
            return (
              <div className="wcts__group" key={group.key}>
                <div className="wcts__row wcts__row--group">
                  {checkbox(
                    groupState.checked,
                    groupState.indeterminate,
                    on => toggleCodes(groupCodes, on),
                    group.label,
                  )}
                  <button
                    type="button"
                    className="wcts__branch"
                    aria-expanded={groupOpen}
                    onClick={() => toggleExpanded(expandedGroups, setExpandedGroups, group.key)}
                  >
                    {groupOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    {/* Названия групп классификатора длиннее строки и обрезаются
                        многоточием — полное показывает подсказка. */}
                    <span className="wcts__label" title={group.label}>
                      {group.label}
                    </span>
                  </button>
                  <span className="wcts__tons">{formatTons(group.tons)}</span>
                </div>

                {groupOpen &&
                  group.subgroups.map(sub => {
                    const subState = branchState(sub.codes);
                    const subOpen = searching || expandedSubs.has(sub.key);
                    return (
                      <div className="wcts__subgroup" key={sub.key}>
                        <div className="wcts__row wcts__row--sub">
                          {checkbox(
                            subState.checked,
                            subState.indeterminate,
                            on => toggleCodes(sub.codes, on),
                            sub.label,
                          )}
                          <button
                            type="button"
                            className="wcts__branch"
                            aria-expanded={subOpen}
                            onClick={() => toggleExpanded(expandedSubs, setExpandedSubs, sub.key)}
                          >
                            {subOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <span className="wcts__label" title={sub.label}>
                              {sub.label}
                            </span>
                          </button>
                          <span className="wcts__tons">{formatTons(sub.tons)}</span>
                        </div>

                        {subOpen &&
                          sub.codes.map(code => (
                            <label className="wcts__row wcts__row--code" key={code.key}>
                              {checkbox(
                                selectedKeys.has(code.key),
                                false,
                                on => toggleCodes([code], on),
                                code.raw[0],
                              )}
                              <span className="wcts__code">{code.raw[0]}</span>
                              <span className="wcts__label" title={code.name}>
                                {code.name || '—'}
                              </span>
                              <span className="wcts__tons">{formatTons(code.tons)}</span>
                            </label>
                          ))}
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </div>
  );
};

export default WasteCodeTreeSelect;

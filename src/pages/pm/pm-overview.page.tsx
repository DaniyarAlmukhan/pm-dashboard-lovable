import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SkeletonMap } from 'components/skeleton/skeleton.component';
import EmptyState from 'components/empty-state/empty-state.component';
import AppSelect from 'components/app-select/app-select.component';
import WasteCodeTreeSelect from 'components/waste-code-tree-select/waste-code-tree-select.component';
import RegionMap from 'components/region-map/region-map.component';
import { Choropleth, buildChoropleth, fmtMapShare } from 'utils/choropleth.utils';
import { REGIONS, oblastNameOf, regionByKato, regionOf } from 'utils/kz-regions.utils';
import { abbreviateCompanyName } from 'utils/shared.utils';
import {
  PmAirSummary,
  PmEnforcementSummary,
  PmHazard,
  PmRegionObject,
  PmWasteArcs,
  PmWasteCode,
  PmWasteFilter,
  PmWasteMap,
  getPmAirSummary,
  getPmEnforcementSummary,
  getPmRegionObjects,
  getPmWasteArcs,
  getPmWasteCodes,
  getPmWasteMap,
} from 'requests/pm-overview.request';
import { PmChatAction, PmChatContext, PmChatRef } from 'requests/pm-chat.request';
import {
  PM_TABS,
  PmMetricDef,
  PmRegionRow,
  PmTabDef,
  PmTotals,
  airRows,
  enforcementRows,
  formatBy,
  fmtCount,
  fmtTons,
  tabOf,
  wasteRows,
} from './pm-dashboard.model';
import PmHeroPanel, { PmHeroRow } from './pm-hero-panel.component';
import PmRankPanel, { PmRankItem } from './pm-rank-panel.component';
import PmInsightPanel from './pm-insight-panel.component';
import PmObjectLayer from './pm-object-layer.component';
import PmWasteMapLayer from './pm-waste-map.component';
import PmAiPanel from './ai/pm-ai-panel.component';
import './pm-overview.style.scss';

/**
 * «Обзор эмиссий» ({@code /app/pm}) — единственная страница роли руководителя проекта.
 *
 * <p>Пять направлений внизу, показатель выбирается над картой, карта красит области по нему,
 * панели слева разбирают выбранное: крупное число сверху, области по убыванию под ним.
 *
 * <p>Три направления считаются по данным платформы, два — АСМ и вода — ждут своих модулей и
 * показаны пустыми намеренно: экран отвечает и на вопрос «чего в платформе пока нет».
 * Спрячь их — и отсутствие раздела выглядело бы как решение не показывать среду вовсе.
 */

type Loaded =
  | { kind: 'waste'; data: PmWasteMap }
  | { kind: 'air'; data: PmAirSummary }
  | { kind: 'fine'; data: PmEnforcementSummary }
  | { kind: 'none' };

/** Выбор опасности: «все» первым — снятый фильтр это состояние по умолчанию, а не третий вид. */
const HAZARD_CHOICES: (PmHazard | null)[] = [null, 'HAZARDOUS', 'NON_HAZARDOUS'];

const PmOverviewPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const tab: PmTabDef = tabOf(searchParams.get('tab'));
  const urlMetric = searchParams.get('metric');
  const metric: PmMetricDef | null =
    tab.metrics.find(m => m.key === urlMetric) ?? tab.metrics[0] ?? null;
  const selectedKato = searchParams.get('region');
  const urlYear = Number(searchParams.get('year')) || undefined;

  /**
   * Фильтры отхода живут в URL вместе с остальным срезом: ссылка на экран должна открываться
   * тем же, что видел отправитель, а вид отхода — такая же часть среза, как область и период.
   */
  const wasteCodes = useMemo(() => {
    const raw = searchParams.get('codes');
    return raw ? raw.split(',').filter(Boolean) : [];
  }, [searchParams]);
  const hazard = (searchParams.get('hazard') as PmHazard | null) ?? null;
  const wasteFilter: PmWasteFilter = useMemo(
    () => ({ wasteCodes, hazard: hazard ?? undefined }),
    [wasteCodes, hazard],
  );

  const [loaded, setLoaded] = useState<Loaded>({ kind: 'none' });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [objects, setObjects] = useState<PmRegionObject[]>([]);
  /**
   * Поиск по предприятиям. В URL не выносится: срез экрана — это период, область и вид отхода,
   * а набранное в поле — то, что ищут прямо сейчас, и ссылка не должна открываться чужим
   * недописанным запросом.
   */
  const [search, setSearch] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [searching, setSearching] = useState(false);

  // Запрос уходит не с каждой буквой: набирают быстрее, чем отвечает база, и на слове из
  // десяти букв это десять запросов, из которых нужен последний.
  useEffect(() => {
    const id = window.setTimeout(() => setSearchQ(search.trim()), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const setParam = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (v == null || v === '') next.delete(k);
      else next.set(k, v);
    });
    setSearchParams(next, { replace: true });
  };

  /** Дуги передач тянет только показатель «Движение» — прочим хватает сводки. */
  const needsFlows = tab.key === 'waste' && !!metric?.flow;
  const [arcs, setArcs] = useState<PmWasteArcs | null>(null);

  useEffect(() => {
    if (!needsFlows) {
      setArcs(null);
      return undefined;
    }
    let cancelled = false;
    getPmWasteArcs(undefined, urlYear, wasteFilter)
      .then(data => {
        if (!cancelled) setArcs(data);
      })
      .catch(() => {
        if (!cancelled) setArcs(null);
      });
    return () => {
      cancelled = true;
    };
  }, [needsFlows, urlYear, wasteFilter]);

  useEffect(() => {
    if (!tab.live) {
      setLoaded({ kind: 'none' });
      setLoading(false);
      setFailed(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);

    const request: Promise<Loaded> =
      tab.key === 'waste'
        ? getPmWasteMap(undefined, urlYear, wasteFilter).then(
            data => ({ kind: 'waste', data } as Loaded),
          )
        : tab.key === 'air'
          ? getPmAirSummary(undefined, urlYear).then(data => ({ kind: 'air', data } as Loaded))
          : getPmEnforcementSummary().then(data => ({ kind: 'fine', data } as Loaded));

    request
      .then(next => {
        if (!cancelled) setLoaded(next);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded({ kind: 'none' });
        setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab.key, tab.live, urlYear, wasteFilter]);

  /**
   * Виды отхода для дерева — своим запросом, а не из сверки: дерево нужно на любом показателе,
   * а сверка грузится секундами, и читать её ради списка кодов значило бы платить этой
   * секундой за каждое открытие вкладки.
   */
  const [wasteCodeOptions, setWasteCodeOptions] = useState<PmWasteCode[]>([]);

  useEffect(() => {
    if (tab.key !== 'waste') {
      setWasteCodeOptions([]);
      return undefined;
    }
    let cancelled = false;
    getPmWasteCodes(undefined, urlYear)
      .then(data => {
        if (!cancelled) setWasteCodeOptions(data);
      })
      .catch(() => {
        if (!cancelled) setWasteCodeOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [tab.key, urlYear]);

  /**
   * Предприятия среза: выбранной области либо крупнейшие по стране. Сервер режет список
   * четырьмя сотнями и ищет сам — тянуть все объекты страны ради двух десятков видимых строк
   * значило бы платить за данные, которых экран не показывает.
   */
  useEffect(() => {
    if (!tab.live) {
      setObjects([]);
      return undefined;
    }
    if (selectedKato && !regionByKato(selectedKato)) {
      setObjects([]);
      return undefined;
    }
    const aspect = tab.key === 'fine' ? 'FINES' : tab.key === 'air' ? 'AIR' : 'WASTE';
    let cancelled = false;
    setSearching(true);
    // Область запрашивается по названию, а не по КАТО: этим полем режут по регионам
    // остальные экраны, и второй ключ той же связи разошёлся бы с ними.
    getPmRegionObjects(
      aspect,
      selectedKato ? oblastNameOf(selectedKato) : undefined,
      urlYear,
      wasteFilter,
      searchQ,
    )
      .then(data => {
        if (!cancelled) setObjects(data);
      })
      .catch(() => {
        if (!cancelled) setObjects([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab.key, tab.live, selectedKato, urlYear, wasteFilter, searchQ]);

  /** Области активной вкладки со всеми её показателями — общий вид для карты и панелей. */
  const { rows, totals } = useMemo<{ rows: PmRegionRow[]; totals: PmTotals }>(() => {
    if (loaded.kind === 'waste') {
      return wasteRows(loaded.data.summary.rows, loaded.data.summary.country);
    }
    if (loaded.kind === 'air') return airRows(loaded.data);
    if (loaded.kind === 'fine') return enforcementRows(loaded.data);
    return { rows: [], totals: { values: {}, offMap: {} } };
  }, [loaded]);

  const rowByKato = useMemo(() => new Map(rows.map(r => [r.kato, r])), [rows]);

  /** Список полный, без обрезки по объёму: топ прятал бы целые ветки классификатора. */
  const wasteOptions = useMemo(
    () => wasteCodeOptions.map(c => ({ code: c.code, name: c.name, tons: c.tons })),
    [wasteCodeOptions],
  );

  /** Периоды вкладки; пусто — период у источника один и выбирать нечего. */
  const years: number[] = useMemo(() => {
    if (loaded.kind === 'waste') return loaded.data.reconciliation.availableYears;
    if (loaded.kind === 'air') return loaded.data.availableYears;
    return [];
  }, [loaded]);

  const selectedYear: number | null = useMemo(() => {
    if (loaded.kind === 'waste') return loaded.data.reconciliation.selectedYear;
    if (loaded.kind === 'air') return loaded.data.selectedYear;
    return null;
  }, [loaded]);

  /**
   * Заливка по выбранному показателю. Области без величины остаются с нулевой долей и без
   * заливки: пропусти их — и «ничего не заявлено» стало бы неотличимо от «данные не приходили».
   */
  const choropleth: Choropleth | null = useMemo(() => {
    if (!metric || metric.flow) return null;
    const built = buildChoropleth(
      rows.map(r => ({ oblastName: r.oblastName, value: r.values[metric.key] ?? 0 })),
      totals.values[metric.key] ?? null,
    );
    REGIONS.forEach(region => {
      if (!built.has(region.kato)) {
        built.set(region.kato, {
          kato: region.kato,
          name: region.name,
          value: 0,
          share: 0,
          step: 0,
        });
      }
    });
    return built;
  }, [rows, totals, metric]);

  const selectedRow = selectedKato ? rowByKato.get(selectedKato) ?? null : null;
  const scopeName = selectedKato
    ? regionByKato(selectedKato)?.name ?? ''
    : (t('pm.country') as string);

  /* ── ИИ-панель ────────────────────────────────────────────────────────── */

  /**
   * Срез, в котором задан вопрос. Без него модель не знает, о каком направлении, показателе
   * и периоде спрашивают, и на «кто больше всех» отвечала бы встречным уточнением вместо
   * ответа. Область уходит в написании справочников: по этому полю бэкенд режет данные по
   * регионам, и короткое имя метки с карты («Карагандинская») не нашло бы там ни строки —
   * ровно поэтому им же запрашиваются предприятия области выше.
   */
  const aiContext: PmChatContext = useMemo(
    () => ({
      tab: tab.key,
      metric: metric?.key ?? null,
      metricLabel: metric ? (t(metric.labelKey) as string) : null,
      year: selectedYear,
      regionKato: selectedKato,
      regionName: selectedKato ? oblastNameOf(selectedKato) : null,
      wasteCodes,
      hazard,
    }),
    [tab.key, metric, selectedYear, selectedKato, wasteCodes, hazard, t],
  );

  /**
   * Правка среза от панели идёт через URL — тем же путём, что клик по фильтру: ссылка после
   * разговора с моделью должна открываться тем же экраном, что видел спрашивавший.
   * Функциональная форма вместо {@code setParam} нарочно: тот пересоздаётся на каждый рендер
   * страницы, и обработчик на нём тянул бы за собой перерисовку всей ленты диалога — а карта
   * рендерится часто.
   */
  const patchParams = useCallback(
    (patch: Record<string, string | undefined>) => {
      setSearchParams(
        prev => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => {
            if (v == null || v === '') next.delete(k);
            else next.set(k, v);
          });
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  /**
   * Область модель называет словом, а срез хранит КАТО. Сопоставляем готовым {@code regionOf}
   * из справочника регионов: он знает написание источников и сам приводит регистр, так что
   * «КАРАГАНДИНСКАЯ ОБЛАСТЬ» и «Карагандинская область» попадают в один код. Своего разбора
   * имени здесь быть не должно — промах привязал бы срез к чужому региону, и карта показала
   * бы область, о которой не спрашивали. Не распознали — молча ничего не меняем.
   */
  const selectRegionByName = useCallback(
    (oblast?: string | null) => {
      const region = regionOf(oblast);
      if (region) patchParams({ region: region.kato });
      return !!region;
    },
    [patchParams],
  );

  /**
   * Что на экране только что переключил ассистент — набором, а не одним значением: за один
   * ответ он меняет и направление, и показатель, и подсветить нужно оба места сразу.
   *
   * <p>Держится состоянием страницы, а не классом на самих контролах: те живут в чужих
   * компонентах, и подсветка «изнутри» потребовала бы протащить через каждый лишний проп
   * ради полутора секунд свечения. Здесь же метка уезжает атрибутом на корень, а правило
   * подсветки лежит в файле ассистента — рядом с тем, из-за чего она вообще случается.
   *
   * <p>Гаснет по таймеру: подсветка отвечает на вопрос «что сейчас изменилось», а не
   * «что менялось за сеанс», и повисев дольше пары секунд начала бы врать.
   */
  const [aiEcho, setAiEcho] = useState<string[]>([]);
  const aiEchoTimer = useRef<number | null>(null);
  const markAiEcho = useCallback((kind: string) => {
    setAiEcho(prev => (prev.includes(kind) ? prev : [...prev, kind]));
    if (aiEchoTimer.current) window.clearTimeout(aiEchoTimer.current);
    aiEchoTimer.current = window.setTimeout(() => setAiEcho([]), 1800);
  }, []);
  useEffect(
    () => () => {
      if (aiEchoTimer.current) window.clearTimeout(aiEchoTimer.current);
    },
    [],
  );

  /**
   * Действия из ответа модели. Каждое проверяется по справочникам экрана: ответ — это текст,
   * и ключ вкладки, показателя или адреса в нём может быть выдуман. Неизвестное игнорируем
   * молча — экран остаётся на том, что показывал, и это честнее пустой заливки по чужому ключу.
   */
  const handleAiAction = useCallback(
    (action: PmChatAction) => {
      // Подсвечивается только то, что действительно применилось: на отвергнутом действии
      // свечение показало бы работу, которой не было.
      switch (action.type) {
        case 'select_region':
          if (selectRegionByName(action.oblast)) markAiEcho('region');
          break;
        case 'clear_region':
          patchParams({ region: undefined });
          markAiEcho('region');
          break;
        case 'set_tab': {
          // Направление меняем так же, как клик по вкладке внизу: сбросом всего среза.
          // Показатели и фильтры у направлений разные, и унести их с собой значило бы
          // открыть соседнюю вкладку с чужим показателем в адресе.
          const next = PM_TABS.find(x => x.key === action.tab);
          if (next) {
            setSearchParams({ tab: next.key }, { replace: true });
            markAiEcho('tab');
          }
          break;
        }
        case 'set_metric':
          // Только показатель текущего направления: чужой ключ дал бы карту без заливки.
          if (action.metric && tab.metrics.some(m => m.key === action.metric)) {
            patchParams({ metric: action.metric });
            markAiEcho('metric');
          }
          break;
        case 'navigate':
          // Только внутрь приложения. Адрес приходит из ответа модели, и увести по нему
          // куда угодно — открытая дверь выдуманной или внешней ссылке.
          if (action.path && action.path.startsWith('/app/')) navigate(action.path);
          break;
        default:
          break;
      }
    },
    [selectRegionByName, patchParams, setSearchParams, tab.metrics, navigate, markAiEcho],
  );

  /**
   * Упоминание в тексте ответа открывается тем же, чем открывалось бы с экрана: область —
   * срезом карты, предприятие — своей карточкой, как строка рейтинга справа. Без БИН
   * открывать нечего: карточка ищется именно по нему.
   */
  const handleAiOpenRef = useCallback(
    (ref: PmChatRef) => {
      if (ref.kind === 'region') {
        selectRegionByName(ref.oblast);
        return;
      }
      if (ref.bin) navigate(`/app/enterprises/${ref.bin}`);
    },
    [selectRegionByName, navigate],
  );

  /* ── левая панель ─────────────────────────────────────────────────────── */

  const hero = useMemo(() => {
    if (!metric) {
      return {
        eyebrow: t(tab.labelKey) as string,
        value: '—',
        caption: t('pm.noModule') as string,
        rows: [] as PmHeroRow[],
      };
    }
    const source = selectedRow ? selectedRow.values : totals.values;
    const value = formatBy(metric.unit, source[metric.key] ?? 0);
    const heroRows: PmHeroRow[] = tab.metrics
      .filter(m => !m.flow && m.key !== metric.key)
      .map(m => ({ label: t(m.labelKey) as string, value: formatBy(m.unit, source[m.key] ?? 0) }));

    const offMap = totals.offMap[metric.key] ?? 0;
    const caption = selectedRow
      ? (t('pm.shareOfCountry', {
          pct: fmtMapShare(
            totals.values[metric.key] ? source[metric.key] / totals.values[metric.key] : 0,
          ),
        }) as string)
      : offMap > 0
        ? (t('pm.offMapValue', { value: formatBy(metric.unit, offMap) }) as string)
        : (t('pm.countryTotal') as string);

    return {
      eyebrow: `${t(metric.labelKey)} · ${scopeName}${selectedYear ? ` · ${selectedYear}` : ''}`,
      value,
      caption,
      rows: heroRows,
    };
  }, [metric, selectedRow, totals, tab, scopeName, selectedYear, t]);

  /* ── правая панель ────────────────────────────────────────────────────── */

  /**
   * Список — предприятия, а не области: разбор по областям уже стоит выше сводкой, и второй
   * тот же порядок под ним отвечал бы на вопрос, на который уже ответили. Здесь смотрят
   * поимённо — кто именно и сколько.
   */
  const rankItems: PmRankItem[] = useMemo(() => {
    if (!metric) return [];
    return objects
      .slice()
      .sort((a, b) => b.value - a.value)
      .map(o => ({
        key: String(o.objectId),
        kato: null,
        bin: o.companyBin,
        name: abbreviateCompanyName(o.companyName) || o.name,
        // Предприятие без своей формы подписано тем, почему оно здесь: иначе строка «0 т»
        // читалась бы как заявленный ноль, хотя заявления не было вовсе.
        sub: o.reportedByOthers
          ? (t('pm.rank.silentSub') as string)
          : (o.companyBin ?? undefined),
        value: o.value,
        label: o.reportedByOthers
          ? (t('pm.rank.noForm') as string)
          : formatBy(metric.unit, o.value),
      }));
  }, [metric, objects, t]);

  const extra = useMemo(() => {
    if (tab.key === 'asm' || tab.key === 'water') {
      return (
        <>
          <h3>{t(tab.key === 'asm' ? 'pm.extra.asmTitle' : 'pm.extra.waterTitle')}</h3>
          <p className="pm-hint">{t(tab.key === 'asm' ? 'pm.extra.asmHint' : 'pm.extra.waterHint')}</p>
          <p className="pm-note">
            {t(tab.key === 'asm' ? 'pm.extra.asmNote' : 'pm.extra.waterNote')}
          </p>
        </>
      );
    }
    if (tab.key === 'fine') {
      return (
        <>
          <h3>{t('pm.extra.inspectionsTitle')}</h3>
          <p className="pm-hint">{t('pm.extra.inspectionsHint')}</p>
          <div className="pm-kv">
            <span>{t('pm.metric.inspections')}</span>
            <b>{fmtCount(totals.values.inspections ?? 0)}</b>
            <span>{t('pm.extra.prescriptions')}</span>
            <b>{fmtCount(totals.values.prescriptions ?? 0)}</b>
            <span>{t('pm.extra.unpaid')}</span>
            <b>{fmtCount(totals.values.unpaid ?? 0)}</b>
          </div>
        </>
      );
    }
    if (tab.key === 'air') {
      const gross = totals.values.gross ?? 0;
      const captured = totals.values.captured ?? 0;
      return (
        <>
          <h3>{t('pm.extra.airTitle')}</h3>
          <p className="pm-hint">{t('pm.extra.airHint')}</p>
          <div className="pm-kv">
            <span>{t('pm.extra.capturedShare')}</span>
            <b>{gross > 0 ? `${((captured / (gross + captured)) * 100).toFixed(1)} %` : '—'}</b>
            <span>{t('pm.metric.objects')}</span>
            <b>{fmtCount(totals.values.objects ?? 0)}</b>
          </div>
        </>
      );
    }
    if (loaded.kind === 'waste') {
      const counts = { MATCH: 0, MISMATCH: 0, SENDER_ONLY: 0, RECEIVER_ONLY: 0 };
      loaded.data.reconciliation.flows.forEach(f => {
        counts[f.status] += 1;
      });
      return (
        <>
          <h3>{t('pm.extra.reconTitle')}</h3>
          <p className="pm-hint">{t('pm.extra.reconHint')}</p>
          <div className="pm-kv">
            {(Object.keys(counts) as (keyof typeof counts)[]).map(s => (
              <React.Fragment key={s}>
                <span>
                  <i className={`pm-dot pm-dot--${s.toLowerCase().replace(/_/g, '-')}`} />
                  {t(`wasteFlow.status.${s}`)}
                </span>
                <b>{fmtCount(counts[s])}</b>
              </React.Fragment>
            ))}
          </div>
        </>
      );
    }
    return null;
  }, [tab.key, totals, loaded, t]);

  /* ── карта ────────────────────────────────────────────────────────────── */

  /**
   * Точки на карте — под выбранную область либо под поиск. На карте страны без запроса их не
   * рисуем: четыре сотни меток поверх заливки закрывают собой сам показатель, ради которого
   * области и закрашены. Найденное же показать надо — иначе поиск отвечает списком, а карта
   * рядом молчит.
   */
  const mapObjects = selectedKato || searchQ ? objects : [];

  const renderRegionTip = (kato: string) => {
    const row = rowByKato.get(kato);
    const entry = choropleth?.get(kato);
    if (!entry) return null;
    return (
      <>
        <div className="map-tip__title">{entry.name}</div>
        {metric && (
          <div className="map-tip__row">
            <span>{t(metric.labelKey)}</span>
            <b>
              {formatBy(metric.unit, row?.values[metric.key] ?? 0)} · {fmtMapShare(entry.share)}
            </b>
          </div>
        )}
      </>
    );
  };

  const stage = () => {
    if (!tab.live) return <div className="pm-stage__empty">{t('pm.noModuleStage')}</div>;
    // Заглушка — только пока показывать нечего. При смене фильтра карта остаётся на месте
    // и лишь притухает: подмени её скелетоном, и каждый щелчок фильтра гасил бы экран
    // на секунды, а потом рисовал заново — от этого рябит в глазах.
    if (loading && loaded.kind === 'none') return <SkeletonMap />;
    if (failed) return <EmptyState title={t('pm.loadFailed')} />;
    if (loaded.kind === 'waste') {
      return (
        <PmWasteMapLayer
          arcs={arcs}
          choropleth={choropleth}
          choroplethLabel={metric ? (t(metric.labelKey) as string) : ''}
          showArcs={!!metric?.flow}
          selectedKato={selectedKato}
          onSelectRegion={kato => setParam({ region: kato ?? undefined })}
          objects={mapObjects}
          objectUnit={metric?.unit ?? 'tons'}
          objectLabel={metric ? (t(metric.labelKey) as string) : ''}
        />
      );
    }
    return (
      <RegionMap
        choropleth={choropleth}
        selectedRegionKato={selectedKato}
        onRegionClick={kato => setParam({ region: kato })}
        renderRegionTip={renderRegionTip}
        // Точки предприятий появляются только под выбранной областью — их слой и есть
        // содержимое приближения.
        renderOverlay={(project, _size, setTip) =>
          mapObjects.length > 0 ? (
            <PmObjectLayer
              objects={mapObjects}
              project={project}
              unit={metric?.unit ?? 'tons'}
              metricLabel={metric ? (t(metric.labelKey) as string) : ''}
              setTip={setTip}
            />
          ) : null
        }
        overlayKey={`${tab.key}-${metric?.key ?? ''}-${selectedKato ?? ''}-${mapObjects.length}`}
        fixed
        focusKato={selectedKato}
      />
    );
  };

  return (
    // Метка последнего переключения ассистентом уходит на корень: подсветить нужно контролы
    // в разных углах экрана, и общий предок — единственное место, откуда достаётся каждый.
    <div className="pm-dash" data-ai-echo={aiEcho.length ? aiEcho.join(' ') : undefined}>
      <aside className="pm-side">
        {/* Срез — первым: он говорит, о чём числа под ним, и менять его нужно раньше, чем
            читать результат. В полосе над картой фильтры теснили показатели и ломали её
            переносом, а колонка держит их друг под другом во всю ширину. */}
        <section className="pm-panel pm-filters">
          {years.length > 0 && (
            <label className="pm-filters__row">
              <span className="pm-eyebrow">{t('pm.filter.year')}</span>
              <AppSelect
                options={years.map(y => ({ value: String(y), label: String(y) }))}
                value={selectedYear != null ? String(selectedYear) : null}
                onChange={v => setParam({ year: v ?? undefined })}
                placeholder={t('pm.filter.year') as string}
                // Период всегда какой-то есть — пустого значения у него не бывает.
                allowEmpty={false}
                className="pm-select"
              />
            </label>
          )}

          <label className="pm-filters__row">
            <span className="pm-eyebrow">{t('pm.filter.region')}</span>
            <AppSelect
              options={REGIONS.slice()
                .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
                .map(r => ({ value: r.kato, label: r.name }))}
              value={selectedKato}
              onChange={v => setParam({ region: v ?? undefined })}
              placeholder={t('pm.country') as string}
              searchable
              className="pm-select"
            />
          </label>

          {/* Виды отхода и опасность — только у отходов: у прочих сред такого разреза нет,
              и пустое дерево рядом с ними обещало бы фильтр, которому не по чему работать. */}
          {tab.key === 'waste' && (
            <>
              <label className="pm-filters__row">
                <span className="pm-eyebrow">{t('pm.filter.wasteType')}</span>
                <WasteCodeTreeSelect
                  options={wasteOptions}
                  value={wasteCodes}
                  onChange={codes =>
                    setParam({ codes: codes.length ? codes.join(',') : undefined })
                  }
                  placeholder={t('pm.filter.allWaste') as string}
                  formatTons={fmtTons}
                  className="pm-tree"
                />
              </label>

              <div className="pm-filters__row">
                <span className="pm-eyebrow">{t('pm.filter.hazardTitle')}</span>
                <div className="pm-seg">
                  {HAZARD_CHOICES.map(h => (
                    <button
                      key={h ?? 'ALL'}
                      type="button"
                      className={`pm-seg__btn${(hazard ?? null) === h ? ' pm-seg__btn--on' : ''}`}
                      onClick={() => setParam({ hazard: h ?? undefined })}
                    >
                      {t(`pm.filter.hazard.${h ?? 'ALL'}`)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>

        <PmHeroPanel
          eyebrow={hero.eyebrow}
          value={hero.value}
          caption={hero.caption}
          rows={hero.rows}
        />

        {/* Разбор среза — сразу под крупным числом: он объясняет, из чего это число сложилось,
            и читают его прежде, чем идти по именам в списке ниже. */}
        {tab.live && (
          <PmInsightPanel
            tab={tab}
            metric={metric}
            rows={rows}
            totals={totals}
            objects={objects}
            selectedKato={selectedKato}
            regionName={scopeName}
            onSelectRegion={kato => setParam({ region: kato })}
          />
        )}

        <PmRankPanel
          title={
            metric
              ? `${t(metric.labelKey)} ${t('pm.rank.byEnterprise')}`
              : (t(tab.labelKey) as string)
          }
          hint={
            tab.live
              ? `${scopeName}${selectedYear ? ` · ${selectedYear}` : ''}`
              : (t('pm.noModule') as string)
          }
          items={rankItems}
          selectedKey={null}
          // Строка предприятия открывает его паспорт: список поимённый, и следующий шаг от
          // имени — карточка этого предприятия.
          onSelect={item => {
            if (item.bin) navigate(`/app/enterprises/${item.bin}`);
          }}
          searchPlaceholder={t('pm.rank.searchEnterprise') as string}
          query={search}
          onQueryChange={setSearch}
          searching={searching}
          emptyText={
            searchQ ? (t('pm.rank.notFound', { query: searchQ }) as string) : undefined
          }
          extra={extra}
        />
      </aside>

      {/* Над картой остались только показатели: они говорят, что на ней нарисовано, и место
          им рядом с картой. Срез уехал в колонку — там он не теснит их и не ломает полосу. */}
      {tab.metrics.length > 0 && (
        <div className="pm-metrics">
          {tab.metrics.map(m => (
            <button
              key={m.key}
              type="button"
              className={`pm-chip${m.key === metric?.key ? ' pm-chip--on' : ''}`}
              onClick={() => setParam({ metric: m.key })}
            >
              {t(m.labelKey)}
            </button>
          ))}
        </div>
      )}

      <main
        className={`pm-stage${loading && loaded.kind !== 'none' ? ' pm-stage--updating' : ''}`}
      >
        {stage()}
      </main>

      {metric && !metric.flow && (
        <div className="pm-legend">
          <span className="pm-legend__title">{t(metric.labelKey)}</span>
          <span className="pm-legend__ramp">
            {[1, 2, 3, 4, 5].map(step => (
              <i key={step} className={`pm-legend__step pm-legend__step--${step}`} />
            ))}
          </span>
          <span className="pm-legend__edge">{t('pm.legend.less')}</span>
          <span className="pm-legend__edge">{t('pm.legend.more')}</span>
        </div>
      )}

      <nav className="pm-tabs" role="tablist">
        <div className="pm-tabs__in">
        {PM_TABS.map(x => (
          <button
            key={x.key}
            type="button"
            role="tab"
            aria-selected={x.key === tab.key}
            className={`pm-tab pm-tab--${x.key}${x.key === tab.key ? ' pm-tab--on' : ''}`}
            onClick={() =>
              setSearchParams({ tab: x.key }, { replace: true })
            }
          >
            {/* Только название: есть ли за вкладкой данные, видно по самой вкладке —
                открытая пустая говорит это прямее подписи под каждой из пяти. */}
            <span className="pm-tab__nm">{t(x.labelKey)}</span>
          </button>
        ))}
        </div>
      </nav>

      {/* Панель — прямым потомком .pm-dash: внутри него она и позиционируется абсолютом.
          Вложи её в колонку или в карту — всплыла бы поверх навбара, а собеседник поверх
          навигации закрывает выход с экрана. Последней в разметке: лежит над картой без
          спора за z-index с её слоями. */}
      <PmAiPanel context={aiContext} onAction={handleAiAction} onOpenRef={handleAiOpenRef} />
    </div>
  );
};

export default PmOverviewPage;

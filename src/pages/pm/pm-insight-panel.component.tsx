import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PmRegionObject } from 'requests/pm-overview.request';
import { abbreviateCompanyName } from 'utils/shared.utils';
import {
  PmMetricDef,
  PmRegionRow,
  PmTabDef,
  PmTotals,
  fmtCount,
  fmtPercent,
  formatBy,
} from './pm-dashboard.model';

/**
 * Сводка по тому, что сейчас на экране, в два уровня.
 *
 * <p>Выбрана страна — разбор по областям: кто лидирует, какую долю занимает, сколько областей
 * набирают половину. Выбрана область — разбор по её предприятиям, и от лидера можно перейти
 * в паспорт объекта: имя предприятия без перехода оставляет вопрос «и что дальше» открытым.
 *
 * <p>Считается прямо из показанных строк, а не запрашивается у модели: порядок и доли уже
 * загруженных чисел известны точно, и спрашивать их у модели значило бы менять точный ответ
 * на правдоподобный.
 */

interface Props {
  tab: PmTabDef;
  metric: PmMetricDef | null;
  rows: PmRegionRow[];
  totals: PmTotals;
  /** Предприятия выбранной области — второй уровень разбора. */
  objects: PmRegionObject[];
  selectedKato: string | null;
  regionName: string;
  onSelectRegion: (kato: string) => void;
}

interface Fact {
  label: string;
  value: string;
}

/** Строка столбчатой диаграммы: доля от лидера задаёт длину полосы. */
interface BarItem {
  key: string;
  name: string;
  value: number;
  label: string;
  onOpen?: () => void;
}

const Bars: React.FC<{ items: BarItem[] }> = ({ items }) => {
  const max = Math.max(...items.map(i => i.value), 1);
  return (
    <div className="pm-insight__bars">
      {items.map(item => (
        <button
          key={item.key}
          type="button"
          className="pm-insight__bar"
          disabled={!item.onOpen}
          onClick={item.onOpen}
        >
          <span className="pm-insight__bar-head">
            <span className="pm-insight__bar-name">{item.name}</span>
            <span className="pm-insight__bar-value">{item.label}</span>
          </span>
          <span className="pm-insight__bar-track">
            {/* Длина полосы — единственное, что нельзя задать классом: она своя у каждой
                строки и меняется вместе с показателем. */}
            <span
              className="pm-insight__bar-fill"
              style={{ width: `${Math.max(2, (item.value / max) * 100).toFixed(1)}%` }}
            />
          </span>
        </button>
      ))}
    </div>
  );
};

/**
 * Паспорт открывается по БИН предприятия, а не по объекту: в сводке речь о предприятии
 * целиком, и его паспорт сводит все площадки, отчёты и взыскания разом.
 */
const passportPath = (bin: string): string => `/app/enterprises/${bin}`;

/** Переход отдельным компонентом: с ним БИН в обработчике заведомо есть. */
const PassportAction: React.FC<{ bin: string }> = ({ bin }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="pm-btn pm-insight__action"
      onClick={() => navigate(passportPath(bin))}
    >
      {t('pm.insight.openPassport')}
    </button>
  );
};

const PmInsightPanel: React.FC<Props> = ({
  tab,
  metric,
  rows,
  totals,
  objects,
  selectedKato,
  regionName,
  onSelectRegion,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const ranked = useMemo(
    () =>
      metric
        ? rows.slice().sort((a, b) => (b.values[metric.key] ?? 0) - (a.values[metric.key] ?? 0))
        : [],
    [rows, metric],
  );

  /**
   * Разбор ведётся по тем, чья форма есть: у предприятия, известного только по чужим формам,
   * величины нет, и в рейтинге долей оно стояло бы нулём — то есть выглядело бы как заявивший
   * ноль. Такие считаются отдельной строкой ниже.
   */
  const reported = useMemo(() => objects.filter(o => !o.reportedByOthers), [objects]);
  const silentCount = objects.length - reported.length;

  /** Предприятия области по убыванию величины — второй уровень разбора. */
  const topObjects = useMemo(
    () => reported.slice().sort((a, b) => b.value - a.value).slice(0, 5),
    [reported],
  );

  const facts = useMemo<Fact[]>(() => {
    if (tab.key === 'waste') {
      const gen = totals.values.gen ?? 0;
      return [
        { label: t('pm.metric.gen') as string, value: formatBy('tons', gen) },
        {
          label: t('pm.metric.bury') as string,
          value: `${formatBy('tons', totals.values.bury ?? 0)} · ${
            gen > 0 ? fmtPercent(((totals.values.bury ?? 0) / gen) * 100) : '—'
          }`,
        },
        {
          label: t('pm.insight.recovered') as string,
          value: formatBy(
            'tons',
            (totals.values.reuse ?? 0) + (totals.values.rev ?? 0) + (totals.values.util ?? 0),
          ),
        },
      ];
    }
    if (tab.key === 'air') {
      const gross = totals.values.gross ?? 0;
      const captured = totals.values.captured ?? 0;
      return [
        { label: t('pm.metric.gross') as string, value: formatBy('tons', gross) },
        { label: t('pm.metric.excess') as string, value: formatBy('tons', totals.values.excess ?? 0) },
        {
          label: t('pm.extra.capturedShare') as string,
          value: gross + captured > 0 ? fmtPercent((captured / (gross + captured)) * 100) : '—',
        },
      ];
    }
    return [
      { label: t('pm.metric.imposed') as string, value: formatBy('tenge', totals.values.imposed ?? 0) },
      {
        label: t('pm.metric.collected') as string,
        value: `${formatBy('tenge', totals.values.collected ?? 0)} · ${fmtPercent(
          totals.values.rate ?? 0,
        )}`,
      },
      { label: t('pm.metric.inspections') as string, value: fmtCount(totals.values.inspections ?? 0) },
    ];
  }, [tab.key, totals, t]);

  /* ── страна: разбор по областям ───────────────────────────────────────── */

  const country = useMemo(() => {
    if (!metric || ranked.length === 0) return null;
    const total = totals.values[metric.key] ?? 0;
    const share = (v: number) => (total > 0 ? fmtPercent((v / total) * 100) : '—');
    const valueOf = (r: PmRegionRow) => r.values[metric.key] ?? 0;

    /** Сколько областей набирают половину страны — мера того, насколько всё стянуто к лидерам. */
    let half = 0;
    let acc = 0;
    for (const r of ranked) {
      acc += valueOf(r);
      half += 1;
      if (total > 0 && acc >= total / 2) break;
    }

    const [first, second, third] = ranked;
    return {
      text: t('pm.insight.country', {
        metric: t(metric.labelKey),
        leader: first.name,
        value: formatBy(metric.unit, valueOf(first)),
        share: share(valueOf(first)),
        second: second ? second.name : '—',
        secondShare: second ? share(valueOf(second)) : '—',
        third: third ? third.name : '—',
        thirdShare: third ? share(valueOf(third)) : '—',
        half,
      }) as string,
      bars: ranked.slice(0, 5).map<BarItem>(r => ({
        key: r.kato,
        name: r.name,
        value: valueOf(r),
        label: formatBy(metric.unit, valueOf(r)),
        onOpen: () => onSelectRegion(r.kato),
      })),
      leader: first,
    };
  }, [metric, ranked, totals, t, onSelectRegion]);

  /* ── область: разбор по предприятиям ──────────────────────────────────── */

  const region = useMemo(() => {
    if (!metric || !selectedKato) return null;
    const row = ranked.find(r => r.kato === selectedKato);
    const total = totals.values[metric.key] ?? 0;
    const value = row ? row.values[metric.key] ?? 0 : 0;
    const place = row ? ranked.indexOf(row) + 1 : 0;

    const objTotal = topObjects.reduce((s, o) => s + o.value, 0);
    const leader = topObjects[0] ?? null;

    return {
      text: t('pm.insight.region', {
        region: regionName,
        metric: t(metric.labelKey),
        value: formatBy(metric.unit, value),
        share: total > 0 ? fmtPercent((value / total) * 100) : '—',
        place,
        count: ranked.length,
      }) as string,
      objectsText: leader
        ? (t('pm.insight.regionLeader', {
            company: abbreviateCompanyName(leader.companyName) || leader.name,
            value: formatBy(metric.unit, leader.value),
            share: objTotal > 0 ? fmtPercent((leader.value / objTotal) * 100) : '—',
            count: reported.length,
          }) as string)
        : (t('pm.insight.noObjects') as string),
      // Названы отдельной строкой: в долях их нет, но именно они объясняют односторонние
      // передачи на карте — линия есть, а формы этой стороны в системе нет.
      silentText:
        silentCount > 0 ? (t('pm.insight.silent', { count: silentCount }) as string) : null,
      bars: topObjects.map<BarItem>(o => ({
        key: String(o.objectId),
        name: abbreviateCompanyName(o.companyName) || o.name,
        value: o.value,
        label: formatBy(metric.unit, o.value),
        // Без БИН паспорт не открыть — строка остаётся, но переходом не притворяется.
        onOpen: o.companyBin ? () => navigate(passportPath(o.companyBin as string)) : undefined,
      })),
      leader,
    };
  }, [
    metric,
    selectedKato,
    ranked,
    totals,
    topObjects,
    reported.length,
    silentCount,
    regionName,
    navigate,
    t,
  ]);

  const body = selectedKato ? region : country;

  return (
    <section className="pm-panel pm-insight">
      <header className="pm-insight__head">
        <div className="pm-eyebrow">
          {t(selectedKato ? 'pm.insight.titleRegion' : 'pm.insight.title')}
        </div>
      </header>

      {body ? (
        <>
          <p className="pm-insight__text">{body.text}</p>

          {selectedKato && region && (
            <p className="pm-insight__text pm-insight__text--sub">{region.objectsText}</p>
          )}

          {selectedKato && region?.silentText && (
            <p className="pm-insight__text pm-insight__text--warn">{region.silentText}</p>
          )}

          {body.bars.length > 0 && (
            <>
              <div className="pm-eyebrow pm-insight__bars-title">
                {t(selectedKato ? 'pm.insight.topObjects' : 'pm.insight.topRegions')}
              </div>
              <Bars items={body.bars} />
            </>
          )}

          {!selectedKato && country?.leader && (
            <button
              type="button"
              className="pm-btn pm-insight__action"
              onClick={() => onSelectRegion(country.leader.kato)}
            >
              {t('pm.insight.openLeader', { region: country.leader.name })}
            </button>
          )}

          {selectedKato && region?.leader?.companyBin && (
            <PassportAction bin={region.leader.companyBin} />
          )}

          {facts.length > 0 && (
            <div className="pm-kv">
              {facts.map(f => (
                <React.Fragment key={f.label}>
                  <span>{f.label}</span>
                  <b>{f.value}</b>
                </React.Fragment>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="pm-insight__text">{t('pm.insight.noData')}</p>
      )}
    </section>
  );
};

export default PmInsightPanel;

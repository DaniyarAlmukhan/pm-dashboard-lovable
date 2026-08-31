import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import RegionMap from 'components/region-map/region-map.component';
import { Choropleth, fmtMapShare } from 'utils/choropleth.utils';
import { regionOf } from 'utils/kz-regions.utils';
import { PmArc, PmRegionObject, PmWasteArcs } from 'requests/pm-overview.request';
import { PmUnit, fmtCount, formatBy } from './pm-dashboard.model';
import PmArcLayer from './pm-arc-layer.component';
import PmObjectLayer from './pm-object-layer.component';

/**
 * Карта вкладки «Отходы»: заливка по показателю формы либо дуги передач.
 *
 * <p>Дуги приходят с сервера уже свёрнутыми — по паре областей и статусу сверки. Разворачивать
 * их из семнадцати тысяч передач на клиенте значило бы держать в памяти и разбирать почти
 * шесть мегабайт ради тысячи линий.
 */

const ALL_STATUSES: PmArc['status'][] = ['MATCH', 'MISMATCH', 'SENDER_ONLY', 'RECEIVER_ONLY'];

const statusModifier = (status: string): string => status.toLowerCase().replace(/_/g, '-');

interface Props {
  /** Дуги передач; null — показатель не движение, карта закрашена. */
  arcs: PmWasteArcs | null;
  choropleth: Choropleth | null;
  choroplethLabel: string;
  showArcs: boolean;
  selectedKato: string | null;
  onSelectRegion: (kato: string | null) => void;
  /** Предприятия выбранной области — точки на приближённой карте. */
  objects: PmRegionObject[];
  objectUnit: PmUnit;
  objectLabel: string;
}

const PmWasteMapLayer: React.FC<Props> = ({
  arcs,
  choropleth,
  choroplethLabel,
  showArcs,
  selectedKato,
  onSelectRegion,
  objects,
  objectUnit,
  objectLabel,
}) => {
  const { t } = useTranslation();
  const [statuses, setStatuses] = useState<Record<string, boolean>>({
    MATCH: true,
    MISMATCH: true,
    SENDER_ONLY: true,
    RECEIVER_ONLY: true,
  });

  /** Выбрана область — на карте остаются только её передачи, входящие и исходящие. */
  const scopedArcs = useMemo(() => {
    const all = arcs?.arcs ?? [];
    if (!selectedKato) return all;
    return all.filter(
      a =>
        regionOf(a.fromOblast)?.kato === selectedKato ||
        regionOf(a.toOblast)?.kato === selectedKato,
    );
  }, [arcs, selectedKato]);

  /** Передачи, которых на карте нет: у стороны не распознана область. */
  const offMapTotal = useMemo(
    () =>
      Object.entries(arcs?.offMapCounts ?? {})
        .filter(([status]) => statuses[status] !== false)
        .reduce((sum, [, count]) => sum + count, 0),
    [arcs, statuses],
  );

  const renderRegionTip = (kato: string) => {
    const entry = choropleth?.get(kato);
    if (!entry) return null;
    return (
      <>
        <div className="map-tip__title">{entry.name}</div>
        <div className="map-tip__row">
          <span>{choroplethLabel}</span>
          <b>
            {formatBy('tons', entry.value)} · {fmtMapShare(entry.share)}
          </b>
        </div>
      </>
    );
  };

  return (
    <>
      <RegionMap
        choropleth={choropleth}
        selectedRegionKato={selectedKato}
        onRegionClick={onSelectRegion}
        renderRegionTip={showArcs ? undefined : renderRegionTip}
        renderOverlay={(project, _size, setTip) => (
          <>
            {showArcs && scopedArcs.length > 0 && (
              <PmArcLayer
                arcs={scopedArcs}
                project={project}
                statuses={statuses}
                setTip={setTip}
                // Клик по дуге оставляет её статус и уводит в область отправителя — так же,
                // как на «Движении отходов».
                onArcClick={arc => {
                  setStatuses({
                    MATCH: arc.status === 'MATCH',
                    MISMATCH: arc.status === 'MISMATCH',
                    SENDER_ONLY: arc.status === 'SENDER_ONLY',
                    RECEIVER_ONLY: arc.status === 'RECEIVER_ONLY',
                  });
                  const kato = regionOf(arc.fromOblast)?.kato;
                  if (kato) onSelectRegion(kato);
                }}
              />
            )}
            {objects.length > 0 && (
              <PmObjectLayer
                objects={objects}
                project={project}
                unit={objectUnit}
                metricLabel={objectLabel}
                setTip={setTip}
              />
            )}
          </>
        )}
        overlayKey={`${showArcs ? 'arcs' : 'plain'}-${selectedKato ?? ''}-${scopedArcs.length}`}
        fixed
        focusKato={selectedKato}
      />

      {showArcs && arcs && (
        <div className="pm-status-legend">
          {ALL_STATUSES.map(s => (
            <label className="pm-status-legend__row" key={s}>
                <input
                  type="checkbox"
                  checked={statuses[s] !== false}
                  onChange={e => setStatuses(prev => ({ ...prev, [s]: e.target.checked }))}
                />
                <i className={`pm-dot pm-dot--${statusModifier(s)}`} />
                <span className="pm-status-legend__label">{t(`wasteFlow.status.${s}`)}</span>
              <span className="pm-status-legend__count">
                {fmtCount(arcs.statusCounts[s] ?? 0)}
              </span>
            </label>
          ))}

          {/* Разница между счётчиком и числом линий объясняется прямо здесь: у части передач
              область стороны не распознана, и нарисовать их нечем. Без этой строки счёт
              выглядел бы ошибкой карты. */}
          {offMapTotal > 0 && (
            <div className="pm-status-legend__note" title={t('pm.arc.offMapHint') as string}>
              {t('pm.arc.offMap', { count: offMapTotal })}
            </div>
          )}
        </div>
      )}
    </>
  );
};

export default PmWasteMapLayer;

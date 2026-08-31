import React from 'react';
import { useTranslation } from 'react-i18next';
import { Project } from 'components/region-map/region-map.component';
import { PmRegionObject } from 'requests/pm-overview.request';
import { abbreviateCompanyName } from 'utils/shared.utils';
import { PmUnit, formatBy } from './pm-dashboard.model';

/**
 * Точки предприятий приближённой области.
 *
 * <p>Радиус — по величине показателя, корнем: площадь круга тогда пропорциональна величине,
 * и десять малых площадок не выглядят одной крупной. Совсем нулевые точки всё равно видны
 * маленькой меткой — «отчитался и ничего не заявил» это тоже факт, а не отсутствие объекта.
 */

interface Props {
  objects: PmRegionObject[];
  project: Project;
  unit: PmUnit;
  metricLabel: string;
  setTip: (node: React.ReactNode | null) => void;
}

/**
 * Сколько точек подписывается. Предприятий в области бывают сотни: подпиши все — карта
 * зарастёт текстом, и не прочитается ни одна. Названия получают самые заметные, остальные
 * называет подсказка при наведении.
 */
const MAX_LABELS = 12;

/**
 * Сколько подписей отдаётся предприятиям, известным только по чужим формам. Без фильтра по
 * виду отхода их в области бывают десятки: подпиши все — они заслонят собой тех, у кого
 * показатель есть, хотя вопрос экрана по-прежнему про объёмы.
 */
const MAX_SILENT_LABELS = 8;

/** Длинные названия режутся: подпись у точки — метка, а не строка реестра. */
const shortLabel = (name: string): string =>
  name.length > 26 ? `${name.slice(0, 25)}…` : name;

const PmObjectLayer: React.FC<Props> = ({ objects, project, unit, metricLabel, setTip }) => {
  const { t } = useTranslation();
  const max = Math.max(...objects.map(o => o.value), 1);
  // У известных только по чужим формам величины нет — им фиксированный размер, а не нулевая
  // точка: на карте они важны не объёмом, а самим фактом присутствия.
  const radius = (o: PmRegionObject) =>
    o.reportedByOthers ? 5 : 3.5 + 11 * Math.sqrt(Math.max(o.value, 0) / max);

  // Подписываются крупнейшие из тех, чья форма есть, и часть остальных: у последних величины
  // нет, по ней их не отобрать, а без имени пунктирная точка не отвечает на вопрос «кто это».
  const labelled = new Set(
    objects
      .filter(o => !o.reportedByOthers)
      .sort((a, b) => b.value - a.value)
      .slice(0, MAX_LABELS)
      .map(o => o.objectId),
  );
  objects
    .filter(o => o.reportedByOthers)
    .slice(0, MAX_SILENT_LABELS)
    .forEach(o => labelled.add(o.objectId));

  const tipOf = (o: PmRegionObject) => (
    <>
      <div className="map-tip__title">{o.companyName || o.companyBin || o.name}</div>
      {o.reportedByOthers ? (
        // Величины у такого предприятия нет по существу: его называют в чужих формах, своей
        // в системе нет. Ноль здесь читался бы как заявленный ноль, которого никто не заявлял.
        <div className="map-tip__warn">{t('pm.objects.silent')}</div>
      ) : (
        <div className="map-tip__row">
          <span>{metricLabel}</span>
          <b>{formatBy(unit, o.value)}</b>
        </div>
      )}
      <div className="map-tip__row">
        <span>{o.name}</span>
        <b>{o.companyBin}</b>
      </div>
    </>
  );

  return (
    <g className="pm-objects">
      {objects.map(o => {
        const [x, y] = project(o.latitude, o.longitude);
        const r = radius(o);
        return (
          <g
            key={o.objectId}
            onMouseMove={() => setTip(tipOf(o))}
            onMouseLeave={() => setTip(null)}
          >
            <circle
              className={`pm-objects__dot${
                o.reportedByOthers ? ' pm-objects__dot--silent' : ''
              }`}
              cx={x}
              cy={y}
              r={r}
            />
            {labelled.has(o.objectId) && (
              <text className="pm-objects__label" x={x} y={y - r - 5}>
                {shortLabel(abbreviateCompanyName(o.companyName) || o.name)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
};

export default PmObjectLayer;

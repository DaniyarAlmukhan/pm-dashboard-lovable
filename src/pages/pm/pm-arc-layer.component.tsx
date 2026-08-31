import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Project } from 'components/region-map/region-map.component';
import { PmArc } from 'requests/pm-overview.request';
import { REGIONS, RegionPoint, regionOf } from 'utils/kz-regions.utils';
import { abbreviateCompanyName } from 'utils/shared.utils';
import { fmtTons } from './pm-dashboard.model';

/**
 * Дуги передач отходов между областями.
 *
 * <p>Рисует готовые агрегаты сервера, а не сворачивает передачи на месте: свёрнутых дуг около
 * тысячи против семнадцати тысяч передач, и вся тяжесть — сеть, разбор JSON, группировка —
 * с экрана уходит.
 *
 * <p>Дуги прочерчиваются при появлении — от отправителя к получателю, очередями по области.
 * Анимация одноразовая: отыграв, она заканчивается и кадров больше не ест. Бесконечного
 * бегущего штриха здесь нет — {@code stroke-dashoffset} не композитное свойство, каждый кадр
 * перерисовывает путь, и на сотнях линий постоянное движение съедало бы кадры как раз тогда,
 * когда карту разглядывают.
 */

interface Props {
  arcs: PmArc[];
  project: Project;
  /** Статусы, оставленные фильтром легенды. */
  statuses: Record<string, boolean>;
  setTip: (node: React.ReactNode | null) => void;
  onArcClick: (arc: PmArc) => void;
}

/**
 * Сколько дуг рисуется. Дальше идут передачи в единицы тонн: на карте они неразличимы,
 * а кадры отнимают наравне с крупными. Дуги приходят по возрастанию объёма, поэтому берётся
 * хвост списка.
 */
const MAX_ARCS = 450;

const statusModifier = (status: string): string => status.toLowerCase().replace(/_/g, '-');

/**
 * Ступени длины для прочерчивания: штрих задаётся в пикселях, а длину конкретной дуги в CSS
 * не передать — она своя у каждой и меняется от области просмотра. Поэтому длина округляется
 * вверх до ступени, а ступень — класс с готовым штрихом. Верхняя заведомо длиннее любой дуги.
 */
const DRAW_STEPS = [160, 320, 520, 800, 1200, 2000];

/** Волн старта: дуги трогаются очередями по области-отправителю, а не все разом. */
const DRAW_WAVES = 6;

const drawStepOf = (length: number): number => {
  const step = DRAW_STEPS.findIndex(limit => length <= limit);
  return step === -1 ? DRAW_STEPS.length - 1 : step;
};

const regionIndex = new Map(REGIONS.map((r, i) => [r.kato, i]));

interface ArcGeometry {
  key: string;
  arc: PmArc;
  from: RegionPoint;
  to: RegionPoint;
  path: string;
  width: number;
  arrow: { d: string; transform: string } | null;
  /** Классы прочерчивания: ступень длины и очередь старта. */
  drawClass: string;
}

const PmArcLayer: React.FC<Props> = ({ arcs, project, statuses, setTip, onArcClick }) => {
  const { t } = useTranslation();

  const visible = useMemo(
    () => arcs.filter(a => statuses[a.status] !== false).slice(-MAX_ARCS),
    [arcs, statuses],
  );

  const maxTons = useMemo(() => Math.max(1, ...visible.map(a => a.tons)), [visible]);

  const geometry = useMemo<ArcGeometry[]>(() => {
    const width = (tons: number) => 1 + 5.2 * Math.pow(tons / maxTons, 0.42);
    return visible
      .map((arc, i) => {
        const from = regionOf(arc.fromOblast);
        const to = regionOf(arc.toOblast);
        if (!from || !to) return null;

        const [x1, y1] = project(from.lat, from.lng);
        const [x2, y2] = project(to.lat, to.lng);
        const w = width(arc.tons);
        const key = `${arc.fromOblast}-${arc.toOblast}-${arc.status}-${i}`;
        // Очередь по отправителю: все передачи одной области трогаются вместе, и на карте
        // читается «из этой области поехало туда-то».
        const wave = (regionIndex.get(from.kato) ?? 0) % DRAW_WAVES;

        if (from.kato === to.kato) {
          const r = 13 + w * 2.2;
          const loopLength = 2 * Math.PI * r;
          return {
            key,
            arc,
            from,
            to,
            path: `M${x1.toFixed(1)},${y1.toFixed(1)} a${r.toFixed(1)},${r.toFixed(1)} 0 1,1 .1,0`,
            width: w,
            arrow: null,
            drawClass: `pm-arc--draw${drawStepOf(loopLength)} pm-arc--wave${wave}`,
          };
        }

        // Изгиб фиксированной доли от длины разводит встречные дуги в разные стороны от
        // прямой — иначе А→Б и Б→А легли бы одна на другую и читались как один поток.
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const bend = Math.min(0.24, 46 / len) * len;
        const mx = (x1 + x2) / 2 - (dy / len) * bend;
        const my = (y1 + y2) / 2 + (dx / len) * bend;

        // Наконечник на 62 % пути: у самого узла его перекрыл бы кружок области.
        const tt = 0.62;
        const ax = (1 - tt) * (1 - tt) * x1 + 2 * (1 - tt) * tt * mx + tt * tt * x2;
        const ay = (1 - tt) * (1 - tt) * y1 + 2 * (1 - tt) * tt * my + tt * tt * y2;
        const tx = 2 * (1 - tt) * (mx - x1) + 2 * tt * (x2 - mx);
        const ty = 2 * (1 - tt) * (my - y1) + 2 * tt * (y2 - my);
        const angle = (Math.atan2(ty, tx) * 180) / Math.PI;
        const head = 3 + w * 0.75;

        return {
          key,
          arc,
          from,
          to,
          path: `M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`,
          width: w,
          arrow: {
            d: `M${(-head).toFixed(1)},${(-head * 0.62).toFixed(1)} L${head.toFixed(1)},0 L${(-head).toFixed(1)},${(head * 0.62).toFixed(1)} Z`,
            transform: `translate(${ax.toFixed(1)},${ay.toFixed(1)}) rotate(${angle.toFixed(1)})`,
          },
          // Длина квадратичной кривой приближается средним хорды и контрольного полигона:
          // она идёт только в выбор ступени, а между ступенями — сотни пикселей.
          drawClass:
            `pm-arc--draw${drawStepOf(
              (2 * len + Math.hypot(mx - x1, my - y1) + Math.hypot(x2 - mx, y2 - my)) / 3,
            )} pm-arc--wave${wave}`,
        };
      })
      .filter((g): g is ArcGeometry => g !== null);
  }, [visible, project, maxTons]);

  return (
    <g className="pm-arcs">
      {geometry.map(g => {
        const cls = statusModifier(g.arc.status);
        return (
          <g
            key={g.key}
            onMouseMove={() =>
              setTip(
                <>
                  <div className="map-tip__title">
                    {g.from.name} → {g.to.name}
                  </div>
                  <div className="map-tip__row">
                    <span>{t(`wasteFlow.status.${g.arc.status}`)}</span>
                    <b>{g.arc.count}</b>
                  </div>
                  <div className="map-tip__row">
                    <span>{t('wasteFlow.map.tip.declaredSender')}</span>
                    <b>{fmtTons(g.arc.sentTons)}</b>
                  </div>
                  <div className="map-tip__row">
                    <span>{t('wasteFlow.map.tip.declaredReceiver')}</span>
                    <b>{fmtTons(g.arc.recvTons)}</b>
                  </div>
                  {/* Кто кому вёз: без имён линия отвечает «между областями что-то ехало»,
                      и проверить её не по чему. */}
                  {g.arc.parties.length > 0 && (
                    <div className="map-tip__parties">
                      {g.arc.parties.map((p, i) => (
                        <div className="map-tip__party" key={`${p.senderBin}-${p.receiverBin}-${i}`}>
                          <span>
                            {abbreviateCompanyName(p.senderName) || p.senderBin || '—'}
                            {' → '}
                            {abbreviateCompanyName(p.receiverName) || p.receiverBin || '—'}
                          </span>
                          <b>{fmtTons(p.tons)}</b>
                        </div>
                      ))}
                      {g.arc.count > g.arc.parties.length && (
                        <div className="map-tip__party map-tip__party--more">
                          {t('pm.arc.moreParties', {
                            count: g.arc.count - g.arc.parties.length,
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </>,
              )
            }
            onMouseLeave={() => setTip(null)}
            onClick={() => onArcClick(g.arc)}
          >
            <path
              className={`pm-arc pm-arc--${cls} ${g.drawClass}`}
              d={g.path}
              strokeWidth={g.width.toFixed(2)}
            />
            {g.arrow && (
              <path
                className={`pm-arrow pm-arrow--${cls} pm-arrow--wave${
                  (regionIndex.get(g.from.kato) ?? 0) % DRAW_WAVES
                }`}
                d={g.arrow.d}
                transform={g.arrow.transform}
              />
            )}
          </g>
        );
      })}
    </g>
  );
};

export default PmArcLayer;

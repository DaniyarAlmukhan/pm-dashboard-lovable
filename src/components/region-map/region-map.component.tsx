import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FeatureCollection } from 'geojson';
import { getKazakhstanGeoJson } from 'constants/kazakhstan-geo';
import { Choropleth, fmtMapShare } from 'utils/choropleth.utils';
import { REGIONS, regionByKato } from 'utils/kz-regions.utils';
import './region-map.style.scss';

/**
 * Карта областей Казахстана с закраской по показателю: полигоны, подписи долей, масштаб
 * и подсказка при наведении. Что именно меряется, карта не знает — ей дают готовую
 * раскладку по КАТО (см. {@link Choropleth}).
 *
 * Проекция намеренно простая (линейная по широте/долготе с коэффициентом сжатия):
 * экран показывает одну страну, где искажение цилиндрической проекции незаметно,
 * а взамен нет зависимости от тайлового движка и сетевых тайлов.
 *
 * Собственные слои экрана (дуги передач, маркеры) рисуются через {@link Props.renderOverlay}:
 * им нужна та же проекция, что и полигонам, и вторая её копия рядом разошлась бы с этой
 * при первой же правке центра или масштаба.
 */

export type Project = (lat: number, lng: number) => [number, number];

export interface CanvasSize {
  w: number;
  h: number;
}

interface Props {
  /** Закраска областей; null — карта без заливки и без подписей долей. */
  choropleth: Choropleth | null;
  selectedRegionKato: string | null;
  onRegionClick?: (kato: string) => void;
  /** Содержимое подсказки при наведении на область; ничего не вернул — подсказки нет. */
  renderRegionTip?: (kato: string) => React.ReactNode;
  /**
   * Слой поверх областей и под подписями долей. `setTip` — тот же хост подсказки, что и у
   * областей: две подсказки на одной карте перекрывали бы друг друга, и какая из них про
   * что, зависело бы от порядка событий мыши.
   */
  renderOverlay?: (
    project: Project,
    size: CanvasSize,
    setTip: (node: React.ReactNode | null) => void,
  ) => React.ReactNode;
  /**
   * Метка состава своего слоя. Меняется — карта гасит подсказку: mouseleave по исчезнувшей
   * фигуре не приходит, и подсказка от неё осталась бы висеть над картой, где её источника
   * уже нет. Сама функция слоя для этого не годится — она новая на каждый рендер.
   */
  overlayKey?: string | number;
  /**
   * Сдвиг подписи вниз от центроида области — чтобы текст не лёг на собственный слой
   * экрана (узел, маркер). По умолчанию подпись стоит у самого центроида.
   */
  labelOffsetOf?: (kato: string) => number;
  /**
   * Приближать ли карту к области по клику. Экран, где клик открывает список области,
   * этого обычно и хочет; экран, где клик только фильтрует, — нет.
   */
  zoomOnClick?: boolean;
  /**
   * Статичная карта: без перетаскивания, колеса и кнопок масштаба. Страна вписывается
   * в отведённое место целиком и держится там — экран-сводка показывает всю картину сразу,
   * и сдвинутая мышью карта на нём означала бы, что часть областей просто пропала.
   */
  fixed?: boolean;
  /**
   * Область, к которой статичная карта приближается. Вписывается она же, а не страна;
   * снят выбор — карта возвращается к стране.
   */
  focusKato?: string | null;
}

const KZ_GEO = getKazakhstanGeoJson() as FeatureCollection;

const LAT_SQUEEZE = 1.55;
const BASE_SPAN_DEG = 46;
const DEFAULT_CENTER = { lng: 68, lat: 48.4 };

/**
 * Охват страны в градусах — по самим полигонам, а не по константам: добавится область,
 * и карта впишет её сама.
 */
interface Bounds {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  lng: number;
  lat: number;
}

const boundsOf = (features: FeatureCollection['features']): Bounds => {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  const visit = (ring: number[][]) =>
    ring.forEach(([lng, lat]) => {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    });
  features.forEach(f => {
    const g = f.geometry;
    if (g.type === 'Polygon') (g.coordinates as number[][][]).forEach(visit);
    else if (g.type === 'MultiPolygon') {
      (g.coordinates as number[][][][]).forEach(poly => poly.forEach(visit));
    }
  });
  return { minLng, maxLng, minLat, maxLat, lng: (minLng + maxLng) / 2, lat: (minLat + maxLat) / 2 };
};

const KZ_BOUNDS = boundsOf(KZ_GEO.features);

/**
 * Охваты областей считаются при первом обращении и запоминаются: geojson грузится рантаймом,
 * и построй мы таблицу при импорте модуля — она осталась бы пустой у того, кто открыл экран
 * раньше, чем догрузилась карта. Проявлялось это тихо: область просто не приближалась.
 */
const regionBoundsCache = new Map<string, Bounds | null>();

const regionBounds = (kato: string): Bounds | null => {
  const cached = regionBoundsCache.get(kato);
  if (cached !== undefined) return cached;
  const feature = KZ_GEO.features.find(
    f => String((f.properties as { kato?: string } | null)?.kato ?? '') === kato,
  );
  const bounds = feature ? boundsOf([feature]) : null;
  regionBoundsCache.set(kato, bounds);
  return bounds;
};

/**
 * Запасной охват — квадрат вокруг центроида области из справочника меток. Нужен, когда
 * полигон под этим КАТО в geojson не нашёлся: приблизиться к области всё равно правильнее,
 * чем молча оставить карту страны, будто выбор не сработал.
 */
const FALLBACK_SPAN_DEG = 5;

const fallbackBounds = (kato: string): Bounds | null => {
  const region = regionByKato(kato);
  if (!region) return null;
  const half = FALLBACK_SPAN_DEG / 2;
  return {
    minLng: region.lng - half,
    maxLng: region.lng + half,
    minLat: region.lat - half / LAT_SQUEEZE,
    maxLat: region.lat + half / LAT_SQUEEZE,
    lng: region.lng,
    lat: region.lat,
  };
};

const RegionMap: React.FC<Props> = ({
  choropleth,
  selectedRegionKato,
  onRegionClick,
  renderRegionTip,
  renderOverlay,
  overlayKey,
  labelOffsetOf,
  zoomOnClick = true,
  fixed = false,
  focusKato = null,
}) => {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<CanvasSize>({ w: 0, h: 0 });
  const [view, setView] = useState({ ...DEFAULT_CENTER, zoom: 1 });
  const [hover, setHover] = useState<React.ReactNode | null>(null);
  const dragRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /**
   * Масштаб и центр. У статичной карты они считаются из размера холста так, чтобы страна
   * влезла целиком по обеим осям: по одной ширине, как у подвижной, высокий и узкий блок
   * обрезал бы север и юг, а карту было бы нечем подвинуть.
   */
  const targetFit = useMemo(() => {
    if (!fixed || !size.w || !size.h) return null;
    // Выбрана область — вписывается она, иначе страна целиком.
    const b = focusKato
      ? regionBounds(focusKato) ?? fallbackBounds(focusKato) ?? KZ_BOUNDS
      : KZ_BOUNDS;
    const spanLng = b.maxLng - b.minLng;
    const spanLat = (b.maxLat - b.minLat) * LAT_SQUEEZE;
    // Поля: подписи и точки предприятий выходят за полигон, и вплотную к краю обрезались бы.
    // У области запас больше — вокруг неё видны куски соседних, и она читается в контексте.
    const margin = focusKato ? 0.82 : 0.96;
    return {
      k: Math.min(size.w / spanLng, size.h / spanLat) * margin,
      lng: b.lng,
      lat: b.lat,
    };
  }, [fixed, size.w, size.h, focusKato]);

  /**
   * Показанный вид догоняет целевой за несколько кадров: карта именно приближается к области,
   * а не подменяет один кадр другим. Прыжок читался бы как перезагрузка экрана, и понять,
   * куда именно приблизились, было бы нечем.
   */
  const [fit, setFit] = useState(targetFit);
  const fitRef = useRef(targetFit);
  fitRef.current = fit;

  useEffect(() => {
    if (!targetFit) {
      setFit(null);
      return undefined;
    }
    const from = fitRef.current;
    // Первый показ и смена размера холста — без анимации: догонять нечего, вид ещё не виден.
    if (!from) {
      setFit(targetFit);
      return undefined;
    }
    const started = performance.now();
    const DURATION = 420;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - started) / DURATION);
      // Плавный вход и выход: линейное движение к области выглядит рывком в конце.
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      setFit({
        k: from.k + (targetFit.k - from.k) * e,
        lng: from.lng + (targetFit.lng - from.lng) * e,
        lat: from.lat + (targetFit.lat - from.lat) * e,
      });
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetFit]);

  const project = useCallback<Project>(
    (lat, lng) => {
      const k = fit ? fit.k : (size.w / BASE_SPAN_DEG) * view.zoom;
      const cx = fit ? fit.lng : view.lng;
      const cy = fit ? fit.lat : view.lat;
      return [
        (lng - cx) * k + size.w / 2,
        -(lat - cy) * k * LAT_SQUEEZE + size.h / 2,
      ];
    },
    [size, view, fit],
  );

  const regionShapes = useMemo(() => {
    if (!size.w || !size.h) return [];
    const shapes: { kato: string; d: string }[] = [];
    KZ_GEO.features.forEach(feature => {
      const kato = String((feature.properties as { kato?: string } | null)?.kato ?? '');
      const geometry = feature.geometry;
      const rings: number[][][] = [];
      if (geometry.type === 'Polygon') rings.push(geometry.coordinates[0] as number[][]);
      else if (geometry.type === 'MultiPolygon') {
        (geometry.coordinates as number[][][][]).forEach(poly => rings.push(poly[0]));
      }
      if (!rings.length) return;
      const d = rings
        .map(ring =>
          ring
            .map(([lng, lat], i) => {
              const [x, y] = project(lat, lng);
              return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join('') + 'Z',
        )
        .join(' ');
      shapes.push({ kato, d });
    });
    return shapes;
  }, [project, size]);

  /**
   * Подписи долей: точка — центроид области, сдвиг вниз задаёт экран, чтобы текст
   * не лёг на его собственный слой.
   */
  const choroLabels = useMemo(() => {
    if (!choropleth || !size.w) return [];
    return Array.from(choropleth.values())
      .map(entry => {
        const region = regionByKato(entry.kato);
        if (!region) return null;
        const [x, y] = project(region.lat, region.lng);
        const offset = labelOffsetOf ? labelOffsetOf(entry.kato) : 4;
        return { kato: entry.kato, name: region.name, share: entry.share, x, y: y + offset + 12 };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
  }, [choropleth, project, size.w, labelOffsetOf]);

  const handleWheel = (e: React.WheelEvent) => {
    if (fixed) return;
    e.preventDefault();
    setView(v => ({
      ...v,
      zoom: Math.max(0.8, Math.min(9, v.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))),
    }));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (fixed) return;
    dragRef.current = { x: e.clientX, y: e.clientY, cx: view.lng, cy: view.lat };
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag || !size.w) return;
      const k = (size.w / BASE_SPAN_DEG) * view.zoom;
      setView(v => ({
        ...v,
        lng: drag.cx - (e.clientX - drag.x) / k,
        lat: drag.cy + (e.clientY - drag.y) / (k * LAT_SQUEEZE),
      }));
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [size.w, view.zoom]);

  const focusRegion = (kato: string) => {
    if (fixed) return;
    const region = REGIONS.find(r => r.kato === kato);
    if (!region) return;
    setView(v => ({ lng: region.lng, lat: region.lat, zoom: Math.max(v.zoom, 2.4) }));
  };

  useEffect(() => {
    setHover(null);
  }, [overlayKey]);

  return (
    <div
      className={
        `rmap${fixed ? ' rmap--fixed' : ''}` +
        // Приближение к области гасит остальные: на крупном плане соседние области нужны
        // как берега, а не как данные — читается та, которую выбрали.
        (focusKato ? ' rmap--focused' : '')
      }
      ref={hostRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
    >
      {size.w > 0 && (
        <svg className="rmap__canvas" viewBox={`0 0 ${size.w} ${size.h}`}>
          <g className="rmap__regions">
            {regionShapes.map(shape => {
              const choro = choropleth?.get(shape.kato);
              return (
                <path
                  key={shape.kato}
                  className={`rmap__region${
                    choro && choro.step > 0 ? ` rmap__region--fill${choro.step}` : ''
                  }${shape.kato === selectedRegionKato ? ' rmap__region--active' : ''}`}
                  d={shape.d}
                  onClick={() => {
                    onRegionClick?.(shape.kato);
                    if (zoomOnClick) focusRegion(shape.kato);
                  }}
                  onMouseMove={() => setHover(renderRegionTip?.(shape.kato) ?? null)}
                  onMouseLeave={() => setHover(null)}
                />
              );
            })}
          </g>

          {renderOverlay?.(project, size, setHover)}

          {/* Доли подписываются всем областям раскладки, а не только тем, где что-то есть:
              область могла не иметь величины и при этом присутствовать в разрезе —
              без подписи её пустая заливка читалась бы как «данные не приходили». */}
          {choropleth && (
            <g className="rmap__choro-labels">
              {choroLabels.map(label => (
                <g
                  key={label.kato}
                  className={`rmap__choro-label${
                    focusKato && label.kato !== focusKato ? ' rmap__choro-label--muted' : ''
                  }`}
                >
                  <text className="rmap__choro-name" x={label.x} y={label.y}>
                    {label.name}
                  </text>
                  <text className="rmap__choro-share" x={label.x} y={label.y + 12}>
                    {fmtMapShare(label.share)}
                  </text>
                </g>
              ))}
            </g>
          )}
        </svg>
      )}

      {/* Панель наведения закреплена в нижнем углу карты, а не следует за курсором: курсор
          на плотном слое постоянно перекрывал бы соседние фигуры подсказкой. */}
      {hover && <div className="rmap__inspect">{hover}</div>}

      {/* У статичной карты кнопок масштаба нет: менять им нечего, а рабочая с виду кнопка,
          которая ничего не делает, читается как поломка. */}
      {!fixed && (
        <div className="rmap__zoom">
          <button
            type="button"
            className="rmap__zoom-btn"
            onClick={() => setView(v => ({ ...v, zoom: Math.min(9, v.zoom * 1.5) }))}
            title={t('regionMap.zoomIn') as string}
          >
            +
          </button>
          <button
            type="button"
            className="rmap__zoom-btn"
            onClick={() => setView(v => ({ ...v, zoom: Math.max(0.8, v.zoom / 1.5) }))}
            title={t('regionMap.zoomOut') as string}
          >
            −
          </button>
          <button
            type="button"
            className="rmap__zoom-btn"
            onClick={() => setView({ ...DEFAULT_CENTER, zoom: 1 })}
            title={t('regionMap.fit') as string}
          >
            ▣
          </button>
        </div>
      )}
    </div>
  );
};

export default RegionMap;

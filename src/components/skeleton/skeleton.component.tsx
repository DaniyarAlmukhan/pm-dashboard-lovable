import React from 'react';
import './skeleton.style.scss';

// Lightweight placeholder only. The detailed GeoJSON is loaded separately at bootstrap.
const KZ_SILHOUETTE_PATH =
  'M92 264 L137 207 L226 180 L287 116 L391 88 L483 117 L574 83 L668 116 ' +
  'L737 101 L824 142 L902 213 L868 274 L790 302 L737 354 L648 373 L562 346 ' +
  'L474 395 L382 366 L294 390 L219 341 L142 326 Z';

// Стабильные ширины колонок и ячеек — повторяют типичный layout таблицы.
// Используем фиксированные паттерны вместо случайных, чтобы не было layout shift при
// переключении skeleton → реальное содержимое.
const HEADER_WIDTHS = ['90%', '70%', '80%', '60%', '85%', '65%', '75%', '70%', '80%'];
const CELL_WIDTHS = ['78%', '60%', '72%', '50%', '68%', '55%', '64%', '58%', '70%'];

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string | number;
  className?: string;
  style?: React.CSSProperties;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width = '100%',
  height = 16,
  borderRadius = 'var(--radius-sm)',
  className = '',
  style,
}) => (
  <div
    className={`skeleton ${className}`}
    style={{
      width,
      height,
      borderRadius: typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius,
      ...style,
    }}
  />
);

export const SkeletonCircle: React.FC<{ size?: number; className?: string }> = ({
  size = 40,
  className = '',
}) => (
  <div
    className={`skeleton ${className}`}
    style={{ width: size, height: size, borderRadius: '50%' }}
  />
);

/* ── Page-level skeleton layouts ─────────────────────────────────── */

export const SkeletonKpiRow: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="skeleton-kpi-row">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="skeleton-kpi-card">
        <Skeleton width="60%" height={14} />
        <Skeleton width="40%" height={28} style={{ marginTop: 12 }} />
      </div>
    ))}
  </div>
);

export const SkeletonTable: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 6,
  cols = 5,
}) => (
  <div className="skeleton-table">
    <div className="skeleton-table__header">
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton key={i} height={14} width={HEADER_WIDTHS[i % HEADER_WIDTHS.length]} />
      ))}
    </div>
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="skeleton-table__row" style={{ animationDelay: `${r * 0.05}s` }}>
        {Array.from({ length: cols }).map((_, c) => (
          <Skeleton key={c} height={14} width={CELL_WIDTHS[(r + c) % CELL_WIDTHS.length]} />
        ))}
      </div>
    ))}
  </div>
);

export const SkeletonCards: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="skeleton-cards">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="skeleton-card" style={{ animationDelay: `${i * 0.08}s` }}>
        <Skeleton width="70%" height={18} />
        <Skeleton width="50%" height={12} style={{ marginTop: 12 }} />
        <Skeleton width="90%" height={12} style={{ marginTop: 8 }} />
        <Skeleton width="100%" height={8} borderRadius={4} style={{ marginTop: 16 }} />
        <div className="skeleton-card__footer">
          <Skeleton width={50} height={24} borderRadius={4} />
          <Skeleton width={50} height={24} borderRadius={4} />
          <Skeleton width={50} height={24} borderRadius={4} />
        </div>
      </div>
    ))}
  </div>
);

export const SkeletonMap: React.FC = () => (
  <div className="skeleton-map">
    <div className="skeleton-map__toolbar">
      <Skeleton width={80} height={32} borderRadius="var(--radius-sm)" />
      <Skeleton width={80} height={32} borderRadius="var(--radius-sm)" />
      <Skeleton width={160} height={32} borderRadius="var(--radius-sm)" />
      <Skeleton width={140} height={20} />
    </div>
    <div className="skeleton-map__canvas">
      <svg
        className="skeleton-map__silhouette"
        viewBox="0 0 1000 500"
        preserveAspectRatio="xMidYMid meet"
      >
        <path d={KZ_SILHOUETTE_PATH} />
      </svg>
    </div>
  </div>
);

export const SkeletonForm: React.FC<{ fields?: number }> = ({ fields = 3 }) => (
  <div className="skeleton-form">
    {Array.from({ length: fields }).map((_, i) => (
      <div key={i} className="skeleton-form__field" style={{ animationDelay: `${i * 0.1}s` }}>
        <Skeleton width="30%" height={14} />
        <Skeleton
          width="100%"
          height={40}
          borderRadius="var(--radius-sm)"
          style={{ marginTop: 8 }}
        />
      </div>
    ))}
    <Skeleton width={140} height={42} borderRadius="var(--radius-sm)" style={{ marginTop: 16 }} />
  </div>
);

export const SkeletonTimeline: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="skeleton-timeline">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="skeleton-timeline__item" style={{ animationDelay: `${i * 0.1}s` }}>
        <div className="skeleton-timeline__date">
          <Skeleton width={40} height={12} />
          <Skeleton width={28} height={24} style={{ marginTop: 4 }} />
        </div>
        <div className="skeleton-timeline__body">
          <Skeleton width="60%" height={16} />
          <Skeleton width="80%" height={12} style={{ marginTop: 8 }} />
          <Skeleton width="40%" height={12} style={{ marginTop: 6 }} />
          <div className="skeleton-timeline__pills">
            <Skeleton width={70} height={22} borderRadius={11} />
            <Skeleton width={90} height={22} borderRadius={11} />
          </div>
        </div>
      </div>
    ))}
  </div>
);

export const SkeletonRiskCards: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="skeleton-risk-cards">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="skeleton-risk-card" style={{ animationDelay: `${i * 0.08}s` }}>
        <Skeleton width={36} height={36} borderRadius="50%" />
        <div className="skeleton-risk-card__body">
          <Skeleton width="55%" height={16} />
          <Skeleton width="35%" height={12} style={{ marginTop: 8 }} />
          <Skeleton width="70%" height={12} style={{ marginTop: 6 }} />
        </div>
        <Skeleton width={80} height={28} borderRadius={14} />
      </div>
    ))}
  </div>
);

export const SkeletonDocGroups: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="skeleton-doc-groups">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="skeleton-doc-group" style={{ animationDelay: `${i * 0.1}s` }}>
        <div className="skeleton-doc-group__header">
          <Skeleton width="40%" height={16} />
          <Skeleton width={70} height={22} borderRadius={11} />
        </div>
        <Skeleton
          width="100%"
          height={48}
          borderRadius="var(--radius-sm)"
          style={{ marginTop: 12 }}
        />
      </div>
    ))}
  </div>
);

export const SkeletonCountryStats: React.FC = () => (
  <div className="skeleton-cstats">
    {/* PEK card */}
    <div className="skeleton-cstats__card">
      <div className="skeleton-cstats__header">
        <Skeleton width={9} height={9} borderRadius="50%" />
        <Skeleton width={120} height={11} />
      </div>
      <div className="skeleton-cstats__metrics">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton-cstats__chip">
            <Skeleton width="70%" height={22} />
            <Skeleton width="90%" height={10} style={{ marginTop: 4 }} />
          </div>
        ))}
      </div>
    </div>

    {/* ERSOP card */}
    <div className="skeleton-cstats__card">
      <div className="skeleton-cstats__header">
        <Skeleton width={9} height={9} borderRadius="50%" />
        <Skeleton width={140} height={11} />
      </div>
      <div className="skeleton-cstats__metrics">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton-cstats__chip">
            <Skeleton width="60%" height={22} />
            <Skeleton width="85%" height={10} style={{ marginTop: 4 }} />
          </div>
        ))}
      </div>
    </div>

    {/* Top regions card */}
    <div className="skeleton-cstats__card skeleton-cstats__card--wide">
      <div className="skeleton-cstats__header">
        <Skeleton width={9} height={9} borderRadius="50%" />
        <Skeleton width={100} height={11} />
      </div>
      <div className="skeleton-cstats__ranks">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton-cstats__rank">
            <Skeleton width={24} height={24} borderRadius="var(--radius-sm)" />
            <div className="skeleton-cstats__rank-body">
              <div className="skeleton-cstats__rank-row">
                <Skeleton width={`${55 - i * 10}%`} height={12} />
                <Skeleton width={30} height={14} />
              </div>
              <Skeleton
                width={`${90 - i * 20}%`}
                height={5}
                borderRadius={3}
                style={{ marginTop: 4 }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);

/* ── Multi-line text (markdown placeholder) ─────────────────────── */
/* Фиксированные ширины для каждой строки — стабильный layout, без CLS. */

const TEXT_LINE_WIDTHS = [
  '96%',
  '88%',
  '92%',
  '78%',
  '84%',
  '70%',
  '90%',
  '82%',
  '74%',
  '60%',
  '88%',
  '52%',
];

export const SkeletonText: React.FC<{
  lines?: number;
  lineHeight?: number;
  className?: string;
}> = ({ lines = 6, lineHeight = 14, className = '' }) => (
  <div className={`skeleton-text ${className}`}>
    {Array.from({ length: lines }).map((_, i) => (
      <Skeleton
        key={i}
        height={lineHeight}
        width={TEXT_LINE_WIDTHS[i % TEXT_LINE_WIDTHS.length]}
        style={{ marginTop: i === 0 ? 0 : 8 }}
      />
    ))}
  </div>
);

/* ── Letter detail (block + meta + markdown body) ─────────────── */

export const SkeletonLetterDetail: React.FC = () => (
  <div className="skeleton-letter-detail">
    <div className="skeleton-letter-detail__meta">
      <Skeleton width="40%" height={12} />
      <Skeleton width="30%" height={12} />
      <Skeleton width="35%" height={12} />
    </div>
    <SkeletonText lines={10} lineHeight={14} />
  </div>
);

/* ── Onboarding enterprise cards (повторяет .enterprise-card) ───── */

export const SkeletonEnterpriseCards: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="skeleton-enterprise-cards">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="skeleton-enterprise-card" style={{ animationDelay: `${i * 0.06}s` }}>
        {/* name (h3) */}
        <Skeleton width="80%" height={18} />
        {/* meta: 3 короткие линии */}
        <div className="skeleton-enterprise-card__meta">
          <Skeleton width="60%" height={12} />
          <Skeleton width="50%" height={12} />
          <Skeleton width="40%" height={12} />
        </div>
        {/* progress + percent */}
        <div className="skeleton-enterprise-card__progress">
          <Skeleton width="100%" height={8} borderRadius={999} />
          <Skeleton width={36} height={12} />
        </div>
        {/* count line */}
        <Skeleton width="50%" height={12} />
        {/* 3 flag-чипа */}
        <div className="skeleton-enterprise-card__flags">
          <Skeleton width={48} height={22} borderRadius={999} />
          <Skeleton width={70} height={22} borderRadius={999} />
          <Skeleton width={70} height={22} borderRadius={999} />
        </div>
        {/* button */}
        <Skeleton width="100%" height={38} borderRadius="var(--radius-md)" />
      </div>
    ))}
  </div>
);

export const SkeletonGovResults: React.FC = () => (
  <div className="skeleton-gov-results">
    <div className="skeleton-gov-results__header">
      <Skeleton width={60} height={14} />
      <Skeleton width="40%" height={24} style={{ marginTop: 8 }} />
    </div>
    <SkeletonKpiRow count={3} />
    <SkeletonTable rows={5} cols={6} />
  </div>
);

import React from 'react';

/**
 * Левая панель: одно крупное число активного показателя и разбор под ним.
 *
 * <p>Число даётся строкой, а не величиной с единицей: единицы у вкладок разные — тонны,
 * тенге, проценты, штуки, — и панель не должна знать, чем именно меряют её показатель.
 */

export interface PmHeroRow {
  label: string;
  value: string;
}

interface Props {
  /** Надстрочник: показатель, область и период — из чего сложено число под ним. */
  eyebrow: string;
  value: string;
  caption: string;
  rows: PmHeroRow[];
}

const PmHeroPanel: React.FC<Props> = ({ eyebrow, value, caption, rows }) => (
  <section className="pm-panel pm-hero">
    <div className="pm-eyebrow">{eyebrow}</div>
    <div className="pm-hero__value">{value}</div>
    <div className="pm-hero__cap">{caption}</div>
    {rows.length > 0 && (
      <div className="pm-kv">
        {rows.map(r => (
          <React.Fragment key={r.label}>
            <span>{r.label}</span>
            <b>{r.value}</b>
          </React.Fragment>
        ))}
      </div>
    )}
  </section>
);

export default PmHeroPanel;

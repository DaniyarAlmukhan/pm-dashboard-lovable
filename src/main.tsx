import React from 'react';
import ReactDOM from 'react-dom/client';
import './i18n';
import { loadKazakhstanGeoJson } from 'constants/kazakhstan-geo';
import './styles/global.scss';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

/**
 * region-map.component.tsx читает GeoJSON на уровне модуля (getKazakhstanGeoJson() вне
 * компонента) — App не просто рендерится после загрузки, а импортируется динамически
 * ПОСЛЕ неё: статический import в этом файле вычислил бы весь граф модулей (App →
 * pm-overview.page → region-map) ещё при разборе бандла, до того как fetch успеет отработать.
 */
const bootstrap = async () => {
  await loadKazakhstanGeoJson().catch(() => undefined);
  const { default: App } = await import('./App');
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
};

void bootstrap();

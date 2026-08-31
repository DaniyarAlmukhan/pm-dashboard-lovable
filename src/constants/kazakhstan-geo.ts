import type { FeatureCollection } from 'geojson';
import { basePath } from 'basePath';

// basePath() уже с хвостовым слэшем ("/" вне сендбокса, "/sandbox/<slug>/" внутри) — единственный
// корректный источник префикса для рантайм-fetch. Раньше здесь был process.env.PUBLIC_URL, который
// при "homepage": "." давал пустую строку → абсолютный "/data/..." мимо сендбокс-префикса (404).
const GEOJSON_URL = `${basePath()}data/kazakhstan.geo.json`;

let kazakhstanGeoJson: FeatureCollection | null = null;
let loadPromise: Promise<FeatureCollection> | null = null;

const isFeatureCollection = (value: unknown): value is FeatureCollection => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<FeatureCollection>;
  return candidate.type === 'FeatureCollection' && Array.isArray(candidate.features);
};

/**
 * GeoJSON is intentionally loaded as a public asset instead of being imported.
 * Embedding millions of coordinate digits in a Webpack bundle can collide with
 * Webpack's content-hash replacement and corrupt a numeric literal.
 */
export const loadKazakhstanGeoJson = (): Promise<FeatureCollection> => {
  if (kazakhstanGeoJson) return Promise.resolve(kazakhstanGeoJson);
  if (loadPromise) return loadPromise;

  loadPromise = fetch(GEOJSON_URL, { cache: 'force-cache' })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Failed to load Kazakhstan GeoJSON: HTTP ${response.status}`);
      }

      const data: unknown = await response.json();
      if (!isFeatureCollection(data)) {
        throw new Error('Failed to load Kazakhstan GeoJSON: invalid FeatureCollection');
      }

      kazakhstanGeoJson = data;
      return data;
    })
    .catch((error) => {
      loadPromise = null;
      throw error;
    });

  return loadPromise;
};

export const getKazakhstanGeoJson = (): FeatureCollection => {
  if (!kazakhstanGeoJson) {
    throw new Error('Kazakhstan GeoJSON was accessed before application bootstrap completed');
  }
  return kazakhstanGeoJson;
};

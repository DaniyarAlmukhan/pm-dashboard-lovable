import api from './api';

export type WasteCategory = 'MUNICIPAL' | 'INDUSTRIAL';

/**
 * Опасность отхода для запросов: «все отходы» отдельным значением не передаётся — снятый
 * фильтр это отсутствующий параметр, а не третий вариант выбора.
 */
export type WasteHazard = 'HAZARDOUS' | 'NON_HAZARDOUS';

export interface InventoryOblastSummaryDto {
  oblastName: string;
  companiesCount: number;
  generatedTons: number;
  transferredTons: number;
  municipalTons: number;
  industrialTons: number;
}

export interface InventoryOverviewDto {
  year: number | null;
  availableYears: number[];
  scopeOblast: string | null;
  companiesCount: number;
  generatedTons: number;
  transferredTons: number;
  accumulatedTons: number;
  municipalTons: number;
  industrialTons: number;
  byOblast: InventoryOblastSummaryDto[];
}

export interface InventoryRegistryRowDto {
  objectId: number;
  name: string;
  companyName: string | null;
  companyBin: string | null;
  oblastName: string | null;
  reportYear: number;
  generatedTons: number;
  transferredTons: number;
  accumulatedTons: number;
  municipalTons: number;
  industrialTons: number;
}

export interface InventoryRegistryDto {
  year: number | null;
  availableYears: number[];
  rows: InventoryRegistryRowDto[];
}

export interface InventoryWasteRowDto {
  report_year: number;
  waste_code: string;
  waste_name: string;
  is_hazardous: boolean;
  generated_tons: number | null;
  transferred_tons: number | null;
  accumulated: number | null;
  category: WasteCategory;
  [key: string]: unknown;
}

export interface InventoryYearBucketDto {
  hazard: InventoryWasteRowDto[];
  nonHazard: InventoryWasteRowDto[];
  contractors: Record<string, unknown>[];
}

export interface InventoryCompanyCardDto {
  objectId: number;
  name: string;
  companyName: string | null;
  companyBin: string | null;
  oblastName: string | null;
  years: number[];
  byYear: Record<string, InventoryYearBucketDto>;
}

export const getInventoryOverview = (year?: number): Promise<InventoryOverviewDto> => {
  const params: Record<string, number> = {};
  if (year) params.year = year;
  return api.get('/v1/inventory/overview', { params }).then(res => res.data);
};

export const getInventoryRegistry = (
  search?: string,
  year?: number,
  oblast?: string,
): Promise<InventoryRegistryDto> => {
  const params: Record<string, string | number> = {};
  if (search) params.search = search;
  if (year) params.year = year;
  if (oblast) params.oblast = oblast;
  return api.get('/v1/inventory/registry', { params }).then(res => res.data);
};

export const getInventoryCompanyCard = (objectId: number): Promise<InventoryCompanyCardDto> => {
  return api.get(`/v1/inventory/companies/${objectId}`).then(res => res.data);
};

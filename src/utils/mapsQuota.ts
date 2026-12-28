/**
 * Shared Google Maps Platform quota detection and Mostaganem coordinate projection helpers.
 */

export const MOSTAGANEM_CENTER = { lat: 35.9311, lng: 0.0892 };
const COAST_ANCHOR_LAT = 35.9255;
const COAST_ANCHOR_LNG = 0.0685;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LNG = 111320 * Math.cos((COAST_ANCHOR_LAT * Math.PI) / 180);

export function worldToMostaganemLatLng(x: number, z: number): { lat: number; lng: number } {
  return {
    lat: COAST_ANCHOR_LAT - z / METERS_PER_DEG_LAT,
    lng: COAST_ANCHOR_LNG + x / METERS_PER_DEG_LNG,
  };
}

export function isGmpQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
        ? JSON.stringify(err)
        : String(err);
  const lower = text.toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('over_query_limit') ||
    lower.includes('overquotamaperror') ||
    lower.includes('quotaexceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('status: 429') ||
    lower.includes('429')
  );
}

export function notifyIfGmpQuotaError(err: unknown): boolean {
  if (isGmpQuotaError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}

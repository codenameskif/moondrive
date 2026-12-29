// Circuit breakers are per provider, in memory only. A cancelled request never
// counts as an outage; after a short cooldown a provider is tried again.
const unavailableUntil = new Map<string, number>();
const COOLDOWN_MS = 45_000;
export function routeProviderReady(key: string, now = Date.now()): boolean {
  return (unavailableUntil.get(key) ?? 0) <= now;
}
export function noteRouteProviderResult(key: string, success: boolean, now = Date.now(), cooldownMs = COOLDOWN_MS): void {
  if (success) unavailableUntil.delete(key);
  else unavailableUntil.set(key, now + cooldownMs);
}
export function validRoutePayload(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const routes = (raw as { routes?: unknown }).routes;
  if (!Array.isArray(routes)) return false;
  return routes.some(r => r && typeof r.distance === 'number' && r.distance > 0 &&
    Number.isFinite(r.distance) && typeof r.duration === 'number' && r.duration > 0 &&
    Number.isFinite(r.duration) && Array.isArray(r.geometry?.coordinates) &&
    r.geometry.coordinates.length >= 2 && r.geometry.coordinates.length <= 200_000 &&
    r.geometry.coordinates.every((p: unknown) => Array.isArray(p) &&
      Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) &&
    Array.isArray(r.legs) && r.legs.every((leg: unknown) => leg && typeof leg === 'object' &&
      (!('steps' in leg) || Array.isArray(leg.steps))));
}

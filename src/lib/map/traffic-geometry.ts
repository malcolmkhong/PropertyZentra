/** Pure geometry helpers for property-radius traffic lines. */

const EARTH_RADIUS_KM = 6371;
const DEFAULT_RADIUS_KM = 5;

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

function interpolate(a: [number, number], b: [number, number], t: number): [number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function boundaryPoint(a: [number, number], b: [number, number], centre: [number, number], radiusKm: number): [number, number] {
  let low = 0;
  let high = 1;
  const insideLow = distanceKm(centre[1], centre[0], a[1], a[0]) <= radiusKm;
  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2;
    const point = interpolate(a, b, mid);
    const inside = distanceKm(centre[1], centre[0], point[1], point[0]) <= radiusKm;
    if (inside === insideLow) low = mid;
    else high = mid;
  }
  return interpolate(a, b, (low + high) / 2);
}

/** Clip a road polyline to the property circle so no visible traffic exceeds the radius. */
export function clipCoordinatesToRadiusKm(
  coordinates: [number, number][],
  centre: [number, number],
  radiusKm = DEFAULT_RADIUS_KM,
): [number, number][] {
  if (coordinates.length < 2) return [];
  const result: [number, number][] = [];
  const key = (point: [number, number]) => `${point[0].toFixed(6)},${point[1].toFixed(6)}`;
  const push = (point: [number, number]) => {
    const last = result[result.length - 1];
    if (!last || key(last) !== key(point)) result.push(point);
  };
  const inside = (point: [number, number]) => distanceKm(centre[1], centre[0], point[1], point[0]) <= radiusKm;

  if (inside(coordinates[0])) push(coordinates[0]);
  for (let i = 0; i < coordinates.length - 1; i += 1) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    const slices = 8;
    let prev = a;
    for (let step = 1; step <= slices; step += 1) {
      const curr = interpolate(a, b, step / slices);
      if (inside(prev) !== inside(curr)) push(boundaryPoint(prev, curr, centre, radiusKm));
      if (inside(curr)) push(curr);
      prev = curr;
    }
  }
  return result;
}

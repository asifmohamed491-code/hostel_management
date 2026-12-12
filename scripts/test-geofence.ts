// scripts/test-geofence.ts
// Run: npx tsx --env-file=.env.local scripts/test-geofence.ts
// Verifies evaluateGeofence() / calculateDistanceMeters() against points placed at known
// distances from the configured hostel location (no coordinates or radius are hardcoded).
import { getHostelGeofence, evaluateGeofence, calculateDistanceMeters, type GeofenceConfig } from "../lib/constants/geofence";

const real = getHostelGeofence();
let failed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  → ${String(actual)}${ok ? "" : `  (expected ${String(expected)})`}`);
}

// Point `meters` due north of the hostel (1° latitude ≈ 111,195 m on a 6,371 km sphere)
const north = (c: GeofenceConfig, meters: number) => ({
  lat: c.latitude + meters / 111194.93,
  lng: c.longitude,
});
// Point `meters` due east
const east = (c: GeofenceConfig, meters: number) => ({
  lat: c.latitude,
  lng: c.longitude + meters / (111194.93 * Math.cos((c.latitude * Math.PI) / 180)),
});

console.log("Configured:", real);
check("config is valid (env set)", evaluateGeofence(real.latitude, real.longitude, 5, real).status, "inside");

// ── Spec example: radius 100 m (same hostel coordinates) ──
const c100: GeofenceConfig = { ...real, radiusMeters: 100 };
for (const [d, exp] of [[0,"inside"],[40,"inside"],[85,"inside"],[120,"outside"],[250,"outside"],[500,"outside"]] as const) {
  const p = north(c100, d);
  const r = evaluateGeofence(p.lat, p.lng, 10, c100);
  check(`radius 100: ${d} m north`, r.status, exp);
  check(`  computed distance ≈ ${d}`, Math.abs(r.distanceMeters - d) < 0.5, true);
}
// East direction (guards against lat/lng swap)
check("radius 100: 85 m east", evaluateGeofence(east(c100,85).lat, east(c100,85).lng, 10, c100).status, "inside");
check("radius 100: 120 m east", evaluateGeofence(east(c100,120).lat, east(c100,120).lng, 10, c100).status, "outside");

// ── Exactly at the radius: radius := the point's own computed distance ──
const p100 = north(c100, 100);
const exactDist = calculateDistanceMeters(p100.lat, p100.lng, c100.latitude, c100.longitude);
check("exactly at radius (d == radius) → inside", evaluateGeofence(p100.lat, p100.lng, 10, { ...c100, radiusMeters: exactDist }).status, "inside");
check("1 mm beyond radius → outside", evaluateGeofence(p100.lat, p100.lng, 10, { ...c100, radiusMeters: exactDist - 0.001 }).status, "outside");

// ── Actual configured radius ──
for (const [f, exp] of [[0.5,"inside"],[0.99,"inside"],[1.05,"outside"],[2,"outside"]] as const) {
  const p = north(real, real.radiusMeters * f);
  check(`real radius ${real.radiusMeters} m × ${f}`, evaluateGeofence(p.lat, p.lng, 10, real).status, exp);
}

// ── Accuracy & config ──
check("accuracy > max → poor-accuracy", evaluateGeofence(real.latitude, real.longitude, real.maxAccuracyMeters + 1, real).status, "poor-accuracy");
check("accuracy == max → allowed", evaluateGeofence(real.latitude, real.longitude, real.maxAccuracyMeters, real).status, "inside");
check("radius 0 → invalid-config", evaluateGeofence(1, 1, 5, { ...real, radiusMeters: 0 }).status, "invalid-config");
check("lat/lng 0,0 → invalid-config", evaluateGeofence(1, 1, 5, { ...real, latitude: 0, longitude: 0 }).status, "invalid-config");
check("NaN radius → invalid-config", evaluateGeofence(1, 1, 5, { ...real, radiusMeters: NaN }).status, "invalid-config");

console.log(failed ? `\n${failed} FAILED` : "\nALL PASSED");
process.exit(failed ? 1 : 0);

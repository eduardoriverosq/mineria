import type { VercelRequest, VercelResponse } from '@vercel/node';

interface SectorCoord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  elevationM: number;
}

const LOS_BRONCES_SECTORS: SectorCoord[] = [
  { id: 'las-tortolas', name: 'Tranque de Relaves Las Tórtolas', lat: -33.1425, lng: -70.7175, elevationM: 708 },
  { id: 'botadero-donoso', name: 'Rajo Los Bronces y Botadero Donoso II', lat: -33.1465, lng: -70.2830, elevationM: 3740 },
  { id: 'perez-caldera', name: 'Depósito de Relaves Pérez Caldera', lat: -33.1755, lng: -70.3110, elevationM: 3120 },
  { id: 'corredor-mineroducto', name: 'Corredor Mineroducto San Francisco – Las Tórtolas', lat: -33.1640, lng: -70.4950, elevationM: 1580 },
  { id: 'entorno-glaciar', name: 'Zona Periglaciar Infiernillo y La Paloma', lat: -33.1200, lng: -70.2450, elevationM: 4160 },
  { id: 'cuenca-san-francisco', name: 'Cuenca Estero San Francisco – Río Mapocho', lat: -33.3440, lng: -70.3820, elevationM: 1320 },
];

export interface LiveSectorTelemetry {
  sectorId: string;
  fetchedAt: string;
  weather: {
    temperatureC: number;
    windSpeedKmh: number;
    windGustsKmh: number;
    windDirectionDeg: number;
    precipitationMm: number;
    snowfallCm: number;
    freezingLevelM: number;
    snowDepthM: number;
    hourlyWindGusts: number[];
    hourlyPrecipitation: number[];
    hourlyFreezingLevel: number[];
    hourlyTemperature: number[];
  } | null;
  airQuality: {
    pm10: number;
    pm25: number;
    dust: number;
    so2: number;
    no2: number;
    aod: number;
    hourlyPm10: number[];
    hourlyPm25: number[];
    hourlyDust: number[];
    hourlySo2: number[];
  } | null;
}

export interface LiveEarthquakeEvent {
  id: string;
  magnitude: number;
  place: string;
  timeIso: string;
  depthKm: number;
  lat: number;
  lng: number;
  distanceToLosBroncesKm: number;
  distanceToLasTortolasKm: number;
  usgsUrl: string;
}

export interface LiveSentinelScene {
  id: string;
  platform: string;
  datetime: string;
  cloudCoverPct: number;
  snowIcePct: number;
  waterPct: number;
  vegetationPct: number;
  mgrsTile: string;
  previewProxyUrl: string | null;
}

interface LiveMonitoringPayload {
  fetchedAt: string;
  sources: {
    weather: 'online' | 'error';
    airQuality: 'online' | 'error';
    seismic: 'online' | 'error';
    sentinel2: 'online' | 'error';
  };
  sectors: Record<string, LiveSectorTelemetry>;
  earthquakes: LiveEarthquakeEvent[];
  sentinelScenes: LiveSentinelScene[];
  latestClearSentinelDate: string | null;
}

const ALLOWED_SENTINEL_ID = /^S2[A-C]_[0-9]{2}[A-Z]{3}_[0-9]{8}_[0-9]_L2A$/;
const SENTINEL_THUMB_HOST = 'sentinel-cogs.s3.us-west-2.amazonaws.com';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function takeRecent24(arr: unknown): number[] {
  if (!Array.isArray(arr) || arr.length === 0) return [];
  return arr
    .map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
    .slice(-24);
}

async function fetchOpenMeteoWeather(): Promise<Record<string, LiveSectorTelemetry['weather']>> {
  const lats = LOS_BRONCES_SECTORS.map((s) => s.lat).join(',');
  const lngs = LOS_BRONCES_SECTORS.map((s) => s.lng).join(',');
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}` +
    `&current=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,snowfall,snow_depth` +
    `&hourly=temperature_2m,wind_gusts_10m,precipitation,freezing_level_height` +
    `&past_days=1&forecast_days=1&timezone=America%2FSantiago`;

  const raw = await fetchJsonWithTimeout<unknown>(url);
  const list = Array.isArray(raw) ? raw : [raw];
  const out: Record<string, LiveSectorTelemetry['weather']> = {};

  LOS_BRONCES_SECTORS.forEach((sector, idx) => {
    const entry = list[idx] as Record<string, unknown> | undefined;
    if (!entry) {
      out[sector.id] = null;
      return;
    }
    const cur = (entry.current ?? {}) as Record<string, number | undefined>;
    const hr = (entry.hourly ?? {}) as Record<string, unknown>;
    const hourlyFreezing = takeRecent24(hr.freezing_level_height);
    const currentFreezing =
      hourlyFreezing.length > 0 ? hourlyFreezing[hourlyFreezing.length - 1] : 3900;

    out[sector.id] = {
      temperatureC: Number((cur.temperature_2m ?? 0).toFixed(1)),
      windSpeedKmh: Number((cur.wind_speed_10m ?? 0).toFixed(1)),
      windGustsKmh: Number((cur.wind_gusts_10m ?? 0).toFixed(1)),
      windDirectionDeg: Math.round(cur.wind_direction_10m ?? 0),
      precipitationMm: Number((cur.precipitation ?? 0).toFixed(2)),
      snowfallCm: Number((cur.snowfall ?? 0).toFixed(2)),
      freezingLevelM: Math.round(currentFreezing),
      snowDepthM: Number((cur.snow_depth ?? 0).toFixed(2)),
      hourlyWindGusts: takeRecent24(hr.wind_gusts_10m).slice(-14),
      hourlyPrecipitation: takeRecent24(hr.precipitation).slice(-14),
      hourlyFreezingLevel: hourlyFreezing.slice(-14),
      hourlyTemperature: takeRecent24(hr.temperature_2m).slice(-14),
    };
  });

  return out;
}

async function fetchCopernicusAirQuality(): Promise<Record<string, LiveSectorTelemetry['airQuality']>> {
  const lats = LOS_BRONCES_SECTORS.map((s) => s.lat).join(',');
  const lngs = LOS_BRONCES_SECTORS.map((s) => s.lng).join(',');
  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}` +
    `&current=pm10,pm2_5,dust,sulphur_dioxide,nitrogen_dioxide,aerosol_optical_depth` +
    `&hourly=pm10,pm2_5,dust,sulphur_dioxide` +
    `&past_days=1&forecast_days=1&timezone=America%2FSantiago`;

  const raw = await fetchJsonWithTimeout<unknown>(url);
  const list = Array.isArray(raw) ? raw : [raw];
  const out: Record<string, LiveSectorTelemetry['airQuality']> = {};

  LOS_BRONCES_SECTORS.forEach((sector, idx) => {
    const entry = list[idx] as Record<string, unknown> | undefined;
    if (!entry) {
      out[sector.id] = null;
      return;
    }
    const cur = (entry.current ?? {}) as Record<string, number | undefined>;
    const hr = (entry.hourly ?? {}) as Record<string, unknown>;

    out[sector.id] = {
      pm10: Number((cur.pm10 ?? 0).toFixed(1)),
      pm25: Number((cur.pm2_5 ?? 0).toFixed(1)),
      dust: Number((cur.dust ?? 0).toFixed(1)),
      so2: Number((cur.sulphur_dioxide ?? 0).toFixed(1)),
      no2: Number((cur.nitrogen_dioxide ?? 0).toFixed(1)),
      aod: Number((cur.aerosol_optical_depth ?? 0).toFixed(2)),
      hourlyPm10: takeRecent24(hr.pm10).slice(-14),
      hourlyPm25: takeRecent24(hr.pm2_5).slice(-14),
      hourlyDust: takeRecent24(hr.dust).slice(-14),
      hourlySo2: takeRecent24(hr.sulphur_dioxide).slice(-14),
    };
  });

  return out;
}

async function fetchUsgsEarthquakes(): Promise<LiveEarthquakeEvent[]> {
  const url =
    'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson' +
    '&latitude=-33.15&longitude=-70.45&maxradiuskm=250&minmagnitude=2.5&limit=12&orderby=time';
  const raw = await fetchJsonWithTimeout<{
    features?: Array<{
      id: string;
      properties: { mag?: number; place?: string; time?: number; url?: string };
      geometry: { coordinates: [number, number, number] };
    }>;
  }>(url);

  const features = raw.features ?? [];
  return features.map((f) => {
    const [lng, lat, depth] = f.geometry.coordinates;
    const rawUrl = f.properties.url ?? '';
    const safeUrl = rawUrl.startsWith('https://earthquake.usgs.gov/')
      ? rawUrl
      : 'https://earthquake.usgs.gov/earthquakes/map/';
    return {
      id: String(f.id),
      magnitude: Number((f.properties.mag ?? 0).toFixed(1)),
      place: String(f.properties.place ?? 'Chile Central'),
      timeIso: new Date(f.properties.time ?? Date.now()).toISOString(),
      depthKm: Number((depth ?? 0).toFixed(1)),
      lat: Number(lat.toFixed(4)),
      lng: Number(lng.toFixed(4)),
      distanceToLosBroncesKm: haversineKm(lat, lng, -33.1465, -70.2830),
      distanceToLasTortolasKm: haversineKm(lat, lng, -33.1425, -70.7175),
      usgsUrl: safeUrl,
    };
  });
}

async function fetchSentinel2Passes(): Promise<LiveSentinelScene[]> {
  const stacUrl = 'https://earth-search.aws.element84.com/v1/search';

  const [latestRes, clearRes] = await Promise.all([
    fetchJsonWithTimeout<{ features?: Array<Record<string, unknown>> }>(stacUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collections: ['sentinel-2-l2a'],
        bbox: [-70.76, -33.20, -70.22, -33.10],
        limit: 3,
      }),
    }),
    fetchJsonWithTimeout<{ features?: Array<Record<string, unknown>> }>(stacUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collections: ['sentinel-2-l2a'],
        bbox: [-70.76, -33.20, -70.22, -33.10],
        query: { 'eo:cloud_cover': { lt: 35 } },
        limit: 5,
      }),
    }),
  ]);

  const combined = [...(latestRes.features ?? []), ...(clearRes.features ?? [])];
  const seen = new Set<string>();
  const scenes: LiveSentinelScene[] = [];

  for (const feat of combined) {
    const id = String(feat.id ?? '');
    if (!id || seen.has(id) || !ALLOWED_SENTINEL_ID.test(id)) continue;
    seen.add(id);

    const props = (feat.properties ?? {}) as Record<string, unknown>;
    const assets = (feat.assets ?? {}) as Record<string, { href?: string }>;
    const thumbHref = assets.thumbnail?.href;
    let previewProxyUrl: string | null = null;

    if (typeof thumbHref === 'string') {
      try {
        const parsed = new URL(thumbHref);
        if (parsed.protocol === 'https:' && parsed.hostname === SENTINEL_THUMB_HOST) {
          previewProxyUrl = `/api/sentinel-preview?sceneId=${encodeURIComponent(id)}`;
        }
      } catch {
        previewProxyUrl = null;
      }
    }

    const mgrs = `${props['mgrs:utm_zone'] ?? '19'}${props['mgrs:latitude_band'] ?? 'H'}${
      props['mgrs:grid_square'] ?? 'CD'
    }`;

    scenes.push({
      id,
      platform: String(props.platform ?? 'sentinel-2').toUpperCase(),
      datetime: String(props.datetime ?? ''),
      cloudCoverPct: Number(Number(props['eo:cloud_cover'] ?? 0).toFixed(1)),
      snowIcePct: Number(Number(props['s2:snow_ice_percentage'] ?? 0).toFixed(1)),
      waterPct: Number(Number(props['s2:water_percentage'] ?? 0).toFixed(2)),
      vegetationPct: Number(Number(props['s2:vegetation_percentage'] ?? 0).toFixed(1)),
      mgrsTile: mgrs,
      previewProxyUrl,
    });
  }

  scenes.sort((a, b) => new Date(b.datetime).getTime() - new Date(a.datetime).getTime());
  return scenes.slice(0, 6);
}

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const fetchedAt = new Date().toISOString();

    const [weatherRes, aqRes, eqRes, stacRes] = await Promise.allSettled([
      fetchOpenMeteoWeather(),
      fetchCopernicusAirQuality(),
      fetchUsgsEarthquakes(),
      fetchSentinel2Passes(),
    ]);

    const weatherMap = weatherRes.status === 'fulfilled' ? weatherRes.value : {};
    const aqMap = aqRes.status === 'fulfilled' ? aqRes.value : {};
    const earthquakes = eqRes.status === 'fulfilled' ? eqRes.value : [];
    const sentinelScenes = stacRes.status === 'fulfilled' ? stacRes.value : [];

    const sectors: Record<string, LiveSectorTelemetry> = {};
    for (const s of LOS_BRONCES_SECTORS) {
      sectors[s.id] = {
        sectorId: s.id,
        fetchedAt,
        weather: weatherMap[s.id] ?? null,
        airQuality: aqMap[s.id] ?? null,
      };
    }

    const clearScene = sentinelScenes.find((sc) => sc.cloudCoverPct < 35);

    const payload: LiveMonitoringPayload = {
      fetchedAt,
      sources: {
        weather: weatherRes.status === 'fulfilled' ? 'online' : 'error',
        airQuality: aqRes.status === 'fulfilled' ? 'online' : 'error',
        seismic: eqRes.status === 'fulfilled' ? 'online' : 'error',
        sentinel2: stacRes.status === 'fulfilled' ? 'online' : 'error',
      },
      sectors,
      earthquakes,
      sentinelScenes,
      latestClearSentinelDate: clearScene ? clearScene.datetime.slice(0, 10) : null,
    };

    // Caché en el CDN de Vercel por 5 minutos (equivale a tu CACHE_TTL_MS)
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60');
    return res.status(200).json(payload);
  } catch (error) {
    console.error('Failed to build live monitoring snapshot:', error);
    return res.status(502).json({
      error: 'No fue posible consultar las fuentes satelitales y meteorológicas en este momento.',
    });
  }
}

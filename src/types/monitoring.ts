export type SectorCategory = 'relave' | 'acopio' | 'conduccion' | 'glaciar' | 'cuenca';

export type RiskLevel = 'nominal' | 'preventiva' | 'critica';

export type AlertSeverity = 'critica' | 'preventiva' | 'observacion';

export type AlertStatus = 'activa' | 'reconocida' | 'resuelta';

export type SolutionStatus = 'recomendada' | 'en_ejecucion' | 'implementada';

export type SolutionCategory =
  | 'Geotecnia y Estabilidad'
  | 'Hidroquímica y DAR'
  | 'Control de Polvo y Glaciares'
  | 'Monitoreo Satelital'
  | 'Contención Hídrica';

export type ScenarioId =
  | 'normal'
  | 'deshielo'
  | 'viento_puelche'
  | 'sismo_cordillera'
  | 'lluvia_alta';

export type MapViewMode = 'hybrid' | 'satellite' | 'terrain' | 'earth3d';

export type ActiveTab = 'monitor' | 'satelites' | 'alertas' | 'soluciones' | 'cuenca';

export type SensorDataOrigin = 'real_live' | 'simulado_privado';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface EnvironmentalSensor {
  id: string;
  code: string;
  label: string;
  unit: string;
  value: number;
  baseline: number;
  warningThreshold: number;
  criticalThreshold: number;
  comparison: 'above' | 'below';
  decimals: number;
  source:
    | 'Copernicus CAMS (En vivo)'
    | 'Open-Meteo Cordillera (En vivo)'
    | 'USGS Sísmico (En vivo)'
    | 'InSAR Sentinel-1'
    | 'Sentinel-2 Óptico'
    | 'Piezómetro In-Situ'
    | 'Sonda Hidroquímica'
    | 'Estación MP10/Meteo';
  dataOrigin?: SensorDataOrigin;
  history: number[];
}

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

export interface LiveMonitoringPayload {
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

export interface MonitoredSector {
  id: string;
  code: string;
  name: string;
  shortName: string;
  category: SectorCategory;
  commune: string;
  elevationM: number;
  areaHa: number;
  center: LatLngPoint;
  camera2D: {
    zoom: number;
  };
  camera3D: {
    altitude: number;
    range: number;
    tilt: number;
    heading: number;
  };
  polygon: LatLngPoint[];
  influenceRadiusM: number;
  summary: string;
  environmentalRisks: string[];
  sensors: EnvironmentalSensor[];
  lastSatellitePass: string;
  liveWeather?: LiveSectorTelemetry['weather'];
  liveAirQuality?: LiveSectorTelemetry['airQuality'];
}

export interface GeospatialCorridor {
  id: string;
  name: string;
  type: 'hidrico' | 'mineroducto';
  description: string;
  color: string;
  path: LatLngPoint[];
}

export interface EarlyWarningAlert {
  id: string;
  sectorId: string;
  sectorName: string;
  severity: AlertSeverity;
  category: string;
  title: string;
  detail: string;
  metricSummary: string;
  regulatoryRef: string;
  detectedAt: string;
  status: AlertStatus;
  coordinates: LatLngPoint;
  recommendedSolutionIds: string[];
  operatorNotes?: string;
  isManual?: boolean;
  isLiveReal?: boolean;
}

export interface PreventiveSolution {
  id: string;
  code: string;
  title: string;
  sectorIds: string[];
  hazardType: string;
  category: SolutionCategory;
  engineeringAction: string;
  monitoringVerification: string;
  expectedRiskReductionPct: number;
  implementationHorizon: string;
  status: SolutionStatus;
  isCustom?: boolean;
}

export interface EnvironmentalScenario {
  id: ScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  meteoSummary: string;
  multipliers: Record<string, number>;
}

export interface MapLayerVisibility {
  tailingsAndDumps: boolean;
  hydroCorridors: boolean;
  influenceZones: boolean;
  glacierBuffers: boolean;
  sensorStations: boolean;
  earthquakesUsgs: boolean;
  nasaGibsOrbital: boolean;
}

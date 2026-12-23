import type {
  EarlyWarningAlert,
  EnvironmentalSensor,
  LiveMonitoringPayload,
  MonitoredSector,
  PreventiveSolution,
  RiskLevel,
} from '../types/monitoring';

export function evaluateSensorLevel(sensor: EnvironmentalSensor): RiskLevel {
  if (sensor.comparison === 'above') {
    if (sensor.value >= sensor.criticalThreshold) return 'critica';
    if (sensor.value >= sensor.warningThreshold) return 'preventiva';
    return 'nominal';
  }
  if (sensor.value <= sensor.criticalThreshold) return 'critica';
  if (sensor.value <= sensor.warningThreshold) return 'preventiva';
  return 'nominal';
}

export function getSectorMitigationFactor(
  sectorId: string,
  solutions: PreventiveSolution[]
): number {
  let totalReduction = 0;
  for (const sol of solutions ?? []) {
    if (!Array.isArray(sol.sectorIds) || !sol.sectorIds.includes(sectorId)) continue;
    if (sol.status === 'implementada') {
      totalReduction += sol.expectedRiskReductionPct;
    } else if (sol.status === 'en_ejecucion') {
      totalReduction += sol.expectedRiskReductionPct * 0.45;
    }
  }
  return Math.min(0.45, totalReduction / 100);
}

function safeHistory(arr: unknown, fallbackValue: number): number[] {
  return Array.isArray(arr) && arr.length >= 2 ? arr : [fallbackValue, fallbackValue];
}

function buildRealSensorsForSector(
  sector: MonitoredSector,
  livePayload: LiveMonitoringPayload
): EnvironmentalSensor[] {
  const liveSector = livePayload?.sectors?.[sector.id];
  if (!liveSector) return [];

  const realSensors: EnvironmentalSensor[] = [];
  const aq = liveSector.airQuality;
  const wx = liveSector.weather;
  const hy = liveSector.hydrology;

  if (aq) {
    realSensors.push({
      id: `live-${sector.id}-pm10`,
      code: 'CAMS-PM10',
      label: 'Material Particulado MP10 (Satelital CAMS)',
      unit: 'µg/m³',
      value: aq.pm10 ?? 0,
      baseline: aq.pm10 ?? 0,
      warningThreshold: 100,
      criticalThreshold: 150,
      comparison: 'above',
      decimals: 1,
      source: 'Copernicus CAMS (En vivo)',
      dataOrigin: 'real_live',
      history: safeHistory(aq.hourlyPm10, aq.pm10 ?? 0),
    });

    realSensors.push({
      id: `live-${sector.id}-pm25`,
      code: 'CAMS-PM25',
      label: 'Material Particulado Fino MP2.5',
      unit: 'µg/m³',
      value: aq.pm25 ?? 0,
      baseline: aq.pm25 ?? 0,
      warningThreshold: 35,
      criticalThreshold: 50,
      comparison: 'above',
      decimals: 1,
      source: 'Copernicus CAMS (En vivo)',
      dataOrigin: 'real_live',
      history: safeHistory(aq.hourlyPm25, aq.pm25 ?? 0),
    });

    realSensors.push({
      id: `live-${sector.id}-dust`,
      code: 'CAMS-DUST',
      label: 'Polvo Mineral en Suspensión',
      unit: 'µg/m³',
      value: aq.dust ?? 0,
      baseline: aq.dust ?? 0,
      warningThreshold: 45,
      criticalThreshold: 80,
      comparison: 'above',
      decimals: 1,
      source: 'Copernicus CAMS (En vivo)',
      dataOrigin: 'real_live',
      history: safeHistory(aq.hourlyDust, aq.dust ?? 0),
    });

    if (sector.category === 'relave' || sector.category === 'acopio' || sector.category === 'cuenca') {
      realSensors.push({
        id: `live-${sector.id}-so2`,
        code: 'CAMS-SO2',
        label: 'Dióxido de Azufre SO₂ (Atmosférico)',
        unit: 'µg/m³',
        value: aq.so2 ?? 0,
        baseline: aq.so2 ?? 0,
        warningThreshold: 60,
        criticalThreshold: 120,
        comparison: 'above',
        decimals: 1,
        source: 'Copernicus CAMS (En vivo)',
        dataOrigin: 'real_live',
        history: safeHistory(aq.hourlySo2, aq.so2 ?? 0),
      });
    }
  }

  if (wx) {
    realSensors.push({
      id: `live-${sector.id}-wind`,
      code: 'MET-VNT',
      label: 'Viento Sostenido 10m (Dispersión Eólica)',
      unit: 'km/h',
      value: wx.windSpeedKmh ?? 0,
      baseline: wx.windSpeedKmh ?? 0,
      warningThreshold: 35,
      criticalThreshold: 55,
      comparison: 'above',
      decimals: 1,
      source: 'Open-Meteo Cordillera (En vivo)',
      dataOrigin: 'real_live',
      history: safeHistory(wx.hourlyWindSpeed, wx.windSpeedKmh ?? 0),
    });

    if (sector.elevationM >= 2500 || sector.category === 'cuenca') {
      realSensors.push({
        id: `live-${sector.id}-iso0`,
        code: 'MET-ISO0',
        label: 'Isoterma 0°C Real (Riesgo Deshielo/DAR)',
        unit: 'msnm',
        value: wx.freezingLevelM ?? 3900,
        baseline: wx.freezingLevelM ?? 3900,
        warningThreshold: 3800,
        criticalThreshold: 4300,
        comparison: 'above',
        decimals: 0,
        source: 'Open-Meteo Cordillera (En vivo)',
        dataOrigin: 'real_live',
        history: safeHistory(wx.hourlyFreezingLevel, wx.freezingLevelM ?? 3900),
      });
    }
  }

  if (hy && (sector.category === 'cuenca' || sector.category === 'relave' || sector.category === 'acopio' || sector.category === 'conduccion')) {
    const meanVal = hy.meanDischargeM3s ?? hy.riverDischargeM3s ?? 0;
    const warnQ = Number(Math.max(meanVal * 1.45, 2.5).toFixed(2));
    const critQ = Number(Math.max(meanVal * 2.1, 5.0).toFixed(2));
    realSensors.push({
      id: `live-${sector.id}-glofas`,
      code: 'GLOFAS-Q',
      label: 'Caudal Hidrológico Cuenca (GloFAS)',
      unit: 'm³/s',
      value: hy.riverDischargeM3s ?? 0,
      baseline: meanVal,
      warningThreshold: warnQ,
      criticalThreshold: critQ,
      comparison: 'above',
      decimals: 2,
      source: 'Copernicus GloFAS Hidrología (En vivo)',
      dataOrigin: 'real_live',
      history: safeHistory(hy.dailyDischarge, hy.riverDischargeM3s ?? 0),
    });
  }

  return realSensors;
}

export function hydrateLiveSectors(
  baseSectors: MonitoredSector[],
  livePayload: LiveMonitoringPayload | null
): MonitoredSector[] {
  const scenes = Array.isArray(livePayload?.sentinelScenes) ? livePayload.sentinelScenes : [];
  const latestScene = scenes[0];
  const latestPassLabel = latestScene?.datetime
    ? `${latestScene.platform || 'SENTINEL-2'} · ${new Date(latestScene.datetime).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: 'short',
      })} (${latestScene.cloudCoverPct ?? 0}% nubes)`
    : null;

  return (baseSectors ?? []).map((sector) => {
    const liveSectorData = livePayload?.sectors?.[sector.id];
    const realSensors = livePayload ? buildRealSensorsForSector(sector, livePayload) : [];

    return {
      ...sector,
      lastSatellitePass: latestPassLabel ?? sector.lastSatellitePass,
      liveWeather: liveSectorData?.weather ?? undefined,
      liveAirQuality: liveSectorData?.airQuality ?? undefined,
      liveHydrology: liveSectorData?.hydrology ?? undefined,
      sensors: realSensors,
    };
  });
}

export function evaluateSectorRisk(sector: MonitoredSector): {
  level: RiskLevel;
  exceededCount: number;
  criticalCount: number;
  maxThresholdRatio: number;
} {
  let criticalCount = 0;
  let warningCount = 0;
  let maxRatio = 0;

  for (const sensor of sector?.sensors ?? []) {
    const level = evaluateSensorLevel(sensor);
    if (level === 'critica') criticalCount += 1;
    else if (level === 'preventiva') warningCount += 1;

    const ratio =
      sensor.comparison === 'above'
        ? sensor.value / sensor.criticalThreshold
        : sensor.criticalThreshold / Math.max(sensor.value, 0.01);
    if (ratio > maxRatio) maxRatio = ratio;
  }

  const level: RiskLevel =
    criticalCount > 0 ? 'critica' : warningCount > 0 ? 'preventiva' : 'nominal';

  return {
    level,
    exceededCount: criticalCount + warningCount,
    criticalCount,
    maxThresholdRatio: Math.min(1.4, maxRatio),
  };
}

export function buildRealLiveAlerts(
  sectors: MonitoredSector[],
  livePayload: LiveMonitoringPayload | null,
  solutions: PreventiveSolution[]
): EarlyWarningAlert[] {
  if (!livePayload) return [];

  const liveAlerts: EarlyWarningAlert[] = [];
  const fetchedDate = livePayload.fetchedAt ? new Date(livePayload.fetchedAt) : new Date();
  const timeStr = fetchedDate.toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const safeEarthquakes = Array.isArray(livePayload.earthquakes) ? livePayload.earthquakes : [];
  const safeNaturalEvents = Array.isArray(livePayload.naturalEvents) ? livePayload.naturalEvents : [];
  const safeSectors = Array.isArray(sectors) ? sectors : [];
  const safeSolutions = Array.isArray(solutions) ? solutions : [];

  // 1. Real USGS Seismic Early Warnings near Los Bronces / Las Tórtolas
  for (const eq of safeEarthquakes.slice(0, 6)) {
    const distLB = Number(eq.distanceToLosBroncesKm ?? 999);
    const distLT = Number(eq.distanceToLasTortolasKm ?? 999);
    const mag = Number(eq.magnitude ?? 0);
    const minDist = Math.min(distLB, distLT);
    const nearTortolas = distLT <= distLB;
    const isCritical = mag >= 5.0 && minDist <= 180;
    const isPreventive =
      (mag >= 4.0 && minDist <= 160) || (mag >= 3.2 && minDist <= 85);

    if (!isCritical && !isPreventive) continue;

    const targetSectorId = nearTortolas ? 'las-tortolas' : 'botadero-donoso';
    const targetSectorName = nearTortolas
      ? 'Tranque de Relaves Las Tórtolas'
      : 'Rajo Los Bronces y Botadero Donoso II';

    const eqDateStr = eq.timeIso
      ? new Date(eq.timeIso).toLocaleString('es-CL', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : timeStr;

    liveAlerts.push({
      id: `live-usgs-${eq.id}`,
      sectorId: targetSectorId,
      sectorName: targetSectorName,
      severity: isCritical ? 'critica' : 'preventiva',
      category: 'Sismicidad Real · USGS',
      title: `Sismo M${mag.toFixed(1)} detectado a ${minDist} km (${eq.place || 'Chile Central'})`,
      detail: `Evento sísmico real registrado por USGS a ${eq.depthKm ?? 0} km de profundidad (${distLT} km de Las Tórtolas y ${distLB} km de Los Bronces). Se recomienda protocolo de verificación geotécnica de muros y drenes.`,
      metricSummary: `M${mag.toFixed(1)} · Prof. ${eq.depthKm ?? 0} km · Dist. ${minDist} km`,
      regulatoryRef: 'DS 248 SERNAGEOMIN (Inspección Post-Sísmica)',
      detectedAt: `USGS Real · ${eqDateStr}`,
      status: 'activa',
      coordinates: { lat: eq.lat ?? -33.145, lng: eq.lng ?? -70.285 },
      recommendedSolutionIds: ['sol-radar-ssr-insar', 'sol-pozos-abatimiento'],
      isLiveReal: true,
    });
  }

  // 2. Real Copernicus CAMS / Alpine Meteorology / Copernicus GloFAS threshold exceedances
  for (const sector of safeSectors) {
    const realExceeded = (sector.sensors ?? []).filter(
      (s) => evaluateSensorLevel(s) !== 'nominal'
    );
    if (realExceeded.length === 0) continue;

    const hasCrit = realExceeded.some((s) => evaluateSensorLevel(s) === 'critica');
    const primary = realExceeded[0];
    const matchingSols = safeSolutions
      .filter((s) => Array.isArray(s.sectorIds) && s.sectorIds.includes(sector.id))
      .slice(0, 2)
      .map((s) => s.id);

    liveAlerts.push({
      id: `live-env-${sector.id}-${primary.code}`,
      sectorId: sector.id,
      sectorName: sector.name,
      severity: hasCrit ? 'critica' : 'preventiva',
      category: `Anomalía Real · ${primary.source}`,
      title: `${primary.label} en nivel ${hasCrit ? 'crítico' : 'preventivo'} (${primary.value.toFixed(primary.decimals)} ${primary.unit})`,
      detail: `Medición satelital/hidrometeorológica real sobre ${sector.name}. Supera el umbral ${
        hasCrit ? 'crítico' : 'preventivo'
      } configurado (${hasCrit ? primary.criticalThreshold : primary.warningThreshold} ${primary.unit}).`,
      metricSummary: realExceeded
        .slice(0, 3)
        .map((s) => `${s.code}: ${s.value.toFixed(s.decimals)} ${s.unit}`)
        .join(' · '),
      regulatoryRef:
        primary.code === 'MET-ISO0'
          ? 'Alerta Deshielo / DAR Cordillera'
          : primary.code === 'GLOFAS-Q'
          ? 'Vigilancia Hidrológica Cuenca / DGA'
          : 'DS 59 MP10 / DS 12 MP2.5 / Plan Glaciares',
      detectedAt: `En vivo · ${timeStr} CLT`,
      status: 'activa',
      coordinates: sector.center,
      recommendedSolutionIds: matchingSols,
      isLiveReal: true,
    });
  }

  // 3. Real NASA EONET active natural hazards in Central Chile
  for (const ev of safeNaturalEvents.slice(0, 5)) {
    const evDateStr = ev.dateIso
      ? new Date(ev.dateIso).toLocaleDateString('es-CL', {
          day: '2-digit',
          month: 'short',
        })
      : timeStr;
    const dist = Number(ev.distanceToLosBroncesKm ?? 100);
    liveAlerts.push({
      id: `live-eonet-${ev.id}`,
      sectorId: 'botadero-donoso',
      sectorName: 'Zona Central / Entorno Los Bronces',
      severity: dist <= 60 ? 'critica' : 'observacion',
      category: `NASA EONET · ${ev.category || 'Evento Natural'}`,
      title: `${ev.title || 'Evento natural activo'} (${dist} km de Los Bronces)`,
      detail: `Evento natural activo reportado por el sistema satelital NASA EONET en Chile Central. Verificar posible impacto en calidad del aire, accesos o estabilidad de cuencas.`,
      metricSummary: `NASA EONET · ${ev.category || 'Evento'} · Dist. ${dist} km`,
      regulatoryRef: 'Vigilancia Satelital NASA EONET',
      detectedAt: `NASA Real · ${evDateStr}`,
      status: 'activa',
      coordinates: { lat: ev.lat ?? -33.145, lng: ev.lng ?? -70.285 },
      recommendedSolutionIds: ['sol-fitoestabilizacion-polimero', 'sol-canales-contorno'],
      isLiveReal: true,
    });
  }

  return liveAlerts;
}

export function getGoogleEarthUrl(sector: MonitoredSector): string {
  const { lat, lng } = sector.center;
  const { altitude, range, heading, tilt } = sector.camera3D;
  return `https://earth.google.com/web/@${lat.toFixed(5)},${lng.toFixed(
    5
  )},${altitude}a,${range}d,35y,${heading}h,${tilt}t,0r`;
}

export function detectWebGL2Support(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function riskLabelEs(level: RiskLevel): string {
  switch (level) {
    case 'critica':
      return 'Alerta Crítica';
    case 'preventiva':
      return 'Preventiva';
    default:
      return 'Nominal';
  }
}

export function sectorCategoryLabelEs(category: MonitoredSector['category']): string {
  switch (category) {
    case 'relave':
      return 'Depósito de Relaves';
    case 'acopio':
      return 'Acopio / Botadero';
    case 'conduccion':
      return 'Conducción Relaves';
    case 'glaciar':
      return 'Entorno Glaciar';
    case 'cuenca':
      return 'Cuenca Receptora';
  }
}

export function riskColorHex(level: RiskLevel): string {
  switch (level) {
    case 'critica':
      return '#EF4444';
    case 'preventiva':
      return '#F59E0B';
    default:
      return '#10B981';
  }
}

export function windCompassEs(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}

export function exportAlertsToCsv(alerts: EarlyWarningAlert[]): void {
  const headers = [
    'ID',
    'Origen',
    'Sector',
    'Severidad',
    'Estado',
    'Categoria',
    'Titulo',
    'Indicadores',
    'Normativa',
    'Latitud',
    'Longitud',
    'Detectada',
  ];
  const rows = alerts.map((a) => [
    a.id,
    a.isLiveReal ? 'Fuente Real En Vivo' : 'Registro Equipo / Terreno',
    a.sectorName,
    a.severity,
    a.status,
    a.category,
    a.title,
    a.metricSummary,
    a.regulatoryRef,
    a.coordinates.lat.toFixed(5),
    a.coordinates.lng.toFixed(5),
    a.detectedAt,
  ]);
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `geovigia-los-bronces-alertas-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

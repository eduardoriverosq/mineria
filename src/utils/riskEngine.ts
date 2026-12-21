import type {
  AlertSeverity,
  EarlyWarningAlert,
  EnvironmentalScenario,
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
  for (const sol of solutions) {
    if (!sol.sectorIds.includes(sectorId)) continue;
    if (sol.status === 'implementada') {
      totalReduction += sol.expectedRiskReductionPct;
    } else if (sol.status === 'en_ejecucion') {
      totalReduction += sol.expectedRiskReductionPct * 0.45;
    }
  }
  return Math.min(0.45, totalReduction / 100);
}

function buildRealSensorsForSector(
  sector: MonitoredSector,
  livePayload: LiveMonitoringPayload
): EnvironmentalSensor[] {
  const liveSector = livePayload.sectors[sector.id];
  if (!liveSector) return [];

  const realSensors: EnvironmentalSensor[] = [];
  const aq = liveSector.airQuality;
  const wx = liveSector.weather;

  if (aq) {
    realSensors.push({
      id: `live-${sector.id}-pm10`,
      code: 'CAMS-PM10',
      label: 'Material Particulado MP10 (Satelital CAMS)',
      unit: 'µg/m³',
      value: aq.pm10,
      baseline: aq.pm10,
      warningThreshold: 100,
      criticalThreshold: 150,
      comparison: 'above',
      decimals: 1,
      source: 'Copernicus CAMS (En vivo)',
      dataOrigin: 'real_live',
      history: aq.hourlyPm10.length >= 2 ? aq.hourlyPm10 : [aq.pm10, aq.pm10],
    });

    realSensors.push({
      id: `live-${sector.id}-dust`,
      code: 'CAMS-DUST',
      label: 'Polvo Mineral en Suspensión',
      unit: 'µg/m³',
      value: aq.dust,
      baseline: aq.dust,
      warningThreshold: 45,
      criticalThreshold: 80,
      comparison: 'above',
      decimals: 1,
      source: 'Copernicus CAMS (En vivo)',
      dataOrigin: 'real_live',
      history: aq.hourlyDust.length >= 2 ? aq.hourlyDust : [aq.dust, aq.dust],
    });

    if (sector.category === 'relave' || sector.category === 'acopio' || sector.category === 'cuenca') {
      realSensors.push({
        id: `live-${sector.id}-so2`,
        code: 'CAMS-SO2',
        label: 'Dióxido de Azufre SO₂ (Atmosférico)',
        unit: 'µg/m³',
        value: aq.so2,
        baseline: aq.so2,
        warningThreshold: 60,
        criticalThreshold: 120,
        comparison: 'above',
        decimals: 1,
        source: 'Copernicus CAMS (En vivo)',
        dataOrigin: 'real_live',
        history: aq.hourlySo2.length >= 2 ? aq.hourlySo2 : [aq.so2, aq.so2],
      });
    }
  }

  if (wx) {
    realSensors.push({
      id: `live-${sector.id}-gusts`,
      code: 'MET-VNT',
      label: 'Ráfagas de Viento (Dispersión Eólica)',
      unit: 'km/h',
      value: wx.windGustsKmh,
      baseline: wx.windGustsKmh,
      warningThreshold: 40,
      criticalThreshold: 60,
      comparison: 'above',
      decimals: 1,
      source: 'Open-Meteo Cordillera (En vivo)',
      dataOrigin: 'real_live',
      history: wx.hourlyWindGusts.length >= 2 ? wx.hourlyWindGusts : [wx.windGustsKmh, wx.windGustsKmh],
    });

    if (sector.elevationM >= 2500 || sector.category === 'cuenca') {
      realSensors.push({
        id: `live-${sector.id}-iso0`,
        code: 'MET-ISO0',
        label: 'Isoterma 0°C Real (Riesgo Deshielo/DAR)',
        unit: 'msnm',
        value: wx.freezingLevelM,
        baseline: wx.freezingLevelM,
        warningThreshold: 3800,
        criticalThreshold: 4300,
        comparison: 'above',
        decimals: 0,
        source: 'Open-Meteo Cordillera (En vivo)',
        dataOrigin: 'real_live',
        history:
          wx.hourlyFreezingLevel.length >= 2
            ? wx.hourlyFreezingLevel
            : [wx.freezingLevelM, wx.freezingLevelM],
      });
    }
  }

  return realSensors;
}

export function applyScenarioAndMitigation(
  baseSectors: MonitoredSector[],
  scenario: EnvironmentalScenario,
  solutions: PreventiveSolution[],
  liveJitterSeed: number,
  livePayload: LiveMonitoringPayload | null
): MonitoredSector[] {
  const latestScene = livePayload?.sentinelScenes?.[0];
  const latestPassLabel = latestScene
    ? `${latestScene.platform} · ${new Date(latestScene.datetime).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: 'short',
      })} (${latestScene.cloudCoverPct}% nubes)`
    : null;

  return baseSectors.map((sector, sIdx) => {
    const mitigation = getSectorMitigationFactor(sector.id, solutions);
    const liveSectorData = livePayload?.sectors[sector.id];

    // 1. Real live satellite & atmospheric sensors (only modified if user explicitly activates a stress-test scenario)
    const realSensors = livePayload
      ? buildRealSensorsForSector(sector, livePayload).map((rs) => {
          if (scenario.id === 'normal') return rs;
          let factor = 1;
          if (scenario.id === 'viento_puelche' && (rs.code === 'MET-VNT' || rs.code === 'CAMS-PM10' || rs.code === 'CAMS-DUST')) {
            factor = 1.65;
          } else if (scenario.id === 'deshielo' && rs.code === 'MET-ISO0') {
            factor = 1.18;
          } else if (scenario.id === 'lluvia_alta' && rs.code === 'MET-ISO0') {
            factor = 1.12;
          }
          if (factor === 1) return rs;
          const stressed = Number((rs.value * factor * (1 - mitigation * 0.5)).toFixed(rs.decimals));
          return {
            ...rs,
            value: stressed,
            history: [...rs.history.slice(0, -1), stressed],
          };
        })
      : [];

    // 2. Private mine-internal sensors (marked transparently as simulado_privado)
    const privateSensors: EnvironmentalSensor[] = sector.sensors
      .filter((s) => !(livePayload && (s.id === 'lt-mp10' || s.id === 'bd-mp10')))
      .map((sensor, mIdx) => {
        const scenarioMult = scenario.multipliers[sensor.id] ?? 1;
        const rawScenarioVal = sensor.baseline * scenarioMult;

        let mitigatedVal = rawScenarioVal;
        if (sensor.comparison === 'above') {
          const excess = Math.max(0, rawScenarioVal - sensor.baseline * 0.72);
          mitigatedVal = rawScenarioVal - excess * mitigation;
        } else {
          const safeTarget = Math.max(sensor.warningThreshold * 1.08, sensor.baseline * 1.05);
          const deficit = Math.max(0, safeTarget - rawScenarioVal);
          mitigatedVal = rawScenarioVal + deficit * mitigation;
        }

        const wave = Math.sin(liveJitterSeed * 0.7 + sIdx * 1.9 + mIdx * 2.3) * 0.012;
        const finalValue = Math.max(0, mitigatedVal * (1 + wave));

        const nextHistory = [
          ...sensor.history.slice(0, -1),
          Number(finalValue.toFixed(sensor.decimals)),
        ];

        return {
          ...sensor,
          dataOrigin: 'simulado_privado',
          value: Number(finalValue.toFixed(sensor.decimals)),
          history: nextHistory,
        };
      });

    return {
      ...sector,
      lastSatellitePass: latestPassLabel ?? sector.lastSatellitePass,
      liveWeather: liveSectorData?.weather ?? undefined,
      liveAirQuality: liveSectorData?.airQuality ?? undefined,
      sensors: [...realSensors, ...privateSensors],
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

  for (const sensor of sector.sensors) {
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
  const timeStr = new Date(livePayload.fetchedAt).toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  // 1. Real USGS Seismic Early Warnings near Los Bronces / Las Tórtolas
  for (const eq of livePayload.earthquakes.slice(0, 5)) {
    const minDist = Math.min(eq.distanceToLosBroncesKm, eq.distanceToLasTortolasKm);
    const nearTortolas = eq.distanceToLasTortolasKm <= eq.distanceToLosBroncesKm;
    const isCritical = eq.magnitude >= 5.0 && minDist <= 180;
    const isPreventive =
      (eq.magnitude >= 4.0 && minDist <= 160) || (eq.magnitude >= 3.2 && minDist <= 85);

    if (!isCritical && !isPreventive) continue;

    const targetSectorId = nearTortolas ? 'las-tortolas' : 'botadero-donoso';
    const targetSectorName = nearTortolas
      ? 'Tranque de Relaves Las Tórtolas'
      : 'Rajo Los Bronces y Botadero Donoso II';

    const eqDateStr = new Date(eq.timeIso).toLocaleString('es-CL', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

    liveAlerts.push({
      id: `live-usgs-${eq.id}`,
      sectorId: targetSectorId,
      sectorName: targetSectorName,
      severity: isCritical ? 'critica' : 'preventiva',
      category: 'Sismicidad Real · USGS',
      title: `Sismo M${eq.magnitude.toFixed(1)} detectado a ${minDist} km (${eq.place})`,
      detail: `Evento sísmico real registrado por USGS a ${eq.depthKm} km de profundidad (${eq.distanceToLasTortolasKm} km de Las Tórtolas y ${eq.distanceToLosBroncesKm} km de Los Bronces). Se recomienda protocolo de verificación geotécnica de muros y piezómetros.`,
      metricSummary: `M${eq.magnitude.toFixed(1)} · Prof. ${eq.depthKm} km · Dist. ${minDist} km`,
      regulatoryRef: 'DS 248 SERNAGEOMIN (Inspección Post-Sísmica)',
      detectedAt: `USGS Real · ${eqDateStr}`,
      status: 'activa',
      coordinates: { lat: eq.lat, lng: eq.lng },
      recommendedSolutionIds: ['sol-radar-ssr-insar', 'sol-pozos-abatimiento'],
      isLiveReal: true,
    });
  }

  // 2. Real Copernicus CAMS / Alpine Meteorology threshold exceedances
  for (const sector of sectors) {
    const realExceeded = sector.sensors.filter(
      (s) => s.dataOrigin === 'real_live' && evaluateSensorLevel(s) !== 'nominal'
    );
    if (realExceeded.length === 0) continue;

    const hasCrit = realExceeded.some((s) => evaluateSensorLevel(s) === 'critica');
    const primary = realExceeded[0];
    const matchingSols = solutions
      .filter((s) => s.sectorIds.includes(sector.id))
      .slice(0, 2)
      .map((s) => s.id);

    liveAlerts.push({
      id: `live-env-${sector.id}-${primary.code}`,
      sectorId: sector.id,
      sectorName: sector.name,
      severity: hasCrit ? 'critica' : 'preventiva',
      category: `Telemetría Real · ${primary.source}`,
      title: `${primary.label} en nivel ${hasCrit ? 'crítico' : 'preventivo'} (${primary.value.toFixed(primary.decimals)} ${primary.unit})`,
      detail: `Medición satelital/meteorológica en tiempo real sobre ${sector.name}. Supera el umbral ${
        hasCrit ? 'crítico' : 'preventivo'
      } configurado (${hasCrit ? primary.criticalThreshold : primary.warningThreshold} ${primary.unit}).`,
      metricSummary: realExceeded
        .slice(0, 2)
        .map((s) => `${s.code}: ${s.value.toFixed(s.decimals)} ${s.unit}`)
        .join(' · '),
      regulatoryRef:
        primary.code === 'MET-ISO0'
          ? 'Alerta Deshielo / DAR Cordillera'
          : 'DS 59 MP10 / Plan Protección Glaciar',
      detectedAt: `En vivo · ${timeStr} CLT`,
      status: 'activa',
      coordinates: sector.center,
      recommendedSolutionIds: matchingSols,
      isLiveReal: true,
    });
  }

  return liveAlerts;
}

export function buildDynamicScenarioAlerts(
  sectors: MonitoredSector[],
  scenario: EnvironmentalScenario,
  solutions: PreventiveSolution[]
): EarlyWarningAlert[] {
  if (scenario.id === 'normal') return [];

  const generated: EarlyWarningAlert[] = [];
  const nowStr = new Date().toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  for (const sector of sectors) {
    const criticalSensors = sector.sensors.filter(
      (s) => evaluateSensorLevel(s) === 'critica'
    );
    const warningSensors = sector.sensors.filter(
      (s) => evaluateSensorLevel(s) === 'preventiva'
    );

    const triggered = criticalSensors.length > 0 ? criticalSensors : warningSensors;
    if (triggered.length === 0) continue;

    const severity: AlertSeverity =
      criticalSensors.length > 0 ? 'critica' : 'preventiva';
    const primary = triggered[0];
    const matchingSolutions = solutions
      .filter((sol) => sol.sectorIds.includes(sector.id))
      .map((sol) => sol.id);

    generated.push({
      id: `sim-${scenario.id}-${sector.id}`,
      sectorId: sector.id,
      sectorName: sector.name,
      severity,
      category: `Simulación ${scenario.shortLabel} · ${primary.source}`,
      title:
        severity === 'critica'
          ? `Umbral crítico superado: ${primary.label}`
          : `Desviación preventiva detectada: ${primary.label}`,
      detail: `Bajo escenario simulado "${scenario.label}", el sensor ${primary.code} registra ${primary.value.toFixed(
        primary.decimals
      )} ${primary.unit} (umbral ${
        severity === 'critica' ? 'crítico' : 'preventivo'
      }: ${
        severity === 'critica'
          ? primary.criticalThreshold
          : primary.warningThreshold
      } ${primary.unit}).`,
      metricSummary: triggered
        .slice(0, 2)
        .map((s) => `${s.label.split(' ')[0]} ${s.value.toFixed(s.decimals)} ${s.unit}`)
        .join(' · '),
      regulatoryRef:
        sector.category === 'relave'
          ? 'DS 248 SERNAGEOMIN'
          : sector.category === 'glaciar'
          ? 'Plan Protección Glaciar SMA'
          : 'NCh 1333 / DGA',
      detectedAt: `Simulación · ${nowStr} CLT`,
      status: 'activa',
      coordinates: sector.center,
      recommendedSolutionIds: matchingSolutions.slice(0, 2),
    });
  }

  return generated;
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
    a.isLiveReal ? 'Fuente Real En Vivo' : a.isManual ? 'Reporte Manual' : 'Modelo / Referencia',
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

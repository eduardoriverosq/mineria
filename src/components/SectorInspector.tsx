import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import type {
  MonitoredSector,
  PreventiveSolution,
  RiskLevel,
  SolutionStatus,
} from '../types/monitoring';
import {
  evaluateSectorRisk,
  evaluateSensorLevel,
  getGoogleEarthUrl,
  riskLabelEs,
  sectorCategoryLabelEs,
  windCompassEs,
} from '../utils/riskEngine';
import { TelemetryChart } from './TelemetryChart';

interface SectorInspectorProps {
  sector: MonitoredSector;
  allSectors: MonitoredSector[];
  onSelectSector: (sectorId: string) => void;
  solutions: PreventiveSolution[];
  canEdit?: boolean;
  onUpdateSolutionStatus: (solutionId: string, nextStatus: SolutionStatus) => void;
  onOpen3DForSector: (sectorId: string) => void;
  onOpenSolutionsTab: () => void;
}

function RiskTextIndicator({ level }: { level: RiskLevel }) {
  if (level === 'critica') {
    return (
      <span className="text-xs font-mono font-medium text-red-400 whitespace-nowrap">
        ✖ {riskLabelEs(level)}
      </span>
    );
  }
  if (level === 'preventiva') {
    return (
      <span className="text-xs font-mono font-medium text-amber-400 whitespace-nowrap">
        ▲ {riskLabelEs(level)}
      </span>
    );
  }
  return (
    <span className="text-xs font-mono font-medium text-emerald-400 whitespace-nowrap">
      ● {riskLabelEs(level)}
    </span>
  );
}

export function SectorInspector({
  sector,
  allSectors,
  onSelectSector,
  solutions,
  canEdit = false,
  onUpdateSolutionStatus,
  onOpen3DForSector,
  onOpenSolutionsTab,
}: SectorInspectorProps) {
  const safeSensors = useMemo(
    () => (Array.isArray(sector?.sensors) ? sector.sensors : []),
    [sector?.sensors]
  );

  const [selectedSensorId, setSelectedSensorId] = useState(safeSensors[0]?.id ?? '');

  useEffect(() => {
    if (!safeSensors.some((s) => s.id === selectedSensorId)) {
      setSelectedSensorId(safeSensors[0]?.id ?? '');
    }
  }, [sector?.id, safeSensors, selectedSensorId]);

  const activeSensor = useMemo(
    () => safeSensors.find((s) => s.id === selectedSensorId) ?? safeSensors[0],
    [safeSensors, selectedSensorId]
  );

  const sectorRisk = useMemo(() => evaluateSectorRisk(sector), [sector]);

  const sectorSolutions = useMemo(
    () =>
      (Array.isArray(solutions) ? solutions : []).filter(
        (sol) => Array.isArray(sol.sectorIds) && sol.sectorIds.includes(sector?.id)
      ),
    [solutions, sector?.id]
  );

  return (
    <aside className="w-full lg:w-[410px] xl:w-[440px] shrink-0 bg-[#0B111B] border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col h-full overflow-y-auto">
      {/* Sector Quick Selector Strip */}
      <div className="px-4 py-3 border-b border-slate-800/90">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-400">Sectores Monitoreados</span>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {allSectors.length} zonas activas
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {allSectors.map((item) => {
            const r = evaluateSectorRisk(item);
            const active = item.id === sector.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSector(item.id)}
                className={`px-2.5 py-2 rounded-md text-left border transition-colors ${
                  active
                    ? 'bg-slate-800/90 border-cyan-500/60 text-slate-100'
                    : 'bg-[#080C12]/70 border-slate-800/80 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium truncate">{item.shortName}</span>
                  <span
                    className={`text-[10px] font-mono shrink-0 ${
                      r.level === 'critica'
                        ? 'text-red-400'
                        : r.level === 'preventiva'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {r.level === 'critica' ? '✖' : r.level === 'preventiva' ? '▲' : '●'}
                  </span>
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
                  {item.code} · {item.elevationM.toLocaleString('es-CL')} m
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Sector Identity */}
      <div className="px-4 py-4 border-b border-slate-800/90 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-400 truncate">
              {sector.code} · {sectorCategoryLabelEs(sector.category)}
            </p>
            <h2 className="text-base font-semibold text-slate-100 leading-snug mt-0.5">
              {sector.name}
            </h2>
          </div>
          <RiskTextIndicator level={sectorRisk.level} />
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{sector.summary}</p>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400">
          <span>{sector.commune}</span>
          <span aria-hidden="true">·</span>
          <span>{sector.elevationM.toLocaleString('es-CL')} msnm</span>
          <span aria-hidden="true">·</span>
          <span>{sector.areaHa.toLocaleString('es-CL')} ha</span>
        </div>

        {/* Live Real-Time Alpine Weather, Copernicus CAMS & GloFAS Readout */}
        {(sector.liveWeather || sector.liveAirQuality || sector.liveHydrology) && (
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/70 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-slate-500 block">Temp / Iso 0°C</span>
              <span className="text-slate-100">
                {sector.liveWeather
                  ? `${sector.liveWeather.temperatureC}°C · ${sector.liveWeather.freezingLevelM}m`
                  : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Viento Real (10m)</span>
              <span className="text-slate-100">
                {sector.liveWeather
                  ? `${sector.liveWeather.windSpeedKmh} km/h ${windCompassEs(
                      sector.liveWeather.windDirectionDeg
                    )}`
                  : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">
                {sector.liveHydrology ? 'Caudal GloFAS' : 'CAMS MP10'}
              </span>
              <span className="text-cyan-300">
                {sector.liveHydrology
                  ? `${sector.liveHydrology.riverDischargeM3s} m³/s`
                  : sector.liveAirQuality
                  ? `${sector.liveAirQuality.pm10} µg/m³`
                  : '—'}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpen3DForSector(sector.id)}
            className="flex-1 px-3 py-2 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            Inspección 3D Earth
          </button>
          <a
            href={getGoogleEarthUrl(sector)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 text-xs font-medium bg-[#080C12] hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Google Earth
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Live 100% Real Telemetry & Time-Series Chart */}
      <div className="px-4 py-4 border-b border-slate-800/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200">
            Mediciones Reales en Vivo
          </h3>
          <span className="text-[11px] font-mono text-slate-400 truncate">
            {sector.lastSatellitePass}
          </span>
        </div>

        {sector.sensors.length === 0 ? (
          <div className="p-4 rounded-md bg-[#080C12] border border-slate-800 text-xs text-slate-400">
            Consultando Copernicus CAMS, Open-Meteo Cordillera y GloFAS Hidrología para este sector…
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800/90 rounded-md overflow-hidden bg-[#080C12]">
            {sector.sensors.map((sensor) => {
              const sLevel = evaluateSensorLevel(sensor);
              const isSelected = activeSensor?.id === sensor.id;
              return (
                <button
                  key={sensor.id}
                  type="button"
                  onClick={() => setSelectedSensorId(sensor.id)}
                  className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                    isSelected ? 'bg-slate-800/60' : 'hover:bg-slate-900/70'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-200 truncate">{sensor.label}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">
                      <span className="text-emerald-400">En vivo</span>
                      {' · '}
                      {sensor.source}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-semibold tabular-nums text-slate-100">
                      {sensor.value.toFixed(sensor.decimals)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">{sensor.unit}</span>
                    </p>
                    <p
                      className={`text-[10px] font-mono ${
                        sLevel === 'critica'
                          ? 'text-red-400'
                          : sLevel === 'preventiva'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {riskLabelEs(sLevel)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {activeSensor && (
          <div className="pt-1">
            <TelemetryChart sensor={activeSensor} />
          </div>
        )}
      </div>

      {/* Detected Environmental Hazards */}
      <div className="px-4 py-4 border-b border-slate-800/90 space-y-2">
        <div className="flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          <h3 className="text-xs font-semibold text-slate-200">
            Riesgos Medioambientales Vigilados
          </h3>
        </div>
        <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
          {sector.environmentalRisks.map((risk, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-slate-500 font-mono text-[11px] mt-0.5">
                0{idx + 1}.
              </span>
              <span>{risk}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Actionable Preventive Solutions for this Sector */}
      <div className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            <h3 className="text-xs font-semibold text-slate-200">
              Soluciones Preventivas ({sectorSolutions.length})
            </h3>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {sectorSolutions.filter((s) => s.status === 'implementada').length} implementadas
          </span>
        </div>

        <div className="space-y-2.5">
          {sectorSolutions.map((sol) => {
            const nextStatus: SolutionStatus =
              sol.status === 'recomendada'
                ? 'en_ejecucion'
                : sol.status === 'en_ejecucion'
                ? 'implementada'
                : 'recomendada';

            const actionLabel =
              sol.status === 'recomendada'
                ? 'Activar medida'
                : sol.status === 'en_ejecucion'
                ? 'Marcar implementada'
                : 'Reevaluar';

            return (
              <div
                key={sol.id}
                className="p-3 rounded-md bg-[#080C12] border border-slate-800 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-slate-100 leading-snug">
                    {sol.title}
                  </p>
                  <span className="text-[11px] font-mono tabular-nums text-cyan-400 shrink-0">
                    -{sol.expectedRiskReductionPct}%
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {sol.engineeringAction}
                </p>
                <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-[11px] font-mono inline-flex items-center gap-1 whitespace-nowrap ${
                        sol.status === 'implementada'
                          ? 'text-emerald-400'
                          : sol.status === 'en_ejecucion'
                          ? 'text-cyan-300'
                          : 'text-amber-400'
                      }`}
                    >
                      {sol.status === 'implementada' && <CheckCircle2 className="w-3 h-3" />}
                      {sol.status === 'implementada'
                        ? 'Implementada'
                        : sol.status === 'en_ejecucion'
                        ? 'En ejecución'
                        : 'Recomendada'}
                    </span>
                    {(canEdit || (sol.evidenceCount ?? 0) > 0) && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        · {sol.evidenceCount ?? 0} evid.
                      </span>
                    )}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onUpdateSolutionStatus(sol.id, nextStatus)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-sm transition-colors whitespace-nowrap shrink-0"
                    >
                      {actionLabel}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenSolutionsTab}
          className="w-full py-2 text-xs font-medium text-cyan-300 hover:text-cyan-200 border border-slate-800 hover:border-slate-700 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          {canEdit
            ? 'Gestionar plan completo o agregar solución preventiva'
            : 'Ver catálogo completo de soluciones preventivas'}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
}

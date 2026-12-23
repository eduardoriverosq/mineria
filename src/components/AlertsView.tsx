import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  AlertSeverity,
  AlertStatus,
  EarlyWarningAlert,
  PreventiveSolution,
} from '../types/monitoring';
import { exportAlertsToCsv } from '../utils/riskEngine';

interface AlertsViewProps {
  alerts: EarlyWarningAlert[];
  solutions: PreventiveSolution[];
  canEdit?: boolean;
  onLocateSector: (sectorId: string) => void;
  onUpdateAlertStatus: (alertId: string, status: AlertStatus, note?: string) => void;
  onActivateSolution: (solutionId: string) => void;
  onOpenNewAlertModal: () => void;
}

export function AlertsView({
  alerts,
  solutions,
  canEdit = false,
  onLocateSector,
  onUpdateAlertStatus,
  onActivateSolution,
  onOpenNewAlertModal,
}: AlertsViewProps) {
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | 'todas'>('todas');
  const [statusFilter, setStatusFilter] = useState<AlertStatus | 'todos'>('todos');
  const [query, setQuery] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const safeAlerts = useMemo(() => (Array.isArray(alerts) ? alerts : []), [alerts]);
  const safeSolutions = useMemo(() => (Array.isArray(solutions) ? solutions : []), [solutions]);

  const filtered = useMemo(() => {
    return safeAlerts.filter((a) => {
      if (severityFilter !== 'todas' && a.severity !== severityFilter) return false;
      if (statusFilter !== 'todos' && a.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${a.title || ''} ${a.sectorName || ''} ${a.category || ''} ${a.detail || ''} ${a.regulatoryRef || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [safeAlerts, severityFilter, statusFilter, query]);

  const counts = useMemo(() => {
    return {
      critica: safeAlerts.filter((a) => a.severity === 'critica' && a.status !== 'resuelta').length,
      preventiva: safeAlerts.filter((a) => a.severity === 'preventiva' && a.status !== 'resuelta').length,
      resueltas: safeAlerts.filter((a) => a.status === 'resuelta').length,
    };
  }, [safeAlerts]);

  return (
    <div className="h-full overflow-y-auto bg-[#080C12]">
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Header Row */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-100">
              Anomalías Reales y Alertas Tempranas
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Anomalías detectadas en tiempo real desde fuentes públicas abiertas (USGS sismos, Copernicus CAMS aire/polvo, Open-Meteo isoterma/viento, GloFAS caudales y NASA EONET) para consulta ciudadana y académica.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => exportAlertsToCsv(filtered)}
              className="px-3.5 py-2 text-xs font-medium bg-[#0F1622] hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV ({filtered.length})
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={onOpenNewAlertModal}
                className="px-3.5 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Registrar Hallazgo
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Anomalías Críticas Abiertas</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-red-400 mt-1">
              {counts.critica}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Superan umbrales críticos de referencia en mediciones públicas en vivo
            </p>
          </div>
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Anomalías Preventivas Activas</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-amber-400 mt-1">
              {counts.preventiva}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Desviaciones reales detectadas por satélites, sismos o meteorología
            </p>
          </div>
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Eventos Controlados / Resueltos</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-emerald-400 mt-1">
              {counts.resueltas}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Eventos históricos y episodios ya normalizados en el registro público
            </p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-[#0B111B] border border-slate-800 rounded-md">
              {(
                [
                  ['todas', 'Todas'],
                  ['critica', 'Crítica'],
                  ['preventiva', 'Preventiva'],
                  ['observacion', 'Observación'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSeverityFilter(val)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                    severityFilter === val
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-1 bg-[#0B111B] border border-slate-800 rounded-md">
              {(
                [
                  ['todos', 'Todos los estados'],
                  ['activa', 'Activas'],
                  ['reconocida', 'Reconocidas'],
                  ['resuelta', 'Resueltas'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                    statusFilter === val
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar sector, parámetro o norma..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#0B111B] border border-slate-800 focus:border-cyan-500/60 focus:outline-none rounded-md text-slate-200 placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Alert Feed */}
        {filtered.length === 0 ? (
          <div className="p-10 text-center bg-[#0B111B] border border-slate-800 rounded-md">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-200">
              {safeAlerts.length === 0
                ? 'Sin anomalías reales fuera de umbral en este momento'
                : 'No hay alertas que coincidan con los filtros actuales'}
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-xl mx-auto">
              {safeAlerts.length === 0
                ? canEdit
                  ? 'Todas las fuentes en vivo (USGS, Copernicus CAMS, Open-Meteo, GloFAS y NASA EONET) registran condiciones dentro de rango. Si detectas una anomalía en terreno o en un informe oficial, regístrala con "Registrar Hallazgo".'
                  : 'Todas las fuentes públicas en vivo (USGS, Copernicus CAMS, Open-Meteo, GloFAS y NASA EONET) registran condiciones dentro de los umbrales de referencia.'
                : 'Ajusta el filtro de severidad o estado para ver todos los registros.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800 border border-slate-800 rounded-md bg-[#0B111B]">
            {filtered.map((alert) => {
              const recommendedIds = Array.isArray(alert.recommendedSolutionIds)
                ? alert.recommendedSolutionIds
                : [];
              const linkedSolutions = safeSolutions.filter((s) =>
                recommendedIds.includes(s.id)
              );

              return (
                <article key={alert.id} className="p-5 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span
                          className={`font-mono font-semibold ${
                            alert.severity === 'critica'
                              ? 'text-red-400'
                              : alert.severity === 'preventiva'
                              ? 'text-amber-400'
                              : 'text-cyan-300'
                          }`}
                        >
                          {alert.severity === 'critica'
                            ? '✖ Crítica'
                            : alert.severity === 'preventiva'
                            ? '▲ Preventiva'
                            : '● Observación'}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-300 font-medium">{alert.sectorName}</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-400">{alert.category}</span>
                        {alert.isLiveReal && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-emerald-400">Dato real en vivo</span>
                          </>
                        )}
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-slate-500">{alert.detectedAt}</span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-100">{alert.title}</h3>
                      <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
                        {alert.detail}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400 pt-1">
                        <span className="text-slate-200">{alert.metricSummary}</span>
                        <span aria-hidden="true">·</span>
                        <span>Normativa: {alert.regulatoryRef}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {alert.coordinates.lat.toFixed(4)}° S,{' '}
                          {Math.abs(alert.coordinates.lng).toFixed(4)}° W
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLocateSector(alert.sectorId)}
                        className="px-3 py-1.5 text-xs font-medium bg-[#080C12] hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                        Ver en Satélite
                      </button>

                      {canEdit && alert.status === 'activa' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAlertStatus(
                              alert.id,
                              'reconocida',
                              noteDrafts[alert.id] || undefined
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 rounded-md transition-colors whitespace-nowrap"
                        >
                          Reconocer
                        </button>
                      )}

                      {canEdit && alert.status !== 'resuelta' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAlertStatus(
                              alert.id,
                              'resuelta',
                              noteDrafts[alert.id] || undefined
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 rounded-md transition-colors whitespace-nowrap"
                        >
                          Marcar Resuelta
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Linked preventive solutions & quick operator note */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-400 inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                        Mitigación sugerida:
                      </span>
                      {linkedSolutions.length === 0 ? (
                        <span className="text-slate-500">Protocolo estándar en revisión</span>
                      ) : canEdit ? (
                        linkedSolutions.map((sol) => (
                          <button
                            key={sol.id}
                            type="button"
                            onClick={() => onActivateSolution(sol.id)}
                            disabled={sol.status === 'implementada'}
                            className={`px-2.5 py-1 text-[11px] rounded-sm border transition-colors whitespace-nowrap ${
                              sol.status === 'implementada'
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 cursor-default'
                                : sol.status === 'en_ejecucion'
                                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25'
                                : 'bg-[#080C12] border-slate-700 text-slate-200 hover:border-cyan-500/60'
                            }`}
                          >
                            {sol.code}:{' '}
                            {sol.status === 'implementada'
                              ? 'Implementada'
                              : sol.status === 'en_ejecucion'
                              ? 'En ejecución (Completar)'
                              : `Activar (${(sol.title || '').slice(0, 34)}…)`}
                          </button>
                        ))
                      ) : (
                        linkedSolutions.map((sol) => (
                          <span
                            key={sol.id}
                            className={`px-2.5 py-1 text-[11px] rounded-sm border whitespace-nowrap ${
                              sol.status === 'implementada'
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                : sol.status === 'en_ejecucion'
                                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
                                : 'bg-[#080C12] border-slate-800 text-slate-300'
                            }`}
                          >
                            {sol.code}: {(sol.title || '').slice(0, 38)}
                            {(sol.title || '').length > 38 ? '…' : ''} ·{' '}
                            {sol.status === 'implementada'
                              ? 'Implementada'
                              : sol.status === 'en_ejecucion'
                              ? 'En ejecución'
                              : 'Recomendada'}
                          </span>
                        ))
                      )}
                    </div>

                    {canEdit && alert.status !== 'resuelta' ? (
                      <div className="flex items-center gap-2 w-full lg:w-72">
                        <input
                          type="text"
                          value={noteDrafts[alert.id] ?? alert.operatorNotes ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [alert.id]: e.target.value }))
                          }
                          placeholder="Nota de bitácora del operador..."
                          className="w-full px-2.5 py-1 text-xs bg-[#080C12] border border-slate-800 focus:border-cyan-500/60 focus:outline-none rounded-sm text-slate-200 placeholder:text-slate-500"
                        />
                      </div>
                    ) : alert.operatorNotes ? (
                      <p className="text-[11px] text-slate-400 italic">
                        Bitácora: {alert.operatorNotes}
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

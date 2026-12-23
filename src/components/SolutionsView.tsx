import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  FileCheck2,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  EvidenceVerificationStatus,
  LiveSentinelScene,
  MonitoredSector,
  PreventiveSolution,
  SolutionCategory,
  SolutionEvidence,
  SolutionStatus,
} from '../types/monitoring';
import { SolutionEvidenceDrawer } from './SolutionEvidenceDrawer';

interface SolutionsViewProps {
  solutions: PreventiveSolution[];
  sectors: MonitoredSector[];
  user: User | null;
  canEdit?: boolean;
  isCoordinator: boolean;
  cloudCatalogEmpty: boolean;
  seedingCloud: boolean;
  latestSentinelScene: LiveSentinelScene | null;
  localEvidencesBySolution: Record<string, SolutionEvidence[]>;
  onAddLocalEvidence: (solutionId: string, evidence: SolutionEvidence) => void;
  onUpdateLocalEvidenceStatus: (
    solutionId: string,
    evidenceId: string,
    status: EvidenceVerificationStatus
  ) => void;
  onUpdateStatus: (solutionId: string, status: SolutionStatus) => void;
  onAddSolution: (solution: Omit<PreventiveSolution, 'id' | 'code'>) => void;
  onSeedCloudCatalog: () => void;
  onSignIn: () => void;
}

const CATEGORIES: SolutionCategory[] = [
  'Geotecnia y Estabilidad',
  'Hidroquímica y DAR',
  'Control de Polvo y Glaciares',
  'Contención Hídrica',
  'Monitoreo Satelital',
];

export function SolutionsView({
  solutions,
  sectors,
  user,
  canEdit = false,
  isCoordinator,
  cloudCatalogEmpty,
  seedingCloud,
  latestSentinelScene,
  localEvidencesBySolution,
  onAddLocalEvidence,
  onUpdateLocalEvidenceStatus,
  onUpdateStatus,
  onAddSolution,
  onSeedCloudCatalog,
  onSignIn,
}: SolutionsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<SolutionCategory | 'todas'>('todas');
  const [showAddForm, setShowAddForm] = useState(false);
  const [expandedSolutionId, setExpandedSolutionId] = useState<string | null>(
    solutions[0]?.id ?? null
  );

  // Custom preventive solution form state
  const [title, setTitle] = useState('');
  const [hazardType, setHazardType] = useState('');
  const [category, setCategory] = useState<SolutionCategory>('Hidroquímica y DAR');
  const [selectedSectorIds, setSelectedSectorIds] = useState<string[]>(['botadero-donoso']);
  const [engineeringAction, setEngineeringAction] = useState('');
  const [monitoringVerification, setMonitoringVerification] = useState('');
  const [expectedRiskReductionPct, setExpectedRiskReductionPct] = useState(20);
  const [implementationHorizon, setImplementationHorizon] = useState('Corto plazo · 10 días');

  const safeSolutions = useMemo(() => (Array.isArray(solutions) ? solutions : []), [solutions]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'todas') return safeSolutions;
    return safeSolutions.filter((s) => s.category === selectedCategory);
  }, [safeSolutions, selectedCategory]);

  const stats = useMemo(() => {
    const totalEvidences = safeSolutions.reduce((acc, sol) => {
      const count = sol.isCloudSynced
        ? sol.evidenceCount ?? 0
        : (localEvidencesBySolution?.[sol.id]?.length ?? 0);
      return acc + count;
    }, 0);

    return {
      implementadas: safeSolutions.filter((s) => s.status === 'implementada').length,
      enEjecucion: safeSolutions.filter((s) => s.status === 'en_ejecucion').length,
      recomendadas: safeSolutions.filter((s) => s.status === 'recomendada').length,
      evidencias: totalEvidences,
    };
  }, [safeSolutions, localEvidencesBySolution]);

  const toggleFormSector = (sectorId: string) => {
    setSelectedSectorIds((prev) =>
      prev.includes(sectorId)
        ? prev.length > 1
          ? prev.filter((id) => id !== sectorId)
          : prev
        : [...prev, sectorId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !engineeringAction.trim()) return;

    onAddSolution({
      title: title.trim(),
      hazardType: hazardType.trim() || 'Riesgo ambiental de relaves / acopios',
      category,
      sectorIds: selectedSectorIds,
      engineeringAction: engineeringAction.trim(),
      monitoringVerification:
        monitoringVerification.trim() || 'Verificación continua por telemetría satelital e in-situ.',
      expectedRiskReductionPct,
      implementationHorizon: implementationHorizon.trim() || 'Corto plazo',
      status: 'en_ejecucion',
      isCustom: true,
    });

    setTitle('');
    setHazardType('');
    setEngineeringAction('');
    setMonitoringVerification('');
    setExpectedRiskReductionPct(20);
    setShowAddForm(false);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080C12]">
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-100">
              Soluciones Preventivas de Ingeniería Ambiental
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Catálogo técnico abierto de medidas preventivas en geotecnia, control de drenaje ácido de roca (DAR) y resguardo glaciar para el distrito Los Bronces, con criterios de verificación pública SMA, SERNAGEOMIN, DGA y Sentinel-2.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="px-4 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showAddForm ? 'Cerrar Formulario' : 'Agregar Solución Preventiva'}
            </button>
          )}
        </div>

        {/* Cloud Initialization Notice (only when editing is enabled) */}
        {canEdit && cloudCatalogEmpty ? (
          <div className="p-4 rounded-md bg-[#0B111B] border border-cyan-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-100">
                Base compartida de Los Bronces lista para inicializar
              </p>
              <p className="text-xs text-slate-400">
                Tu cuenta está conectada a Firebase. Carga las medidas preventivas base en la nube compartida para comenzar a registrar evidencias verificables en equipo.
              </p>
            </div>
            <button
              type="button"
              disabled={seedingCloud}
              onClick={onSeedCloudCatalog}
              className="px-3.5 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              {seedingCloud ? 'Cargando plan base…' : 'Cargar plan base en la nube'}
            </button>
          </div>
        ) : null}

        {/* Inline Add Preventive Solution Form */}
        {canEdit && showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="p-5 rounded-md bg-[#0B111B] border border-cyan-500/40 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Nueva Medida Preventiva de Ingeniería
              </h2>
              <span className="text-xs text-slate-400">
                {user
                  ? 'Se guardará en la base compartida del equipo'
                  : 'Se guardará en el navegador actual'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Nombre de la solución preventiva *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Cortina hidráulica de captación en quebrada sur"
                  className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Categoría técnica</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SolutionCategory)}
                  className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Problema ambiental que previene
                </label>
                <input
                  type="text"
                  value={hazardType}
                  onChange={(e) => setHazardType(e.target.value)}
                  placeholder="Ej. Filtración de sulfatos hacia Estero San Francisco"
                  className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Reducción estimada (%)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={40}
                    value={expectedRiskReductionPct}
                    onChange={(e) => setExpectedRiskReductionPct(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Plazo de despliegue</label>
                  <input
                    type="text"
                    value={implementationHorizon}
                    onChange={(e) => setImplementationHorizon(e.target.value)}
                    placeholder="Ej. 48 horas"
                    className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Sectores objetivo de aplicación
              </label>
              <div className="flex flex-wrap gap-2">
                {sectors.map((s) => {
                  const checked = selectedSectorIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleFormSector(s.id)}
                      className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                        checked
                          ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                          : 'bg-[#080C12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {s.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Descripción técnica de la acción preventiva *
                </label>
                <textarea
                  required
                  rows={3}
                  value={engineeringAction}
                  onChange={(e) => setEngineeringAction(e.target.value)}
                  placeholder="Describe la obra, protocolo operativo o barrera preventiva..."
                  className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Criterio de verificación satelital / instrumental
                </label>
                <textarea
                  rows={3}
                  value={monitoringVerification}
                  onChange={(e) => setMonitoringVerification(e.target.value)}
                  placeholder="Ej. Mantener conductividad < 1.300 µS/cm y sin anomalía NDWI..."
                  className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md transition-colors"
              >
                Guardar y Activar Solución
              </button>
            </div>
          </form>
        )}

        {/* Portfolio Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Implementadas y Operativas</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-emerald-400 mt-1">
              {stats.implementadas}
            </p>
          </div>
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">En Ejecución en Terreno</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-cyan-300 mt-1">
              {stats.enEjecucion}
            </p>
          </div>
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Recomendadas Pendientes</p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-amber-400 mt-1">
              {stats.recomendadas}
            </p>
          </div>
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">
              {canEdit || stats.evidencias > 0 ? 'Evidencias Verificables' : 'Sectores Monitoreados'}
            </p>
            <p className="text-2xl font-mono font-semibold tabular-nums text-slate-100 mt-1">
              {canEdit || stats.evidencias > 0 ? stats.evidencias : sectors.length}
            </p>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0B111B] border border-slate-800 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setSelectedCategory('todas')}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              selectedCategory === 'todas'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Todas ({solutions.length})
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Solutions List */}
        <div className="divide-y divide-slate-800 border border-slate-800 rounded-md bg-[#0B111B]">
          {filtered.map((sol) => {
            const targetNames = sol.sectorIds
              .map((id) => sectors.find((s) => s.id === id)?.shortName)
              .filter(Boolean)
              .join(' · ');

            const evidenceCount = sol.isCloudSynced
              ? sol.evidenceCount ?? 0
              : (localEvidencesBySolution[sol.id]?.length ?? 0);
            const isExpanded = expandedSolutionId === sol.id;

            return (
              <div key={sol.id} className="p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span className="font-mono text-cyan-400">{sol.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{sol.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{sol.implementationHorizon}</span>
                      {sol.isCustom && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-cyan-300">Medida personalizada</span>
                        </>
                      )}
                      {sol.isCloudSynced && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400 font-mono text-[11px]">Nube compartida</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm font-semibold text-slate-100">{sol.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
                      {sol.engineeringAction}
                    </p>

                    <div className="pt-1 space-y-1 text-xs">
                      <p className="text-slate-400">
                        <span className="text-slate-300 font-medium">Riesgo prevenido:</span>{' '}
                        {sol.hazardType}
                      </p>
                      <p className="text-slate-400">
                        <span className="text-slate-300 font-medium">Criterio de verificación:</span>{' '}
                        {sol.monitoringVerification}
                      </p>
                      <p className="text-slate-400">
                        <span className="text-slate-300 font-medium">Sectores cubiertos:</span>{' '}
                        <span className="font-mono text-slate-300">{targetNames}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-start lg:items-end gap-2.5 shrink-0">
                    <div className="text-left lg:text-right">
                      <p className="text-[11px] text-slate-400">Reducción de riesgo estimada</p>
                      <p className="text-lg font-mono font-semibold tabular-nums text-emerald-400">
                        -{sol.expectedRiskReductionPct}%
                      </p>
                    </div>

                    {canEdit ? (
                      <div
                        className="inline-flex items-center p-1 bg-[#080C12] border border-slate-800 rounded-md"
                        role="group"
                        aria-label={`Estado de ${sol.title}`}
                      >
                        {(
                          [
                            ['recomendada', 'Recomendada'],
                            ['en_ejecucion', 'En Ejecución'],
                            ['implementada', 'Implementada'],
                          ] as [SolutionStatus, string][]
                        ).map(([st, label]) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateStatus(sol.id, st)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-sm transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                              sol.status === st
                                ? st === 'implementada'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : st === 'en_ejecucion'
                                  ? 'bg-cyan-500/20 text-cyan-200'
                                  : 'bg-amber-500/20 text-amber-200'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {st === 'implementada' && sol.status === st && (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            {st === 'en_ejecucion' && sol.status === st && (
                              <ShieldCheck className="w-3 h-3" />
                            )}
                            {label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span
                        className={`px-2.5 py-1 text-[11px] font-mono rounded-sm border inline-flex items-center gap-1.5 whitespace-nowrap ${
                          sol.status === 'implementada'
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            : sol.status === 'en_ejecucion'
                            ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        }`}
                      >
                        {sol.status === 'implementada' && <CheckCircle2 className="w-3 h-3" />}
                        {sol.status === 'en_ejecucion' && <ShieldCheck className="w-3 h-3" />}
                        Estado:{' '}
                        {sol.status === 'implementada'
                          ? 'Implementada'
                          : sol.status === 'en_ejecucion'
                          ? 'En Ejecución'
                          : 'Recomendada'}
                      </span>
                    )}

                    {(canEdit || evidenceCount > 0) && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSolutionId((prev) => (prev === sol.id ? null : sol.id))
                        }
                        className={`px-3 py-1.5 text-xs font-medium rounded-sm border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          isExpanded
                            ? 'bg-slate-800 border-cyan-500/50 text-cyan-200'
                            : 'bg-[#080C12] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        <FileCheck2 className="w-3.5 h-3.5 text-cyan-400" />
                        <span>
                          Respaldos documentales ({evidenceCount})
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (canEdit || evidenceCount > 0) && (
                  <SolutionEvidenceDrawer
                    solution={sol}
                    sectors={sectors}
                    user={user}
                    canEdit={canEdit}
                    isCoordinator={isCoordinator}
                    latestSentinelScene={latestSentinelScene}
                    localEvidences={localEvidencesBySolution[sol.id] ?? []}
                    onAddLocalEvidence={onAddLocalEvidence}
                    onUpdateLocalEvidenceStatus={onUpdateLocalEvidenceStatus}
                    onSignIn={onSignIn}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

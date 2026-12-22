import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Plus,
  Satellite,
  X,
} from 'lucide-react';
import {
  addVerifiableEvidenceAtomic,
  subscribeSolutionEvidences,
  updateCloudEvidenceStatus,
  type CreateEvidenceInput,
} from '../services/firestoreSync';
import type {
  EvidenceType,
  EvidenceVerificationStatus,
  LiveSentinelScene,
  MonitoredSector,
  PreventiveSolution,
  SolutionEvidence,
} from '../types/monitoring';

interface SolutionEvidenceDrawerProps {
  solution: PreventiveSolution;
  sectors: MonitoredSector[];
  user: User | null;
  isCoordinator: boolean;
  latestSentinelScene: LiveSentinelScene | null;
  localEvidences: SolutionEvidence[];
  onAddLocalEvidence: (solutionId: string, evidence: SolutionEvidence) => void;
  onUpdateLocalEvidenceStatus: (
    solutionId: string,
    evidenceId: string,
    status: EvidenceVerificationStatus
  ) => void;
  onSignIn: () => void;
}

const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  informe_sma: 'Informe SMA / SNIFA',
  reporte_sernageomin: 'Reporte SERNAGEOMIN',
  reporte_dga: 'Reporte DGA / Hidrología',
  inspeccion_terreno: 'Inspección en Terreno',
  verificacion_satelital: 'Verificación Satelital',
};

const EVIDENCE_TYPES: EvidenceType[] = [
  'informe_sma',
  'reporte_sernageomin',
  'reporte_dga',
  'inspeccion_terreno',
  'verificacion_satelital',
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function SolutionEvidenceDrawer({
  solution,
  sectors,
  user,
  isCoordinator,
  latestSentinelScene,
  localEvidences,
  onAddLocalEvidence,
  onUpdateLocalEvidenceStatus,
  onSignIn,
}: SolutionEvidenceDrawerProps) {
  const isCloudMode = Boolean(user && user.emailVerified && solution.isCloudSynced);

  const [cloudEvidences, setCloudEvidences] = useState<SolutionEvidence[]>([]);
  const [loadingCloud, setLoadingCloud] = useState<boolean>(isCloudMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const targetSectors = sectors.filter((s) => solution.sectorIds.includes(s.id));
  const defaultSector = targetSectors[0] ?? sectors[0];

  const [evidenceType, setEvidenceType] = useState<EvidenceType>('inspeccion_terreno');
  const [sectorId, setSectorId] = useState<string>(defaultSector?.id ?? 'botadero-donoso');
  const [title, setTitle] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [observedDate, setObservedDate] = useState(todayIso());
  const [responsibleName, setResponsibleName] = useState(user?.displayName || '');
  const [responsibleOrg, setResponsibleOrg] = useState('Equipo Ambiental Los Bronces');
  const [sourceUrl, setSourceUrl] = useState('');
  const [summary, setSummary] = useState('');

  useEffect(() => {
    if (user?.displayName && !responsibleName) {
      setResponsibleName(user.displayName);
    }
  }, [user, responsibleName]);

  useEffect(() => {
    if (!isCloudMode) {
      setCloudEvidences([]);
      setLoadingCloud(false);
      return;
    }

    setLoadingCloud(true);
    setErrorMsg(null);
    const unsub = subscribeSolutionEvidences(
      solution.id,
      (items) => {
        setCloudEvidences(items);
        setLoadingCloud(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoadingCloud(false);
      }
    );

    return () => unsub();
  }, [isCloudMode, solution.id]);

  const displayedEvidences = isCloudMode ? cloudEvidences : localEvidences;

  const handlePrefillSentinel = () => {
    if (!latestSentinelScene) return;
    setEvidenceType('verificacion_satelital');
    setReferenceCode(latestSentinelScene.id || '');
    setObservedDate(latestSentinelScene.datetime?.slice(0, 10) || todayIso());
    setTitle(`Verificación óptica ${latestSentinelScene.platform} sobre ${defaultSector?.shortName ?? 'sector'}`);
    setSummary(
      `Escena orbital real ${latestSentinelScene.platform} (grilla MGRS ${latestSentinelScene.mgrsTile}) con ${latestSentinelScene.cloudCoverPct.toFixed(
        1
      )}% nubosidad y ${latestSentinelScene.snowIcePct.toFixed(
        1
      )}% nieve/hielo. Verificación visual de estado de obra preventiva.`
    );
    setResponsibleOrg('Copernicus ESA / Equipo GeoVigía');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (title.trim().length < 3 || summary.trim().length < 5) {
      setErrorMsg('Completa el título (mínimo 3 caracteres) y el resumen técnico (mínimo 5 caracteres).');
      return;
    }

    const trimmedUrl = sourceUrl.trim();
    if (trimmedUrl && !trimmedUrl.startsWith('https://')) {
      setErrorMsg('El enlace oficial de respaldo debe comenzar con https://');
      return;
    }

    const chosenSector = sectors.find((s) => s.id === sectorId) ?? defaultSector;
    const lat = chosenSector?.center.lat ?? -33.145;
    const lng = chosenSector?.center.lng ?? -70.285;

    const input: CreateEvidenceInput = {
      sectorId: chosenSector?.id ?? 'botadero-donoso',
      evidenceType,
      title: title.trim(),
      summary: summary.trim(),
      referenceCode: referenceCode.trim(),
      sourceUrl: trimmedUrl,
      observedDate,
      responsibleName: responsibleName.trim() || user?.displayName || 'Especialista',
      responsibleOrg: responsibleOrg.trim(),
      lat,
      lng,
    };

    if (isCloudMode && user) {
      setSubmitting(true);
      try {
        await addVerifiableEvidenceAtomic(user, solution.id, input);
        setTitle('');
        setReferenceCode('');
        setSourceUrl('');
        setSummary('');
        setShowForm(false);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'No se pudo guardar la evidencia en la nube.'
        );
      } finally {
        setSubmitting(false);
      }
    } else {
      const localItem: SolutionEvidence = {
        id: `ev-local-${Date.now()}`,
        solutionId: solution.id,
        ...input,
        verificationStatus: 'pendiente',
        authorId: 'local',
        authorName: input.responsibleName,
        createdAtIso: new Date().toISOString(),
      };
      onAddLocalEvidence(solution.id, localItem);
      setTitle('');
      setReferenceCode('');
      setSourceUrl('');
      setSummary('');
      setShowForm(false);
    }
  };

  const handleChangeVerification = async (
    ev: SolutionEvidence,
    nextStatus: EvidenceVerificationStatus
  ) => {
    setErrorMsg(null);
    if (isCloudMode) {
      try {
        await updateCloudEvidenceStatus(solution.id, ev.id, nextStatus);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo actualizar el estado de verificación.'
        );
      }
    } else {
      onUpdateLocalEvidenceStatus(solution.id, ev.id, nextStatus);
    }
  };

  return (
    <div className="mt-3 pt-4 border-t border-slate-800/90 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-cyan-400" />
          <h4 className="text-xs font-semibold text-slate-200">
            Registro de Evidencias Verificables ({displayedEvidences.length})
          </h4>
          <span className="text-[11px] font-mono text-slate-500">
            {isCloudMode ? 'Sincronizado en equipo' : 'Vista local'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {latestSentinelScene && (
            <button
              type="button"
              onClick={handlePrefillSentinel}
              className="px-2.5 py-1.5 text-[11px] font-medium bg-[#080C12] hover:bg-slate-800 border border-slate-700 text-cyan-300 rounded-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Satellite className="w-3.5 h-3.5" />
              Vincular escena Sentinel-2
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="px-2.5 py-1.5 text-[11px] font-medium bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 rounded-sm inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {showForm ? 'Cancelar registro' : 'Registrar evidencia'}
          </button>
        </div>
      </div>

      {!isCloudMode && (
        <div className="p-3 rounded-sm bg-[#080C12] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-slate-400">
            {!user
              ? 'Estás en modo local. Inicia sesión con Google para guardar evidencias verificables en la nube compartida del equipo.'
              : 'Inicializa el catálogo base en la nube para vincular evidencias compartidas a esta solución.'}
          </p>
          {!user && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 py-1 text-[11px] font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-sm transition-colors whitespace-nowrap"
            >
              Iniciar sesión con Google
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-red-300 bg-red-950/30 border border-red-500/30 rounded-sm px-3 py-2">
          {errorMsg}
        </p>
      )}

      {/* Inline Evidence Creation Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-md bg-[#080C12] border border-cyan-500/35 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-300 mb-1">Tipo de respaldo</label>
              <select
                value={evidenceType}
                onChange={(e) => setEvidenceType(e.target.value as EvidenceType)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              >
                {EVIDENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {EVIDENCE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">Sector verificado</label>
              <select
                value={sectorId}
                onChange={(e) => setSectorId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              >
                {(targetSectors.length > 0 ? targetSectors : sectors).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">Fecha de observación *</label>
              <input
                type="date"
                required
                value={observedDate}
                onChange={(e) => setObservedDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Título de la evidencia verificable *
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Acta inspección SMA drenes perimetrales Las Tórtolas"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Código de expediente / acta / escena Sentinel-2
              </label>
              <input
                type="text"
                maxLength={120}
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="Ej. SNIFA-DFZ-2026-142 o S2B_19HCD_..."
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-300 mb-1">Responsable *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
                placeholder="Nombre del inspector o profesional"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Organización / Entidad
              </label>
              <input
                type="text"
                maxLength={100}
                value={responsibleOrg}
                onChange={(e) => setResponsibleOrg(e.target.value)}
                placeholder="Ej. SMA, SERNAGEOMIN, Comité Cuenca"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Enlace oficial (opcional, https://)
              </label>
              <input
                type="url"
                maxLength={500}
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://snifa.sma.gob.cl/..."
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-300 mb-1">
              Resumen de verificación técnica y hallazgos *
            </label>
            <textarea
              required
              minLength={5}
              maxLength={1200}
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Detalla qué se verificó en terreno, en el expediente oficial o en la imagen satelital..."
              className="w-full px-2.5 py-1.5 text-xs bg-[#0B111B] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-sm text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-3.5 py-1.5 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-sm transition-colors disabled:opacity-60"
            >
              {submitting ? 'Guardando…' : 'Guardar Evidencia Verificable'}
            </button>
          </div>
        </form>
      )}

      {/* Evidences List */}
      {loadingCloud ? (
        <p className="text-xs text-slate-400 py-2">Cargando evidencias del equipo…</p>
      ) : displayedEvidences.length === 0 ? (
        <p className="text-xs text-slate-500 py-1">
          Aún no hay evidencias registradas para esta solución. Registra un informe SMA, reporte SERNAGEOMIN/DGA, acta de terreno o verificación Sentinel-2 para respaldar su estado.
        </p>
      ) : (
        <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-sm bg-[#080C12]">
          {displayedEvidences.map((ev) => {
            const sectorName =
              sectors.find((s) => s.id === ev.sectorId)?.shortName ?? ev.sectorId;
            const canModerate = ev.verificationStatus !== 'verificada' || isCoordinator;

            return (
              <div key={ev.id} className="p-3.5 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                      <span className="text-cyan-300">
                        {EVIDENCE_TYPE_LABELS[ev.evidenceType]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.observedDate}</span>
                      {ev.referenceCode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-300">{ev.referenceCode}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{sectorName}</span>
                    </div>

                    <p className="text-xs font-semibold text-slate-100">{ev.title}</p>
                    <p className="text-xs text-slate-300 leading-relaxed">{ev.summary}</p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] font-mono inline-flex items-center gap-1 whitespace-nowrap ${
                        ev.verificationStatus === 'verificada'
                          ? 'text-emerald-400'
                          : ev.verificationStatus === 'observada'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {ev.verificationStatus === 'verificada' && (
                        <CheckCircle2 className="w-3 h-3" />
                      )}
                      {ev.verificationStatus === 'verificada'
                        ? 'Verificada'
                        : ev.verificationStatus === 'observada'
                        ? 'Observada'
                        : 'Pendiente revisión'}
                    </span>

                    {canModerate && (
                      <div className="flex items-center gap-1.5">
                        {ev.verificationStatus !== 'verificada' && (
                          <button
                            type="button"
                            onClick={() => handleChangeVerification(ev, 'verificada')}
                            className="px-2 py-0.5 text-[11px] font-medium bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 rounded-sm transition-colors whitespace-nowrap"
                          >
                            Verificar
                          </button>
                        )}
                        {ev.verificationStatus !== 'observada' && (
                          <button
                            type="button"
                            onClick={() => handleChangeVerification(ev, 'observada')}
                            className="px-2 py-0.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-sm transition-colors whitespace-nowrap"
                          >
                            Observar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70 text-[11px] text-slate-400">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      Responsable:{' '}
                      <span className="text-slate-300">{ev.responsibleName}</span>
                      {ev.responsibleOrg ? ` (${ev.responsibleOrg})` : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {ev.lat.toFixed(4)}°, {ev.lng.toFixed(4)}°
                    </span>
                  </div>

                  {ev.sourceUrl && ev.sourceUrl.startsWith('https://') && (
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      Abrir documento oficial
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

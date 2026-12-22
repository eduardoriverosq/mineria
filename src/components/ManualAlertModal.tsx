import { useState } from 'react';
import { Crosshair, X } from 'lucide-react';
import type {
  AlertSeverity,
  EarlyWarningAlert,
  LatLngPoint,
  MonitoredSector,
  PreventiveSolution,
} from '../types/monitoring';

interface ManualAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  sectors: MonitoredSector[];
  solutions: PreventiveSolution[];
  defaultSectorId: string;
  pickedCoords: LatLngPoint | null;
  onStartPickOnMap: () => void;
  onCreateAlert: (alert: Omit<EarlyWarningAlert, 'id' | 'detectedAt' | 'status'>) => void;
}

export function ManualAlertModal({
  isOpen,
  onClose,
  sectors,
  solutions,
  defaultSectorId,
  pickedCoords,
  onStartPickOnMap,
  onCreateAlert,
}: ManualAlertModalProps) {
  const [sectorId, setSectorId] = useState(defaultSectorId);
  const [severity, setSeverity] = useState<AlertSeverity>('preventiva');
  const [category, setCategory] = useState('Inspección Satelital / Terreno');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [metricSummary, setMetricSummary] = useState('');

  if (!isOpen) return null;

  const selectedSector = (sectors || []).find((s) => s.id === sectorId) ?? sectors?.[0];
  const coords = pickedCoords ?? selectedSector?.center ?? { lat: -33.1465, lng: -70.283 };
  const sectorSolutions = (solutions || []).filter(
    (s) => Array.isArray(s.sectorIds) && selectedSector && s.sectorIds.includes(selectedSector.id)
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !detail.trim() || !selectedSector) return;

    onCreateAlert({
      sectorId: selectedSector.id,
      sectorName: selectedSector.name,
      severity,
      category,
      title: title.trim(),
      detail: detail.trim(),
      metricSummary: metricSummary.trim() || 'Reporte técnico de inspección ambiental',
      regulatoryRef:
        selectedSector.category === 'relave'
          ? 'DS 248 SERNAGEOMIN'
          : 'RCA Los Bronces / SMA',
      coordinates: coords,
      recommendedSolutionIds: (sectorSolutions || []).slice(0, 2).map((s) => s.id),
      isManual: true,
    });

    setTitle('');
    setDetail('');
    setMetricSummary('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-alert-title"
    >
      <div className="w-full max-w-lg bg-[#0B111B] border border-slate-700 rounded-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 id="modal-alert-title" className="text-sm font-semibold text-slate-100">
              Emitir Alerta Temprana Ambiental
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Registra una anomalía detectada por imagen satelital o patrullaje en terreno.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-sm"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Sector afectado</label>
              <select
                value={sectorId}
                onChange={(e) => setSectorId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
              >
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.shortName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Nivel de severidad</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
                className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
              >
                <option value="critica">Crítica (Intervención inmediata)</option>
                <option value="preventiva">Preventiva (Umbral temprano)</option>
                <option value="observacion">Observación (Seguimiento)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Tipo de problema</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
              >
                <option value="Filtración / Drenaje Ácido (DAR)">
                  Filtración / Drenaje Ácido (DAR)
                </option>
                <option value="Estabilidad Muro Relaves">Estabilidad Muro Relaves</option>
                <option value="Dispersión de Polvo MP10">Dispersión de Polvo MP10</option>
                <option value="Afectación Glaciar / NDSI">Afectación Glaciar / NDSI</option>
                <option value="Acopio de Estériles / Talud">Acopio de Estériles / Talud</option>
                <option value="Inspección Satelital / Terreno">
                  Inspección Satelital / Terreno
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Coordenadas georreferenciadas
              </label>
              <div className="flex items-center gap-1.5">
                <div className="flex-1 px-2.5 py-2 text-[11px] font-mono tabular-nums bg-[#080C12] border border-slate-800 rounded-md text-slate-300 truncate">
                  {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                </div>
                <button
                  type="button"
                  onClick={onStartPickOnMap}
                  className="px-2.5 py-2 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                  title="Marcar punto directamente sobre el mapa satelital"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Mapa
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Título de la alerta *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Afloramiento húmedo detectado en borde sur de botadero"
              className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Detalle técnico y observaciones *
            </label>
            <textarea
              required
              rows={3}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Describe la evidencia satelital, lectura instrumental y zona potencialmente expuesta..."
              className="w-full px-3 py-2 text-xs bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Lectura o evidencia clave (opcional)
            </label>
            <input
              type="text"
              value={metricSummary}
              onChange={(e) => setMetricSummary(e.target.value)}
              placeholder="Ej. pH 5.1 · Conductividad 1.620 µS/cm"
              className="w-full px-3 py-2 text-xs font-mono bg-[#080C12] border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-md text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md transition-colors"
            >
              Emitir Alerta Temprana
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

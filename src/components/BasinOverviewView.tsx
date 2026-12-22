import { ExternalLink, Globe, MapPin } from 'lucide-react';
import { GEOSPATIAL_CORRIDORS } from '../data/losBroncesData';
import type { MonitoredSector, PreventiveSolution } from '../types/monitoring';
import {
  evaluateSectorRisk,
  getGoogleEarthUrl,
  riskLabelEs,
  sectorCategoryLabelEs,
} from '../utils/riskEngine';

interface BasinOverviewViewProps {
  sectors: MonitoredSector[];
  solutions: PreventiveSolution[];
  onInspectSector2D: (sectorId: string) => void;
  onInspectSector3D: (sectorId: string) => void;
}

export function BasinOverviewView({
  sectors,
  solutions,
  onInspectSector2D,
  onInspectSector3D,
}: BasinOverviewViewProps) {
  return (
    <div className="h-full overflow-y-auto bg-[#080C12]">
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        <div className="border-b border-slate-800 pb-5">
          <h1 className="text-xl font-semibold text-slate-100">
            Red de Estaciones, Relaves y Cuenca del Distrito Los Bronces
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Inventario geoespacial integrado desde alta cordillera (4.160 msnm) hasta el valle de Colina (708 msnm) y la cuenca receptora del Río Mapocho.
          </p>
        </div>

        {/* High-density Scientific Sector Table */}
        <div className="overflow-x-auto border border-slate-800 rounded-md bg-[#0B111B]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                <th className="py-3 px-4 font-medium">Sector / Código</th>
                <th className="py-3 px-4 font-medium">Tipología</th>
                <th className="py-3 px-4 font-medium text-right">Cota (msnm)</th>
                <th className="py-3 px-4 font-medium text-right">MP10 Real</th>
                <th className="py-3 px-4 font-medium text-right">Caudal GloFAS</th>
                <th className="py-3 px-4 font-medium">Estado Real</th>
                <th className="py-3 px-4 font-medium text-right">Acciones Satelitales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {sectors.map((sector) => {
                const risk = evaluateSectorRisk(sector);
                const solCount = solutions.filter((s) => s.sectorIds.includes(sector.id)).length;
                return (
                  <tr key={sector.id} className="hover:bg-slate-900/50 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-100">{sector.name}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {sector.code} · {sector.commune} · {solCount} medidas
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {sectorCategoryLabelEs(sector.category)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {sector.elevationM.toLocaleString('es-CL')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {sector.liveAirQuality ? `${sector.liveAirQuality.pm10} µg/m³` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-300">
                      {sector.liveHydrology ? `${sector.liveHydrology.riverDischargeM3s} m³/s` : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-mono font-medium ${
                          risk.level === 'critica'
                            ? 'text-red-400'
                            : risk.level === 'preventiva'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {risk.level === 'critica'
                          ? '✖ '
                          : risk.level === 'preventiva'
                          ? '▲ '
                          : '● '}
                        {riskLabelEs(risk.level)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectSector2D(sector.id)}
                          className="px-2.5 py-1 text-[11px] font-medium bg-[#080C12] hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-sm inline-flex items-center gap-1"
                        >
                          <MapPin className="w-3 h-3 text-cyan-400" />
                          2D
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectSector3D(sector.id)}
                          className="px-2.5 py-1 text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 rounded-sm inline-flex items-center gap-1"
                        >
                          <Globe className="w-3 h-3" />
                          3D
                        </button>
                        <a
                          href={getGoogleEarthUrl(sector)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 text-[11px] font-medium bg-[#080C12] hover:bg-slate-800 border border-slate-700 text-slate-300 rounded-sm inline-flex items-center gap-1"
                        >
                          Earth
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Critical Spatial Corridors & Regulatory Benchmarks */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Corredores Hidrológicos y de Conducción Monitoreados
            </h2>
            <div className="divide-y divide-slate-800/80">
              {GEOSPATIAL_CORRIDORS.map((corridor) => (
                <div key={corridor.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-100">{corridor.name}</span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {corridor.path.length} nodos georreferenciados
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{corridor.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Marco Normativo y Sensores de Referencia (Chile)
            </h2>
            <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <li>
                <span className="font-mono text-cyan-400">DS 248 SERNAGEOMIN:</span> Estabilidad física de muros de depósitos de relaves, control de nivel freático y respuesta post-sísmica.
              </li>
              <li>
                <span className="font-mono text-cyan-400">NCh 1333 / DGA:</span> Calidad de aguas superficiales en Estero San Francisco y Río Mapocho (pH, conductividad, sulfatos y cobre disuelto).
              </li>
              <li>
                <span className="font-mono text-cyan-400">DS 59 / Plan Glaciares SMA:</span> Norma primaria de material particulado MP10 en Colina / Lo Barnechea y vigilancia óptica NDSI de albedo en criosfera.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

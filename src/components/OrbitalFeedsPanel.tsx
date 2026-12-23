import { useState } from 'react';
import {
  Activity,
  ExternalLink,
  Layers,
  RefreshCw,
  Satellite,
  Wind,
} from 'lucide-react';
import type { LiveMonitoringPayload, MonitoredSector } from '../types/monitoring';
import { windCompassEs } from '../utils/riskEngine';

interface OrbitalFeedsPanelProps {
  liveData: LiveMonitoringPayload | null;
  loading: boolean;
  error: string | null;
  sectors: MonitoredSector[];
  onRefresh: () => void;
  onEnableNasaLayer: () => void;
}

export function OrbitalFeedsPanel({
  liveData,
  loading,
  error,
  sectors,
  onRefresh,
  onEnableNasaLayer,
}: OrbitalFeedsPanelProps) {
  const [failedPreviews, setFailedPreviews] = useState<Record<string, boolean>>({});

  const sentinelScenes = Array.isArray(liveData?.sentinelScenes) ? liveData.sentinelScenes : [];
  const earthquakes = Array.isArray(liveData?.earthquakes) ? liveData.earthquakes : [];
  const naturalEvents = Array.isArray(liveData?.naturalEvents) ? liveData.naturalEvents : [];
  const safeSectors = Array.isArray(sectors) ? sectors : [];

  const fetchedLabel = liveData?.fetchedAt
    ? new Date(liveData.fetchedAt).toLocaleString('es-CL', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Sin sincronizar';

  return (
    <div className="h-full overflow-y-auto bg-[#080C12]">
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-100">
              Fuentes Satelitales y Ambientales en Tiempo Real
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Conexión directa en vivo a ESA Copernicus Sentinel-2 L2A (STAC), Copernicus CAMS Calidad del Aire, Meteorología de Alta Cordillera (Isoterma 0°C) y Red Sísmica USGS sobre Los Bronces y Las Tórtolas.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onEnableNasaLayer}
              className="px-3.5 py-2 text-xs font-medium bg-[#0F1622] hover:bg-slate-800 border border-slate-700 text-cyan-200 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              Activar Capa Orbital NASA GIBS
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-3.5 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Sincronizando…' : 'Actualizar Datos Reales'}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-md bg-red-950/40 border border-red-800/60 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* Source Connectivity Summary (6 Real Public Sources) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">ESA Copernicus Sentinel-2 L2A</p>
            <p className="text-sm font-mono font-semibold text-slate-100 mt-1">
              {liveData?.sources?.sentinel2 === 'online'
                ? `● Conectado (${sentinelScenes.length} escenas)`
                : loading
                ? 'Consultando catálogo…'
                : '✖ Sin conexión'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Cuadrante MGRS 19HCD · Óptico 10m
            </p>
          </div>

          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Copernicus CAMS Aire y Polvo</p>
            <p className="text-sm font-mono font-semibold text-slate-100 mt-1">
              {liveData?.sources?.airQuality === 'online'
                ? '● En vivo (6 sectores)'
                : loading
                ? 'Consultando…'
                : '✖ Sin conexión'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              MP10, MP2.5, Polvo Mineral, SO₂, AOD
            </p>
          </div>

          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Copernicus GloFAS Hidrología</p>
            <p className="text-sm font-mono font-semibold text-slate-100 mt-1">
              {liveData?.sources?.hydrology === 'online'
                ? '● En vivo (Caudales m³/s)'
                : loading
                ? 'Consultando…'
                : '✖ Sin conexión'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Descarga hídrica y anomalía de crecida en cuenca
            </p>
          </div>

          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Meteorología Cordillera</p>
            <p className="text-sm font-mono font-semibold text-slate-100 mt-1">
              {liveData?.sources?.weather === 'online'
                ? '● En vivo (Isoterma 0°C)'
                : loading
                ? 'Consultando…'
                : '✖ Sin conexión'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Viento, ráfagas, lluvia, nieve y cota 0°C
            </p>
          </div>

          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">Red Sísmica USGS (250 km)</p>
            <p className="text-sm font-mono font-semibold text-slate-100 mt-1">
              {liveData?.sources?.seismic === 'online'
                ? `● En vivo (${earthquakes.length} eventos)`
                : loading
                ? 'Consultando…'
                : '✖ Sin conexión'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Última sincronización: {fetchedLabel}
            </p>
          </div>

          <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800">
            <p className="text-xs text-slate-400">NASA EONET Eventos Naturales</p>
            <p className="text-sm font-mono font-semibold text-slate-100 mt-1">
              {liveData?.sources?.eonet === 'online'
                ? `● En vivo (${naturalEvents.length} activos)`
                : loading
                ? 'Consultando…'
                : '✖ Sin conexión'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Incendios, deslizamientos y tormentas Chile Central
            </p>
          </div>
        </div>

        {/* ESA Sentinel-2 L2A Real Orbital Captures */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Satellite className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Pasadas Orbitales Reales ESA Sentinel-2 L2A sobre Los Bronces y Las Tórtolas
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-400">
              Catálogo AWS Earth Search STAC · Tile 19HCD
            </span>
          </div>

          {sentinelScenes.length === 0 ? (
            <div className="p-6 rounded-md bg-[#0B111B] border border-slate-800 text-xs text-slate-400">
              {loading
                ? 'Cargando capturas orbitales reales de Sentinel-2 L2A…'
                : 'No se encontraron escenas Sentinel-2 recientes en este momento.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sentinelScenes.map((scene) => {
                const dtFormatted = new Date(scene.datetime).toLocaleString('es-CL', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const previewFailed = failedPreviews[scene.id];

                return (
                  <article
                    key={scene.id}
                    className="rounded-md bg-[#0B111B] border border-slate-800 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-video bg-[#080C12] relative border-b border-slate-800 overflow-hidden">
                      {scene.previewProxyUrl && !previewFailed ? (
                        <img
                          src={scene.previewProxyUrl}
                          alt={`Captura satelital real ${scene.id} sobre Los Bronces`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedPreviews((prev) => ({ ...prev, [scene.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-slate-950">
                          <Satellite className="w-6 h-6 text-slate-600 mb-1.5" />
                          <span className="text-[11px] font-mono text-slate-500">
                            {scene.id}
                          </span>
                        </div>
                      )}
                      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 py-2 flex items-center justify-between text-[11px] font-mono">
                        <span className="text-slate-100">{scene.platform}</span>
                        <span
                          className={
                            scene.cloudCoverPct < 20
                              ? 'text-emerald-300'
                              : scene.cloudCoverPct < 50
                              ? 'text-amber-300'
                              : 'text-slate-300'
                          }
                        >
                          Nubosidad {scene.cloudCoverPct}%
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 space-y-2 text-xs flex-1 flex flex-col justify-between">
                      <div>
                        <p className="font-mono text-[11px] text-cyan-300 truncate">
                          {scene.id}
                        </p>
                        <p className="text-slate-300 mt-0.5">{dtFormatted} CLT</p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 font-mono tabular-nums text-[11px]">
                        <div>
                          <span className="text-slate-500 block">Nieve/Hielo</span>
                          <span className="text-slate-200">{scene.snowIcePct}%</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Agua</span>
                          <span className="text-cyan-300">{scene.waterPct}%</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Vegetación</span>
                          <span className="text-emerald-300">{scene.vegetationPct}%</span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Copernicus CAMS, Alpine Meteorology & GloFAS Table across the 6 sectors */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Wind className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Lecturas Atmosféricas, Meteorológicas e Hidrológicas Reales por Sector (En Vivo)
            </h2>
          </div>

          <div className="overflow-x-auto border border-slate-800 rounded-md bg-[#0B111B]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Sector</th>
                  <th className="py-2.5 px-3 font-medium text-right">Temp (°C)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Viento / Racha orog.</th>
                  <th className="py-2.5 px-3 font-medium text-right">Isoterma 0°C</th>
                  <th className="py-2.5 px-3 font-medium text-right">MP10 (µg/m³)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Polvo (µg/m³)</th>
                  <th className="py-2.5 px-3 font-medium text-right">SO₂ (µg/m³)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Caudal GloFAS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                {safeSectors.map((s) => {
                  const wx = s.liveWeather;
                  const aq = s.liveAirQuality;
                  const hy = s.liveHydrology;
                  return (
                    <tr key={s.id} className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-4 font-sans">
                        <span className="font-medium text-slate-100 block">{s.shortName}</span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {s.elevationM.toLocaleString('es-CL')} msnm
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">
                        {wx ? `${wx.temperatureC.toFixed(1)}°` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200 whitespace-nowrap">
                        {wx
                          ? `${wx.windSpeedKmh} / ${wx.windGustsKmh} km/h ${windCompassEs(
                              wx.windDirectionDeg
                            )}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-cyan-300">
                        {wx ? `${wx.freezingLevelM.toLocaleString('es-CL')} m` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-100">
                        {aq ? aq.pm10.toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">
                        {aq ? aq.dust.toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">
                        {aq ? aq.so2.toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-emerald-300 whitespace-nowrap">
                        {hy ? `${hy.riverDischargeM3s.toFixed(2)} m³/s` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Live USGS Seismic Monitor */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Actividad Sísmica Real Reciente (Radio 250 km · USGS)
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-400">
              Vigilancia DS 248 Estabilidad de Muros de Relaves
            </span>
          </div>

          {earthquakes.length === 0 ? (
            <div className="p-5 rounded-md bg-[#0B111B] border border-slate-800 text-xs text-slate-400">
              Sin eventos sísmicos M≥2.5 reportados recientemente por USGS en el radio de 250 km.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-800 rounded-md bg-[#0B111B]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Magnitud</th>
                    <th className="py-2.5 px-4 font-medium">Referencia Geográfica</th>
                    <th className="py-2.5 px-3 font-medium text-right">Profundidad</th>
                    <th className="py-2.5 px-3 font-medium text-right">Dist. Los Bronces</th>
                    <th className="py-2.5 px-3 font-medium text-right">Dist. Las Tórtolas</th>
                    <th className="py-2.5 px-4 font-medium text-right">Fecha / USGS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {earthquakes.map((eq) => {
                    const isNotable = eq.magnitude >= 4.0;
                    return (
                      <tr key={eq.id} className="hover:bg-slate-900/50">
                        <td className="py-2.5 px-4">
                          <span
                            className={`font-semibold ${
                              eq.magnitude >= 5.0
                                ? 'text-red-400'
                                : isNotable
                                ? 'text-amber-400'
                                : 'text-slate-200'
                            }`}
                          >
                            M {eq.magnitude.toFixed(1)}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-sans text-slate-200">{eq.place}</td>
                        <td className="py-2.5 px-3 text-right text-slate-300">
                          {eq.depthKm.toFixed(1)} km
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-200">
                          {eq.distanceToLosBroncesKm} km
                        </td>
                        <td className="py-2.5 px-3 text-right text-cyan-300">
                          {eq.distanceToLasTortolasKm} km
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <a
                            href={eq.usgsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-slate-400 hover:text-cyan-300 inline-flex items-center gap-1"
                          >
                            {new Date(eq.timeIso).toLocaleString('es-CL', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Scientific Transparency Note */}
        <div className="p-4 rounded-md bg-[#0B111B] border border-slate-800 text-xs text-slate-400 leading-relaxed">
          <span className="text-emerald-300 font-medium">Modo Estricto 100% Datos Reales:</span>{' '}
          Todas las métricas y anomalías mostradas provienen exclusivamente de fuentes públicas abiertas consultadas en tiempo real (ESA Sentinel-2 L2A, Copernicus CAMS, Copernicus GloFAS, Open-Meteo Cordillera, Red Sísmica USGS y NASA EONET/GIBS), dispuestas para consulta abierta de la ciudadanía y la comunidad académica. Los instrumentos privados internos de faena sin API pública han sido excluidos para evitar cualquier dato simulado.
        </div>
      </div>
    </div>
  );
}

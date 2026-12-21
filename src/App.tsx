import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { BasinOverviewView } from './components/BasinOverviewView';
import { ManualAlertModal } from './components/ManualAlertModal';
import { OrbitalFeedsPanel } from './components/OrbitalFeedsPanel';
import { SatelliteViewport } from './components/SatelliteViewport';
import { SectorInspector } from './components/SectorInspector';
import { SolutionsView } from './components/SolutionsView';
import {
  ENVIRONMENTAL_SCENARIOS,
  INITIAL_ALERTS,
  INITIAL_SECTORS,
  INITIAL_SOLUTIONS,
} from './data/losBroncesData';
import type {
  ActiveTab,
  AlertStatus,
  EarlyWarningAlert,
  LatLngPoint,
  LiveMonitoringPayload,
  MapLayerVisibility,
  MapViewMode,
  PreventiveSolution,
  ScenarioId,
  SolutionStatus,
} from './types/monitoring';
import {
  applyScenarioAndMitigation,
  buildDynamicScenarioAlerts,
  buildRealLiveAlerts,
  windCompassEs,
} from './utils/riskEngine';

const STORAGE_SOLUTIONS_KEY = 'geovigia_los_bronces_solutions_v1';
const STORAGE_ALERTS_KEY = 'geovigia_los_bronces_alerts_v1';

function loadStoredSolutions(): PreventiveSolution[] {
  try {
    const raw = localStorage.getItem(STORAGE_SOLUTIONS_KEY);
    if (!raw) return INITIAL_SOLUTIONS;
    const parsed = JSON.parse(raw) as PreventiveSolution[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_SOLUTIONS;
  } catch {
    return INITIAL_SOLUTIONS;
  }
}

function loadStoredAlerts(): EarlyWarningAlert[] {
  try {
    const raw = localStorage.getItem(STORAGE_ALERTS_KEY);
    if (!raw) return INITIAL_ALERTS;
    const parsed = JSON.parse(raw) as EarlyWarningAlert[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_ALERTS;
  } catch {
    return INITIAL_ALERTS;
  }
}

function getYesterdayUtcIsoDate(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('monitor');
  const [selectedSectorId, setSelectedSectorId] = useState<string>('botadero-donoso');
  const [mapMode, setMapMode] = useState<MapViewMode>('hybrid');
  const [scenarioId, setScenarioId] = useState<ScenarioId>('normal');
  const [tick, setTick] = useState<number>(0);

  // Real live satellite, atmospheric, alpine weather & USGS seismic telemetry
  const [liveData, setLiveData] = useState<LiveMonitoringPayload | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(true);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [layers, setLayers] = useState<MapLayerVisibility>({
    tailingsAndDumps: true,
    hydroCorridors: true,
    influenceZones: true,
    glacierBuffers: true,
    sensorStations: true,
    earthquakesUsgs: true,
    nasaGibsOrbital: false,
  });

  const [cameraCommand, setCameraCommand] = useState<{
    targetSectorId: string | 'overview';
    seq: number;
  }>({ targetSectorId: 'overview', seq: 0 });

  const [solutions, setSolutions] = useState<PreventiveSolution[]>(loadStoredSolutions);
  const [persistedAlerts, setPersistedAlerts] = useState<EarlyWarningAlert[]>(loadStoredAlerts);
  const [dynamicAlertOverrides, setDynamicAlertOverrides] = useState<
    Record<string, { status: AlertStatus; note?: string }>
  >({});

  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [pickCoordinateMode, setPickCoordinateMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<LatLngPoint | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const fetchLiveTelemetry = useCallback(async (forceRefresh = false) => {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetch(
        forceRefresh ? '/api/live-monitoring?refresh=true' : '/api/live-monitoring'
      );
      if (!res.ok) {
        throw new Error(`Error ${res.status} al sincronizar fuentes reales.`);
      }
      const data = (await res.json()) as LiveMonitoringPayload;
      setLiveData(data);
    } catch (err) {
      setLiveError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con las fuentes satelitales y meteorológicas.'
      );
    } finally {
      setLiveLoading(false);
    }
  }, []);

  // Fetch real live satellite & atmospheric data on boot and refresh every 5 minutes
  useEffect(() => {
    fetchLiveTelemetry(false);
    const interval = window.setInterval(() => {
      fetchLiveTelemetry(false);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [fetchLiveTelemetry]);

  // Subtle refresh tick for private in-situ model visualization
  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 6000);
    return () => window.clearInterval(id);
  }, []);

  // Listen for Google Maps Platform quota exhaustion events (Case A Defense)
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Persist user solutions & manual alerts locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SOLUTIONS_KEY, JSON.stringify(solutions));
    } catch {
      // Ignore storage quota errors
    }
  }, [solutions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ALERTS_KEY, JSON.stringify(persistedAlerts));
    } catch {
      // Ignore storage quota errors
    }
  }, [persistedAlerts]);

  const activeScenario = useMemo(
    () =>
      ENVIRONMENTAL_SCENARIOS.find((s) => s.id === scenarioId) ??
      ENVIRONMENTAL_SCENARIOS[0],
    [scenarioId]
  );

  const liveSectors = useMemo(
    () =>
      applyScenarioAndMitigation(
        INITIAL_SECTORS,
        activeScenario,
        solutions,
        tick,
        liveData
      ),
    [activeScenario, solutions, tick, liveData]
  );

  const selectedSector = useMemo(
    () => liveSectors.find((s) => s.id === selectedSectorId) ?? liveSectors[0],
    [liveSectors, selectedSectorId]
  );

  // Merge REAL live alerts (USGS / Copernicus CAMS / Alpine Meteo) + simulated scenario + persisted alerts
  const allAlerts = useMemo(() => {
    const realAlerts = buildRealLiveAlerts(liveSectors, liveData, solutions);
    const scenarioAlerts = buildDynamicScenarioAlerts(
      liveSectors,
      activeScenario,
      solutions
    );

    const combinedDynamic = [...realAlerts, ...scenarioAlerts].map((a) => {
      const override = dynamicAlertOverrides[a.id];
      if (!override) return a;
      return {
        ...a,
        status: override.status,
        operatorNotes: override.note ?? a.operatorNotes,
      };
    });

    return [...combinedDynamic, ...persistedAlerts];
  }, [liveSectors, liveData, activeScenario, solutions, dynamicAlertOverrides, persistedAlerts]);

  const openCriticalCount = useMemo(
    () => allAlerts.filter((a) => a.severity === 'critica' && a.status !== 'resuelta').length,
    [allAlerts]
  );

  const openPreventiveCount = useMemo(
    () => allAlerts.filter((a) => a.severity === 'preventiva' && a.status !== 'resuelta').length,
    [allAlerts]
  );

  // Real live meteorology summary for the Los Bronces pit sector when in Actual mode
  const liveMeteoHeadline = useMemo(() => {
    if (activeScenario.id !== 'normal') return activeScenario.meteoSummary;
    const donoso = liveData?.sectors['botadero-donoso'];
    const tortolas = liveData?.sectors['las-tortolas'];
    if (!donoso?.weather) return activeScenario.meteoSummary;
    const w = donoso.weather;
    const pm10 = tortolas?.airQuality?.pm10;
    return `En vivo Los Bronces: ${w.temperatureC}°C · Viento ${w.windGustsKmh} km/h ${windCompassEs(
      w.windDirectionDeg
    )} · Iso 0°C: ${w.freezingLevelM.toLocaleString('es-CL')} m${
      pm10 !== undefined ? ` · Las Tórtolas MP10: ${pm10} µg/m³` : ''
    }`;
  }, [activeScenario, liveData]);

  const orbitalDateStr = liveData?.latestClearSentinelDate ?? getYesterdayUtcIsoDate();

  const handleSelectSector = useCallback((sectorId: string) => {
    setSelectedSectorId(sectorId);
    setCameraCommand((prev) => ({ targetSectorId: sectorId, seq: prev.seq + 1 }));
  }, []);

  const handleRequestOverview = useCallback(() => {
    setMapMode((prev) => (prev === 'earth3d' ? 'hybrid' : prev));
    setCameraCommand((prev) => ({ targetSectorId: 'overview', seq: prev.seq + 1 }));
  }, []);

  const handleToggleLayer = useCallback((key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleEnableNasaLayer = useCallback(() => {
    setLayers((prev) => ({ ...prev, nasaGibsOrbital: true }));
    setMapMode('hybrid');
    setActiveTab('monitor');
    setCameraCommand((prev) => ({ targetSectorId: 'overview', seq: prev.seq + 1 }));
  }, []);

  const handleUpdateSolutionStatus = useCallback(
    (solutionId: string, nextStatus: SolutionStatus) => {
      setSolutions((prev) =>
        prev.map((s) => (s.id === solutionId ? { ...s, status: nextStatus } : s))
      );
    },
    []
  );

  const handleActivateSolutionStep = useCallback((solutionId: string) => {
    setSolutions((prev) =>
      prev.map((s) => {
        if (s.id !== solutionId) return s;
        const next: SolutionStatus =
          s.status === 'recomendada' ? 'en_ejecucion' : 'implementada';
        return { ...s, status: next };
      })
    );
  }, []);

  const handleAddSolution = useCallback(
    (payload: Omit<PreventiveSolution, 'id' | 'code'>) => {
      setSolutions((prev) => {
        const nextNum = prev.length + 1;
        const created: PreventiveSolution = {
          ...payload,
          id: `sol-custom-${Date.now()}`,
          code: `PRE-${String(nextNum).padStart(2, '0')}`,
        };
        return [created, ...prev];
      });
    },
    []
  );

  const handleUpdateAlertStatus = useCallback(
    (alertId: string, status: AlertStatus, note?: string) => {
      if (alertId.startsWith('sim-') || alertId.startsWith('live-')) {
        setDynamicAlertOverrides((prev) => ({
          ...prev,
          [alertId]: { status, note: note ?? prev[alertId]?.note },
        }));
        return;
      }
      setPersistedAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? { ...a, status, operatorNotes: note !== undefined ? note : a.operatorNotes }
            : a
        )
      );
    },
    []
  );

  const handleCreateManualAlert = useCallback(
    (payload: Omit<EarlyWarningAlert, 'id' | 'detectedAt' | 'status'>) => {
      const nowStr = new Date().toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const created: EarlyWarningAlert = {
        ...payload,
        id: `alt-man-${Date.now()}`,
        detectedAt: `Hoy · ${nowStr} CLT`,
        status: 'activa',
      };
      setPersistedAlerts((prev) => [created, ...prev]);
      setPickedCoords(null);
      setSelectedSectorId(payload.sectorId);
      setActiveTab('alertas');
    },
    []
  );

  const handleLocateFromOtherView = useCallback((sectorId: string, use3D = false) => {
    setSelectedSectorId(sectorId);
    setActiveTab('monitor');
    if (use3D) {
      setMapMode('earth3d');
    } else {
      setMapMode((prev) => (prev === 'earth3d' ? 'hybrid' : prev));
      setCameraCommand((prev) => ({ targetSectorId: sectorId, seq: prev.seq + 1 }));
    }
  }, []);

  const handleStartPickCoordinate = useCallback(() => {
    setAlertModalOpen(false);
    setActiveTab('monitor');
    setMapMode((prev) => (prev === 'earth3d' ? 'hybrid' : prev));
    setPickCoordinateMode(true);
  }, []);

  const handleMapCoordinatePicked = useCallback((coords: LatLngPoint) => {
    setPickedCoords(coords);
    setPickCoordinateMode(false);
    setAlertModalOpen(true);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#080C12] text-slate-100 overflow-hidden">
      {/* Mandatory Google Maps Platform Demo Key Quota Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 px-5 border-b border-slate-800 bg-[#0B111B] flex items-center justify-between gap-8">
        <a
          href="#monitor"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('monitor');
          }}
          className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          GeoVigía Los Bronces
        </a>

        <nav
          className="flex items-center gap-6 overflow-x-auto"
          aria-label="Navegación principal"
        >
          {(
            [
              ['monitor', 'Monitor Satelital'],
              ['satelites', 'Satélites en Vivo'],
              ['alertas', 'Alertas Tempranas'],
              ['soluciones', 'Soluciones Preventivas'],
              ['cuenca', 'Estaciones y Cuenca'],
            ] as [ActiveTab, string][]
          ).map(([tab, label]) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`py-4 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-cyan-400 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setAlertModalOpen(true)}
            className="px-4 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Emitir Alerta
          </button>
        </div>
      </header>

      {/* Workspace Telemetry & Real Satellite Sync Toolbar */}
      <div className="shrink-0 px-5 py-2 border-b border-slate-800/90 bg-[#080C12] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400 whitespace-nowrap">Modo de análisis:</span>
          <div
            className="inline-flex items-center p-0.5 bg-[#0B111B] border border-slate-800 rounded-md overflow-x-auto"
            role="group"
            aria-label="Selector de datos en vivo y simulador de escenarios"
          >
            {ENVIRONMENTAL_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScenarioId(sc.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  scenarioId === sc.id
                    ? sc.id === 'normal'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={sc.description}
              >
                {sc.id === 'normal' ? 'En Vivo Real' : sc.shortLabel}
              </button>
            ))}
          </div>
          <span className="hidden xl:inline text-[11px] font-mono tabular-nums text-slate-400 ml-1">
            {liveMeteoHeadline}
          </span>
        </div>

        <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums">
          <button
            type="button"
            onClick={() => setActiveTab('alertas')}
            className="inline-flex items-center gap-2.5 text-slate-300 hover:text-white transition-colors whitespace-nowrap"
          >
            <span className={openCriticalCount > 0 ? 'text-red-400 font-semibold' : 'text-slate-400'}>
              ✖ {openCriticalCount} Críticas
            </span>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span className={openPreventiveCount > 0 ? 'text-amber-400 font-semibold' : 'text-slate-400'}>
              ▲ {openPreventiveCount} Preventivas
            </span>
          </button>

          <button
            type="button"
            onClick={() => fetchLiveTelemetry(true)}
            disabled={liveLoading}
            className="px-2.5 py-1 bg-[#0B111B] hover:bg-slate-800 border border-slate-800 rounded-sm text-slate-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60"
            title="Sincronizar ahora con ESA Sentinel-2, Copernicus CAMS, Open-Meteo y USGS"
          >
            <RefreshCw className={`w-3 h-3 text-cyan-400 ${liveLoading ? 'animate-spin' : ''}`} />
            <span>
              {liveLoading
                ? 'Sincronizando…'
                : liveData
                ? 'Datos reales activos'
                : 'Reintentar enlace'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content Stage */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'monitor' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
            <section className="flex-1 min-h-[420px] lg:min-h-0 relative">
              <SatelliteViewport
                sectors={liveSectors}
                earthquakes={liveData?.earthquakes ?? []}
                orbitalDateStr={orbitalDateStr}
                selectedSectorId={selectedSector.id}
                onSelectSector={handleSelectSector}
                mapMode={mapMode}
                onMapModeChange={setMapMode}
                layers={layers}
                onToggleLayer={handleToggleLayer}
                cameraCommand={cameraCommand}
                onRequestOverview={handleRequestOverview}
                pickCoordinateMode={pickCoordinateMode}
                onPickCoordinate={handleMapCoordinatePicked}
              />
            </section>

            <SectorInspector
              sector={selectedSector}
              allSectors={liveSectors}
              onSelectSector={handleSelectSector}
              solutions={solutions}
              onUpdateSolutionStatus={handleUpdateSolutionStatus}
              onOpen3DForSector={(sectorId) => handleLocateFromOtherView(sectorId, true)}
              onOpenSolutionsTab={() => setActiveTab('soluciones')}
            />
          </div>
        )}

        {activeTab === 'satelites' && (
          <OrbitalFeedsPanel
            liveData={liveData}
            loading={liveLoading}
            error={liveError}
            sectors={liveSectors}
            onRefresh={() => fetchLiveTelemetry(true)}
            onEnableNasaLayer={handleEnableNasaLayer}
          />
        )}

        {activeTab === 'alertas' && (
          <AlertsView
            alerts={allAlerts}
            solutions={solutions}
            onLocateSector={(sectorId) => handleLocateFromOtherView(sectorId, false)}
            onUpdateAlertStatus={handleUpdateAlertStatus}
            onActivateSolution={handleActivateSolutionStep}
            onOpenNewAlertModal={() => setAlertModalOpen(true)}
          />
        )}

        {activeTab === 'soluciones' && (
          <SolutionsView
            solutions={solutions}
            sectors={liveSectors}
            onUpdateStatus={handleUpdateSolutionStatus}
            onAddSolution={handleAddSolution}
          />
        )}

        {activeTab === 'cuenca' && (
          <BasinOverviewView
            sectors={liveSectors}
            solutions={solutions}
            onInspectSector2D={(sectorId) => handleLocateFromOtherView(sectorId, false)}
            onInspectSector3D={(sectorId) => handleLocateFromOtherView(sectorId, true)}
          />
        )}
      </main>

      <ManualAlertModal
        isOpen={alertModalOpen}
        onClose={() => {
          setAlertModalOpen(false);
          setPickCoordinateMode(false);
        }}
        sectors={liveSectors}
        solutions={solutions}
        defaultSectorId={selectedSector.id}
        pickedCoords={pickedCoords}
        onStartPickOnMap={handleStartPickCoordinate}
        onCreateAlert={handleCreateManualAlert}
      />
    </div>
  );
}

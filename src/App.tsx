import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Cloud, Info, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { AboutPlatformModal } from './components/AboutPlatformModal';
import { AlertsView } from './components/AlertsView';
import { BasinOverviewView } from './components/BasinOverviewView';
import { ManualAlertModal } from './components/ManualAlertModal';
import { OrbitalFeedsPanel } from './components/OrbitalFeedsPanel';
import { SatelliteViewport } from './components/SatelliteViewport';
import { SectorInspector } from './components/SectorInspector';
import { SolutionsView } from './components/SolutionsView';
import {
  INITIAL_SECTORS,
  INITIAL_SOLUTIONS,
} from './data/losBroncesData';
import { auth, signInWithGoogle, signOutGoogle } from './firebase';
import {
  createCloudAlert,
  createCloudSolution,
  ensureTeamMemberProfile,
  seedBaseSolutionsToCloud,
  subscribeCloudSolutions,
  subscribeSharedAlerts,
  updateCloudAlertStatus,
  updateCloudSolutionStatus,
} from './services/firestoreSync';
import type {
  ActiveTab,
  AlertStatus,
  EarlyWarningAlert,
  EvidenceVerificationStatus,
  LatLngPoint,
  LiveMonitoringPayload,
  MapLayerVisibility,
  MapViewMode,
  PreventiveSolution,
  SolutionEvidence,
  SolutionStatus,
  TeamMemberProfile,
} from './types/monitoring';
import {
  buildRealLiveAlerts,
  hydrateLiveSectors,
  windCompassEs,
} from './utils/riskEngine';

const STORAGE_SOLUTIONS_KEY = 'geovigia_los_bronces_solutions_real_v2';
const STORAGE_ALERTS_KEY = 'geovigia_los_bronces_alerts_real_v2';
const STORAGE_EVIDENCES_KEY = 'geovigia_los_bronces_evidences_v1';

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
    if (!raw) return [];
    const parsed = JSON.parse(raw) as EarlyWarningAlert[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStoredEvidences(): Record<string, SolutionEvidence[]> {
  try {
    const raw = localStorage.getItem(STORAGE_EVIDENCES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SolutionEvidence[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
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

  // Firebase Auth & Shared Cloud Sync State
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [teamProfile, setTeamProfile] = useState<TeamMemberProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [cloudSolutions, setCloudSolutions] = useState<PreventiveSolution[] | null>(null);
  const [cloudAlerts, setCloudAlerts] = useState<EarlyWarningAlert[]>([]);
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  // 100% Real live satellite, atmospheric, hydrological (GloFAS), alpine weather, USGS seismic & NASA EONET telemetry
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

  // Local fallback state (only user-created manual alerts; zero mock alerts)
  const [localSolutions, setLocalSolutions] = useState<PreventiveSolution[]>(loadStoredSolutions);
  const [localAlerts, setLocalAlerts] = useState<EarlyWarningAlert[]>(loadStoredAlerts);
  const [localEvidencesBySolution, setLocalEvidencesBySolution] = useState<
    Record<string, SolutionEvidence[]>
  >(loadStoredEvidences);
  const [liveAlertOverrides, setLiveAlertOverrides] = useState<
    Record<string, { status: AlertStatus; note?: string }>
  >({});

  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [pickCoordinateMode, setPickCoordinateMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<LatLngPoint | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setCloudError(null);

      if (nextUser && nextUser.emailVerified) {
        try {
          const profile = await ensureTeamMemberProfile(nextUser);
          setTeamProfile(profile);
        } catch (err) {
          setCloudError(
            err instanceof Error
              ? err.message
              : 'No se pudo verificar el perfil del equipo en Firebase.'
          );
        }
      } else {
        setTeamProfile(null);
        setCloudSolutions(null);
        setCloudAlerts([]);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to shared Firestore collections ONLY once auth is resolved and email is verified
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const unsubSolutions = subscribeCloudSolutions(
      (items) => {
        setCloudSolutions(items);
        setCloudError(null);
      },
      (err) => setCloudError(err.message)
    );

    const unsubAlerts = subscribeSharedAlerts(
      (items) => {
        setCloudAlerts(items);
      },
      (err) => setCloudError(err.message)
    );

    return () => {
      unsubSolutions();
      unsubAlerts();
    };
  }, [authReady, user]);

  const isCloudAuthenticated = Boolean(authReady && user && user.emailVerified);
  const isCoordinator = Boolean(
    isCloudAuthenticated &&
      (teamProfile?.role === 'coordinador' || user?.email === 'visionbionica@gmail.com')
  );
  const cloudCatalogEmpty = isCloudAuthenticated && cloudSolutions !== null && cloudSolutions.length === 0;

  const solutions = useMemo<PreventiveSolution[]>(() => {
    if (isCloudAuthenticated && cloudSolutions && cloudSolutions.length > 0) {
      return cloudSolutions;
    }
    return localSolutions.map((sol) => ({
      ...sol,
      evidenceCount: localEvidencesBySolution[sol.id]?.length ?? 0,
      isCloudSynced: false,
    }));
  }, [isCloudAuthenticated, cloudSolutions, localSolutions, localEvidencesBySolution]);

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
      const raw = (await res.json()) as Partial<LiveMonitoringPayload>;
      const normalized: LiveMonitoringPayload = {
        fetchedAt: raw?.fetchedAt ?? new Date().toISOString(),
        sources: {
          weather: raw?.sources?.weather ?? 'error',
          airQuality: raw?.sources?.airQuality ?? 'error',
          hydrology: raw?.sources?.hydrology ?? 'error',
          seismic: raw?.sources?.seismic ?? 'error',
          sentinel2: raw?.sources?.sentinel2 ?? 'error',
          eonet: raw?.sources?.eonet ?? 'error',
        },
        sectors: raw?.sectors && typeof raw.sectors === 'object' ? raw.sectors : {},
        earthquakes: Array.isArray(raw?.earthquakes) ? raw.earthquakes : [],
        sentinelScenes: Array.isArray(raw?.sentinelScenes) ? raw.sentinelScenes : [],
        naturalEvents: Array.isArray(raw?.naturalEvents) ? raw.naturalEvents : [],
        latestClearSentinelDate: raw?.latestClearSentinelDate ?? null,
      };
      setLiveData(normalized);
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

  // Fetch real live satellite, atmospheric, hydrological & seismic data on boot and every 5 minutes
  useEffect(() => {
    fetchLiveTelemetry(false);
    const interval = window.setInterval(() => {
      fetchLiveTelemetry(false);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [fetchLiveTelemetry]);

  // Listen for Google Maps Platform quota exhaustion events (Case A Defense)
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Persist local fallback state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SOLUTIONS_KEY, JSON.stringify(localSolutions));
    } catch {
      // Ignore storage quota errors
    }
  }, [localSolutions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ALERTS_KEY, JSON.stringify(localAlerts));
    } catch {
      // Ignore storage quota errors
    }
  }, [localAlerts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EVIDENCES_KEY, JSON.stringify(localEvidencesBySolution));
    } catch {
      // Ignore storage quota errors
    }
  }, [localEvidencesBySolution]);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    setCloudError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar el inicio de sesión con Google.'
      );
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOutGoogle();
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSeedCloudCatalog = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    setSeedingCloud(true);
    setCloudError(null);
    try {
      await seedBaseSolutionsToCloud(user, INITIAL_SOLUTIONS);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'No se pudo inicializar el plan base en la nube.'
      );
    } finally {
      setSeedingCloud(false);
    }
  }, [user]);

  // 100% Real live sectors (no simulated sensors, no fake jitter)
  const liveSectors = useMemo(
    () => hydrateLiveSectors(INITIAL_SECTORS, liveData),
    [liveData]
  );

  const selectedSector = useMemo(
    () => liveSectors.find((s) => s.id === selectedSectorId) ?? liveSectors[0],
    [liveSectors, selectedSectorId]
  );

  // Merge ONLY 100% REAL live alerts + team-logged field alerts (zero mock alerts)
  const allAlerts = useMemo(() => {
    const realAlerts = buildRealLiveAlerts(liveSectors, liveData, solutions).map((a) => {
      const override = liveAlertOverrides[a.id];
      if (!override) return a;
      return {
        ...a,
        status: override.status,
        operatorNotes: override.note ?? a.operatorNotes,
      };
    });

    return isCloudAuthenticated
      ? [...realAlerts, ...cloudAlerts, ...localAlerts]
      : [...realAlerts, ...localAlerts];
  }, [
    liveSectors,
    liveData,
    solutions,
    liveAlertOverrides,
    isCloudAuthenticated,
    cloudAlerts,
    localAlerts,
  ]);

  const openCriticalCount = useMemo(
    () => allAlerts.filter((a) => a.severity === 'critica' && a.status !== 'resuelta').length,
    [allAlerts]
  );

  const openPreventiveCount = useMemo(
    () => allAlerts.filter((a) => a.severity === 'preventiva' && a.status !== 'resuelta').length,
    [allAlerts]
  );

  const liveMeteoHeadline = useMemo(() => {
    const donoso = liveData?.sectors?.['botadero-donoso'];
    const tortolas = liveData?.sectors?.['las-tortolas'];
    const cuenca = liveData?.sectors?.['cuenca-san-francisco'];
    if (!donoso?.weather) {
      return liveLoading
        ? 'Consultando satélites ESA Sentinel-2, Copernicus CAMS, GloFAS, Open-Meteo y USGS…'
        : 'Sin conexión a fuentes reales — intenta re-sincronizar.';
    }
    const w = donoso.weather;
    const pm10 = tortolas?.airQuality?.pm10;
    const caudal = cuenca?.hydrology?.riverDischargeM3s;
    return `Los Bronces: ${w.temperatureC}°C · Viento ${w.windGustsKmh} km/h ${windCompassEs(
      w.windDirectionDeg
    )} · Iso 0°C: ${w.freezingLevelM.toLocaleString('es-CL')} m${
      pm10 !== undefined ? ` · Las Tórtolas MP10: ${pm10} µg/m³` : ''
    }${caudal !== undefined ? ` · Caudal GloFAS: ${caudal} m³/s` : ''}`;
  }, [liveData, liveLoading]);

  const orbitalDateStr = liveData?.latestClearSentinelDate ?? getYesterdayUtcIsoDate();
  const latestSentinelScene = liveData?.sentinelScenes?.[0] ?? null;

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
    async (solutionId: string, nextStatus: SolutionStatus) => {
      const target = solutions.find((s) => s.id === solutionId);
      if (isCloudAuthenticated && target?.isCloudSynced) {
        try {
          await updateCloudSolutionStatus(solutionId, nextStatus);
        } catch (err) {
          setCloudError(
            err instanceof Error ? err.message : 'Error al actualizar el estado en la nube.'
          );
        }
        return;
      }

      setLocalSolutions((prev) =>
        prev.map((s) => (s.id === solutionId ? { ...s, status: nextStatus } : s))
      );
    },
    [isCloudAuthenticated, solutions]
  );

  const handleActivateSolutionStep = useCallback(
    (solutionId: string) => {
      const current = solutions.find((s) => s.id === solutionId);
      if (!current) return;
      const next: SolutionStatus =
        current.status === 'recomendada' ? 'en_ejecucion' : 'implementada';
      void handleUpdateSolutionStatus(solutionId, next);
    },
    [solutions, handleUpdateSolutionStatus]
  );

  const handleAddSolution = useCallback(
    async (payload: Omit<PreventiveSolution, 'id' | 'code'>) => {
      if (isCloudAuthenticated && user) {
        try {
          await createCloudSolution(user, payload, solutions.length + 1);
        } catch (err) {
          setCloudError(
            err instanceof Error ? err.message : 'Error al guardar solución en la nube.'
          );
        }
        return;
      }

      setLocalSolutions((prev) => {
        const nextNum = prev.length + 1;
        const created: PreventiveSolution = {
          ...payload,
          id: `sol-custom-${Date.now()}`,
          code: `PRE-${String(nextNum).padStart(2, '0')}`,
        };
        return [created, ...prev];
      });
    },
    [isCloudAuthenticated, user, solutions.length]
  );

  const handleAddLocalEvidence = useCallback(
    (solutionId: string, evidence: SolutionEvidence) => {
      setLocalEvidencesBySolution((prev) => ({
        ...prev,
        [solutionId]: [evidence, ...(prev[solutionId] ?? [])],
      }));
    },
    []
  );

  const handleUpdateLocalEvidenceStatus = useCallback(
    (solutionId: string, evidenceId: string, status: EvidenceVerificationStatus) => {
      setLocalEvidencesBySolution((prev) => ({
        ...prev,
        [solutionId]: (prev[solutionId] ?? []).map((ev) =>
          ev.id === evidenceId ? { ...ev, verificationStatus: status } : ev
        ),
      }));
    },
    []
  );

  const handleUpdateAlertStatus = useCallback(
    async (alertId: string, status: AlertStatus, note?: string) => {
      if (alertId.startsWith('live-')) {
        setLiveAlertOverrides((prev) => ({
          ...prev,
          [alertId]: { status, note: note ?? prev[alertId]?.note },
        }));
        return;
      }

      const cloudTarget = cloudAlerts.find((a) => a.id === alertId);
      if (isCloudAuthenticated && cloudTarget) {
        try {
          await updateCloudAlertStatus(alertId, status, note ?? cloudTarget.operatorNotes ?? '');
        } catch (err) {
          setCloudError(
            err instanceof Error ? err.message : 'Error al actualizar alerta compartida.'
          );
        }
        return;
      }

      setLocalAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? { ...a, status, operatorNotes: note !== undefined ? note : a.operatorNotes }
            : a
        )
      );
    },
    [cloudAlerts, isCloudAuthenticated]
  );

  const handleCreateManualAlert = useCallback(
    async (payload: Omit<EarlyWarningAlert, 'id' | 'detectedAt' | 'status'>) => {
      if (isCloudAuthenticated && user) {
        try {
          await createCloudAlert(user, payload);
          setPickedCoords(null);
          setSelectedSectorId(payload.sectorId);
          setActiveTab('alertas');
        } catch (err) {
          setCloudError(
            err instanceof Error ? err.message : 'Error al emitir alerta compartida.'
          );
        }
        return;
      }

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
      setLocalAlerts((prev) => [created, ...prev]);
      setPickedCoords(null);
      setSelectedSectorId(payload.sectorId);
      setActiveTab('alertas');
    },
    [isCloudAuthenticated, user]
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
              ['alertas', 'Anomalías y Alertas'],
              ['soluciones', 'Soluciones y Evidencias'],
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
            Registrar Hallazgo
          </button>
        </div>
      </header>

      {/* 100% Real-Time Telemetry & Cloud Team Session Toolbar */}
      <div className="shrink-0 px-5 py-2 border-b border-slate-800/90 bg-[#080C12] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="text-[11px] font-mono font-medium text-emerald-400 whitespace-nowrap">
            ● 100% Datos Reales en Vivo
          </span>
          <span className="text-slate-700" aria-hidden="true">
            |
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-300 truncate">
            {liveMeteoHeadline}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
          <button
            type="button"
            onClick={() => setActiveTab('alertas')}
            className="inline-flex items-center gap-2 text-slate-300 hover:text-white transition-colors whitespace-nowrap"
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
            title="Actualizar ahora desde ESA Sentinel-2, Copernicus CAMS, GloFAS, Open-Meteo, USGS y NASA EONET"
          >
            <RefreshCw className={`w-3 h-3 text-cyan-400 ${liveLoading ? 'animate-spin' : ''}`} />
            <span>
              {liveLoading
                ? 'Sincronizando…'
                : liveData
                ? 'Actualizar ahora'
                : 'Reintentar enlace'}
            </span>
          </button>

          {/* Firebase Team Cloud Session Control */}
          {isCloudAuthenticated && user ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#0B111B] border border-emerald-500/35 rounded-sm text-slate-200 whitespace-nowrap">
              <Cloud className="w-3 h-3 text-emerald-400" />
              <span className="max-w-[140px] truncate font-sans text-[11px]">
                {teamProfile?.displayName || user.displayName || 'Equipo'}
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignOut}
                className="text-slate-400 hover:text-white inline-flex items-center gap-1 pl-1.5 border-l border-slate-800"
                title="Cerrar sesión compartida"
              >
                <LogOut className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={handleSignIn}
              className="px-2.5 py-1 bg-[#0B111B] hover:bg-slate-800 border border-cyan-500/40 rounded-sm text-cyan-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60"
              title="Iniciar sesión con Google para sincronizar evidencias y alertas en equipo"
            >
              <LogIn className="w-3 h-3" />
              <span className="font-sans">Acceso Equipo</span>
            </button>
          )}
        </div>
      </div>

      {/* Non-blocking Cloud Sync Error Strip */}
      {cloudError && (
        <div className="shrink-0 px-5 py-2 bg-red-950/40 border-b border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-4">
          <span className="truncate">{cloudError}</span>
          <button
            type="button"
            onClick={() => setCloudError(null)}
            className="text-red-300 hover:text-white whitespace-nowrap shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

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
            user={user}
            isCoordinator={isCoordinator}
            cloudCatalogEmpty={cloudCatalogEmpty}
            seedingCloud={seedingCloud}
            latestSentinelScene={latestSentinelScene}
            localEvidencesBySolution={localEvidencesBySolution}
            onAddLocalEvidence={handleAddLocalEvidence}
            onUpdateLocalEvidenceStatus={handleUpdateLocalEvidenceStatus}
            onUpdateStatus={handleUpdateSolutionStatus}
            onAddSolution={handleAddSolution}
            onSeedCloudCatalog={handleSeedCloudCatalog}
            onSignIn={handleSignIn}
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

      <footer className="shrink-0 border-t border-slate-800/90 bg-[#0B111B] px-4 py-1.5 text-[11px] text-slate-400 leading-relaxed z-20 flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-1">
        <span className="text-center sm:text-left">
          Desarrollado por el Laboratorio de IA y Prevención — Yo Aprendo (
          <a
            href="https://www.aprendo.website"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400/90 hover:text-cyan-300 underline-offset-2 hover:underline transition-colors"
          >
            aprendo.website
          </a>
          ) |{' '}
          <a
            href="mailto:riveros@aprendo.website"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400/90 hover:text-cyan-300 underline-offset-2 hover:underline transition-colors"
          >
            riveros@aprendo.website
          </a>{' '}
          ·{' '}
          <a
            href="mailto:rua@aprendo.website"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400/90 hover:text-cyan-300 underline-offset-2 hover:underline transition-colors"
          >
            rua@aprendo.website
          </a>
        </span>

        <button
          type="button"
          onClick={() => setAboutModalOpen(true)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Info className="w-3.5 h-3.5 text-cyan-400" />
          Acerca de la Plataforma
        </button>
      </footer>

      <AboutPlatformModal
        isOpen={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
      />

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

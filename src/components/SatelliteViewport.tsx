import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Mountain,
  Satellite,
  ShieldAlert,
} from 'lucide-react';
import {
  DISTRICT_OVERVIEW_CENTER,
  DISTRICT_OVERVIEW_ZOOM,
  GEOSPATIAL_CORRIDORS,
} from '../data/losBroncesData';
import type {
  LatLngPoint,
  LiveEarthquakeEvent,
  MapLayerVisibility,
  MapViewMode,
  MonitoredSector,
} from '../types/monitoring';
import {
  detectWebGL2Support,
  evaluateSectorRisk,
  getGoogleEarthUrl,
  riskColorHex,
  riskLabelEs,
} from '../utils/riskEngine';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

interface SatelliteViewportProps {
  sectors: MonitoredSector[];
  earthquakes: LiveEarthquakeEvent[];
  orbitalDateStr: string;
  selectedSectorId: string;
  onSelectSector: (sectorId: string) => void;
  mapMode: MapViewMode;
  onMapModeChange: (mode: MapViewMode) => void;
  layers: MapLayerVisibility;
  onToggleLayer: (key: keyof MapLayerVisibility) => void;
  cameraCommand: {
    targetSectorId: string | 'overview';
    seq: number;
  };
  onRequestOverview: () => void;
  pickCoordinateMode: boolean;
  onPickCoordinate?: (coords: LatLngPoint) => void;
}

/**
 * Imperative vector layers for 2D Google Satellite map.
 * Stores all SDK overlay instances in useRef to prevent render loops.
 */
function VectorOverlays2D({
  sectors,
  selectedSectorId,
  layers,
  onSelectSector,
}: {
  sectors: MonitoredSector[];
  selectedSectorId: string;
  layers: MapLayerVisibility;
  onSelectSector: (sectorId: string) => void;
}) {
  const map = useMap();
  const polygonsRef = useRef<google.maps.Polygon[]>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const onSelectRef = useRef(onSelectSector);
  onSelectRef.current = onSelectSector;

  // Serialize risk levels so effects only rebuild overlays when geometries/risks/layers change
  const overlaySignature = useMemo(() => {
    const sectorSig = (Array.isArray(sectors) ? sectors : [])
      .map((s) => `${s.id}:${evaluateSectorRisk(s).level}`)
      .join('|');
    return `${sectorSig}::${selectedSectorId}::${layers.tailingsAndDumps}:${layers.hydroCorridors}:${layers.influenceZones}:${layers.glacierBuffers}`;
  }, [sectors, selectedSectorId, layers]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    // Clear previous overlays
    polygonsRef.current.forEach((p) => p.setMap(null));
    circlesRef.current.forEach((c) => c.setMap(null));
    polylinesRef.current.forEach((l) => l.setMap(null));
    polygonsRef.current = [];
    circlesRef.current = [];
    polylinesRef.current = [];

    // 1. Sector polygons (tailings, waste rock dumps, glaciers, basins)
    for (const sector of sectors) {
      const isGlacier = sector.category === 'glaciar';
      if (isGlacier && !layers.glacierBuffers) continue;
      if (!isGlacier && !layers.tailingsAndDumps) continue;

      const { level } = evaluateSectorRisk(sector);
      const strokeColor = isGlacier && level === 'nominal' ? '#38BDF8' : riskColorHex(level);
      const isSelected = sector.id === selectedSectorId;

      const poly = new google.maps.Polygon({
        paths: sector.polygon,
        strokeColor,
        strokeOpacity: isSelected ? 1 : 0.85,
        strokeWeight: isSelected ? 3 : 2,
        fillColor: strokeColor,
        fillOpacity: isSelected ? 0.32 : 0.18,
        clickable: true,
        zIndex: isSelected ? 20 : 10,
        map,
      });

      poly.addListener('click', () => {
        onSelectRef.current(sector.id);
      });

      polygonsRef.current.push(poly);

      // Influence / dispersion radius buffer
      if (layers.influenceZones) {
        const circle = new google.maps.Circle({
          center: sector.center,
          radius: sector.influenceRadiusM,
          strokeColor,
          strokeOpacity: 0.42,
          strokeWeight: 1,
          fillColor: strokeColor,
          fillOpacity: level === 'critica' ? 0.14 : 0.06,
          clickable: false,
          zIndex: 5,
          map,
        });
        circlesRef.current.push(circle);
      }
    }

    // 2. Hydrological & pipeline corridors
    if (layers.hydroCorridors) {
      for (const corridor of GEOSPATIAL_CORRIDORS) {
        const isPipeline = corridor.type === 'mineroducto';
        const line = new google.maps.Polyline({
          path: corridor.path,
          strokeColor: corridor.color,
          strokeOpacity: isPipeline ? 0.9 : 0.85,
          strokeWeight: isPipeline ? 3.5 : 3,
          geodesic: true,
          zIndex: 15,
          icons: isPipeline
            ? [
                {
                  icon: {
                    path: 'M 0,-1 0,1',
                    strokeOpacity: 1,
                    scale: 3,
                  },
                  offset: '0',
                  repeat: '16px',
                },
              ]
            : undefined,
          map,
        });
        polylinesRef.current.push(line);
      }
    }

    return () => {
      polygonsRef.current.forEach((p) => p.setMap(null));
      circlesRef.current.forEach((c) => c.setMap(null));
      polylinesRef.current.forEach((l) => l.setMap(null));
      polygonsRef.current = [];
      circlesRef.current = [];
      polylinesRef.current = [];
    };
  }, [map, overlaySignature, sectors, selectedSectorId, layers]);

  return null;
}

/**
 * Programmatic 2D camera controller triggered only on explicit camera commands.
 */
function CameraController2D({
  sectors,
  cameraCommand,
  onCursorMove,
  pickCoordinateMode,
  onPickCoordinate,
}: {
  sectors: MonitoredSector[];
  cameraCommand: { targetSectorId: string | 'overview'; seq: number };
  onCursorMove: (pt: LatLngPoint) => void;
  pickCoordinateMode: boolean;
  onPickCoordinate?: (pt: LatLngPoint) => void;
}) {
  const map = useMap();
  const onCursorMoveRef = useRef(onCursorMove);
  onCursorMoveRef.current = onCursorMove;
  const onPickRef = useRef(onPickCoordinate);
  onPickRef.current = onPickCoordinate;
  const pickModeRef = useRef(pickCoordinateMode);
  pickModeRef.current = pickCoordinateMode;

  useEffect(() => {
    if (!map) return;
    if (cameraCommand.seq === 0) return;

    if (cameraCommand.targetSectorId === 'overview') {
      map.panTo(DISTRICT_OVERVIEW_CENTER);
      map.setZoom(DISTRICT_OVERVIEW_ZOOM);
      return;
    }

    const sector = sectors.find((s) => s.id === cameraCommand.targetSectorId);
    if (sector) {
      map.panTo(sector.center);
      map.setZoom(sector.camera2D.zoom);
    }
  }, [map, cameraCommand.seq, cameraCommand.targetSectorId, sectors]);

  useEffect(() => {
    if (!map) return;
    const moveListener = map.addListener(
      'mousemove',
      (ev: google.maps.MapMouseEvent) => {
        if (ev.latLng) {
          onCursorMoveRef.current({ lat: ev.latLng.lat(), lng: ev.latLng.lng() });
        }
      }
    );
    const clickListener = map.addListener(
      'click',
      (ev: google.maps.MapMouseEvent) => {
        if (pickModeRef.current && ev.latLng && onPickRef.current) {
          onPickRef.current({ lat: ev.latLng.lat(), lng: ev.latLng.lng() });
        }
      }
    );
    return () => {
      google.maps.event.removeListener(moveListener);
      google.maps.event.removeListener(clickListener);
    };
  }, [map]);

  return null;
}

/**
 * Imperative Photorealistic 3D Map (Google Earth 3D via maps3d library).
 * Mounted imperatively via useRef + useEffect per CF8 to avoid Web Component attribute traps.
 */
function Earth3DCanvas({
  sectors,
  selectedSector,
  layers,
  onSelectSector,
  onFallbackTo2D,
}: {
  sectors: MonitoredSector[];
  selectedSector: MonitoredSector;
  layers: MapLayerVisibility;
  onSelectSector: (sectorId: string) => void;
  onFallbackTo2D: () => void;
}) {
  const maps3dLib = useMapsLibrary('maps3d');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const map3dRef = useRef<HTMLElement | null>(null);
  const [webglAvailable] = useState(() => detectWebGL2Support());
  const [initError, setInitError] = useState<string | null>(null);
  const onSelectRef = useRef(onSelectSector);
  onSelectRef.current = onSelectSector;

  // Initialize <gmp-map-3d> once
  useEffect(() => {
    if (!webglAvailable || !maps3dLib || !containerRef.current) return;
    const container = containerRef.current;

    try {
      const el = document.createElement('gmp-map-3d');
      el.setAttribute('mode', 'HYBRID');
      el.setAttribute('internal-usage-attribution-ids', 'gmp_mcp_codeassist_v1_aistudio');
      el.style.width = '100%';
      el.style.height = '100%';
      el.style.display = 'block';

      const target = el as unknown as Record<string, unknown>;
      target.center = {
        lat: selectedSector.center.lat,
        lng: selectedSector.center.lng,
        altitude: selectedSector.camera3D.altitude,
      };
      target.range = selectedSector.camera3D.range;
      target.tilt = selectedSector.camera3D.tilt;
      target.heading = selectedSector.camera3D.heading;
      target.roll = 0;

      container.innerHTML = '';
      container.appendChild(el);
      map3dRef.current = el;
      setInitError(null);
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'No fue posible iniciar el motor 3D.');
    }

    return () => {
      if (map3dRef.current && map3dRef.current.parentNode) {
        map3dRef.current.parentNode.removeChild(map3dRef.current);
      }
      map3dRef.current = null;
    };
    // Mount once when maps3dLib becomes available
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps3dLib, webglAvailable]);

  // Smoothly fly camera when selected sector changes
  useEffect(() => {
    const el = map3dRef.current as unknown as {
      flyCameraTo?: (opts: Record<string, unknown>) => void;
      center?: Record<string, number>;
      range?: number;
      tilt?: number;
      heading?: number;
    } | null;
    if (!el) return;

    const endCamera = {
      center: {
        lat: selectedSector.center.lat,
        lng: selectedSector.center.lng,
        altitude: selectedSector.camera3D.altitude,
      },
      range: selectedSector.camera3D.range,
      tilt: selectedSector.camera3D.tilt,
      heading: selectedSector.camera3D.heading,
      roll: 0,
    };

    if (typeof el.flyCameraTo === 'function') {
      try {
        el.flyCameraTo({
          endCamera,
          durationMillis: 1400,
        });
        return;
      } catch {
        // Fallback to direct camera properties
      }
    }
    el.center = endCamera.center;
    el.range = endCamera.range;
    el.tilt = endCamera.tilt;
    el.heading = endCamera.heading;
  }, [selectedSector.id]);

  // Render 3D polygons, polylines, and extruded markers imperatively
  const overlayKey = useMemo(() => {
    const sKey = sectors
      .map((s) => `${s.id}:${evaluateSectorRisk(s).level}`)
      .join('|');
    return `${sKey}::${selectedSector.id}::${layers.tailingsAndDumps}:${layers.hydroCorridors}:${layers.glacierBuffers}:${layers.sensorStations}`;
  }, [sectors, selectedSector.id, layers]);

  useEffect(() => {
    const map3d = map3dRef.current;
    if (!map3d || !maps3dLib) return;

    // Remove previous dynamic children
    while (map3d.firstChild) {
      map3d.removeChild(map3d.firstChild);
    }

    // 3D Polygons for tailings & dumps
    for (const sector of sectors) {
      const isGlacier = sector.category === 'glaciar';
      if (isGlacier && !layers.glacierBuffers) continue;
      if (!isGlacier && !layers.tailingsAndDumps) continue;

      const { level } = evaluateSectorRisk(sector);
      const hex = isGlacier && level === 'nominal' ? '#38BDF8' : riskColorHex(level);

      const poly3d = document.createElement('gmp-polygon-3d');
      const pTarget = poly3d as unknown as Record<string, unknown>;
      pTarget.altitudeMode = 'CLAMP_TO_GROUND';
      pTarget.fillColor = `${hex}44`;
      pTarget.strokeColor = hex;
      pTarget.strokeWidth = sector.id === selectedSector.id ? 5 : 3;
      pTarget.outerCoordinates = [
        ...sector.polygon.map((pt) => ({ lat: pt.lat, lng: pt.lng, altitude: 0 })),
        { lat: sector.polygon[0].lat, lng: sector.polygon[0].lng, altitude: 0 },
      ];
      map3d.appendChild(poly3d);
    }

    // 3D Corridors
    if (layers.hydroCorridors) {
      for (const corridor of GEOSPATIAL_CORRIDORS) {
        const line3d = document.createElement('gmp-polyline-3d');
        const lTarget = line3d as unknown as Record<string, unknown>;
        lTarget.altitudeMode = 'CLAMP_TO_GROUND';
        lTarget.strokeColor = corridor.color;
        lTarget.strokeWidth = 6;
        lTarget.coordinates = corridor.path.map((pt) => ({
          lat: pt.lat,
          lng: pt.lng,
          altitude: 0,
        }));
        map3d.appendChild(line3d);
      }
    }

    // 3D Extruded Markers
    if (layers.sensorStations) {
      for (const sector of sectors) {
        const marker3d = document.createElement('gmp-marker-3d-interactive');
        const mTarget = marker3d as unknown as Record<string, unknown>;
        mTarget.position = {
          lat: sector.center.lat,
          lng: sector.center.lng,
          altitude: 160,
        };
        mTarget.altitudeMode = 'RELATIVE_TO_GROUND';
        mTarget.extruded = true;
        mTarget.label = `${sector.code} · ${sector.shortName}`;
        marker3d.addEventListener('gmp-click', () => {
          onSelectRef.current(sector.id);
        });
        map3d.appendChild(marker3d);
      }
    }
  }, [maps3dLib, overlayKey, sectors, selectedSector.id, layers]);

  if (!webglAvailable || initError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B111B] p-8 text-center">
        <Globe className="w-10 h-10 text-cyan-400 mb-4" />
        <h3 className="text-base font-semibold text-slate-100 mb-2">
          Vista 3D fotorrealista no disponible en este navegador
        </h3>
        <p className="text-sm text-slate-400 max-w-md mb-5">
          {initError ||
            'El renderizado WebGL2 necesario para Google Earth 3D no está activo en este entorno. Puedes continuar en vista Satelital Híbrida 2D o abrir directamente en Google Earth Web.'}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onFallbackTo2D}
            className="px-4 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md transition-colors whitespace-nowrap"
          >
            Volver a Satelital Híbrido 2D
          </button>
          <a
            href={getGoogleEarthUrl(selectedSector)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 text-xs font-medium border border-slate-700 hover:border-slate-500 text-slate-200 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            Abrir en Google Earth
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className="w-full h-full relative bg-[#080C12]" />;
}

/**
 * Real-time NASA GIBS VIIRS SNPP daily orbital satellite overlay via ImageMapType.
 */
function NasaGibsOverlay2D({
  enabled,
  dateStr,
}: {
  enabled: boolean;
  dateStr: string;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    map.overlayMapTypes.clear();

    if (!enabled) return;

    const nasaLayer = new google.maps.ImageMapType({
      name: 'NASA VIIRS Orbital',
      tileSize: new google.maps.Size(256, 256),
      maxZoom: 9,
      opacity: 0.72,
      getTileUrl: (coord, zoom) => {
        if (!coord || zoom > 9 || zoom < 1) return null;
        return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/${dateStr}/GoogleMapsCompatible_Level9/${zoom}/${coord.y}/${coord.x}.jpg`;
      },
    });

    map.overlayMapTypes.push(nasaLayer);

    return () => {
      map.overlayMapTypes.clear();
    };
  }, [map, enabled, dateStr]);

  return null;
}

export function SatelliteViewport({
  sectors,
  earthquakes,
  orbitalDateStr,
  selectedSectorId,
  onSelectSector,
  mapMode,
  onMapModeChange,
  layers,
  onToggleLayer,
  cameraCommand,
  onRequestOverview,
  pickCoordinateMode,
  onPickCoordinate,
}: SatelliteViewportProps) {
  const [cursorCoords, setCursorCoords] = useState<LatLngPoint>(DISTRICT_OVERVIEW_CENTER);
  const [layersPanelOpen, setLayersPanelOpen] = useState(false);

  const selectedSector = useMemo(
    () => sectors.find((s) => s.id === selectedSectorId) ?? sectors[0],
    [sectors, selectedSectorId]
  );

  const googleEarthHref = useMemo(
    () => getGoogleEarthUrl(selectedSector),
    [selectedSector]
  );

  if (!MAPS_API_KEY) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B111B] border-r border-slate-800 p-8 text-center">
        <ShieldAlert className="w-10 h-10 text-amber-400 mb-3" />
        <h3 className="text-base font-semibold text-slate-100 mb-1">
          Clave de Google Maps Platform no configurada
        </h3>
        <p className="text-sm text-slate-400 max-w-md">
          Define <code className="font-mono text-cyan-300">VITE_GOOGLE_MAPS_API_KEY</code> en la configuración de secretos para cargar la cartografía satelital y relieve 3D de Los Bronces.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-[#080C12] overflow-hidden select-none">
      <APIProvider
        apiKey={MAPS_API_KEY}
        libraries={['marker', 'maps3d']}
        language="es"
        region="CL"
      >
        {mapMode === 'earth3d' ? (
          <Earth3DCanvas
            sectors={sectors}
            selectedSector={selectedSector}
            layers={layers}
            onSelectSector={onSelectSector}
            onFallbackTo2D={() => onMapModeChange('hybrid')}
          />
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={DISTRICT_OVERVIEW_CENTER}
            defaultZoom={DISTRICT_OVERVIEW_ZOOM}
            mapTypeId={mapMode}
            gestureHandling="greedy"
            disableDefaultUI
            zoomControl
            scaleControl
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            style={{ width: '100%', height: '100%' }}
          >
            <VectorOverlays2D
              sectors={sectors}
              selectedSectorId={selectedSectorId}
              layers={layers}
              onSelectSector={onSelectSector}
            />
            <NasaGibsOverlay2D
              enabled={layers.nasaGibsOrbital}
              dateStr={orbitalDateStr}
            />
            <CameraController2D
              sectors={sectors}
              cameraCommand={cameraCommand}
              onCursorMove={setCursorCoords}
              pickCoordinateMode={pickCoordinateMode}
              onPickCoordinate={onPickCoordinate}
            />

            {layers.earthquakesUsgs &&
              (earthquakes || []).slice(0, 8).map((eq) => (
                <AdvancedMarker
                  key={`eq-${eq.id}`}
                  position={{ lat: eq.lat, lng: eq.lng }}
                  title={`Sismo M${eq.magnitude.toFixed(1)} · ${eq.place} (${eq.depthKm} km prof.)`}
                  zIndex={15}
                >
                  <div className="px-2 py-0.5 rounded-sm bg-red-950/90 border border-red-500/70 text-[10px] font-mono tabular-nums text-red-200 whitespace-nowrap shadow">
                    M{eq.magnitude.toFixed(1)} USGS
                  </div>
                </AdvancedMarker>
              ))}

            {layers.sensorStations &&
              sectors.map((sector) => {
                const { level } = evaluateSectorRisk(sector);
                const isSelected = sector.id === selectedSectorId;
                const colorHex = riskColorHex(level);

                return (
                  <AdvancedMarker
                    key={sector.id}
                    position={sector.center}
                    title={`${sector.code} — ${sector.name}`}
                    zIndex={isSelected ? 40 : level === 'critica' ? 30 : 20}
                    onClick={() => onSelectSector(sector.id)}
                  >
                    <button
                      type="button"
                      className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-left transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        isSelected
                          ? 'bg-[#080C12]/95 border-cyan-400 scale-105 shadow-lg'
                          : 'bg-[#0B111B]/90 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: colorHex }}
                        aria-hidden="true"
                      />
                      <span className="flex flex-col leading-tight">
                        <span className="text-[11px] font-semibold text-slate-100 whitespace-nowrap">
                          {sector.shortName}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {sector.code} · {riskLabelEs(level)}
                        </span>
                      </span>
                    </button>
                  </AdvancedMarker>
                );
              })}
          </GoogleMap>
        )}
      </APIProvider>

      {/* Pick coordinate banner when user is dropping a manual alert pin */}
      {pickCoordinateMode && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 bg-[#0B111B]/95 border border-cyan-500/70 px-4 py-2 rounded-md text-xs text-cyan-100 flex items-center gap-2 shadow-lg">
          <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>Haz clic en cualquier punto satelital para fijar las coordenadas de la alerta</span>
        </div>
      )}

      {/* Top-left floating bar: Map Mode Switcher (2D Satellite / Hybrid / Terrain / Google Earth 3D) */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <div
          className="inline-flex items-center p-1 bg-[#0B111B]/92 backdrop-blur-sm border border-slate-800 rounded-md"
          role="group"
          aria-label="Modo de visualización satelital"
        >
          <button
            type="button"
            onClick={() => onMapModeChange('hybrid')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              mapMode === 'hybrid'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            Satelital Híbrido
          </button>
          <button
            type="button"
            onClick={() => onMapModeChange('satellite')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
              mapMode === 'satellite'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            Satélite Puro
          </button>
          <button
            type="button"
            onClick={() => onMapModeChange('terrain')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              mapMode === 'terrain'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <Mountain className="w-3.5 h-3.5" />
            Relieve
          </button>
          <button
            type="button"
            onClick={() => onMapModeChange('earth3d')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              mapMode === 'earth3d'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Google Earth 3D
          </button>
        </div>

        <button
          type="button"
          onClick={onRequestOverview}
          className="px-2.5 py-2 text-xs font-medium bg-[#0B111B]/92 backdrop-blur-sm border border-slate-800 hover:border-slate-600 text-slate-200 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          title="Ver corredor completo Los Bronces – Las Tórtolas"
        >
          <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
          Corredor Completo
        </button>

        {/* Layer Popover Toggle */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLayersPanelOpen((prev) => !prev)}
            className={`px-2.5 py-2 text-xs font-medium bg-[#0B111B]/92 backdrop-blur-sm border rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              layersPanelOpen
                ? 'border-cyan-500/60 text-cyan-300'
                : 'border-slate-800 hover:border-slate-600 text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Capas GIS
          </button>

          {layersPanelOpen && (
            <div className="absolute top-10 left-0 w-64 bg-[#0B111B]/96 backdrop-blur-md border border-slate-800 rounded-md p-3 shadow-xl z-30">
              <p className="text-xs font-semibold text-slate-200 mb-2.5">
                Capas Geoespaciales Activas
              </p>
              <div className="space-y-2 text-xs">
                {(
                  [
                    ['tailingsAndDumps', 'Relaves y botaderos (Polígonos)'],
                    ['hydroCorridors', 'Estero San Francisco y Mineroducto'],
                    ['influenceZones', 'Radios de dispersión e influencia'],
                    ['glacierBuffers', 'Entorno periglaciar Infiernillo'],
                    ['sensorStations', 'Estaciones de monitoreo satelital'],
                    ['earthquakesUsgs', 'Epicentros sísmicos reales (USGS)'],
                    ['nasaGibsOrbital', `Imagen orbital NASA VIIRS (${orbitalDateStr})`],
                  ] as [keyof MapLayerVisibility, string][]
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2.5 cursor-pointer text-slate-300 hover:text-white"
                  >
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={() => onToggleLayer(key)}
                      className="accent-cyan-500 rounded-xs w-3.5 h-3.5"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom-left: Compact Legend + Direct Google Earth Link */}
      <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <div className="bg-[#0B111B]/92 backdrop-blur-sm border border-slate-800 rounded-md px-3 py-2 flex items-center gap-4 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
            Nominal
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
            Preventiva
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-500" aria-hidden="true" />
            Crítica
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            |
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-3 h-0.5 bg-cyan-400" aria-hidden="true" />
            Cauce Hídrico
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-3 h-0.5 bg-amber-400 border-b border-dashed" aria-hidden="true" />
            Mineroducto
          </span>
        </div>

        <a
          href={googleEarthHref}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-[#0B111B]/92 backdrop-blur-sm border border-slate-800 hover:border-cyan-500/60 text-slate-200 hover:text-cyan-300 rounded-md px-3 py-2 text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          title={`Abrir ${selectedSector.name} directamente en Google Earth Web`}
        >
          <Compass className="w-3.5 h-3.5 text-cyan-400" />
          Abrir {selectedSector.shortName} en Google Earth
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Bottom-right: Live Coordinate & Altitude Readout */}
      <div className="hidden md:flex absolute bottom-3 right-14 z-20 bg-[#0B111B]/92 backdrop-blur-sm border border-slate-800 rounded-md px-3 py-2 text-[11px] font-mono tabular-nums text-slate-300 items-center gap-3">
        <span>
          {cursorCoords.lat.toFixed(4)}° S, {Math.abs(cursorCoords.lng).toFixed(4)}° W
        </span>
        <span className="text-slate-600" aria-hidden="true">
          ·
        </span>
        <span className="text-cyan-300">{selectedSector.elevationM.toLocaleString('es-CL')} msnm</span>
      </div>
    </div>
  );
}

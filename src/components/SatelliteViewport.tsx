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
  Eye,
  ExternalLink,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Mountain,
  Satellite,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ClusteredEventMarkers } from './ClusteredEventMarkers';
import {
  DISTRICT_OVERVIEW_CENTER,
  DISTRICT_OVERVIEW_ZOOM,
  GEOSPATIAL_CORRIDORS,
} from '../data/losBroncesData';
import type {
  EarlyWarningAlert,
  LatLngPoint,
  LiveEarthquakeEvent,
  LiveNaturalHazardEvent,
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

type OrbitalProductId = 'sentinel2' | 'viirs' | 'modis' | 'esri';
type SatelliteColorMode = 'natural' | 'nieve_agua' | 'geologico';

const SATELLITE_PRODUCTS: Record<
  OrbitalProductId,
  {
    shortLabel: string;
    fullName: string;
    subtitle: string;
    maxNativeZoom: number;
  }
> = {
  sentinel2: {
    shortLabel: 'ESA Sentinel-2',
    fullName: 'ESA Copernicus Sentinel-2 (10m)',
    subtitle: 'Mosaico óptico sin nubes 10 m · Alta resolución',
    maxNativeZoom: 14,
  },
  viirs: {
    shortLabel: 'NASA VIIRS',
    fullName: 'NASA VIIRS SNPP (Orbital diario)',
    subtitle: 'Bandas reales NASA GIBS · Color real y falso color SWIR',
    maxNativeZoom: 9,
  },
  modis: {
    shortLabel: 'NASA MODIS',
    fullName: 'NASA MODIS Terra (Orbital diario)',
    subtitle: 'Bandas reales NASA GIBS · TrueColor y geológico 7-2-1',
    maxNativeZoom: 9,
  },
  esri: {
    shortLabel: 'Esri Maxar',
    fullName: 'Esri World Imagery (Maxar)',
    subtitle: 'Captura satelital alternativa de alta resolución vs Google',
    maxNativeZoom: 17,
  },
};

const COLOR_MODES: Record<
  SatelliteColorMode,
  { label: string; hint: string }
> = {
  natural: {
    label: 'Color Real',
    hint: 'Reflectancia óptica natural (RGB) para inspección visual directa.',
  },
  nieve_agua: {
    label: 'Nieve / Agua',
    hint: 'Glaciares y nieve resaltados en cian; humedad/lagunas en azul profundo.',
  },
  geologico: {
    label: 'Geológico',
    hint: 'Contraste mineral para muros de relaves, botaderos y suelo desnudo.',
  },
};

function shiftIsoDate(dateStr: string, daysDelta: number): string {
  const parsed = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return '2026-04-15';
  parsed.setUTCDate(parsed.getUTCDate() + daysDelta);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Custom google.maps.MapType that:
 * 1) Overzooms smoothly past maxNativeZoom (so NASA GIBS Level 9 still renders at z10-z16).
 * 2) Applies live opacity and CSS spectral filters directly to DOM tile containers (60fps,
 *    bypassing ImageMapType.setOpacity quirks on Cloud/Vector mapId maps).
 * 3) Automatically retries fallback URLs on tile 404/error (e.g., if today's NASA pass isn't indexed yet).
 */
class OverzoomTileMapType implements google.maps.MapType {
  tileSize: google.maps.Size;
  maxZoom = 18;
  minZoom = 1;
  projection: google.maps.Projection | null = null;
  radius = 6378137;
  name: string;
  alt: string;
  private maxNativeZoom: number;
  private getUrls: (z: number, x: number, y: number) => string[];
  private opacity: number;
  private cssFilter: string;
  private tiles = new Set<HTMLDivElement>();

  constructor(opts: {
    name: string;
    maxNativeZoom: number;
    getUrls: (z: number, x: number, y: number) => string[];
    opacity: number;
    cssFilter: string;
  }) {
    this.tileSize = new google.maps.Size(256, 256);
    this.name = opts.name;
    this.alt = opts.name;
    this.maxNativeZoom = opts.maxNativeZoom;
    this.getUrls = opts.getUrls;
    this.opacity = opts.opacity;
    this.cssFilter = opts.cssFilter;
  }

  getTile(
    coord: google.maps.Point | null,
    zoom: number,
    ownerDocument: Document | null
  ): Element | null {
    const doc = ownerDocument || document;
    const container = doc.createElement('div');
    container.style.width = '256px';
    container.style.height = '256px';
    container.style.overflow = 'hidden';
    container.style.position = 'relative';
    container.style.pointerEvents = 'none';
    container.style.opacity = String(this.opacity);
    container.style.filter = this.cssFilter;

    if (!coord || zoom < this.minZoom) return container;

    const nativeZoom = Math.min(zoom, this.maxNativeZoom);
    const zoomDiff = Math.max(0, zoom - nativeZoom);
    const scale = Math.pow(2, zoomDiff);
    const maxCoord = Math.pow(2, nativeZoom);

    const rawParentX = Math.floor(coord.x / scale);
    const parentY = Math.floor(coord.y / scale);
    if (parentY < 0 || parentY >= maxCoord) {
      return container;
    }

    const parentX = ((rawParentX % maxCoord) + maxCoord) % maxCoord;
    const subX = coord.x - rawParentX * scale;
    const subY = coord.y - parentY * scale;

    const urls = this.getUrls(nativeZoom, parentX, parentY);
    if (urls.length === 0) return container;

    const img = doc.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.style.position = 'absolute';
    img.style.left = `${-subX * 256}px`;
    img.style.top = `${-subY * 256}px`;
    img.style.width = `${256 * scale}px`;
    img.style.height = `${256 * scale}px`;
    img.style.maxWidth = 'none';
    img.style.maxHeight = 'none';
    img.style.display = 'block';
    img.style.userSelect = 'none';
    img.style.pointerEvents = 'none';

    let attempt = 0;
    img.onerror = () => {
      attempt += 1;
      if (attempt < urls.length) {
        img.src = urls[attempt];
      } else {
        img.style.display = 'none';
      }
    };
    img.src = urls[0];

    container.appendChild(img);
    this.tiles.add(container);
    return container;
  }

  releaseTile(tile: Element | null): void {
    if (tile && tile instanceof HTMLDivElement) {
      this.tiles.delete(tile);
    }
  }

  setOpacity(nextOpacity: number): void {
    const clamped = Math.min(1, Math.max(0, nextOpacity));
    this.opacity = clamped;
    this.tiles.forEach((el) => {
      el.style.opacity = String(clamped);
    });
  }

  setFilter(nextFilter: string): void {
    this.cssFilter = nextFilter;
    this.tiles.forEach((el) => {
      el.style.filter = nextFilter;
    });
  }
}

function resolveOverlaySpec(
  product: OrbitalProductId,
  colorMode: SatelliteColorMode,
  dateStr: string
): {
  layerKey: string;
  name: string;
  maxNativeZoom: number;
  cssFilter: string;
  getUrls: (z: number, x: number, y: number) => string[];
} {
  if (product === 'sentinel2') {
    const cssFilter =
      colorMode === 'nieve_agua'
        ? 'saturate(1.8) contrast(1.22) hue-rotate(165deg)'
        : colorMode === 'geologico'
        ? 'contrast(1.32) saturate(1.75) sepia(0.28) hue-rotate(-34deg)'
        : 'none';
    return {
      layerKey: 'sentinel2-eox-2024',
      name: 'ESA Sentinel-2 (10m)',
      maxNativeZoom: 14,
      cssFilter,
      getUrls: (z, x, y) => [
        `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`,
        `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`,
      ],
    };
  }

  if (product === 'esri') {
    const cssFilter =
      colorMode === 'nieve_agua'
        ? 'saturate(1.75) contrast(1.2) hue-rotate(165deg)'
        : colorMode === 'geologico'
        ? 'contrast(1.3) saturate(1.7) sepia(0.26) hue-rotate(-32deg)'
        : 'none';
    return {
      layerKey: 'esri-world-imagery',
      name: 'Esri World Imagery',
      maxNativeZoom: 17,
      cssFilter,
      getUrls: (z, x, y) => [
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
      ],
    };
  }

  // NASA GIBS real spectral bands (VIIRS SNPP & MODIS Terra)
  const nasaLayerId =
    product === 'viirs'
      ? colorMode === 'natural'
        ? 'VIIRS_SNPP_CorrectedReflectance_TrueColor'
        : 'VIIRS_SNPP_CorrectedReflectance_BandsM11-I2-I1'
      : colorMode === 'natural'
      ? 'MODIS_Terra_CorrectedReflectance_TrueColor'
      : 'MODIS_Terra_CorrectedReflectance_Bands721';

  const cssFilter =
    colorMode === 'geologico' && product === 'viirs'
      ? 'contrast(1.2) saturate(1.25) hue-rotate(-28deg)'
      : colorMode === 'geologico' && product === 'modis'
      ? 'contrast(1.16) saturate(1.2)'
      : 'none';

  const candidateDates = Array.from(
    new Set([dateStr, shiftIsoDate(dateStr, -2), '2026-04-15'])
  );

  return {
    layerKey: `nasa-${nasaLayerId}-${dateStr}`,
    name: product === 'modis' ? 'NASA MODIS Terra' : 'NASA VIIRS SNPP',
    maxNativeZoom: 9,
    cssFilter,
    getUrls: (z, x, y) =>
      candidateDates.map(
        (dt) =>
          `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${nasaLayerId}/default/${dt}/GoogleMapsCompatible_Level9/${z}/${y}/${x}.jpg`
      ),
  };
}

interface SatelliteViewportProps {
  sectors: MonitoredSector[];
  earthquakes: LiveEarthquakeEvent[];
  naturalEvents: LiveNaturalHazardEvent[];
  fieldFindings: EarlyWarningAlert[];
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
  onOpenAlertsTab?: () => void;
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
  mapMode,
  cameraCommand,
  orbitalZoomSeq,
  onCursorMove,
  onZoomChange,
  pickCoordinateMode,
  onPickCoordinate,
}: {
  sectors: MonitoredSector[];
  mapMode: MapViewMode;
  cameraCommand: { targetSectorId: string | 'overview'; seq: number };
  orbitalZoomSeq: number;
  onCursorMove: (pt: LatLngPoint) => void;
  onZoomChange: (zoom: number) => void;
  pickCoordinateMode: boolean;
  onPickCoordinate?: (pt: LatLngPoint) => void;
}) {
  const map = useMap();
  const onCursorMoveRef = useRef(onCursorMove);
  onCursorMoveRef.current = onCursorMove;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const onPickRef = useRef(onPickCoordinate);
  onPickRef.current = onPickCoordinate;
  const pickModeRef = useRef(pickCoordinateMode);
  pickModeRef.current = pickCoordinateMode;

  // Imperatively enforce mapTypeId so switching Hybrid / Satellite / Terrain always takes effect
  useEffect(() => {
    if (!map || mapMode === 'earth3d') return;
    map.setMapTypeId(mapMode);
  }, [map, mapMode]);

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
    if (!map || orbitalZoomSeq === 0) return;
    map.setZoom(9);
  }, [map, orbitalZoomSeq]);

  useEffect(() => {
    if (!map) return;
    const initialZoom = map.getZoom();
    if (typeof initialZoom === 'number') {
      onZoomChangeRef.current(initialZoom);
    }

    const moveListener = map.addListener(
      'mousemove',
      (ev: google.maps.MapMouseEvent) => {
        if (ev.latLng) {
          onCursorMoveRef.current({ lat: ev.latLng.lat(), lng: ev.latLng.lng() });
        }
      }
    );
    const zoomListener = map.addListener('zoom_changed', () => {
      const z = map.getZoom();
      if (typeof z === 'number') {
        onZoomChangeRef.current(z);
      }
    });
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
      google.maps.event.removeListener(zoomListener);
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
/**
 * Multi-satellite comparison overlay (ESA Sentinel-2 10m, NASA VIIRS, NASA MODIS, Esri Maxar)
 * with true NASA spectral bands, live 60fps DOM opacity & color filters, and seamless overzooming.
 */
function SatelliteComparisonOverlay2D({
  enabled,
  dateStr,
  opacity,
  product,
  colorMode,
}: {
  enabled: boolean;
  dateStr: string;
  opacity: number;
  product: OrbitalProductId;
  colorMode: SatelliteColorMode;
}) {
  const map = useMap();
  const overlayRef = useRef<OverzoomTileMapType | null>(null);
  const spec = useMemo(
    () => resolveOverlaySpec(product, colorMode, dateStr),
    [product, colorMode, dateStr]
  );
  const latestOpacityRef = useRef(opacity);
  latestOpacityRef.current = opacity;
  const latestFilterRef = useRef(spec.cssFilter);
  latestFilterRef.current = spec.cssFilter;
  const specRef = useRef(spec);
  specRef.current = spec;

  // Rebuild tile layer ONLY when enabled state or underlying tile source (layerKey) changes
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    map.overlayMapTypes.clear();
    overlayRef.current = null;

    if (!enabled) return;

    const currentSpec = specRef.current;
    const customLayer = new OverzoomTileMapType({
      name: currentSpec.name,
      maxNativeZoom: currentSpec.maxNativeZoom,
      getUrls: currentSpec.getUrls,
      opacity: latestOpacityRef.current,
      cssFilter: latestFilterRef.current,
    });

    overlayRef.current = customLayer;
    map.overlayMapTypes.push(customLayer);

    return () => {
      map.overlayMapTypes.clear();
      overlayRef.current = null;
    };
  }, [map, enabled, spec.layerKey]);

  // Live 60fps opacity updates (zero tile re-fetch)
  useEffect(() => {
    if (!overlayRef.current) return;
    overlayRef.current.setOpacity(opacity);
  }, [opacity]);

  // Live 60fps spectral/color filter updates (zero tile re-fetch for Sentinel-2 / Esri)
  useEffect(() => {
    if (!overlayRef.current) return;
    overlayRef.current.setFilter(spec.cssFilter);
  }, [spec.cssFilter]);

  return null;
}

export function SatelliteViewport({
  sectors,
  earthquakes,
  naturalEvents,
  fieldFindings,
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
  onOpenAlertsTab,
}: SatelliteViewportProps) {
  const [cursorCoords, setCursorCoords] = useState<LatLngPoint>(DISTRICT_OVERVIEW_CENTER);
  const [currentZoom, setCurrentZoom] = useState<number>(DISTRICT_OVERVIEW_ZOOM);
  const [layersPanelOpen, setLayersPanelOpen] = useState(false);
  const [comparatorOpen, setComparatorOpen] = useState(false);
  const [orbitalOpacity, setOrbitalOpacity] = useState(0.85);
  const [comparePeekGoogle, setComparePeekGoogle] = useState(false);
  const [orbitalProduct, setOrbitalProduct] = useState<OrbitalProductId>('sentinel2');
  const [colorMode, setColorMode] = useState<SatelliteColorMode>('natural');
  const [orbitalZoomSeq, setOrbitalZoomSeq] = useState(0);

  const selectedSector = useMemo(
    () => sectors.find((s) => s.id === selectedSectorId) ?? sectors[0],
    [sectors, selectedSectorId]
  );

  const googleEarthHref = useMemo(
    () => getGoogleEarthUrl(selectedSector),
    [selectedSector]
  );

  const effectiveOrbitalOpacity = comparePeekGoogle ? 0 : orbitalOpacity;
  const activeProductMeta = SATELLITE_PRODUCTS[orbitalProduct];

  const handleMapModeSelect = (nextMode: MapViewMode) => {
    onMapModeChange(nextMode);
    // Switching to Relieve or Earth 3D should reveal the base terrain immediately
    if (nextMode === 'terrain' && layers.nasaGibsOrbital) {
      onToggleLayer('nasaGibsOrbital');
      setComparatorOpen(false);
    }
  };

  const handleToggleComparator = () => {
    const nextOpen = !comparatorOpen;
    setComparatorOpen(nextOpen);
    setLayersPanelOpen(false);
    if (nextOpen) {
      setComparePeekGoogle(false);
      if (mapMode === 'earth3d' || mapMode === 'terrain') {
        onMapModeChange('hybrid');
      }
      if (!layers.nasaGibsOrbital) {
        onToggleLayer('nasaGibsOrbital');
      }
      if (orbitalOpacity === 0) {
        setOrbitalOpacity(0.85);
      }
    }
  };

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
            <SatelliteComparisonOverlay2D
              enabled={layers.nasaGibsOrbital}
              dateStr={orbitalDateStr}
              opacity={effectiveOrbitalOpacity}
              product={orbitalProduct}
              colorMode={colorMode}
            />
            <CameraController2D
              sectors={sectors}
              mapMode={mapMode}
              cameraCommand={cameraCommand}
              orbitalZoomSeq={orbitalZoomSeq}
              onCursorMove={setCursorCoords}
              onZoomChange={(z) => setCurrentZoom((prev) => (prev === z ? prev : z))}
              pickCoordinateMode={pickCoordinateMode}
              onPickCoordinate={onPickCoordinate}
            />

            <ClusteredEventMarkers
              earthquakes={earthquakes}
              naturalEvents={naturalEvents}
              fieldFindings={fieldFindings}
              showEarthquakes={layers.earthquakesUsgs}
              showEonet={layers.eonetHazards}
              showFindings={layers.fieldFindings}
              onSelectSector={onSelectSector}
              onOpenAlertsTab={onOpenAlertsTab}
            />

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
            onClick={() => handleMapModeSelect('hybrid')}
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
            onClick={() => handleMapModeSelect('satellite')}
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
            onClick={() => handleMapModeSelect('terrain')}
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
            onClick={() => handleMapModeSelect('earth3d')}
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
            onClick={() => {
              setLayersPanelOpen((prev) => !prev);
              setComparatorOpen(false);
            }}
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
            <div className="absolute top-10 left-0 w-72 bg-[#0B111B]/96 backdrop-blur-md border border-slate-800 rounded-md p-3 shadow-xl z-30">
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
                    ['earthquakesUsgs', 'Sismos agrupados (USGS)'],
                    ['eonetHazards', 'Eventos naturales (NASA EONET)'],
                    ...(fieldFindings.length > 0
                      ? ([['fieldFindings', 'Reportes técnicos en terreno']] as [
                          keyof MapLayerVisibility,
                          string,
                        ][])
                      : []),
                    [
                      'nasaGibsOrbital',
                      `Capa satelital comparada (${activeProductMeta.shortLabel})`,
                    ],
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

        {/* Satellite Layer Opacity & Comparator Toggle */}
        {mapMode !== 'earth3d' && (
          <div className="relative">
            <button
              type="button"
              onClick={handleToggleComparator}
              className={`px-2.5 py-2 text-xs font-medium bg-[#0B111B]/92 backdrop-blur-sm border rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                comparatorOpen || layers.nasaGibsOrbital
                  ? 'border-cyan-500/60 text-cyan-300'
                  : 'border-slate-800 hover:border-slate-600 text-slate-200'
              }`}
              title="Comparar Google Satélite contra ESA Sentinel-2, NASA VIIRS, NASA MODIS y Esri Maxar"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Comparador Satelital
              {layers.nasaGibsOrbital && (
                <span className="font-mono text-[10px] text-cyan-200">
                  {activeProductMeta.shortLabel} · {Math.round(effectiveOrbitalOpacity * 100)}%
                </span>
              )}
            </button>

            {comparatorOpen && (
              <div className="absolute top-10 left-0 sm:right-0 sm:left-auto w-[340px] bg-[#0B111B]/96 backdrop-blur-md border border-slate-700/90 rounded-md p-3.5 shadow-2xl z-30 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      Comparador Satelital Multifuente
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 truncate">
                      Google Satélite ↔ {activeProductMeta.shortLabel}
                      {orbitalProduct === 'viirs' || orbitalProduct === 'modis'
                        ? ` (${orbitalDateStr})`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setComparatorOpen(false)}
                    aria-label="Cerrar comparador satelital"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Satellite Source Selector (4 Real Public Sources) */}
                <div className="space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    1. Satélite a superponer
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded bg-[#080C12] border border-slate-800 text-[11px]">
                    {(
                      ['sentinel2', 'viirs', 'modis', 'esri'] as OrbitalProductId[]
                    ).map((prodId) => {
                      const active = orbitalProduct === prodId;
                      return (
                        <button
                          key={prodId}
                          type="button"
                          onClick={() => {
                            setOrbitalProduct(prodId);
                            setComparePeekGoogle(false);
                            if (orbitalOpacity === 0) setOrbitalOpacity(0.85);
                            if (!layers.nasaGibsOrbital) onToggleLayer('nasaGibsOrbital');
                          }}
                          className={`py-1.5 px-2 rounded-sm font-medium transition-colors text-left truncate ${
                            active
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/45'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {SATELLITE_PRODUCTS[prodId].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    {activeProductMeta.subtitle}
                  </p>
                </div>

                {/* Color / Spectral Band Mode Selector */}
                <div className="space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    2. Modo de color / bandas espectrales
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded bg-[#080C12] border border-slate-800 text-[11px]">
                    {(
                      ['natural', 'nieve_agua', 'geologico'] as SatelliteColorMode[]
                    ).map((modeId) => {
                      const active = colorMode === modeId;
                      return (
                        <button
                          key={modeId}
                          type="button"
                          onClick={() => {
                            setColorMode(modeId);
                            setComparePeekGoogle(false);
                            if (orbitalOpacity === 0) setOrbitalOpacity(0.85);
                            if (!layers.nasaGibsOrbital) onToggleLayer('nasaGibsOrbital');
                          }}
                          className={`py-1 px-1.5 rounded-sm font-medium transition-colors text-center whitespace-nowrap ${
                            active
                              ? modeId === 'nieve_agua'
                                ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                                : modeId === 'geologico'
                                ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                                : 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/45'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {COLOR_MODES[modeId].label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug">
                    {COLOR_MODES[colorMode].hint}
                  </p>
                </div>

                {/* Opacity slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">3. Mezcla Google ↔ {activeProductMeta.shortLabel}</span>
                    <span className="font-mono tabular-nums font-semibold text-cyan-300">
                      {Math.round(effectiveOrbitalOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(effectiveOrbitalOpacity * 100)}
                    onChange={(e) => {
                      const val = Number(e.target.value) / 100;
                      setComparePeekGoogle(false);
                      setOrbitalOpacity(val);
                      if (!layers.nasaGibsOrbital && val > 0) {
                        onToggleLayer('nasaGibsOrbital');
                      }
                    }}
                    aria-label="Opacidad de capa satelital comparada"
                    className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                    <span>0% Google</span>
                    <span>50% Fusión</span>
                    <span>100% {activeProductMeta.shortLabel}</span>
                  </div>
                </div>

                {/* Quick presets + Before/After toggle */}
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-800/80">
                  <div className="flex items-center gap-1">
                    {[
                      [0, '0%'],
                      [0.5, '50%'],
                      [1, '100%'],
                    ].map(([preset, lbl]) => (
                      <button
                        key={String(lbl)}
                        type="button"
                        onClick={() => {
                          setComparePeekGoogle(false);
                          setOrbitalOpacity(Number(preset));
                          if (!layers.nasaGibsOrbital && Number(preset) > 0) {
                            onToggleLayer('nasaGibsOrbital');
                          }
                        }}
                        className="px-2 py-1 text-[10px] font-mono rounded bg-[#080C12] border border-slate-800 hover:border-slate-600 text-slate-300"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setComparePeekGoogle((prev) => !prev)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 transition-colors ${
                      comparePeekGoogle
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-[#080C12] border-slate-700 hover:border-cyan-500/60 text-slate-200'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    {comparePeekGoogle ? 'Viendo Google' : 'Ver base Google'}
                  </button>
                </div>

                {/* Optional regional view helper for coarse NASA orbital sensors */}
                {(orbitalProduct === 'viirs' || orbitalProduct === 'modis') &&
                  currentZoom > 11 && (
                    <button
                      type="button"
                      onClick={() => setOrbitalZoomSeq((n) => n + 1)}
                      className="w-full py-1.5 px-2.5 rounded bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-[11px] text-cyan-200 text-center transition-colors"
                    >
                      Vista regional cordillerana óptima para NASA (z9)
                    </button>
                  )}

                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/80">
                  <span className="text-slate-400">
                    Estado:{' '}
                    <strong className={layers.nasaGibsOrbital ? 'text-emerald-400' : 'text-slate-500'}>
                      {layers.nasaGibsOrbital ? 'Capa activa' : 'Desactivada'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleLayer('nasaGibsOrbital')}
                    className="text-cyan-400 hover:text-cyan-300 font-medium"
                  >
                    {layers.nasaGibsOrbital ? 'Apagar capa' : 'Activar capa'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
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

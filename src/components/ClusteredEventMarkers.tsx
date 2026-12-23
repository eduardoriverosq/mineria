import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { MarkerClusterer, type Cluster, type Marker } from '@googlemaps/markerclusterer';
import {
  Activity,
  ExternalLink,
  Flame,
  Flag,
  MapPin,
} from 'lucide-react';
import type {
  EarlyWarningAlert,
  LiveEarthquakeEvent,
  LiveNaturalHazardEvent,
} from '../types/monitoring';

type ClusteredEventItem =
  | {
      key: string;
      kind: 'earthquake';
      lat: number;
      lng: number;
      data: LiveEarthquakeEvent;
    }
  | {
      key: string;
      kind: 'eonet';
      lat: number;
      lng: number;
      data: LiveNaturalHazardEvent;
    }
  | {
      key: string;
      kind: 'finding';
      lat: number;
      lng: number;
      data: EarlyWarningAlert;
    };

interface ClusteredEventMarkersProps {
  earthquakes: LiveEarthquakeEvent[];
  naturalEvents: LiveNaturalHazardEvent[];
  fieldFindings: EarlyWarningAlert[];
  showEarthquakes: boolean;
  showEonet: boolean;
  showFindings: boolean;
  onSelectSector: (sectorId: string) => void;
  onOpenAlertsTab?: () => void;
}

function createDarkClusterRenderer() {
  return {
    render({ count, position }: Cluster) {
      const container = document.createElement('div');
      container.style.display = 'flex';
      container.style.alignItems = 'center';
      container.style.justifyContent = 'center';
      container.style.gap = '4px';
      container.style.padding = '5px 10px';
      container.style.borderRadius = '9999px';
      container.style.background = 'rgba(11, 17, 27, 0.94)';
      container.style.border =
        count >= 5 ? '2px solid #F59E0B' : '2px solid #22D3EE';
      container.style.boxShadow = '0 4px 14px rgba(0, 0, 0, 0.55)';
      container.style.color = '#F8FAFC';
      container.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
      container.style.fontSize = '11px';
      container.style.fontWeight = '700';
      container.style.cursor = 'pointer';
      container.style.whiteSpace = 'nowrap';

      const dot = document.createElement('span');
      dot.style.width = '7px';
      dot.style.height = '7px';
      dot.style.borderRadius = '9999px';
      dot.style.backgroundColor = count >= 5 ? '#F59E0B' : '#22D3EE';
      container.appendChild(dot);

      const label = document.createElement('span');
      label.textContent = `${count} eventos`;
      container.appendChild(label);

      return new google.maps.marker.AdvancedMarkerElement({
        position,
        content: container,
        zIndex: 60 + count,
        title: `${count} eventos agrupados — haz clic para acercar`,
      });
    },
  };
}

/**
 * Memoized child marker using stable useAdvancedMarkerRef() so React never
 * detaches/reattaches inline ref callbacks on re-render (prevents infinite loops).
 */
const EventMarkerNode = memo(function EventMarkerNode({
  item,
  onRegister,
  onSelect,
}: {
  item: ClusteredEventItem;
  onRegister: (key: string, marker: Marker | null) => void;
  onSelect: (key: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  useEffect(() => {
    if (!marker) return;
    onRegister(item.key, marker);
    return () => {
      onRegister(item.key, null);
    };
  }, [item.key, marker, onRegister]);

  const handleClick = useCallback(() => {
    onSelect(item.key);
  }, [item.key, onSelect]);

  if (item.kind === 'earthquake') {
    const eq = item.data;
    const highMag = eq.magnitude >= 4.0;
    return (
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.lat, lng: item.lng }}
        title={`Sismo M${eq.magnitude.toFixed(1)} · ${eq.place}`}
        zIndex={highMag ? 35 : 22}
        onClick={handleClick}
      >
        <div
          className={`px-2 py-1 rounded-md border text-[10px] font-mono tabular-nums font-semibold inline-flex items-center gap-1 whitespace-nowrap shadow-md cursor-pointer transition-transform hover:scale-105 ${
            highMag
              ? 'bg-red-950/95 border-red-400 text-red-100'
              : 'bg-red-950/90 border-red-500/70 text-red-200'
          }`}
        >
          <Activity className="w-3 h-3 text-red-400 shrink-0" />
          M{eq.magnitude.toFixed(1)} USGS
        </div>
      </AdvancedMarker>
    );
  }

  if (item.kind === 'eonet') {
    const ev = item.data;
    return (
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.lat, lng: item.lng }}
        title={`NASA EONET · ${ev.title}`}
        zIndex={28}
        onClick={handleClick}
      >
        <div className="px-2 py-1 rounded-md bg-amber-950/95 border border-amber-400/80 text-[10px] font-mono font-semibold text-amber-100 inline-flex items-center gap-1 whitespace-nowrap shadow-md cursor-pointer transition-transform hover:scale-105">
          <Flame className="w-3 h-3 text-amber-400 shrink-0" />
          EONET
        </div>
      </AdvancedMarker>
    );
  }

  const al = item.data;
  const isCritical = al.severity === 'critica';
  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: item.lat, lng: item.lng }}
      title={`Hallazgo en terreno · ${al.title}`}
      zIndex={isCritical ? 38 : 30}
      onClick={handleClick}
    >
      <div
        className={`px-2 py-1 rounded-md border text-[10px] font-mono font-semibold inline-flex items-center gap-1 whitespace-nowrap shadow-md cursor-pointer transition-transform hover:scale-105 ${
          isCritical
            ? 'bg-rose-950/95 border-rose-400 text-rose-100'
            : 'bg-cyan-950/95 border-cyan-400 text-cyan-100'
        }`}
      >
        <Flag className="w-3 h-3 shrink-0" />
        Hallazgo
      </div>
    </AdvancedMarker>
  );
});

export function ClusteredEventMarkers({
  earthquakes,
  naturalEvents,
  fieldFindings,
  showEarthquakes,
  showEonet,
  showFindings,
  onSelectSector,
  onOpenAlertsTab,
}: ClusteredEventMarkersProps) {
  const map = useMap();
  const markersRef = useRef<Record<string, Marker>>({});
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const syncScheduledRef = useRef(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const items = useMemo<ClusteredEventItem[]>(() => {
    const list: ClusteredEventItem[] = [];

    if (showEarthquakes) {
      for (const eq of Array.isArray(earthquakes) ? earthquakes : []) {
        if (!Number.isFinite(eq.lat) || !Number.isFinite(eq.lng)) continue;
        list.push({
          key: `eq-${eq.id}`,
          kind: 'earthquake',
          lat: eq.lat,
          lng: eq.lng,
          data: eq,
        });
      }
    }

    if (showEonet) {
      for (const ev of Array.isArray(naturalEvents) ? naturalEvents : []) {
        if (!Number.isFinite(ev.lat) || !Number.isFinite(ev.lng)) continue;
        list.push({
          key: `eonet-${ev.id}`,
          kind: 'eonet',
          lat: ev.lat,
          lng: ev.lng,
          data: ev,
        });
      }
    }

    if (showFindings) {
      for (const al of Array.isArray(fieldFindings) ? fieldFindings : []) {
        const lat = al.coordinates?.lat;
        const lng = al.coordinates?.lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        list.push({
          key: `finding-${al.id}`,
          kind: 'finding',
          lat,
          lng,
          data: al,
        });
      }
    }

    return list;
  }, [earthquakes, naturalEvents, fieldFindings, showEarthquakes, showEonet, showFindings]);

  const flushClusterSync = useCallback(() => {
    syncScheduledRef.current = false;
    const clusterer = clustererRef.current;
    if (!clusterer) return;
    clusterer.clearMarkers();
    const activeMarkers = Object.values(markersRef.current);
    if (activeMarkers.length > 0) {
      clusterer.addMarkers(activeMarkers);
    }
  }, []);

  const scheduleClusterSync = useCallback(() => {
    if (syncScheduledRef.current) return;
    syncScheduledRef.current = true;
    queueMicrotask(flushClusterSync);
  }, [flushClusterSync]);

  // Initialize MarkerClusterer once per map instance (stored purely in useRef)
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.marker?.AdvancedMarkerElement) {
      clustererRef.current = null;
      return;
    }

    const clusterer = new MarkerClusterer({
      map,
      renderer: createDarkClusterRenderer(),
    });
    clustererRef.current = clusterer;
    scheduleClusterSync();

    return () => {
      clusterer.clearMarkers();
      if (clustererRef.current === clusterer) {
        clustererRef.current = null;
      }
    };
  }, [map, scheduleClusterSync]);

  // Stable imperative registration callback — never calls setState!
  const handleRegisterMarker = useCallback(
    (key: string, marker: Marker | null) => {
      if (marker) {
        if (markersRef.current[key] === marker) return;
        markersRef.current[key] = marker;
      } else {
        if (!markersRef.current[key]) return;
        delete markersRef.current[key];
      }
      scheduleClusterSync();
    },
    [scheduleClusterSync]
  );

  const handleSelectMarker = useCallback((key: string) => {
    setSelectedKey(key);
  }, []);

  const selectedItem = useMemo(
    () => (selectedKey ? items.find((it) => it.key === selectedKey) ?? null : null),
    [items, selectedKey]
  );

  // Close popup safely if its item was filtered out
  useEffect(() => {
    if (selectedKey && !selectedItem) {
      setSelectedKey(null);
    }
  }, [selectedKey, selectedItem]);

  const selectedAnchor = selectedKey ? markersRef.current[selectedKey] ?? null : null;

  return (
    <>
      {items.map((item) => (
        <EventMarkerNode
          key={item.key}
          item={item}
          onRegister={handleRegisterMarker}
          onSelect={handleSelectMarker}
        />
      ))}

      {selectedItem && selectedAnchor && (
        <InfoWindow
          anchor={selectedAnchor}
          maxWidth={320}
          onCloseClick={() => setSelectedKey(null)}
        >
          {selectedItem.kind === 'earthquake' && (
            <div className="text-slate-900 space-y-2 p-0.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-red-700">
                  <Activity className="w-3.5 h-3.5" />
                  Sismo M {selectedItem.data.magnitude.toFixed(1)} · USGS
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  Prof. {selectedItem.data.depthKm.toFixed(1)} km
                </span>
              </div>

              <p className="font-semibold text-slate-900 leading-snug">
                {selectedItem.data.place}
              </p>

              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200 font-mono text-[11px] text-slate-700">
                <div>
                  <span className="text-slate-500 block text-[10px]">Dist. Los Bronces</span>
                  <strong>{selectedItem.data.distanceToLosBroncesKm} km</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Dist. Las Tórtolas</span>
                  <strong>{selectedItem.data.distanceToLasTortolasKm} km</strong>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 text-[11px]">
                <span className="text-slate-500 font-mono">
                  {new Date(selectedItem.data.timeIso).toLocaleString('es-CL', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  CLT
                </span>
                <a
                  href={selectedItem.data.usgsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-700 hover:text-cyan-900 font-semibold inline-flex items-center gap-1"
                >
                  Ficha USGS
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {selectedItem.kind === 'eonet' && (
            <div className="text-slate-900 space-y-2 p-0.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-amber-700">
                  <Flame className="w-3.5 h-3.5" />
                  NASA EONET
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {selectedItem.data.category}
                </span>
              </div>

              <p className="font-semibold text-slate-900 leading-snug">
                {selectedItem.data.title}
              </p>

              <div className="text-[11px] font-mono text-slate-700 pt-1 border-t border-slate-200 space-y-0.5">
                <div>
                  Distancia a Los Bronces:{' '}
                  <strong>{selectedItem.data.distanceToLosBroncesKm} km</strong>
                </div>
                <div className="text-slate-500">
                  {selectedItem.data.lat.toFixed(4)}° S,{' '}
                  {Math.abs(selectedItem.data.lng).toFixed(4)}° W
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 text-[11px]">
                <span className="text-slate-500 font-mono">
                  {new Date(selectedItem.data.dateIso).toLocaleDateString('es-CL', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <a
                  href={selectedItem.data.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-700 hover:text-cyan-900 font-semibold inline-flex items-center gap-1"
                >
                  Fuente NASA
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {selectedItem.kind === 'finding' && (
            <div className="text-slate-900 space-y-2 p-0.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold ${
                    selectedItem.data.severity === 'critica'
                      ? 'text-red-700'
                      : selectedItem.data.severity === 'preventiva'
                      ? 'text-amber-700'
                      : 'text-cyan-700'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  Hallazgo ·{' '}
                  {selectedItem.data.severity === 'critica'
                    ? 'Crítica'
                    : selectedItem.data.severity === 'preventiva'
                    ? 'Preventiva'
                    : 'Observación'}
                </span>
                <span className="font-mono text-[10px] text-slate-500 uppercase">
                  {selectedItem.data.status}
                </span>
              </div>

              <p className="font-semibold text-slate-900 leading-snug">
                {selectedItem.data.title}
              </p>

              <p className="text-slate-600 leading-snug line-clamp-3">
                {selectedItem.data.detail}
              </p>

              <div className="text-[11px] font-mono text-slate-700 pt-1 border-t border-slate-200 space-y-0.5">
                <div>Sector: {selectedItem.data.sectorName}</div>
                {selectedItem.data.metricSummary && (
                  <div className="text-slate-600">{selectedItem.data.metricSummary}</div>
                )}
                {selectedItem.data.authorName && (
                  <div className="text-slate-500">
                    Registrado por: {selectedItem.data.authorName}
                  </div>
                )}
                <div className="text-slate-500">{selectedItem.data.detectedAt}</div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    onSelectSector(selectedItem.data.sectorId);
                    setSelectedKey(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:text-cyan-900"
                >
                  <MapPin className="w-3 h-3" />
                  Inspeccionar sector
                </button>
                {onOpenAlertsTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedKey(null);
                      onOpenAlertsTab();
                    }}
                    className="text-[11px] font-semibold text-slate-700 hover:text-slate-950 underline"
                  >
                    Ver en Alertas
                  </button>
                )}
              </div>
            </div>
          )}
        </InfoWindow>
      )}
    </>
  );
}

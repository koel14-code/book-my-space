import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { LocateFixed, AlertTriangle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet';
import { CAMPUS_MAP_METADATA } from '@/data/campusMapConfig';
import type { BuildingMapGroup } from '@/utils/campusMap';

export interface CampusLeafletMapProps {
  buildings: BuildingMapGroup[];
  selectedBuildingId: string | null;
  onSelectBuilding: (buildingId: string) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function createVerifiedCampusIcon(
  availableSpaces: number,
  totalSpaces: number,
): L.DivIcon {
  const safeCount = `${availableSpaces}/${totalSpaces}`;

  return L.divIcon({
    className: 'bms-rcciit-campus-pin',
    iconSize: [196, 44],
    iconAnchor: [98, 22],
    popupAnchor: [0, -24],
    html: `
      <div style="
        display:inline-flex;
        align-items:center;
        gap:8px;
        padding:7px 12px;
        border-radius:9999px;
        border:2px solid #FFFFFF;
        background:#172554;
        color:#FFFFFF;
        box-shadow:0 10px 24px -6px rgba(15, 23, 42, 0.55);
        font-family:Inter, ui-sans-serif, system-ui, sans-serif;
        font-size:12px;
        font-weight:700;
        white-space:nowrap;
        cursor:pointer;
      ">
        <span style="width:10px;height:10px;border-radius:9999px;background:#3B82F6;box-shadow:0 0 0 3px rgba(59,130,246,0.35);flex-shrink:0;"></span>
        <span>${escapeHtml(CAMPUS_MAP_METADATA.shortInstitutionName)}</span>
        <span style="
          padding:1px 7px;
          border-radius:9999px;
          background:#3B82F6;
          color:#FFFFFF;
          font-size:11px;
          font-weight:700;
        ">${safeCount}</span>
      </div>
    `,
  });
}

function createVerifiedBuildingDivIcon(
  building: BuildingMapGroup,
  isSelected: boolean,
): L.DivIcon {
  const statusColor =
    building.availableSpaces > 0
      ? '#16A34A'
      : building.activeSpaces > 0
        ? '#F59E0B'
        : '#EF4444';

  const borderColor = isSelected ? '#172554' : '#FFFFFF';
  const bgColor = isSelected ? '#172554' : '#FFFFFF';
  const textColor = isSelected ? '#FFFFFF' : '#172554';
  const countBg = isSelected ? '#3B82F6' : '#EFF6FF';
  const countText = isSelected ? '#FFFFFF' : '#1D4ED8';

  return L.divIcon({
    className: 'bms-building-pin',
    iconSize: [160, 40],
    iconAnchor: [80, 20],
    popupAnchor: [0, -22],
    html: `
      <div style="
        display:inline-flex;
        align-items:center;
        gap:8px;
        padding:6px 10px;
        border-radius:9999px;
        border:2px solid ${borderColor};
        background:${bgColor};
        color:${textColor};
        box-shadow:0 8px 18px -4px rgba(15, 23, 42, 0.45);
        font-family:Inter, ui-sans-serif, system-ui, sans-serif;
        font-size:12px;
        font-weight:600;
        white-space:nowrap;
        cursor:pointer;
      ">
        <span style="width:9px;height:9px;border-radius:9999px;background:${statusColor};flex-shrink:0;"></span>
        <span>${escapeHtml(building.shortLabel)}</span>
        <span style="
          padding:1px 7px;
          border-radius:9999px;
          background:${countBg};
          color:${countText};
          font-size:11px;
          font-weight:700;
        ">${building.availableSpaces}/${building.totalSpaces}</span>
      </div>
    `,
  });
}

function MapViewportController({
  recenterSeq,
  selectedBuilding,
}: {
  recenterSeq: number;
  selectedBuilding: BuildingMapGroup | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (recenterSeq === 0) return;
    map.setView(
      CAMPUS_MAP_METADATA.mapCenter,
      CAMPUS_MAP_METADATA.defaultZoom,
      { animate: true },
    );
  }, [map, recenterSeq]);

  useEffect(() => {
    if (!selectedBuilding?.verifiedGeoCoordinates) return;
    map.panTo(selectedBuilding.verifiedGeoCoordinates, {
      animate: true,
      duration: 0.35,
    });
  }, [map, selectedBuilding]);

  return null;
}

/**
 * Geographic Leaflet map displaying live Esri World Imagery satellite tiles
 * centered on verified RCCIIT campus coordinates without inventing building pins.
 */
export function CampusLeafletMap({
  buildings,
  selectedBuildingId,
  onSelectBuilding,
}: CampusLeafletMapProps) {
  const [recenterSeq, setRecenterSeq] = useState(0);
  const [tileErrorCount, setTileErrorCount] = useState(0);

  const selectedBuilding = useMemo(
    () =>
      buildings.find((building) => building.id === selectedBuildingId) ?? null,
    [buildings, selectedBuildingId],
  );

  const verifiedBuildings = useMemo(
    () =>
      buildings.filter((building) => building.verifiedGeoCoordinates !== null),
    [buildings],
  );

  const aggregateStats = useMemo(() => {
    let available = 0;
    let total = 0;
    for (const b of buildings) {
      available += b.availableSpaces;
      total += b.totalSpaces;
    }
    return { available, total, buildingCount: buildings.length };
  }, [buildings]);

  const campusIcon = useMemo(
    () =>
      createVerifiedCampusIcon(aggregateStats.available, aggregateStats.total),
    [aggregateStats.available, aggregateStats.total],
  );

  return (
    <div className="relative z-0 overflow-hidden rounded-panel border border-border bg-white shadow-card">
      <div className="absolute top-3 right-3 z-[400]">
        <button
          type="button"
          onClick={() => setRecenterSeq((prev) => prev + 1)}
          title="Recenter satellite view on RCCIIT"
          className="inline-flex items-center gap-1.5 rounded-control border border-border bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-navy shadow-md backdrop-blur transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <LocateFixed className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>Recenter RCCIIT</span>
        </button>
      </div>

      {tileErrorCount > 0 && (
        <div
          role="status"
          className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />
          <span>
            Some satellite tiles could not be loaded from Esri World Imagery.
            Check your network connection and retry.
          </span>
        </div>
      )}

      <MapContainer
        center={CAMPUS_MAP_METADATA.mapCenter}
        zoom={CAMPUS_MAP_METADATA.defaultZoom}
        minZoom={CAMPUS_MAP_METADATA.minZoom}
        maxZoom={CAMPUS_MAP_METADATA.maxZoom}
        scrollWheelZoom={false}
        attributionControl={true}
        className="z-0 h-[360px] w-full bg-slate-200 sm:h-[460px] lg:h-[540px]"
      >
        <TileLayer
          url={CAMPUS_MAP_METADATA.esriTileUrl}
          attribution={CAMPUS_MAP_METADATA.esriAttribution}
          maxZoom={CAMPUS_MAP_METADATA.maxZoom}
          eventHandlers={{
            tileload: () => setTileErrorCount(0),
            tileerror: () => setTileErrorCount((prev) => prev + 1),
          }}
        />

        <MapViewportController
          recenterSeq={recenterSeq}
          selectedBuilding={selectedBuilding}
        />

        {/* Single Verified RCCIIT Campus Marker */}
        <Marker
          position={CAMPUS_MAP_METADATA.campusMarkerPosition}
          icon={campusIcon}
        >
          <Tooltip direction="top" offset={[0, -24]}>
            <span className="font-semibold">
              {CAMPUS_MAP_METADATA.institutionName}
            </span>
          </Tooltip>

          <Popup>
            <div className="min-w-56 space-y-1.5 text-xs text-slate-700">
              <p className="text-sm font-bold text-[#172554]">
                {CAMPUS_MAP_METADATA.institutionName}
              </p>
              <p className="text-slate-500">{CAMPUS_MAP_METADATA.address}</p>
              <p className="pt-1 font-medium text-[#172554]">
                {aggregateStats.buildingCount} building group(s) ·{' '}
                {aggregateStats.total} matching space(s)
              </p>
              <p className="font-semibold text-emerald-700">
                {aggregateStats.available} currently available
              </p>
              <p className="border-t border-slate-200 pt-1.5 text-[11px] text-slate-500">
                Use the Building Directory panel to browse spaces by building
                and floor. Individual building pins remain pending verification.
              </p>
            </div>
          </Popup>
        </Marker>

        {/* Render per-building markers strictly when verified coordinates exist */}
        {verifiedBuildings.map((building) => {
          const coords = building.verifiedGeoCoordinates!;
          const isSelected = building.id === selectedBuildingId;

          return (
            <Marker
              key={building.id}
              position={coords}
              icon={createVerifiedBuildingDivIcon(building, isSelected)}
              eventHandlers={{
                click: () => onSelectBuilding(building.id),
              }}
            >
              <Tooltip direction="top" offset={[0, -20]}>
                <span className="font-semibold">{building.buildingName}</span> ·{' '}
                {building.availableSpaces} available
              </Tooltip>
              <Popup>
                <div className="min-w-48 space-y-1 text-xs text-slate-700">
                  <p className="text-sm font-bold text-[#172554]">
                    {building.buildingName}
                  </p>
                  <p className="text-slate-500">{building.locationSummary}</p>
                  <p className="pt-1 font-medium text-[#172554]">
                    {building.floors.length} floor(s) · {building.totalSpaces}{' '}
                    space(s)
                  </p>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}

export default CampusLeafletMap;

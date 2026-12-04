/**
 * Geographic Campus Map Configuration for BOOK MY SPACE (RCCIIT)
 *
 * VERIFIED RCCIIT LOCATION DATA:
 * - Campus Center: [22.5586725, 88.3968161]
 * - RCCIIT Campus Marker: [22.5592616, 88.3964046]
 * - Address: RCC Institute of Information Technology, Canal South Road, Beliaghata, Kolkata.
 *
 * BUILDING COORDINATE POLICY:
 * Individual building `[latitude, longitude]` positions are intentionally set to `null`
 * until each building rooftop/entrance coordinate is explicitly verified. Unverified
 * buildings are labeled `"Building Pin Pending Verification"` in the directory UI and
 * are never fabricated on the satellite map.
 */

export interface CampusBuildingMapConfig {
  /** Exact building name matching `public.spaces.building`. */
  buildingName: string;
  /** Compact building label shown in directory selectors. */
  shortLabel: string;
  /** Human-readable block description (no fabricated GPS claims). */
  locationSummary: string;
  /** Verified WGS84 `[latitude, longitude]`; null until explicitly verified. */
  verifiedGeoCoordinates: [number, number] | null;
}

export const CAMPUS_MAP_METADATA = {
  institutionName: 'RCC Institute of Information Technology (RCCIIT)',
  shortInstitutionName: 'RCCIIT Campus',
  address: 'Canal South Road, Beliaghata, Kolkata',
  isGeographicMapVerified: true,
  mapCenter: [22.5586725, 88.3968161] as [number, number],
  campusMarkerPosition: [22.5592616, 88.3964046] as [number, number],
  defaultZoom: 18,
  minZoom: 15,
  maxZoom: 19,
  esriTileUrl:
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  esriAttribution:
    'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
  buildingVerificationNote:
    'Satellite view is centered on verified RCCIIT coordinates. Individual building markers remain labeled "Building Pin Pending Verification" until per-building GPS coordinates are verified.',
} as const;

/**
 * Campus building catalog matching seeded `public.spaces.building` values.
 * Replace `verifiedGeoCoordinates: null` only with verified `[latitude, longitude]` pairs.
 */
export const CAMPUS_BUILDINGS_CONFIG: readonly CampusBuildingMapConfig[] = [
  {
    buildingName: 'Academic Block A',
    shortLabel: 'Block A',
    locationSummary: 'Main Lecture Halls & Smart Classrooms Wing',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Academic Block B',
    shortLabel: 'Block B',
    locationSummary: 'Tutorial Classrooms & Colloquium Wing',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Management Block',
    shortLabel: 'Mgmt Block',
    locationSummary: 'Executive Seminar & Committee Wing',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Technology Wing',
    shortLabel: 'Tech Wing',
    locationSummary: 'Systems, Cloud, Data Science & AI Computing Labs',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Science & Research Block',
    shortLabel: 'Science Block',
    locationSummary: 'Applied Chemistry & Research Laboratories',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Innovation Center',
    shortLabel: 'Innovation Hub',
    locationSummary: 'Makerspace & Design Thinking Studios',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Central Library',
    shortLabel: 'Central Library',
    locationSummary: 'Quiet Reading Rooms & Group Study Pods',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Cultural Complex',
    shortLabel: 'Cultural Complex',
    locationSummary: 'Main Campus Auditorium & Amphitheater',
    verifiedGeoCoordinates: null,
  },
  {
    buildingName: 'Student Activity Center',
    shortLabel: 'Activity Center',
    locationSummary: 'Performing Arts, Dance & Music Studios',
    verifiedGeoCoordinates: null,
  },
];

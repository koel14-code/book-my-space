import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC_DIR = path.resolve(__dirname, '../src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const basePath = path.join(FRONTEND_SRC_DIR, specifier.slice(2));
      const candidate = fs.existsSync(`${basePath}.ts`)
        ? `${basePath}.ts`
        : path.join(basePath, 'index.ts');
      return {
        shortCircuit: true,
        url: pathToFileURL(candidate).href,
      };
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file:') &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsCandidate)) {
        return {
          shortCircuit: true,
          url: pathToFileURL(tsCandidate).href,
        };
      }
    }

    return nextResolve(specifier, context);
  },
});

const { CAMPUS_BUILDINGS_CONFIG, CAMPUS_MAP_METADATA } = await import(
  '@/data/campusMapConfig'
);
const {
  DEFAULT_CAMPUS_MAP_FILTERS,
  PENDING_BUILDING_PIN_LABEL,
  filterCampusMapSpaces,
  groupSpacesByBuildingAndFloor,
  getFloorSortRank,
} = await import('@/utils/campusMap');

function makeSpace(overrides = {}) {
  return {
    id: 'space-lh-201',
    dbId: '11111111-1111-4111-8111-111111111111',
    name: 'Lecture Hall 201',
    code: 'AB1-201',
    category: 'Classrooms',
    broadCategory: 'Academic',
    building: 'Academic Block A',
    floor: '2nd Floor',
    capacity: 120,
    facilities: ['Projector', 'Wi-Fi'],
    status: 'Available',
    description: 'Lecture hall',
    permittedActivities: ['Lectures'],
    bookingType: 'Approval Required',
    isActive: true,
    ...overrides,
  };
}

test('Phase 06D campus map config uses verified RCCIIT coordinates and keeps unverified per-building coordinates null', () => {
  assert.deepEqual(CAMPUS_MAP_METADATA.mapCenter, [22.5586725, 88.3968161]);
  assert.deepEqual(
    CAMPUS_MAP_METADATA.campusMarkerPosition,
    [22.5592616, 88.3964046],
  );
  assert.equal(
    CAMPUS_MAP_METADATA.esriTileUrl,
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  );
  assert.match(CAMPUS_MAP_METADATA.esriAttribution, /Esri/i);
  assert.equal(CAMPUS_BUILDINGS_CONFIG.length, 9);

  for (const building of CAMPUS_BUILDINGS_CONFIG) {
    assert.equal(
      building.verifiedGeoCoordinates,
      null,
      `Building ${building.buildingName} must keep verifiedGeoCoordinates null until verified per-building coordinates exist`,
    );
  }
});

test('Phase 06D filterCampusMapSpaces enforces Student vs Admin inactive-space visibility and search/category filters', () => {
  const spaces = [
    makeSpace({ id: 's1', code: 'AB1-108', name: 'Smart Classroom 108', floor: '1st Floor', status: 'Available', isActive: true }),
    makeSpace({ id: 's2', code: 'AB1-201', name: 'Lecture Hall 201', floor: '2nd Floor', status: 'Occupied', isActive: true }),
    makeSpace({
      id: 's3',
      code: 'TECH-303',
      name: 'Systems Lab',
      category: 'Laboratories',
      broadCategory: 'Technical',
      building: 'Technology Wing',
      floor: '3rd Floor',
      facilities: ['Computers', 'Wi-Fi'],
      status: 'Under Maintenance',
      isActive: false,
    }),
  ];

  const studentSpaces = filterCampusMapSpaces(
    spaces,
    { ...DEFAULT_CAMPUS_MAP_FILTERS, includeInactive: true },
    false,
  );
  assert.deepEqual(
    studentSpaces.map((s) => s.id),
    ['s1', 's2'],
  );

  const adminSpaces = filterCampusMapSpaces(
    spaces,
    { ...DEFAULT_CAMPUS_MAP_FILTERS, includeInactive: true },
    true,
  );
  assert.deepEqual(
    adminSpaces.map((s) => s.id),
    ['s1', 's2', 's3'],
  );

  const computerLabs = filterCampusMapSpaces(
    spaces,
    {
      query: 'computers',
      category: 'Laboratories',
      availability: 'All',
      includeInactive: true,
    },
    true,
  );
  assert.deepEqual(
    computerLabs.map((s) => s.id),
    ['s3'],
  );
});

test('Phase 06D groupSpacesByBuildingAndFloor groups by building and floor and marks unverified buildings explicitly', () => {
  assert.equal(getFloorSortRank('Basement') < getFloorSortRank('Ground Floor'), true);
  assert.equal(getFloorSortRank('Ground Floor') < getFloorSortRank('1st Floor'), true);
  assert.equal(getFloorSortRank('1st Floor') < getFloorSortRank('10th Floor'), true);

  const spaces = [
    makeSpace({ id: 's2', code: 'AB1-201', building: 'Academic Block A', floor: '2nd Floor', status: 'Available' }),
    makeSpace({ id: 's1', code: 'AB1-001', building: 'Academic Block A', floor: 'Ground Floor', status: 'Under Maintenance' }),
    makeSpace({ id: 's3', code: 'NEW-101', building: 'New Research Annex', floor: '1st Floor', status: 'Available' }),
  ];

  const grouped = groupSpacesByBuildingAndFloor(spaces);
  assert.equal(grouped.length, 2);

  assert.equal(grouped[0].buildingName, 'Academic Block A');
  assert.equal(grouped[0].isConfigured, true);
  assert.equal(grouped[0].hasVerifiedPin, false);
  assert.equal(grouped[0].pinStatusLabel, PENDING_BUILDING_PIN_LABEL);
  assert.equal(grouped[0].totalSpaces, 2);
  assert.equal(grouped[0].availableSpaces, 1);
  assert.equal(grouped[0].maintenanceSpaces, 1);
  assert.deepEqual(
    grouped[0].floors.map((f) => f.floorName),
    ['Ground Floor', '2nd Floor'],
  );

  assert.equal(grouped[1].buildingName, 'New Research Annex');
  assert.equal(grouped[1].isConfigured, false);
  assert.equal(grouped[1].hasVerifiedPin, false);
  assert.equal(grouped[1].pinStatusLabel, PENDING_BUILDING_PIN_LABEL);
  assert.equal(grouped[1].verifiedGeoCoordinates, null);
});

test('Phase 06D satellite map invariants: Esri World Imagery, permanent attribution, lazy loading, and zero Google Maps tiles', () => {
  const appSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'App.tsx'),
    'utf8',
  );
  assert.match(appSource, /lazy\(\(\)\s*=>\s*import\('@\/pages\/CampusMapPage'\)\)/);
  assert.match(appSource, /<Suspense/);

  const mapPageSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/CampusMapPage.tsx'),
    'utf8',
  );
  assert.match(mapPageSource, /lazy\(\s*\(\)\s*=>\s*import\('@\/components\/map\/CampusLeafletMap'\)/);
  assert.match(mapPageSource, /fetchSpaces/);
  assert.match(mapPageSource, /fetchAdminSpaces/);
  assert.match(mapPageSource, /\/spaces\/\$\{space\.id\}/);
  assert.match(mapPageSource, /\/spaces\/\$\{space\.id\}\/book/);
  assert.doesNotMatch(mapPageSource, /\.insert\(|\.update\(|\.delete\(/);

  const leafletSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'components/map/CampusLeafletMap.tsx'),
    'utf8',
  );
  assert.match(leafletSource, /<TileLayer/);
  assert.match(leafletSource, /CAMPUS_MAP_METADATA\.esriTileUrl/);
  assert.match(leafletSource, /CAMPUS_MAP_METADATA\.esriAttribution/);
  assert.match(leafletSource, /attributionControl=\{true\}/);
  assert.match(leafletSource, /CAMPUS_MAP_METADATA\.campusMarkerPosition/);
  assert.doesNotMatch(leafletSource, /CRS\.Simple|ImageOverlay|SCHEMATIC_BLUEPRINT_SVG/);
  assert.doesNotMatch(leafletSource, /google\.com\/maps|khms|mt[0-9]\.google/);
});

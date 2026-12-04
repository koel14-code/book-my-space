import {
  CAMPUS_BUILDINGS_CONFIG,
  type CampusBuildingMapConfig,
} from '@/data/campusMapConfig';
import type {
  AvailabilityFilter,
  CampusSpace,
  DiscoveryCategoryName,
} from '@/types/space';

export interface CampusMapFilterState {
  query: string;
  category: DiscoveryCategoryName | 'All';
  availability: AvailabilityFilter;
  includeInactive: boolean;
}

export const DEFAULT_CAMPUS_MAP_FILTERS: CampusMapFilterState = {
  query: '',
  category: 'All',
  availability: 'All',
  includeInactive: false,
};

export interface FloorSpaceGroup {
  floorName: string;
  floorOrder: number;
  spaces: CampusSpace[];
}

export interface BuildingMapGroup {
  id: string;
  buildingName: string;
  shortLabel: string;
  locationSummary: string;
  verifiedGeoCoordinates: [number, number] | null;
  hasVerifiedPin: boolean;
  pinStatusLabel: string;
  isConfigured: boolean;
  floors: FloorSpaceGroup[];
  allSpaces: CampusSpace[];
  totalSpaces: number;
  activeSpaces: number;
  inactiveSpaces: number;
  availableSpaces: number;
  maintenanceSpaces: number;
}

export const PENDING_BUILDING_PIN_LABEL = 'Building Pin Pending Verification';

const BUILDING_CONFIG_BY_NAME = new Map<string, CampusBuildingMapConfig>(
  CAMPUS_BUILDINGS_CONFIG.map((cfg) => [
    cfg.buildingName.trim().toLowerCase(),
    cfg,
  ]),
);

function slugifyBuildingId(buildingName: string): string {
  const normalized = buildingName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'campus-building';
}

export function getFloorSortRank(floorName: string): number {
  const lower = floorName.trim().toLowerCase();
  if (lower.includes('basement') || lower.includes('lower')) return -1;
  if (lower.includes('ground') || lower === 'gf' || lower === '0') return 0;

  const numMatch = /(\d+)/.exec(lower);
  if (numMatch) {
    return Number(numMatch[1]);
  }
  return 999;
}

/**
 * Filters spaces for the Campus Map while strictly blocking inactive spaces for non-Admins.
 */
export function filterCampusMapSpaces(
  spaces: readonly CampusSpace[],
  filters: CampusMapFilterState,
  isAdmin: boolean,
): CampusSpace[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return spaces.filter((space) => {
    const isActive = space.isActive !== false;
    if (!isAdmin && !isActive) {
      return false;
    }
    if (isAdmin && !filters.includeInactive && !isActive) {
      return false;
    }

    if (filters.category !== 'All' && space.category !== filters.category) {
      return false;
    }

    if (
      filters.availability !== 'All' &&
      space.status !== filters.availability
    ) {
      return false;
    }

    if (normalizedQuery) {
      const searchable = [
        space.name,
        space.code,
        space.building,
        space.floor,
        space.category,
        ...space.facilities,
      ]
        .join(' ')
        .toLowerCase();

      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Groups filtered spaces by building and floor without inventing building GPS positions.
 */
export function groupSpacesByBuildingAndFloor(
  spaces: readonly CampusSpace[],
): BuildingMapGroup[] {
  const byBuilding = new Map<string, CampusSpace[]>();

  for (const space of spaces) {
    const key = space.building.trim() || 'Campus Building';
    const existing = byBuilding.get(key);
    if (existing) {
      existing.push(space);
    } else {
      byBuilding.set(key, [space]);
    }
  }

  const buildingNames = [...byBuilding.keys()].sort((a, b) => {
    const indexA = CAMPUS_BUILDINGS_CONFIG.findIndex(
      (cfg) => cfg.buildingName.toLowerCase() === a.toLowerCase(),
    );
    const indexB = CAMPUS_BUILDINGS_CONFIG.findIndex(
      (cfg) => cfg.buildingName.toLowerCase() === b.toLowerCase(),
    );
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return a.localeCompare(b);
  });

  return buildingNames.map((buildingName) => {
    const buildingSpaces = [...(byBuilding.get(buildingName) ?? [])].sort(
      (a, b) => a.code.localeCompare(b.code),
    );
    const config = BUILDING_CONFIG_BY_NAME.get(buildingName.toLowerCase());

    const floorMap = new Map<string, CampusSpace[]>();
    for (const space of buildingSpaces) {
      const floorKey = space.floor.trim() || 'Unspecified Floor';
      const bucket = floorMap.get(floorKey);
      if (bucket) {
        bucket.push(space);
      } else {
        floorMap.set(floorKey, [space]);
      }
    }

    const floors: FloorSpaceGroup[] = [...floorMap.entries()]
      .map(([floorName, floorSpaces]) => ({
        floorName,
        floorOrder: getFloorSortRank(floorName),
        spaces: floorSpaces,
      }))
      .sort((a, b) => {
        if (a.floorOrder !== b.floorOrder) return a.floorOrder - b.floorOrder;
        return a.floorName.localeCompare(b.floorName);
      });

    const verifiedGeoCoordinates = config?.verifiedGeoCoordinates ?? null;
    const hasVerifiedPin = Boolean(verifiedGeoCoordinates);

    const activeSpaces = buildingSpaces.filter((s) => s.isActive !== false).length;
    const inactiveSpaces = buildingSpaces.length - activeSpaces;
    const availableSpaces = buildingSpaces.filter(
      (s) => s.isActive !== false && s.status === 'Available',
    ).length;
    const maintenanceSpaces = buildingSpaces.filter(
      (s) => s.isActive !== false && s.status === 'Under Maintenance',
    ).length;

    return {
      id: slugifyBuildingId(buildingName),
      buildingName,
      shortLabel: config?.shortLabel ?? buildingName,
      locationSummary:
        config?.locationSummary ??
        'Admin-added campus building (individual pin pending verification)',
      verifiedGeoCoordinates,
      hasVerifiedPin,
      pinStatusLabel: hasVerifiedPin
        ? 'Verified Map Pin'
        : PENDING_BUILDING_PIN_LABEL,
      isConfigured: Boolean(config),
      floors,
      allSpaces: buildingSpaces,
      totalSpaces: buildingSpaces.length,
      activeSpaces,
      inactiveSpaces,
      availableSpaces,
      maintenanceSpaces,
    };
  });
}

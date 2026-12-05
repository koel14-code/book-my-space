import type {
  BookingRecord,
  SpacesWindowAvailabilityItem,
} from '@/types/booking';
import type {
  AvailabilityFilter,
  BroadCategoryName,
  CampusSpace,
  DiscoveryCategoryName,
  SpaceFilters,
} from '@/types/space';
import {
  formatMinutesToTime,
  isSpaceAvailableForSlot,
  isValidCommittedCampusDate,
  parseTimeToMinutes,
} from '@/utils/bookingAvailability';

export const DEFAULT_SPACE_FILTERS: SpaceFilters = {
  query: '',
  categories: [],
  availability: 'All',
  minCapacity: 0,
  facilities: [],
  building: '',
  purpose: '',
  slotDate: '',
  slotStartTime: '',
  slotEndTime: '',
};

export const BROAD_TO_DISCOVERY_CATEGORIES: Record<
  BroadCategoryName,
  readonly DiscoveryCategoryName[]
> = {
  Academic: ['Classrooms', 'Seminar Rooms'],
  Study: ['Library & Reading Rooms'],
  Events: ['Auditorium'],
  Activities: ['Activity Rooms'],
  Technical: ['Laboratories'],
  Projects: ['Project & Innovation Spaces'],
};

const VALID_DISCOVERY_CATEGORY_SET: ReadonlySet<DiscoveryCategoryName> =
  new Set<DiscoveryCategoryName>([
    'Classrooms',
    'Laboratories',
    'Library & Reading Rooms',
    'Seminar Rooms',
    'Auditorium',
    'Activity Rooms',
    'Project & Innovation Spaces',
  ]);

const VALID_AVAILABILITY_SET: ReadonlySet<AvailabilityFilter> =
  new Set<AvailabilityFilter>([
    'All',
    'Available',
    'Occupied',
    'Under Maintenance',
  ]);

/**
 * Parses URL search parameters into validated SpaceFilters, expanding broad category
 * identifiers (e.g. from HomePage category cards) into discovery categories cleanly.
 */
export function parseSpaceFiltersFromSearchParams(
  searchParams: URLSearchParams,
): SpaceFilters {
  const query = searchParams.get('q') ?? '';

  const categoryTokens = searchParams
    .getAll('category')
    .flatMap((raw) => raw.split(','))
    .map((item) => item.trim())
    .filter(Boolean);

  const categories: DiscoveryCategoryName[] = [];
  const seenCategories = new Set<DiscoveryCategoryName>();

  for (const token of categoryTokens) {
    if (token in BROAD_TO_DISCOVERY_CATEGORIES) {
      for (const mapped of BROAD_TO_DISCOVERY_CATEGORIES[
        token as BroadCategoryName
      ]) {
        if (!seenCategories.has(mapped)) {
          seenCategories.add(mapped);
          categories.push(mapped);
        }
      }
      continue;
    }

    if (VALID_DISCOVERY_CATEGORY_SET.has(token as DiscoveryCategoryName)) {
      const cat = token as DiscoveryCategoryName;
      if (!seenCategories.has(cat)) {
        seenCategories.add(cat);
        categories.push(cat);
      }
    }
  }

  const rawAvailability = (searchParams.get('availability') ?? '').trim();
  const availability: AvailabilityFilter = VALID_AVAILABILITY_SET.has(
    rawAvailability as AvailabilityFilter,
  )
    ? (rawAvailability as AvailabilityFilter)
    : 'All';

  const rawMinCap = Number(searchParams.get('minCapacity') ?? '0');
  const minCapacity =
    Number.isInteger(rawMinCap) && rawMinCap > 0 ? rawMinCap : 0;

  const facilities: string[] = [];
  const seenFacilities = new Set<string>();
  for (const rawFacility of searchParams.getAll('facility')) {
    const trimmed = rawFacility.trim();
    if (trimmed && !seenFacilities.has(trimmed)) {
      seenFacilities.add(trimmed);
      facilities.push(trimmed);
    }
  }

  const building = (searchParams.get('building') ?? '').trim();
  const purpose = (searchParams.get('purpose') ?? '').trim();

  const rawDate = (searchParams.get('date') ?? '').trim();
  const slotDate = isValidCommittedCampusDate(rawDate) ? rawDate : '';

  const rawStartMin = parseTimeToMinutes(
    (searchParams.get('start') ?? '').trim(),
  );
  const rawEndMin = parseTimeToMinutes((searchParams.get('end') ?? '').trim());
  const slotStartTime =
    rawStartMin !== null ? formatMinutesToTime(rawStartMin) : '';
  const slotEndTime =
    rawEndMin !== null ? formatMinutesToTime(rawEndMin) : '';

  return {
    query,
    categories,
    availability,
    minCapacity,
    facilities,
    building,
    purpose,
    slotDate,
    slotStartTime,
    slotEndTime,
  };
}

/**
 * Serializes SpaceFilters into clean URLSearchParams, omitting default values.
 */
export function buildSearchParamsFromSpaceFilters(
  filters: SpaceFilters,
): URLSearchParams {
  const params = new URLSearchParams();

  const trimmedQuery = filters.query.trim();
  if (trimmedQuery) {
    params.set('q', trimmedQuery);
  }

  for (const category of filters.categories) {
    params.append('category', category);
  }

  if (filters.availability !== 'All') {
    params.set('availability', filters.availability);
  }

  if (filters.minCapacity > 0) {
    params.set('minCapacity', String(filters.minCapacity));
  }

  for (const facility of filters.facilities) {
    if (facility.trim()) {
      params.append('facility', facility.trim());
    }
  }

  const trimmedBuilding = filters.building.trim();
  if (trimmedBuilding) {
    params.set('building', trimmedBuilding);
  }

  const trimmedPurpose = filters.purpose.trim();
  if (trimmedPurpose) {
    params.set('purpose', trimmedPurpose);
  }

  if (isValidCommittedCampusDate(filters.slotDate)) {
    params.set('date', filters.slotDate.trim());
  }

  const startMin = parseTimeToMinutes(filters.slotStartTime.trim());
  if (startMin !== null) {
    params.set('start', formatMinutesToTime(startMin));
  }

  const endMin = parseTimeToMinutes(filters.slotEndTime.trim());
  if (endMin !== null) {
    params.set('end', formatMinutesToTime(endMin));
  }

  return params;
}

/**
 * Computes the next canonical URLSearchParams for a Spaces filter update.
 * Returns null when the serialized query string would be unchanged so callers
 * avoid pushing duplicate browser history entries.
 */
export function getNextSpaceSearchParams(
  currentParams: URLSearchParams,
  nextFilters: SpaceFilters,
): URLSearchParams | null {
  const nextParams = buildSearchParamsFromSpaceFilters(nextFilters);
  return nextParams.toString() === currentParams.toString() ? null : nextParams;
}

/**
 * Builds a `/spaces` navigation path from optional HomePage search query or category filter.
 */
export function buildSpacesSearchPath(options: {
  query?: string;
  broadCategory?: BroadCategoryName;
  categories?: DiscoveryCategoryName[];
  availability?: AvailabilityFilter;
  minCapacity?: number;
  facilities?: string[];
  building?: string;
  purpose?: string;
  slotDate?: string;
  slotStartTime?: string;
  slotEndTime?: string;
}): string {
  const categories = options.broadCategory
    ? [...BROAD_TO_DISCOVERY_CATEGORIES[options.broadCategory]]
    : (options.categories ?? []);

  const params = buildSearchParamsFromSpaceFilters({
    query: options.query?.trim() ?? '',
    categories,
    availability: options.availability ?? 'All',
    minCapacity: options.minCapacity ?? 0,
    facilities: options.facilities ?? [],
    building: options.building?.trim() ?? '',
    purpose: options.purpose?.trim() ?? '',
    slotDate: options.slotDate?.trim() ?? '',
    slotStartTime: options.slotStartTime?.trim() ?? '',
    slotEndTime: options.slotEndTime?.trim() ?? '',
  });

  const serialized = params.toString();
  return serialized ? `/spaces?${serialized}` : '/spaces';
}

/**
 * Checks whether a complete live time-slot filter window (date + start + end) is selected.
 */
export function hasValidSlotWindowFilter(filters: SpaceFilters): boolean {
  if (!isValidCommittedCampusDate(filters.slotDate)) return false;
  const startMin = parseTimeToMinutes(filters.slotStartTime);
  const endMin = parseTimeToMinutes(filters.slotEndTime);
  return startMin !== null && endMin !== null && startMin !== endMin;
}

/**
 * Checks whether any discovery filter is currently active.
 */
export function hasActiveSpaceFilters(filters: SpaceFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.categories.length > 0 ||
    filters.availability !== 'All' ||
    filters.minCapacity > 0 ||
    filters.facilities.length > 0 ||
    filters.building.trim().length > 0 ||
    filters.purpose.trim().length > 0 ||
    filters.slotDate.trim().length > 0 ||
    filters.slotStartTime.trim().length > 0 ||
    filters.slotEndTime.trim().length > 0
  );
}

/**
 * Applies standard attribute filters plus optional live batch availability status
 * from `get_spaces_availability_for_window`.
 */
export function filterSpacesWithWindowAvailability(
  spaces: CampusSpace[],
  filters: SpaceFilters,
  windowAvailabilityByDbId?: ReadonlyMap<string, SpacesWindowAvailabilityItem>,
): CampusSpace[] {
  const attributeMatched = filterSpaces(spaces, filters);
  if (!hasValidSlotWindowFilter(filters)) {
    return attributeMatched;
  }

  // Never fall back to unfiltered directory results when a slot window filter is active.
  if (!windowAvailabilityByDbId) {
    return [];
  }

  return attributeMatched.filter((space) => {
    if (!space.dbId) return false;
    const item = windowAvailabilityByDbId.get(space.dbId);
    return Boolean(item?.isAvailable);
  });
}

/**
 * Filters campus spaces using combined search query, category, availability, capacity, and facilities.
 */
export function filterSpaces(
  spaces: CampusSpace[],
  filters: SpaceFilters,
): CampusSpace[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return spaces.filter((space) => {
    if (normalizedQuery) {
      const matchesQuery =
        space.name.toLowerCase().includes(normalizedQuery) ||
        space.building.toLowerCase().includes(normalizedQuery) ||
        space.code.toLowerCase().includes(normalizedQuery);
      if (!matchesQuery) return false;
    }

    if (
      filters.categories.length > 0 &&
      !filters.categories.includes(space.category)
    ) {
      return false;
    }

    if (
      filters.availability !== 'All' &&
      space.status !== filters.availability
    ) {
      return false;
    }

    if (filters.minCapacity > 0 && space.capacity < filters.minCapacity) {
      return false;
    }

    if (filters.facilities.length > 0) {
      const lowerFacilities = space.facilities.map((f) => f.toLowerCase());
      const hasAllFacilities = filters.facilities.every((required) =>
        lowerFacilities.includes(required.toLowerCase()),
      );
      if (!hasAllFacilities) return false;
    }

    const normalizedBuilding = filters.building.trim().toLowerCase();
    if (
      normalizedBuilding &&
      space.building.toLowerCase() !== normalizedBuilding
    ) {
      return false;
    }

    const normalizedPurpose = filters.purpose.trim().toLowerCase();
    if (normalizedPurpose) {
      const matchesActivity = space.permittedActivities.some((activity) =>
        activity.toLowerCase().includes(normalizedPurpose),
      );
      const matchesMeta =
        space.category.toLowerCase().includes(normalizedPurpose) ||
        space.description.toLowerCase().includes(normalizedPurpose);
      if (!matchesActivity && !matchesMeta) return false;
    }

    return true;
  });
}

function scoreSpaceSimilarity(
  targetSpace: CampusSpace,
  candidate: CampusSpace,
  targetFacilities: Set<string>,
): { score: number; capacityDiff: number } {
  let score = 0;

  if (candidate.status === 'Available') score += 45;
  if (candidate.category === targetSpace.category) score += 30;
  else if (candidate.broadCategory === targetSpace.broadCategory) score += 15;

  if (candidate.capacity >= targetSpace.capacity) {
    score += 20;
  } else if (candidate.capacity >= Math.floor(targetSpace.capacity * 0.7)) {
    score += 8;
  }

  const sharedFacilitiesCount = candidate.facilities.filter((facility) =>
    targetFacilities.has(facility.toLowerCase()),
  ).length;
  score += sharedFacilitiesCount * 6;

  return {
    score,
    capacityDiff: Math.abs(candidate.capacity - targetSpace.capacity),
  };
}

export interface AlternativeSpaceRecommendation {
  space: CampusSpace;
  isExactFit: boolean;
  fitNote: string | null;
}

function buildAlternativeFitNote(options: {
  candidate: CampusSpace;
  expectedMinCapacity: number;
  requiredFacilities: readonly string[];
  preferredCategories: readonly DiscoveryCategoryName[];
}): { isExactFit: boolean; fitNote: string | null } {
  const { candidate, expectedMinCapacity, requiredFacilities, preferredCategories } =
    options;
  const reasons: string[] = [];

  if (expectedMinCapacity > 0 && candidate.capacity < expectedMinCapacity) {
    reasons.push(
      `Smaller capacity (${candidate.capacity} vs ${expectedMinCapacity} seats)`,
    );
  }

  if (requiredFacilities.length > 0) {
    const candidateFacilities = new Set(
      candidate.facilities.map((facility) => facility.toLowerCase()),
    );
    const missing = requiredFacilities.filter(
      (req) => !candidateFacilities.has(req.toLowerCase()),
    );
    if (missing.length > 0) {
      reasons.push(`Missing: ${missing.join(', ')}`);
    }
  }

  if (
    preferredCategories.length > 0 &&
    !preferredCategories.includes(candidate.category)
  ) {
    reasons.push(`Category: ${candidate.category}`);
  }

  if (reasons.length === 0) {
    return { isExactFit: true, fitNote: null };
  }

  return {
    isExactFit: false,
    fitNote: reasons.join(' · '),
  };
}

/**
 * Evaluates and ranks alternative spaces when a target space is unavailable or busy,
 * returning clear explanations if capacity, facilities, or category differ.
 */
export function getAlternativeSpaceRecommendationsForSpace(
  targetSpace: CampusSpace,
  allSpaces: CampusSpace[],
  limit = 3,
): AlternativeSpaceRecommendation[] {
  const targetFacilities = new Set(
    targetSpace.facilities.map((facility) => facility.toLowerCase()),
  );
  const minReasonableCapacity = Math.ceil(targetSpace.capacity * 0.65);

  const scored = allSpaces
    .filter(
      (candidate) =>
        candidate.id !== targetSpace.id &&
        candidate.status !== 'Under Maintenance' &&
        candidate.capacity >= minReasonableCapacity,
    )
    .map((candidate) => {
      const { score, capacityDiff } = scoreSpaceSimilarity(
        targetSpace,
        candidate,
        targetFacilities,
      );
      const { isExactFit, fitNote } = buildAlternativeFitNote({
        candidate,
        expectedMinCapacity: targetSpace.capacity,
        requiredFacilities: targetSpace.facilities,
        preferredCategories: [targetSpace.category],
      });
      return { space: candidate, score, capacityDiff, isExactFit, fitNote };
    })
    .filter((item) => item.score >= 30)
    .sort((a, b) => {
      if (a.isExactFit !== b.isExactFit) return a.isExactFit ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.capacityDiff - b.capacityDiff;
    });

  return scored.slice(0, limit).map(({ space, isExactFit, fitNote }) => ({
    space,
    isExactFit,
    fitNote,
  }));
}

/**
 * Rule-based matcher returning alternative spaces for a specific campus space.
 * Prioritizes Available status, matching category, sufficient capacity, and shared facilities.
 */
export function getAlternativeSpacesForSpace(
  targetSpace: CampusSpace,
  allSpaces: CampusSpace[],
  limit = 3,
): CampusSpace[] {
  return getAlternativeSpaceRecommendationsForSpace(
    targetSpace,
    allSpaces,
    limit,
  )
    .filter(
      (item) =>
        item.space.status === 'Available' ||
        item.space.category === targetSpace.category,
    )
    .map((item) => item.space);
}

/**
 * Suggests alternative spaces that are compatible with targetSpace AND confirmed available
 * for the requested booking date and time slot (excluding occupied/maintenance spaces).
 */
export function getAvailableAlternativeSpacesForSlot(
  targetSpace: CampusSpace,
  allSpaces: CampusSpace[],
  bookingDate: string,
  startTime: string,
  endTime: string,
  bookings: BookingRecord[],
  limit = 3,
): CampusSpace[] {
  const targetFacilities = new Set(
    targetSpace.facilities.map((facility) => facility.toLowerCase()),
  );

  const scored = allSpaces
    .filter(
      (candidate) =>
        candidate.id !== targetSpace.id &&
        isSpaceAvailableForSlot(
          candidate,
          bookingDate,
          startTime,
          endTime,
          bookings,
        ),
    )
    .map((candidate) => {
      const { score, capacityDiff } = scoreSpaceSimilarity(
        targetSpace,
        candidate,
        targetFacilities,
      );
      return { space: candidate, score, capacityDiff };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.capacityDiff - b.capacityDiff;
    });

  return scored.slice(0, limit).map((item) => item.space);
}

/**
 * Suggests genuinely compatible alternative spaces when discovery filters yield no results
 * or only unavailable spaces, enforcing essential capacity & facility guardrails and
 * providing clear explanations when requirements are only partially matched.
 */
export function getAlternativeSpaceRecommendationsForFilters(
  allSpaces: CampusSpace[],
  filters: SpaceFilters,
  excludeIds: Set<string>,
  limit = 3,
): AlternativeSpaceRecommendation[] {
  const minEssentialCapacity =
    filters.minCapacity > 0 ? Math.ceil(filters.minCapacity * 0.75) : 0;
  const requiredFacilitiesLower = filters.facilities.map((f) =>
    f.toLowerCase(),
  );
  const query = filters.query.trim().toLowerCase();

  const scored = allSpaces
    .filter((candidate) => {
      if (excludeIds.has(candidate.id)) return false;
      if (candidate.status === 'Under Maintenance') return false;
      if (
        !hasValidSlotWindowFilter(filters) &&
        candidate.status !== 'Available'
      ) {
        return false;
      }

      if (
        minEssentialCapacity > 0 &&
        candidate.capacity < minEssentialCapacity
      ) {
        return false;
      }

      if (requiredFacilitiesLower.length > 0) {
        const candidateFacilities = new Set(
          candidate.facilities.map((f) => f.toLowerCase()),
        );
        const matchedCount = requiredFacilitiesLower.filter((req) =>
          candidateFacilities.has(req),
        ).length;
        // Require matching at least half of requested facilities (minimum 1)
        const minFacilityMatches = Math.max(
          1,
          Math.ceil(requiredFacilitiesLower.length / 2),
        );
        if (matchedCount < minFacilityMatches) {
          return false;
        }
      }

      return true;
    })
    .map((candidate) => {
      let score = 0;

      if (filters.categories.length > 0) {
        if (filters.categories.includes(candidate.category)) {
          score += 35;
        } else {
          // Allow matching broad category when discovery category has no rooms free
          const preferredBroad = new Set<BroadCategoryName>();
          for (const [broad, cats] of Object.entries(
            BROAD_TO_DISCOVERY_CATEGORIES,
          )) {
            if (cats.some((c) => filters.categories.includes(c))) {
              preferredBroad.add(broad as BroadCategoryName);
            }
          }
          if (preferredBroad.has(candidate.broadCategory)) {
            score += 18;
          }
        }
      } else {
        score += 15;
      }

      if (filters.minCapacity > 0) {
        if (candidate.capacity >= filters.minCapacity) {
          score += 30;
        } else {
          score += 12;
        }
      }

      if (requiredFacilitiesLower.length > 0) {
        const lowerFacilities = new Set(
          candidate.facilities.map((f) => f.toLowerCase()),
        );
        const matchedCount = requiredFacilitiesLower.filter((req) =>
          lowerFacilities.has(req),
        ).length;
        score += matchedCount * 12;
        if (matchedCount === requiredFacilitiesLower.length) {
          score += 15;
        }
      }

      if (query) {
        if (
          candidate.name.toLowerCase().includes(query) ||
          candidate.building.toLowerCase().includes(query) ||
          candidate.category.toLowerCase().includes(query)
        ) {
          score += 20;
        }
      }

      if (candidate.status === 'Available') {
        score += 10;
      }

      const { isExactFit, fitNote } = buildAlternativeFitNote({
        candidate,
        expectedMinCapacity: filters.minCapacity,
        requiredFacilities: filters.facilities,
        preferredCategories: filters.categories,
      });

      return {
        space: candidate,
        score,
        isExactFit,
        fitNote,
      };
    })
    .filter((item) => item.score >= 25)
    .sort((a, b) => {
      if (a.isExactFit !== b.isExactFit) return a.isExactFit ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return b.space.capacity - a.space.capacity;
    });

  return scored.slice(0, limit).map(({ space, isExactFit, fitNote }) => ({
    space,
    isExactFit,
    fitNote,
  }));
}

/**
 * Rule-based matcher suggesting available alternative spaces when search/filter criteria
 * yield no results or only unavailable spaces.
 */
export function getAlternativeSpacesForFilters(
  allSpaces: CampusSpace[],
  filters: SpaceFilters,
  excludeIds: Set<string>,
  limit = 3,
): CampusSpace[] {
  return getAlternativeSpaceRecommendationsForFilters(
    allSpaces,
    filters,
    excludeIds,
    limit,
  ).map((item) => item.space);
}

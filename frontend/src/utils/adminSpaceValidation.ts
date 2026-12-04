import type {
  AdminSpaceFilterState,
  AdminSpaceFormErrors,
  AdminSpaceFormValues,
  AdminSpaceRecord,
  SpaceAvailabilityStatus,
  SpaceBroadCategoryLookup,
} from '@/types/adminSpace';
import type { ApprovalAuthority } from '@/types/booking';
import type { DiscoveryCategoryName } from '@/types/space';

/**
 * Exact 1:1 discovery-category to broad-category mapping matching the PostgreSQL
 * `admin_create_space` and `admin_update_space` CASE expression and HomePage cards.
 */
export const CATEGORY_TO_BROAD_CATEGORY: SpaceBroadCategoryLookup = {
  Classrooms: 'Academic',
  'Seminar Rooms': 'Academic',
  'Library & Reading Rooms': 'Study',
  Auditorium: 'Events',
  'Activity Rooms': 'Activities',
  Laboratories: 'Technical',
  'Project & Innovation Spaces': 'Projects',
};

export const ADMIN_AVAILABILITY_STATUS_OPTIONS: SpaceAvailabilityStatus[] = [
  'Available',
  'Occupied',
  'Under Maintenance',
];

export const ADMIN_RESPONSIBLE_AUTHORITY_OPTIONS: ApprovalAuthority[] = [
  'Faculty Coordinator',
  'HOD',
  'Principal / Registrar',
  'Librarian',
];

export const DEFAULT_ADMIN_SPACE_FILTERS: AdminSpaceFilterState = {
  query: '',
  category: 'All',
  activation: 'All',
};

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function getBroadCategoryForDiscoveryCategory(
  category: DiscoveryCategoryName,
) {
  return CATEGORY_TO_BROAD_CATEGORY[category];
}

export function normalizePermittedActivities(
  activities: readonly string[],
): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const raw of activities) {
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    normalized.push(trimmed);
  }

  return normalized;
}

export function createEmptyAdminSpaceFormValues(): AdminSpaceFormValues {
  return {
    name: '',
    code: '',
    category: 'Classrooms',
    building: '',
    floor: '',
    capacity: '40',
    description: '',
    availabilityStatus: 'Available',
    permittedActivities: [],
    bookingType: 'Direct',
    requiresPermissionLetter: false,
    responsibleAuthority: '',
    facilityIds: [],
    slug: '',
    imageUrl: '',
    isActive: true,
  };
}

export function createAdminSpaceFormValuesFromRecord(
  space: AdminSpaceRecord,
): AdminSpaceFormValues {
  return {
    name: space.name,
    code: space.code,
    category: space.category,
    building: space.building,
    floor: space.floor,
    capacity: String(space.capacity),
    description: space.description,
    availabilityStatus: space.status,
    permittedActivities: [...space.permittedActivities],
    bookingType: space.bookingType,
    requiresPermissionLetter: space.requiresPermissionLetter,
    responsibleAuthority:
      space.bookingType === 'Approval Required'
        ? (space.responsibleAuthority ?? '')
        : '',
    facilityIds: [...space.facilityIds],
    slug: space.slug ?? '',
    imageUrl: space.imageUrl ?? '',
    isActive: space.isActive,
  };
}

/**
 * Validates Admin space creation/edit form values before calling deployed RPCs.
 */
export function validateAdminSpaceForm(
  values: AdminSpaceFormValues,
): AdminSpaceFormErrors {
  const errors: AdminSpaceFormErrors = {};

  const trimmedName = values.name.trim();
  if (!trimmedName) {
    errors.name = 'Space name is required.';
  } else if (trimmedName.length > 160) {
    errors.name = 'Space name must not exceed 160 characters.';
  }

  const trimmedCode = values.code.trim();
  if (!trimmedCode) {
    errors.code = 'Space code is required.';
  } else if (trimmedCode.length > 40) {
    errors.code = 'Space code must not exceed 40 characters.';
  }

  if (!(values.category in CATEGORY_TO_BROAD_CATEGORY)) {
    errors.category = 'Please choose a valid space category.';
  }

  const trimmedBuilding = values.building.trim();
  if (!trimmedBuilding) {
    errors.building = 'Building name is required.';
  } else if (trimmedBuilding.length > 120) {
    errors.building = 'Building name must not exceed 120 characters.';
  }

  const trimmedFloor = values.floor.trim();
  if (!trimmedFloor) {
    errors.floor = 'Floor label is required.';
  } else if (trimmedFloor.length > 80) {
    errors.floor = 'Floor label must not exceed 80 characters.';
  }

  const trimmedCapacity = values.capacity.trim();
  const parsedCapacity = Number(trimmedCapacity);
  if (!trimmedCapacity) {
    errors.capacity = 'Space capacity is required.';
  } else if (
    !Number.isInteger(parsedCapacity) ||
    parsedCapacity < 1 ||
    parsedCapacity > 10000
  ) {
    errors.capacity = 'Capacity must be a whole number between 1 and 10,000.';
  }

  if (values.description.trim().length > 2000) {
    errors.description = 'Description must not exceed 2,000 characters.';
  }

  if (!ADMIN_AVAILABILITY_STATUS_OPTIONS.includes(values.availabilityStatus)) {
    errors.availabilityStatus = 'Please select a valid availability status.';
  }

  const normalizedActivities = normalizePermittedActivities(
    values.permittedActivities,
  );
  if (normalizedActivities.length > 25) {
    errors.permittedActivities =
      'Permitted activities must not exceed 25 entries.';
  } else if (normalizedActivities.some((item) => item.length > 120)) {
    errors.permittedActivities =
      'Each permitted activity must not exceed 120 characters.';
  }

  if (values.bookingType === 'Direct') {
    if (values.responsibleAuthority) {
      errors.responsibleAuthority =
        'Direct spaces cannot assign an approval authority.';
    }
    if (values.requiresPermissionLetter) {
      errors.requiresPermissionLetter =
        'Direct spaces cannot require a permission letter.';
    }
  } else if (values.bookingType === 'Approval Required') {
    if (
      !values.responsibleAuthority ||
      !ADMIN_RESPONSIBLE_AUTHORITY_OPTIONS.includes(values.responsibleAuthority)
    ) {
      errors.responsibleAuthority =
        'Approval Required spaces must assign a responsible authority.';
    }
  } else {
    errors.bookingType = 'Please choose a valid booking policy.';
  }

  const normalizedSlug = values.slug.trim().toLowerCase();
  if (normalizedSlug) {
    if (normalizedSlug.length > 100 || !SLUG_REGEX.test(normalizedSlug)) {
      errors.slug =
        'Slug must use lowercase letters, numbers, and hyphens (e.g. space-ab1-202) up to 100 characters.';
    }
  }

  const trimmedImageUrl = values.imageUrl.trim();
  if (trimmedImageUrl) {
    if (trimmedImageUrl.length > 500) {
      errors.imageUrl = 'Image URL must not exceed 500 characters.';
    } else if (
      !trimmedImageUrl.startsWith('https://') &&
      !trimmedImageUrl.startsWith('http://') &&
      !trimmedImageUrl.startsWith('/')
    ) {
      errors.imageUrl =
        'Image URL must start with https://, http://, or /.';
    }
  }

  return errors;
}

/**
 * Filters Admin space inventory by name/code/building query, category, and activation status.
 */
export function filterAdminSpaces(
  spaces: readonly AdminSpaceRecord[],
  filters: AdminSpaceFilterState,
): AdminSpaceRecord[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return spaces.filter((space) => {
    if (
      filters.category !== 'All' &&
      space.category !== filters.category
    ) {
      return false;
    }

    if (filters.activation === 'Active' && !space.isActive) {
      return false;
    }

    if (filters.activation === 'Inactive' && space.isActive) {
      return false;
    }

    if (normalizedQuery) {
      const nameMatch = space.name.toLowerCase().includes(normalizedQuery);
      const codeMatch = space.code.toLowerCase().includes(normalizedQuery);
      const buildingMatch = space.building
        .toLowerCase()
        .includes(normalizedQuery);
      if (!nameMatch && !codeMatch && !buildingMatch) {
        return false;
      }
    }

    return true;
  });
}

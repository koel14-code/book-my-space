import { getSupabaseClient } from '@/services/supabase';
import type { ApprovalAuthority, BookingType } from '@/types/booking';
import type {
  BroadCategoryName,
  CampusSpace,
  DiscoveryCategoryName,
  FacilityRecord,
  SpaceStatus,
} from '@/types/space';

interface RawFacilityJoinRow {
  facilities: { name: string } | { name: string }[] | null;
}

interface RawSpaceRow {
  id: string;
  slug: string | null;
  name: string;
  code: string;
  category: DiscoveryCategoryName;
  broad_category: BroadCategoryName;
  building: string;
  floor: string;
  capacity: number;
  description: string;
  availability_status: SpaceStatus;
  permitted_activities: string[] | null;
  booking_type: BookingType;
  requires_permission_letter: boolean;
  responsible_authority: ApprovalAuthority | null;
  image_url: string | null;
  is_active: boolean;
  space_facilities: RawFacilityJoinRow[] | null;
}

interface RawFacilityRow {
  id: string;
  name: string;
  icon_key: string | null;
}

const SPACE_SELECT_FIELDS = `
  id,
  slug,
  name,
  code,
  category,
  broad_category,
  building,
  floor,
  capacity,
  description,
  availability_status,
  permitted_activities,
  booking_type,
  requires_permission_letter,
  responsible_authority,
  image_url,
  is_active,
  space_facilities (
    facilities (
      name
    )
  )
`;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractFacilityNames(
  joins: RawFacilityJoinRow[] | null | undefined,
): string[] {
  if (!Array.isArray(joins)) return [];

  const names: string[] = [];
  for (const joinRow of joins) {
    const rel = joinRow.facilities;
    if (Array.isArray(rel)) {
      for (const item of rel) {
        if (item?.name) names.push(item.name);
      }
    } else if (rel?.name) {
      names.push(rel.name);
    }
  }
  return names;
}

function mapSpaceRow(row: RawSpaceRow): CampusSpace {
  return {
    // Prefer stable slug so existing localStorage bookings/policies stay aligned
    id: row.slug ?? row.id,
    dbId: row.id,
    slug: row.slug,
    name: row.name,
    code: row.code,
    category: row.category,
    broadCategory: row.broad_category,
    building: row.building,
    floor: row.floor,
    capacity: row.capacity,
    facilities: extractFacilityNames(row.space_facilities),
    status: row.availability_status,
    description: row.description,
    permittedActivities: Array.isArray(row.permitted_activities)
      ? row.permitted_activities
      : [],
    imageUrl: row.image_url ?? undefined,
    bookingType: row.booking_type,
    requiresPermissionLetter: row.requires_permission_letter,
    responsibleAuthority: row.responsible_authority,
    isActive: row.is_active,
  };
}

let inFlightSpacesRequest: Promise<CampusSpace[]> | null = null;
let inFlightFacilitiesRequest: Promise<FacilityRecord[]> | null = null;

/**
 * Fetches all active campus spaces along with their facility names from Supabase.
 * Deduplicates concurrent identical in-flight requests.
 */
export async function fetchSpaces(): Promise<CampusSpace[]> {
  if (inFlightSpacesRequest) {
    return inFlightSpacesRequest;
  }

  inFlightSpacesRequest = (async () => {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('spaces')
      .select(SPACE_SELECT_FIELDS)
      .eq('is_active', true)
      .order('building', { ascending: true })
      .order('code', { ascending: true });

    if (error) {
      throw new Error(
        'Unable to load campus spaces from the database. Please try again.',
      );
    }

    return ((data ?? []) as unknown as RawSpaceRow[]).map(mapSpaceRow);
  })();

  try {
    return await inFlightSpacesRequest;
  } finally {
    inFlightSpacesRequest = null;
  }
}

/**
 * Fetches a single active campus space by slug or UUID from Supabase.
 * Returns null if the space does not exist or is inactive.
 */
export async function fetchSpaceById(
  idOrSlug: string,
): Promise<CampusSpace | null> {
  const normalized = idOrSlug.trim();
  if (!normalized) return null;

  const client = getSupabaseClient();
  const filterColumn = UUID_REGEX.test(normalized) ? 'id' : 'slug';

  const { data, error } = await client
    .from('spaces')
    .select(SPACE_SELECT_FIELDS)
    .eq(filterColumn, normalized)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    throw new Error(
      'Unable to load space details from the database. Please try again.',
    );
  }

  if (!data) {
    return null;
  }

  return mapSpaceRow(data as unknown as RawSpaceRow);
}

/**
 * Fetches all reusable facility records from public.facilities.
 * Deduplicates concurrent identical in-flight requests.
 */
export async function fetchFacilities(): Promise<FacilityRecord[]> {
  if (inFlightFacilitiesRequest) {
    return inFlightFacilitiesRequest;
  }

  inFlightFacilitiesRequest = (async () => {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('facilities')
      .select('id, name, icon_key')
      .order('name', { ascending: true });

    if (error) {
      throw new Error(
        'Unable to load campus facilities from the database. Please try again.',
      );
    }

    return ((data ?? []) as RawFacilityRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      iconKey: row.icon_key,
    }));
  })();

  try {
    return await inFlightFacilitiesRequest;
  } finally {
    inFlightFacilitiesRequest = null;
  }
}

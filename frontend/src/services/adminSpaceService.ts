import { getSupabaseClient } from '@/services/supabase';
import type {
  AdminDashboardSummary,
  AdminSpaceCreateInput,
  AdminSpaceRecord,
  AdminSpaceServiceErrorCode,
  AdminSpaceUpdateInput,
  AdminSpaceUtilizationRow,
  SpaceAvailabilityStatus,
} from '@/types/adminSpace';
import type { ApprovalAuthority, BookingType } from '@/types/booking';
import type {
  BroadCategoryName,
  DiscoveryCategoryName,
  FacilityRecord,
} from '@/types/space';
import { normalizePermittedActivities } from '@/utils/adminSpaceValidation';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawAdminFacilityJoinRow {
  facilities:
    | { id: string; name: string }
    | { id: string; name: string }[]
    | null;
}

interface RawAdminSpaceTableRow {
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
  availability_status: SpaceAvailabilityStatus;
  permitted_activities: string[] | null;
  booking_type: BookingType;
  requires_permission_letter: boolean;
  responsible_authority: ApprovalAuthority | null;
  image_url: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  space_facilities: RawAdminFacilityJoinRow[] | null;
}

interface RawAdminSpaceRpcRow {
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
  availability_status: SpaceAvailabilityStatus;
  permitted_activities: string[] | null;
  booking_type: BookingType;
  requires_permission_letter: boolean;
  responsible_authority: ApprovalAuthority | null;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  facility_ids: string[] | null;
  facility_names: string[] | null;
}

interface RawFacilityRpcRow {
  id: string;
  name: string;
  icon_key: string | null;
  created_at?: string;
}

interface RawDashboardUtilizationRow {
  space_id: string;
  slug: string | null;
  space_name: string;
  space_code: string;
  category: DiscoveryCategoryName;
  building: string;
  capacity: number;
  availability_status: SpaceAvailabilityStatus;
  is_active: boolean;
  total_bookings: number;
  confirmed_bookings: number;
  pending_bookings: number;
  upcoming_active_bookings: number;
  confirmed_hours: number | string;
}

interface RawDashboardSummaryPayload {
  total_spaces: number;
  active_spaces: number;
  inactive_spaces: number;
  available_spaces: number;
  maintenance_spaces: number;
  total_bookings: number;
  pending_approvals: number;
  confirmed_bookings: number;
  rejected_bookings: number;
  cancelled_bookings: number;
  space_utilization: RawDashboardUtilizationRow[] | null;
}

const ADMIN_SPACE_SELECT_FIELDS = `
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
  created_at,
  updated_at,
  space_facilities (
    facilities (
      id,
      name
    )
  )
`;

export class AdminSpaceServiceError extends Error {
  public readonly code: AdminSpaceServiceErrorCode;

  constructor(code: AdminSpaceServiceErrorCode, message: string) {
    super(message);
    this.name = 'AdminSpaceServiceError';
    this.code = code;
  }
}

function extractAdminFacilities(
  joins: RawAdminFacilityJoinRow[] | null | undefined,
): { ids: string[]; names: string[] } {
  if (!Array.isArray(joins)) {
    return { ids: [], names: [] };
  }

  const pairs: { id: string; name: string }[] = [];
  for (const joinRow of joins) {
    const rel = joinRow.facilities;
    if (Array.isArray(rel)) {
      for (const item of rel) {
        if (item?.id && item?.name) {
          pairs.push({ id: item.id, name: item.name });
        }
      }
    } else if (rel?.id && rel?.name) {
      pairs.push({ id: rel.id, name: rel.name });
    }
  }

  pairs.sort((a, b) => a.name.localeCompare(b.name));
  return {
    ids: pairs.map((item) => item.id),
    names: pairs.map((item) => item.name),
  };
}

function mapAdminSpaceTableRow(row: RawAdminSpaceTableRow): AdminSpaceRecord {
  const facilities = extractAdminFacilities(row.space_facilities);

  return {
    id: row.slug ?? row.id,
    dbId: row.id,
    slug: row.slug,
    name: row.name,
    code: row.code,
    category: row.category,
    broadCategory: row.broad_category,
    building: row.building,
    floor: row.floor,
    capacity: Number(row.capacity),
    facilities: facilities.names,
    facilityIds: facilities.ids,
    facilityNames: facilities.names,
    status: row.availability_status,
    description: row.description ?? '',
    permittedActivities: Array.isArray(row.permitted_activities)
      ? row.permitted_activities
      : [],
    imageUrl: row.image_url ?? undefined,
    bookingType: row.booking_type,
    requiresPermissionLetter: Boolean(row.requires_permission_letter),
    responsibleAuthority: row.responsible_authority ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAdminSpaceRpcRow(row: RawAdminSpaceRpcRow): AdminSpaceRecord {
  const facilityIds = Array.isArray(row.facility_ids) ? row.facility_ids : [];
  const facilityNames = Array.isArray(row.facility_names)
    ? row.facility_names
    : [];

  return {
    id: row.slug ?? row.id,
    dbId: row.id,
    slug: row.slug,
    name: row.name,
    code: row.code,
    category: row.category,
    broadCategory: row.broad_category,
    building: row.building,
    floor: row.floor,
    capacity: Number(row.capacity),
    facilities: facilityNames,
    facilityIds,
    facilityNames,
    status: row.availability_status,
    description: row.description ?? '',
    permittedActivities: Array.isArray(row.permitted_activities)
      ? row.permitted_activities
      : [],
    imageUrl: row.image_url ?? undefined,
    bookingType: row.booking_type,
    requiresPermissionLetter: Boolean(row.requires_permission_letter),
    responsibleAuthority: row.responsible_authority ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDashboardUtilizationRow(
  row: RawDashboardUtilizationRow,
): AdminSpaceUtilizationRow {
  return {
    spaceId: row.space_id,
    slug: row.slug ?? null,
    spaceName: row.space_name,
    spaceCode: row.space_code,
    category: row.category,
    building: row.building,
    capacity: Number(row.capacity) || 0,
    availabilityStatus: row.availability_status,
    isActive: Boolean(row.is_active),
    totalBookings: Number(row.total_bookings) || 0,
    confirmedBookings: Number(row.confirmed_bookings) || 0,
    pendingBookings: Number(row.pending_bookings) || 0,
    upcomingActiveBookings: Number(row.upcoming_active_bookings) || 0,
    confirmedHours: Number(row.confirmed_hours) || 0,
  };
}

function mapSupabaseAdminError(error: {
  code?: string | null;
  message?: string | null;
}): AdminSpaceServiceError {
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').trim();
  const lower = message.toLowerCase();

  if (message.includes('CAPACITY_REDUCTION_CONFLICT:')) {
    return new AdminSpaceServiceError(
      'CAPACITY_REDUCTION_CONFLICT',
      message.replace(/^CAPACITY_REDUCTION_CONFLICT:\s*/, ''),
    );
  }

  if (
    code === '42501' ||
    lower.includes('central administrator') ||
    lower.includes('insufficient_privilege')
  ) {
    return new AdminSpaceServiceError(
      'UNAUTHORIZED',
      message || 'Only the Central Administrator may perform this operation.',
    );
  }

  if (code === 'P0002' || lower.includes('record not found')) {
    return new AdminSpaceServiceError(
      'NOT_FOUND',
      message || 'The requested space record could not be found.',
    );
  }

  if (
    code === '23505' ||
    lower.includes('already exists') ||
    lower.includes('already uses slug')
  ) {
    if (lower.includes('slug')) {
      return new AdminSpaceServiceError(
        'DUPLICATE_SLUG',
        message.includes('slug')
          ? message
          : 'A campus space with this slug already exists.',
      );
    }
    if (lower.includes('facility')) {
      return new AdminSpaceServiceError(
        'DUPLICATE_FACILITY',
        'A facility with this name already exists.',
      );
    }
    if (lower.includes('code') || lower.includes('spaces_code_key')) {
      return new AdminSpaceServiceError(
        'DUPLICATE_CODE',
        message.includes('code')
          ? message
          : 'A campus space with this space code already exists.',
      );
    }
    return new AdminSpaceServiceError(
      'VALIDATION_ERROR',
      message || 'A duplicate record already exists.',
    );
  }

  if (code === '23503' || lower.includes('facilities do not exist')) {
    return new AdminSpaceServiceError(
      'FOREIGN_KEY_ERROR',
      message || 'One or more selected facilities do not exist.',
    );
  }

  if (code === '23514' || code === '22023') {
    return new AdminSpaceServiceError(
      'VALIDATION_ERROR',
      message || 'Please check all space details and try again.',
    );
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('timed out')
  ) {
    return new AdminSpaceServiceError(
      'NETWORK_ERROR',
      'Network error while communicating with Supabase. Please try again.',
    );
  }

  return new AdminSpaceServiceError(
    'UNKNOWN',
    message || 'Unable to complete the administrator request right now.',
  );
}

function deduplicateValidUuids(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of ids) {
    const trimmed = raw.trim();
    if (!trimmed || !UUID_REGEX.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}

/**
 * Fetches all campus spaces (active and inactive) with facility IDs/names for Admin management.
 */
export async function fetchAdminSpaces(): Promise<AdminSpaceRecord[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('spaces')
    .select(ADMIN_SPACE_SELECT_FIELDS)
    .order('is_active', { ascending: false })
    .order('building', { ascending: true })
    .order('code', { ascending: true });

  if (error) {
    throw mapSupabaseAdminError(error);
  }

  return ((data ?? []) as unknown as RawAdminSpaceTableRow[]).map(
    mapAdminSpaceTableRow,
  );
}

/**
 * Fetches aggregate Admin dashboard metrics and per-space utilization summaries via
 * the hardened `admin_get_dashboard_summary` RPC (zero student PII exposed).
 */
export async function fetchAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('admin_get_dashboard_summary');

  if (error) {
    throw mapSupabaseAdminError(error);
  }

  const raw = data as RawDashboardSummaryPayload | null;
  if (!raw || typeof raw !== 'object') {
    throw new AdminSpaceServiceError(
      'UNKNOWN',
      'Dashboard summary data could not be parsed.',
    );
  }

  return {
    totalSpaces: Number(raw.total_spaces) || 0,
    activeSpaces: Number(raw.active_spaces) || 0,
    inactiveSpaces: Number(raw.inactive_spaces) || 0,
    availableSpaces: Number(raw.available_spaces) || 0,
    maintenanceSpaces: Number(raw.maintenance_spaces) || 0,
    totalBookings: Number(raw.total_bookings) || 0,
    pendingApprovals: Number(raw.pending_approvals) || 0,
    confirmedBookings: Number(raw.confirmed_bookings) || 0,
    rejectedBookings: Number(raw.rejected_bookings) || 0,
    cancelledBookings: Number(raw.cancelled_bookings) || 0,
    spaceUtilization: Array.isArray(raw.space_utilization)
      ? raw.space_utilization.map(mapDashboardUtilizationRow)
      : [],
  };
}

/**
 * Creates a new campus space and its facility associations atomically via `admin_create_space`.
 */
export async function createAdminSpace(
  input: AdminSpaceCreateInput,
): Promise<AdminSpaceRecord> {
  const client = getSupabaseClient();
  const normalizedActivities = normalizePermittedActivities(
    input.permittedActivities,
  );
  const facilityIds = deduplicateValidUuids(input.facilityIds);
  const trimmedSlug = input.slug?.trim().toLowerCase() || null;
  const trimmedImageUrl = input.imageUrl?.trim() || null;

  const { data, error } = await client.rpc('admin_create_space', {
    p_name: input.name.trim(),
    p_code: input.code.trim(),
    p_category: input.category,
    p_building: input.building.trim(),
    p_floor: input.floor.trim(),
    p_capacity: Math.trunc(input.capacity),
    p_description: input.description.trim(),
    p_availability_status: input.availabilityStatus,
    p_permitted_activities: normalizedActivities,
    p_booking_type: input.bookingType,
    p_requires_permission_letter:
      input.bookingType === 'Approval Required'
        ? Boolean(input.requiresPermissionLetter)
        : false,
    p_responsible_authority:
      input.bookingType === 'Approval Required'
        ? (input.responsibleAuthority ?? null)
        : null,
    p_facility_ids: facilityIds,
    p_slug: trimmedSlug,
    p_image_url: trimmedImageUrl,
    p_is_active: Boolean(input.isActive),
  });

  if (error) {
    throw mapSupabaseAdminError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawAdminSpaceRpcRow | undefined) ?? null)
    : (data as RawAdminSpaceRpcRow | null);

  if (!row) {
    throw new AdminSpaceServiceError(
      'UNKNOWN',
      'Space creation completed but the updated record was not returned.',
    );
  }

  return mapAdminSpaceRpcRow(row);
}

/**
 * Updates an existing campus space and atomically synchronizes facility associations via
 * `admin_update_space`. Preserves existing slug when `input.slug` is omitted/null.
 */
export async function updateAdminSpace(
  spaceId: string,
  input: AdminSpaceUpdateInput,
): Promise<AdminSpaceRecord> {
  const normalizedSpaceId = spaceId.trim();
  if (!UUID_REGEX.test(normalizedSpaceId)) {
    throw new AdminSpaceServiceError(
      'VALIDATION_ERROR',
      'A valid space database UUID is required to update a space.',
    );
  }

  const client = getSupabaseClient();
  const normalizedActivities = normalizePermittedActivities(
    input.permittedActivities,
  );
  const facilityIds = deduplicateValidUuids(input.facilityIds);
  const trimmedSlug = input.slug?.trim().toLowerCase() || null;
  const trimmedImageUrl = input.imageUrl?.trim() || null;

  const { data, error } = await client.rpc('admin_update_space', {
    p_space_id: normalizedSpaceId,
    p_name: input.name.trim(),
    p_code: input.code.trim(),
    p_category: input.category,
    p_building: input.building.trim(),
    p_floor: input.floor.trim(),
    p_capacity: Math.trunc(input.capacity),
    p_description: input.description.trim(),
    p_availability_status: input.availabilityStatus,
    p_permitted_activities: normalizedActivities,
    p_booking_type: input.bookingType,
    p_requires_permission_letter:
      input.bookingType === 'Approval Required'
        ? Boolean(input.requiresPermissionLetter)
        : false,
    p_responsible_authority:
      input.bookingType === 'Approval Required'
        ? (input.responsibleAuthority ?? null)
        : null,
    p_facility_ids: facilityIds,
    p_slug: trimmedSlug,
    p_image_url: trimmedImageUrl,
  });

  if (error) {
    throw mapSupabaseAdminError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawAdminSpaceRpcRow | undefined) ?? null)
    : (data as RawAdminSpaceRpcRow | null);

  if (!row) {
    throw new AdminSpaceServiceError(
      'UNKNOWN',
      'Space update completed but the updated record was not returned.',
    );
  }

  return mapAdminSpaceRpcRow(row);
}

/**
 * Soft-toggles a space's activation flag (`is_active`) via `admin_set_space_active`.
 * Never physically deletes a space or modifies existing bookings.
 */
export async function setAdminSpaceActive(
  spaceId: string,
  isActive: boolean,
): Promise<AdminSpaceRecord> {
  const normalizedSpaceId = spaceId.trim();
  if (!UUID_REGEX.test(normalizedSpaceId)) {
    throw new AdminSpaceServiceError(
      'VALIDATION_ERROR',
      'A valid space database UUID is required to update activation status.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('admin_set_space_active', {
    p_space_id: normalizedSpaceId,
    p_is_active: Boolean(isActive),
  });

  if (error) {
    throw mapSupabaseAdminError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawAdminSpaceRpcRow | undefined) ?? null)
    : (data as RawAdminSpaceRpcRow | null);

  if (!row) {
    throw new AdminSpaceServiceError(
      'UNKNOWN',
      'Activation update completed but the updated space was not returned.',
    );
  }

  return mapAdminSpaceRpcRow(row);
}

/**
 * Creates a reusable facility catalog item via `admin_create_facility`.
 */
export async function createAdminFacility(
  name: string,
  iconKey?: string | null,
): Promise<FacilityRecord> {
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName.length > 80) {
    throw new AdminSpaceServiceError(
      'VALIDATION_ERROR',
      'Facility name is required and must not exceed 80 characters.',
    );
  }

  const normalizedIconKey = iconKey?.trim().toLowerCase() || null;
  if (
    normalizedIconKey &&
    (normalizedIconKey.length > 40 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedIconKey))
  ) {
    throw new AdminSpaceServiceError(
      'VALIDATION_ERROR',
      'Facility icon key must use lowercase letters, numbers, and hyphens up to 40 characters.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('admin_create_facility', {
    p_name: trimmedName,
    p_icon_key: normalizedIconKey,
  });

  if (error) {
    throw mapSupabaseAdminError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawFacilityRpcRow | undefined) ?? null)
    : (data as RawFacilityRpcRow | null);

  if (!row) {
    throw new AdminSpaceServiceError(
      'UNKNOWN',
      'Facility creation completed but the created record was not returned.',
    );
  }

  return {
    id: row.id,
    name: row.name,
    iconKey: row.icon_key,
  };
}

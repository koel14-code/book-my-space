import type { ApprovalAuthority, BookingType } from '@/types/booking';
import type {
  BroadCategoryName,
  CampusSpace,
  DiscoveryCategoryName,
  SpaceStatus,
} from '@/types/space';

export type SpaceAvailabilityStatus = Extract<
  SpaceStatus,
  'Available' | 'Occupied' | 'Under Maintenance'
>;

export type AdminSpaceActivationFilter = 'All' | 'Active' | 'Inactive';

export type AdminSpaceCategoryFilter = 'All' | DiscoveryCategoryName;

export interface AdminSpaceFilterState {
  query: string;
  category: AdminSpaceCategoryFilter;
  activation: AdminSpaceActivationFilter;
}

/**
 * Full database-backed space record returned for Admin management (including inactive spaces).
 */
export interface AdminSpaceRecord extends CampusSpace {
  dbId: string;
  facilityIds: string[];
  facilityNames: string[];
  bookingType: BookingType;
  requiresPermissionLetter: boolean;
  responsibleAuthority: ApprovalAuthority | null;
  status: SpaceAvailabilityStatus;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Per-space utilization metrics aggregated server-side by `admin_get_dashboard_summary`.
 */
export interface AdminSpaceUtilizationRow {
  spaceId: string;
  slug: string | null;
  spaceName: string;
  spaceCode: string;
  category: DiscoveryCategoryName;
  building: string;
  capacity: number;
  availabilityStatus: SpaceAvailabilityStatus;
  isActive: boolean;
  totalBookings: number;
  confirmedBookings: number;
  pendingBookings: number;
  upcomingActiveBookings: number;
  confirmedHours: number;
}

/**
 * Aggregate Admin dashboard payload returned by `admin_get_dashboard_summary`.
 */
export interface AdminDashboardSummary {
  totalSpaces: number;
  activeSpaces: number;
  inactiveSpaces: number;
  availableSpaces: number;
  maintenanceSpaces: number;
  totalBookings: number;
  pendingApprovals: number;
  confirmedBookings: number;
  rejectedBookings: number;
  cancelledBookings: number;
  spaceUtilization: AdminSpaceUtilizationRow[];
}

export interface AdminSpaceFormValues {
  name: string;
  code: string;
  category: DiscoveryCategoryName;
  building: string;
  floor: string;
  capacity: string;
  description: string;
  availabilityStatus: SpaceAvailabilityStatus;
  permittedActivities: string[];
  bookingType: BookingType;
  requiresPermissionLetter: boolean;
  responsibleAuthority: ApprovalAuthority | '';
  facilityIds: string[];
  slug: string;
  imageUrl: string;
  isActive: boolean;
}

export interface AdminSpaceFormErrors {
  name?: string;
  code?: string;
  category?: string;
  building?: string;
  floor?: string;
  capacity?: string;
  description?: string;
  availabilityStatus?: string;
  permittedActivities?: string;
  bookingType?: string;
  requiresPermissionLetter?: string;
  responsibleAuthority?: string;
  facilityIds?: string;
  slug?: string;
  imageUrl?: string;
}

export interface AdminSpaceUpdateInput {
  name: string;
  code: string;
  category: DiscoveryCategoryName;
  building: string;
  floor: string;
  capacity: number;
  description: string;
  availabilityStatus: SpaceAvailabilityStatus;
  permittedActivities: string[];
  bookingType: BookingType;
  requiresPermissionLetter: boolean;
  responsibleAuthority: ApprovalAuthority | null;
  facilityIds: string[];
  slug?: string | null;
  imageUrl?: string | null;
}

export interface AdminSpaceCreateInput extends AdminSpaceUpdateInput {
  isActive: boolean;
}

export type AdminSpaceServiceErrorCode =
  | 'UNAUTHENTICATED'
  | 'UNAUTHORIZED'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_CODE'
  | 'DUPLICATE_SLUG'
  | 'DUPLICATE_FACILITY'
  | 'CAPACITY_REDUCTION_CONFLICT'
  | 'NOT_FOUND'
  | 'FOREIGN_KEY_ERROR'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export type SpaceBroadCategoryLookup = Record<
  DiscoveryCategoryName,
  BroadCategoryName
>;

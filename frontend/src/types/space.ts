import type { LucideIcon } from 'lucide-react';
import type { ApprovalAuthority, BookingType } from '@/types/booking';

/**
 * Supported reservation and availability statuses across campus spaces.
 */
export type SpaceStatus =
  | 'Available'
  | 'Occupied'
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Under Maintenance';

/**
 * Detailed discovery categories used in Space Discovery filters.
 */
export type DiscoveryCategoryName =
  | 'Classrooms'
  | 'Laboratories'
  | 'Library & Reading Rooms'
  | 'Seminar Rooms'
  | 'Auditorium'
  | 'Activity Rooms'
  | 'Project & Innovation Spaces';

/**
 * High-level category grouping used by CategoryCard summaries.
 */
export type BroadCategoryName =
  | 'Academic'
  | 'Study'
  | 'Events'
  | 'Activities'
  | 'Technical'
  | 'Projects';

/**
 * Combined category identifier supported across discovery and preview cards.
 */
export type SpaceCategoryName = DiscoveryCategoryName | BroadCategoryName;

/**
 * Standardized facility filter tags.
 */
export type FacilityOption =
  | 'Air Conditioning'
  | 'Projector'
  | 'Wi-Fi'
  | 'Whiteboard'
  | 'Computers'
  | 'Audio System';

/**
 * Reusable facility record stored in public.facilities.
 */
export interface FacilityRecord {
  id: string;
  name: string;
  iconKey: string | null;
}

/**
 * Availability filter values on the Space Discovery page.
 */
export type AvailabilityFilter =
  | 'All'
  | 'Available'
  | 'Occupied'
  | 'Under Maintenance';

/**
 * Domain model representing a campus space item for UI presentation.
 */
export interface CampusSpace {
  id: string;
  dbId?: string;
  slug?: string | null;
  name: string;
  code: string;
  category: DiscoveryCategoryName;
  broadCategory: BroadCategoryName;
  building: string;
  floor: string;
  capacity: number;
  facilities: string[];
  status: SpaceStatus;
  description: string;
  permittedActivities: string[];
  imageUrl?: string;
  bookingType?: BookingType;
  requiresPermissionLetter?: boolean;
  responsibleAuthority?: ApprovalAuthority | null;
  isActive?: boolean;
}

/**
 * Domain model representing a campus space category summary.
 */
export interface SpaceCategoryItem {
  id: string;
  name: BroadCategoryName;
  description: string;
  icon: LucideIcon;
  itemCount?: number;
}

/**
 * Client-side filter state for the Space Discovery view.
 */
export interface SpaceFilters {
  query: string;
  categories: DiscoveryCategoryName[];
  availability: AvailabilityFilter;
  minCapacity: number;
  facilities: string[];
  building: string;
  purpose: string;
  slotDate: string;
  slotStartTime: string;
  slotEndTime: string;
}

/**
 * Institutional user roles supported by public.profiles.
 */
export type UserRole =
  | 'Student'
  | 'Faculty'
  | 'HOD'
  | 'Principal / Registrar'
  | 'Librarian'
  | 'Faculty Coordinator'
  | 'Admin';

/**
 * Authenticated user's own profile record from public.profiles.
 */
export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  department: string | null;
  institutionalId: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

/**
 * Credentials and permitted profile metadata for student self-registration.
 * Role is intentionally omitted; the database trigger always assigns 'Student'.
 */
export interface SignUpInput {
  fullName: string;
  email: string;
  password: string;
  department: string;
  institutionalId: string;
}

/**
 * Credentials for email/password authentication.
 */
export interface SignInInput {
  email: string;
  password: string;
}

/**
 * User-editable personal profile fields (id, email, and role remain protected).
 */
export interface ProfileUpdateInput {
  fullName: string;
  department: string | null;
  institutionalId: string | null;
}

import { getSupabaseClient } from '@/services/supabase';
import type { ProfileUpdateInput, UserProfile, UserRole } from '@/types/auth';

interface RawProfileRow {
  id: string;
  full_name: string;
  email: string;
  department: string | null;
  institutional_id: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

function mapProfileRow(row: RawProfileRow): UserProfile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    department: row.department,
    institutionalId: row.institutional_id,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Fetches the authenticated user's own profile from public.profiles.
 * Returns null if the profile row does not exist yet or cannot be read.
 */
export async function fetchOwnProfile(
  userId: string,
): Promise<UserProfile | null> {
  const client = getSupabaseClient();

  const { data, error } = await client
    .from('profiles')
    .select(
      'id, full_name, email, department, institutional_id, role, created_at, updated_at',
    )
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return mapProfileRow(data as RawProfileRow);
}

export function validateProfileUpdateInput(updates: ProfileUpdateInput): {
  fullName: string;
  department: string | null;
  institutionalId: string | null;
} {
  const fullName = updates.fullName.trim();
  if (!fullName) {
    throw new Error('Full name is required.');
  }
  if (fullName.length > 120) {
    throw new Error('Full name must not exceed 120 characters.');
  }

  const trimmedDepartment = updates.department?.trim() ?? '';
  if (trimmedDepartment.length > 120) {
    throw new Error('Department must not exceed 120 characters.');
  }

  const trimmedInstitutionalId = updates.institutionalId?.trim() ?? '';
  if (trimmedInstitutionalId.length > 64) {
    throw new Error('Institutional ID must not exceed 64 characters.');
  }

  return {
    fullName,
    department: trimmedDepartment || null,
    institutionalId: trimmedInstitutionalId || null,
  };
}

/**
 * Updates only the user's permitted personal fields on public.profiles.
 * Protected columns (id, email, role) are never sent or granted for update.
 */
export async function updateOwnProfile(
  userId: string,
  updates: ProfileUpdateInput,
): Promise<UserProfile> {
  const sanitized = validateProfileUpdateInput(updates);
  const client = getSupabaseClient();

  const { data, error } = await client
    .from('profiles')
    .update({
      full_name: sanitized.fullName,
      department: sanitized.department,
      institutional_id: sanitized.institutionalId,
    })
    .eq('id', userId)
    .select(
      'id, full_name, email, department, institutional_id, role, created_at, updated_at',
    )
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      throw new Error(
        'This institutional ID is already registered to another account.',
      );
    }
    throw new Error('Unable to update your profile at this time.');
  }

  return mapProfileRow(data as RawProfileRow);
}

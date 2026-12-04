import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url?: string;
  publishableKey?: string;
}

export type SupabaseConnectionStatus =
  | 'connected'
  | 'misconfigured'
  | 'unauthorized'
  | 'unreachable';

export interface SupabaseConnectionResult {
  ok: boolean;
  status: SupabaseConnectionStatus;
  message: string;
  httpStatus?: number;
}

const CONNECTION_TIMEOUT_MS = 8000;

/**
 * Validates Supabase environment variables without exposing credential values.
 */
export function getSupabaseConfigError(config: SupabaseEnvConfig): string | null {
  const url = config.url?.trim();
  const key = config.publishableKey?.trim();

  if (!url && !key) {
    return 'Missing Supabase configuration: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set.';
  }

  if (!url) {
    return 'Missing Supabase configuration: VITE_SUPABASE_URL is not set.';
  }

  if (!key) {
    return 'Missing Supabase configuration: VITE_SUPABASE_PUBLISHABLE_KEY is not set.';
  }

  if (
    url.includes('your-project-ref') ||
    key.includes('your-supabase-publishable-key')
  ) {
    return 'Supabase configuration still uses placeholder values. Update frontend/.env.local with real project credentials.';
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return 'Invalid VITE_SUPABASE_URL format. Expected a valid http or https URL.';
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return 'Invalid VITE_SUPABASE_URL protocol. Expected http or https.';
  }

  if (key.startsWith('sb_secret_')) {
    return 'Secret Supabase keys must never be used in frontend code. Configure VITE_SUPABASE_PUBLISHABLE_KEY instead.';
  }

  return null;
}

function readEnvConfig(): SupabaseEnvConfig {
  return {
    url: import.meta.env.VITE_SUPABASE_URL,
    publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };
}

const initialConfig = readEnvConfig();
export const supabaseConfigError: string | null =
  getSupabaseConfigError(initialConfig);

/**
 * Single reusable Supabase client instance for the frontend application.
 * Remains null if environment variables are missing or invalid so callers can handle errors safely.
 */
export const supabase: SupabaseClient | null =
  supabaseConfigError === null
    ? createClient(
        initialConfig.url!.trim(),
        initialConfig.publishableKey!.trim(),
      )
    : null;

/**
 * Returns the initialized Supabase client or throws a clear configuration error.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      supabaseConfigError ??
        'Supabase client is not initialized. Check frontend/.env.local.',
    );
  }
  return supabase;
}

/**
 * Verifies live network reachability and API key acceptance against the Supabase project
 * without requiring or writing to any database tables.
 */
export async function verifySupabaseConnection(
  overrideConfig?: SupabaseEnvConfig,
): Promise<SupabaseConnectionResult> {
  const config = overrideConfig ?? readEnvConfig();
  const configError = getSupabaseConfigError(config);

  if (configError) {
    return {
      ok: false,
      status: 'misconfigured',
      message: configError,
    };
  }

  const baseUrl = config.url!.trim().replace(/\/+$/, '');
  const publishableKey = config.publishableKey!.trim();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CONNECTION_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/auth/v1/settings`, {
      method: 'GET',
      headers: {
        apikey: publishableKey,
      },
      signal: controller.signal,
    });

    if (response.ok) {
      return {
        ok: true,
        status: 'connected',
        httpStatus: response.status,
        message: 'Supabase project is reachable and accepted the publishable key.',
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: 'unauthorized',
        httpStatus: response.status,
        message:
          'Supabase rejected the configured publishable key. Verify VITE_SUPABASE_PUBLISHABLE_KEY.',
      };
    }

    return {
      ok: false,
      status: 'unreachable',
      httpStatus: response.status,
      message: `Supabase project responded with HTTP ${response.status}.`,
    };
  } catch (error) {
    const isTimeout =
      error instanceof Error && error.name === 'AbortError';

    return {
      ok: false,
      status: 'unreachable',
      message: isTimeout
        ? 'Connection verification timed out while contacting the Supabase project.'
        : 'Unable to reach the Supabase project over the network.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

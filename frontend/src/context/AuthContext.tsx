import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { fetchOwnProfile } from '@/services/profileService';
import { supabase, supabaseConfigError } from '@/services/supabase';
import type { SignInInput, SignUpInput, UserProfile } from '@/types/auth';

export interface SignUpResult {
  ok: boolean;
  requiresEmailConfirmation: boolean;
  error?: string;
}

export interface SignInResult {
  ok: boolean;
  error?: string;
}

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isProfileLoading: boolean;
  authError: string | null;
  signUp: (input: SignUpInput) => Promise<SignUpResult>;
  signIn: (input: SignInInput) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthErrorMessage(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address before signing in.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email address already exists.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password must meet the minimum length requirement (at least 6 characters).';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Network error while contacting authentication service. Please check your connection.';
  }

  return rawMessage || 'Authentication request failed. Please try again.';
}

export interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Manages Supabase Auth session restoration, listener lifecycle, and own-profile loading.
 * Intentionally separate from mock AuthorityContext and localStorage booking storage.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(supabase));
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(
    supabase ? null : (supabaseConfigError ?? 'Authentication is unavailable.'),
  );

  // Monotonic sequence prevents stale async profile responses after rapid sign-in/out.
  const requestSeqRef = useRef(0);
  const activeProfileUserIdRef = useRef<string | null>(null);
  const inFlightProfileUserIdRef = useRef<string | null>(null);

  const loadProfileForUser = useCallback(
    async (nextUser: User | null, forceRefresh = false): Promise<UserProfile | null> => {
      if (!nextUser) {
        requestSeqRef.current += 1;
        activeProfileUserIdRef.current = null;
        inFlightProfileUserIdRef.current = null;
        setProfile(null);
        setIsProfileLoading(false);
        return null;
      }

      if (
        !forceRefresh &&
        (activeProfileUserIdRef.current === nextUser.id ||
          inFlightProfileUserIdRef.current === nextUser.id)
      ) {
        return null;
      }

      const seq = ++requestSeqRef.current;
      inFlightProfileUserIdRef.current = nextUser.id;
      setIsProfileLoading(true);

      try {
        const fetched = await fetchOwnProfile(nextUser.id);
        if (requestSeqRef.current !== seq) {
          return null;
        }
        activeProfileUserIdRef.current = nextUser.id;
        setProfile(fetched);
        return fetched;
      } catch {
        if (requestSeqRef.current === seq) {
          setProfile(null);
        }
        return null;
      } finally {
        if (inFlightProfileUserIdRef.current === nextUser.id) {
          inFlightProfileUserIdRef.current = null;
        }
        if (requestSeqRef.current === seq) {
          setIsProfileLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    let isInitializing = true;

    const initializeSession = async () => {
      try {
        const { data, error } = await client.auth.getSession();
        if (!isMounted) return;

        if (error) {
          setAuthError(mapAuthErrorMessage(error.message));
        }

        const initialSession = data.session ?? null;
        const initialUser = initialSession?.user ?? null;

        setSession(initialSession);
        setUser(initialUser);
        await loadProfileForUser(initialUser);
      } catch {
        if (isMounted) {
          setAuthError('Unable to restore your authentication session.');
        }
      } finally {
        isInitializing = false;
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void initializeSession();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      if (event === 'INITIAL_SESSION' && isInitializing) {
        return;
      }

      const nextUser = nextSession?.user ?? null;
      setSession(nextSession);
      setUser(nextUser);
      setAuthError(null);

      void loadProfileForUser(nextUser).finally(() => {
        if (isMounted && !isInitializing) {
          setIsLoading(false);
        }
      });
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfileForUser]);

  const signUp = useCallback(async (input: SignUpInput): Promise<SignUpResult> => {
    if (!supabase) {
      return {
        ok: false,
        requiresEmailConfirmation: false,
        error:
          supabaseConfigError ??
          'Supabase client is not configured. Check frontend/.env.local.',
      };
    }

    setAuthError(null);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          // Only permitted personal metadata is passed; database trigger enforces Student role.
          data: {
            full_name: input.fullName.trim(),
            department: input.department.trim(),
            institutional_id: input.institutionalId.trim(),
          },
        },
      });

      if (error) {
        const friendly = mapAuthErrorMessage(error.message);
        setAuthError(friendly);
        return {
          ok: false,
          requiresEmailConfirmation: false,
          error: friendly,
        };
      }

      const hasImmediateSession = Boolean(data.session);
      return {
        ok: true,
        requiresEmailConfirmation: !hasImmediateSession,
      };
    } catch {
      const fallback = 'Unable to create your account right now. Please try again.';
      setAuthError(fallback);
      return {
        ok: false,
        requiresEmailConfirmation: false,
        error: fallback,
      };
    }
  }, []);

  const signIn = useCallback(async (input: SignInInput): Promise<SignInResult> => {
    if (!supabase) {
      return {
        ok: false,
        error:
          supabaseConfigError ??
          'Supabase client is not configured. Check frontend/.env.local.',
      };
    }

    setAuthError(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: input.email.trim(),
        password: input.password,
      });

      if (error) {
        const friendly = mapAuthErrorMessage(error.message);
        setAuthError(friendly);
        return { ok: false, error: friendly };
      }

      return { ok: true };
    } catch {
      const fallback = 'Unable to sign in right now. Please try again.';
      setAuthError(fallback);
      return { ok: false, error: fallback };
    }
  }, []);

  const signOut = useCallback(async () => {
    requestSeqRef.current += 1;
    activeProfileUserIdRef.current = null;
    inFlightProfileUserIdRef.current = null;

    if (supabase) {
      await supabase.auth.signOut();
    }

    setSession(null);
    setUser(null);
    setProfile(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    return loadProfileForUser(user, true);
  }, [loadProfileForUser, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      isLoading,
      isProfileLoading,
      authError,
      signUp,
      signIn,
      signOut,
      refreshProfile,
    }),
    [
      user,
      session,
      profile,
      isLoading,
      isProfileLoading,
      authError,
      signUp,
      signIn,
      signOut,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Accesses the authenticated Supabase user, profile, and auth actions.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}

import { getSupabaseClient, isCommunityConfigured } from "./supabase";

export interface CommunityUser {
  id: string;
  displayName: string;
  provider: string;
}

type Listener = (user: CommunityUser | null) => void;

const listeners = new Set<Listener>();
let currentUser: CommunityUser | null = null;
let initialized = false;

function userFromSession(session: { user: { id: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown>; email?: string | null } } | null): CommunityUser | null {
  if (!session) return null;
  const meta = session.user.user_metadata ?? {};
  const appMeta = session.user.app_metadata ?? {};
  const displayName =
    (meta.user_name as string | undefined)
    ?? (meta.full_name as string | undefined)
    ?? (meta.name as string | undefined)
    ?? (session.user.email as string | undefined)
    ?? "Anonymous";
  const provider = (appMeta.provider as string | undefined) ?? "unknown";
  return { id: session.user.id, displayName, provider };
}

function emit(): void {
  for (const listener of listeners) {
    listener(currentUser);
  }
}

async function ensureInitialized(): Promise<void> {
  if (initialized || !isCommunityConfigured) {
    initialized = true;
    return;
  }
  initialized = true;
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  currentUser = userFromSession(data.session);
  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = userFromSession(session);
    emit();
  });
  emit();
}

// Kick off initialization at module load. We don't await this — callers that
// need the latest state subscribe via subscribeAuthChanges and get notified
// once the initial session restore completes.
void ensureInitialized();

export function getCurrentUser(): CommunityUser | null {
  return currentUser;
}

export function subscribeAuthChanges(listener: Listener): () => void {
  listeners.add(listener);
  // Fire once with the current value so the listener doesn't have to query.
  listener(currentUser);
  return () => listeners.delete(listener);
}

export async function signInWith(provider: "github" | "google" | "discord"): Promise<void> {
  if (!isCommunityConfigured) {
    throw new Error("Community hosting is not configured.");
  }
  const supabase = getSupabaseClient();
  await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: window.location.origin + window.location.pathname,
    },
  });
  // The user is now redirected to the OAuth provider. The page will reload
  // when they return. The reload triggers ensureInitialized which restores
  // the session and emits the new user.
}

export async function signOut(): Promise<void> {
  if (!isCommunityConfigured) return;
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
  currentUser = null;
  emit();
}

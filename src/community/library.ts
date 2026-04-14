import { getSupabaseClient, isCommunityConfigured } from "./supabase";
import { getCurrentUser } from "./auth";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";

export type CommunitySortMode = "newest" | "popular" | "random";

export interface CommunityLevelMeta {
  id: string;
  authorId: string;
  authorDisplayName: string;
  name: string;
  thumbnailDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
  playCount: number;
}

export interface CommunityLevelFull extends CommunityLevelMeta {
  level: SerializedLevelDefinition;
}

export interface PublishInput {
  name: string;
  level: SerializedLevelDefinition;
  thumbnailDataUrl: string | null;
}

export interface UpdateInput extends PublishInput {
  id: string;
}

const META_COLUMNS =
  "id, author_id, author_display_name, name, thumbnail_data_url, created_at, updated_at, play_count";

function rowToMeta(row: any): CommunityLevelMeta {
  return {
    id: row.id,
    authorId: row.author_id,
    authorDisplayName: row.author_display_name,
    name: row.name,
    thumbnailDataUrl: row.thumbnail_data_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    playCount: row.play_count ?? 0,
  };
}

function rowToFull(row: any): CommunityLevelFull {
  return {
    ...rowToMeta(row),
    level: row.level_json,
  };
}

export async function listCommunityLevels(opts: {
  sort: CommunitySortMode;
  offset: number;
  limit: number;
}): Promise<CommunityLevelMeta[]> {
  if (!isCommunityConfigured) return [];
  const supabase = getSupabaseClient();
  const orderColumn =
    opts.sort === "popular" ? "play_count"
    : opts.sort === "random" ? "id"
    : "created_at";
  const { data, error } = await supabase
    .from("community_levels")
    .select(META_COLUMNS)
    .eq("hidden", false)
    .order(orderColumn, { ascending: false })
    .range(opts.offset, opts.offset + opts.limit - 1);
  if (error) throw error;
  let metas = (data ?? []).map(rowToMeta);
  if (opts.sort === "random") {
    // Client-side shuffle of the fetched page; only meaningful on the first
    // page, falls back to id-ordered on subsequent pages.
    metas = metas.sort(() => Math.random() - 0.5);
  }
  return metas;
}

export async function fetchCommunityLevel(id: string): Promise<CommunityLevelFull | null> {
  if (!isCommunityConfigured) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("community_levels")
    .select("*")
    .eq("id", id)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null; // Row not found
    throw error;
  }
  return rowToFull(data);
}

export async function getMyPublishedLevels(): Promise<CommunityLevelMeta[]> {
  if (!isCommunityConfigured) return [];
  const user = getCurrentUser();
  if (!user) return [];
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("community_levels")
    .select(META_COLUMNS)
    .eq("author_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(rowToMeta);
}

export async function getMyPublishedCount(): Promise<number> {
  if (!isCommunityConfigured) return 0;
  const user = getCurrentUser();
  if (!user) return 0;
  const supabase = getSupabaseClient();
  const { count, error } = await supabase
    .from("community_levels")
    .select("id", { count: "exact", head: true })
    .eq("author_id", user.id);
  if (error) throw error;
  return count ?? 0;
}

export async function publishCommunityLevel(input: PublishInput): Promise<{ id: string }> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to publish.");
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("community_levels")
    .insert({
      author_id: user.id,
      author_display_name: user.displayName,
      name: input.name,
      level_json: input.level as unknown as Record<string, unknown>,
      thumbnail_data_url: input.thumbnailDataUrl,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export async function updateCommunityLevel(input: UpdateInput): Promise<void> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to update.");
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("community_levels")
    .update({
      name: input.name,
      level_json: input.level as unknown as Record<string, unknown>,
      thumbnail_data_url: input.thumbnailDataUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id)
    .eq("author_id", user.id);
  if (error) throw error;
}

export async function deleteCommunityLevel(id: string): Promise<void> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to delete.");
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("community_levels")
    .delete()
    .eq("id", id)
    .eq("author_id", user.id);
  if (error) throw error;
}

export async function reportLevel(input: { levelId: string; reason: string | null }): Promise<void> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to report.");
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("community_reports")
    .insert({
      level_id: input.levelId,
      reporter_id: user.id,
      reason: input.reason,
    });
  if (error) {
    // Duplicate report from the same user is silent — treat as success.
    if (error.code === "23505") return;
    throw error;
  }
}

export async function incrementPlayCount(id: string): Promise<void> {
  if (!isCommunityConfigured) return;
  const supabase = getSupabaseClient();
  // Best-effort fire-and-forget. Any error is swallowed.
  await Promise.resolve(supabase.rpc("increment_play_count", { level_id: id })).catch(() => {});
}

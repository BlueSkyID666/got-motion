import { getCurrentUser } from "./auth";
import { publishCommunityLevel, updateCommunityLevel, deleteCommunityLevel, getMyPublishedCount } from "./library";
import { showSignInModal } from "./ui/signInModal";
import type { ForgeLibraryEntry, LibraryHandle } from "../forge/library";
import { markEntryPublished, markEntryUnpublished } from "../forge/library";
import { validateForgeLevel } from "../forge/validation";

const MAX_PUBLISHED = 2;

export type PublishOutcome =
  | { kind: "published"; communityId: string }
  | { kind: "updated"; communityId: string }
  | { kind: "unpublished" }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

/**
 * Top-level publish flow: validates the entry, ensures the user is signed in,
 * checks quota, inserts or updates the community row, and writes the
 * publishedAs id back to the local library entry.
 */
export async function publishOrUpdateForgeEntry(
  libraryHandle: LibraryHandle,
  entry: ForgeLibraryEntry,
): Promise<PublishOutcome> {
  // 1. Validate
  const validation = validateForgeLevel(entry.level);
  if (!validation.playable) {
    return { kind: "error", message: validation.messages[0] ?? "Level is not playable yet." };
  }

  // 2. Sign in
  if (!getCurrentUser()) {
    showSignInModal("Sign in to publish your levels.");
    return { kind: "cancelled" };
  }

  try {
    // 3. Update path: if the entry is already published, UPDATE in place
    if (entry.publishedAs) {
      await updateCommunityLevel({
        id: entry.publishedAs,
        name: entry.name,
        level: entry.level,
        thumbnailDataUrl: entry.thumbnailDataUrl,
      });
      return { kind: "updated", communityId: entry.publishedAs };
    }

    // 4. Insert path: check quota first
    const count = await getMyPublishedCount();
    if (count >= MAX_PUBLISHED) {
      return {
        kind: "error",
        message: `You have ${MAX_PUBLISHED} published levels. Unpublish one or update an existing level instead.`,
      };
    }

    // 5. Insert
    const result = await publishCommunityLevel({
      name: entry.name,
      level: entry.level,
      thumbnailDataUrl: entry.thumbnailDataUrl,
    });

    // 6. Write the community id back to the local library entry
    markEntryPublished(libraryHandle, entry.id, result.id);

    return { kind: "published", communityId: result.id };
  } catch (error) {
    return { kind: "error", message: (error as Error).message };
  }
}

export async function unpublishForgeEntry(
  libraryHandle: LibraryHandle,
  entry: ForgeLibraryEntry,
): Promise<PublishOutcome> {
  if (!entry.publishedAs) {
    return { kind: "error", message: "This level isn't published." };
  }
  if (!getCurrentUser()) {
    showSignInModal("Sign in to unpublish.");
    return { kind: "cancelled" };
  }
  if (!window.confirm("Remove from Community? Players currently playing this level can finish their session, but it won't appear in browses anymore.")) {
    return { kind: "cancelled" };
  }
  try {
    await deleteCommunityLevel(entry.publishedAs);
    markEntryUnpublished(libraryHandle, entry.id);
    return { kind: "unpublished" };
  } catch (error) {
    return { kind: "error", message: (error as Error).message };
  }
}

import { isCommunityConfigured } from "../supabase";
import { publishOrUpdateForgeEntry, unpublishForgeEntry, type PublishOutcome } from "../publishStatus";
import type { ForgeLibraryEntry, LibraryHandle } from "../../forge/library";

export interface PublishButtonOptions {
  libraryHandle: LibraryHandle;
  entry: ForgeLibraryEntry;
  onChange: () => void;
}

export function renderPublishButton(opts: PublishButtonOptions): HTMLElement | null {
  if (!isCommunityConfigured) return null;

  const { libraryHandle, entry, onChange } = opts;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "forge-hub__publish-button";
  const isPublished = !!entry.publishedAs;
  button.textContent = isPublished ? "Unpublish" : "Publish";
  button.dataset.published = isPublished ? "true" : "false";

  button.addEventListener("click", async () => {
    button.disabled = true;
    let outcome: PublishOutcome;
    if (isPublished) {
      outcome = await unpublishForgeEntry(libraryHandle, entry);
    } else {
      outcome = await publishOrUpdateForgeEntry(libraryHandle, entry);
    }
    button.disabled = false;
    handleOutcome(outcome);
    onChange();
  });

  return button;
}

function handleOutcome(outcome: PublishOutcome): void {
  switch (outcome.kind) {
    case "published":
      window.alert("Published! View it in the Community tab.");
      return;
    case "updated":
      window.alert("Updated published version.");
      return;
    case "unpublished":
      window.alert("Unpublished.");
      return;
    case "cancelled":
      return;
    case "error":
      window.alert(`Couldn't publish: ${outcome.message}`);
      return;
  }
}

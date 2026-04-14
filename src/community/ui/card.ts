import type { CommunityLevelMeta } from "../library";

export interface CardActions {
  onPlay: (entryId: string) => void;
  onReport: (entryId: string) => void;
  onSaveToLibrary?: (entryId: string) => void;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

export function renderCommunityCard(entry: CommunityLevelMeta, actions: CardActions, options: { canSave: boolean } = { canSave: false }): HTMLElement {
  const card = document.createElement("article");
  card.className = "community-card";
  card.dataset.cardId = entry.id;
  const thumb = entry.thumbnailDataUrl
    ? `<img src="${entry.thumbnailDataUrl}" alt="${escapeHtml(entry.name)} thumbnail" />`
    : `<div class="community-card__thumb-placeholder">No preview</div>`;
  card.innerHTML = `
    <div class="community-card__thumb">${thumb}</div>
    <div class="community-card__body">
      <h3>${escapeHtml(entry.name)}</h3>
      <p class="community-card__meta">${escapeHtml(entry.authorDisplayName)} · ${relativeTime(entry.createdAt)}</p>
      <p class="community-card__meta">${entry.playCount} plays</p>
      <div class="community-card__actions">
        <button type="button" data-card-action="play">Play</button>
        ${options.canSave ? `<button type="button" data-card-action="save">Save</button>` : ""}
        <button type="button" data-card-action="report" class="community-card__report" title="Report this level">⚑</button>
      </div>
    </div>
  `;

  card.querySelector<HTMLButtonElement>("[data-card-action='play']")!.addEventListener("click", () => actions.onPlay(entry.id));
  card.querySelector<HTMLButtonElement>("[data-card-action='report']")!.addEventListener("click", () => actions.onReport(entry.id));
  const saveBtn = card.querySelector<HTMLButtonElement>("[data-card-action='save']");
  if (saveBtn && actions.onSaveToLibrary) {
    saveBtn.addEventListener("click", () => actions.onSaveToLibrary!(entry.id));
  }

  return card;
}

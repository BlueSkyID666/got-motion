import { isCommunityConfigured } from "../supabase";
import { getCurrentUser, signOut, subscribeAuthChanges } from "../auth";
import { listCommunityLevels, getMyPublishedLevels, type CommunityLevelMeta, type CommunitySortMode } from "../library";
import { renderQuotaBadge } from "./quotaBadge";
import { showSignInModal } from "./signInModal";
import { renderCommunityCard, type CardActions } from "./card";

export interface CommunityTabActions {
  onPlayLevel: (id: string) => void;
  onReportLevel: (id: string) => void;
  onSaveToLibrary: (id: string) => void;
  onCancel: () => void;
}

export interface CommunityTabHandle {
  dispose(): void;
  refresh(): void;
}

const PAGE_SIZE = 30;

export function createCommunityTab(host: HTMLElement, actions: CommunityTabActions): CommunityTabHandle {
  const root = document.createElement("div");
  root.className = "community-tab";
  host.appendChild(root);

  let unsubscribeAuth: (() => void) | null = null;
  let cards: CommunityLevelMeta[] = [];
  let myLevels: CommunityLevelMeta[] = [];
  const MAX_PUBLISHED = 2;
  let currentSort: CommunitySortMode = "newest";
  let currentFilter = "";
  let currentOffset = 0;

  async function loadMyLevels(): Promise<void> {
    const user = getCurrentUser();
    if (!user || !isCommunityConfigured) {
      myLevels = [];
      return;
    }
    try {
      myLevels = await getMyPublishedLevels();
    } catch (error) {
      console.error("Failed to load my published levels:", error);
      myLevels = [];
    }
  }

  function render(): void {
    const user = getCurrentUser();
    const offlineBanner = isCommunityConfigured ? "" : `
      <div class="community-tab__offline">
        Community hosting is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable.
      </div>
    `;
    const authPill = user
      ? `<span class="community-tab__user">Signed in as ${user.displayName} <button type="button" data-action="sign-out">Sign Out</button></span>`
      : `<button type="button" data-action="sign-in">Sign In</button>`;

    const myLevelsSection = user && isCommunityConfigured
      ? `
        <section class="community-tab__my-levels">
          <h2>Your Published Levels</h2>
          <div class="community-tab__quota" data-quota></div>
          <div class="community-tab__my-levels-grid" data-my-levels></div>
        </section>
      `
      : "";

    root.innerHTML = `
      <div class="community-tab__panel">
        <header class="community-tab__header">
          <h1>Community Levels</h1>
          ${authPill}
          <button type="button" data-action="cancel" class="community-tab__cancel">Back</button>
        </header>
        ${offlineBanner}
        ${myLevelsSection}
        <section class="community-tab__browse">
          <div class="community-tab__controls">
            <input type="search" placeholder="Search by name or author" data-control="search" value="${currentFilter}" />
            <select data-control="sort">
              <option value="newest" ${currentSort === "newest" ? "selected" : ""}>Newest</option>
              <option value="popular" ${currentSort === "popular" ? "selected" : ""}>Most Played</option>
              <option value="random" ${currentSort === "random" ? "selected" : ""}>Random</option>
            </select>
          </div>
          <div class="community-tab__cards" data-cards></div>
          <button type="button" data-action="load-more" class="community-tab__load-more">Load More</button>
        </section>
      </div>
    `;

    const cardsHost = root.querySelector<HTMLElement>("[data-cards]")!;
    const filtered = cards.filter((card) => {
      if (!currentFilter) return true;
      const needle = currentFilter.toLowerCase();
      return (
        card.name.toLowerCase().includes(needle)
        || card.authorDisplayName.toLowerCase().includes(needle)
      );
    });
    if (filtered.length === 0) {
      cardsHost.innerHTML = `<p class="community-tab__empty">${cards.length === 0 ? "No community levels yet." : "No matches for your search."}</p>`;
    } else {
      const cardActions: CardActions = {
        onPlay: actions.onPlayLevel,
        onReport: actions.onReportLevel,
        onSaveToLibrary: user ? actions.onSaveToLibrary : undefined,
      };
      for (const meta of filtered) {
        cardsHost.appendChild(renderCommunityCard(meta, cardActions, { canSave: !!user }));
      }
    }

    if (user && isCommunityConfigured) {
      const quotaHost = root.querySelector<HTMLElement>("[data-quota]");
      if (quotaHost) {
        quotaHost.appendChild(renderQuotaBadge(myLevels.length, MAX_PUBLISHED));
      }
      const myLevelsHost = root.querySelector<HTMLElement>("[data-my-levels]");
      if (myLevelsHost) {
        if (myLevels.length === 0) {
          myLevelsHost.innerHTML = `<p class="community-tab__empty">You haven't published any levels yet. Open Forge to author one.</p>`;
        } else {
          const cardActions: CardActions = {
            onPlay: actions.onPlayLevel,
            onReport: () => {},
            onSaveToLibrary: undefined,
          };
          for (const meta of myLevels) {
            myLevelsHost.appendChild(renderCommunityCard(meta, cardActions, { canSave: false }));
          }
        }
      }
    }

    root.querySelector("[data-action='cancel']")?.addEventListener("click", () => actions.onCancel());
    root.querySelector("[data-action='sign-in']")?.addEventListener("click", () => {
      showSignInModal("Sign in to publish your levels and report problems.");
    });
    root.querySelector("[data-action='sign-out']")?.addEventListener("click", () => {
      void signOut();
    });
    root.querySelector("[data-action='load-more']")?.addEventListener("click", () => {
      void loadMore();
    });
    root.querySelector<HTMLInputElement>("[data-control='search']")?.addEventListener("input", (e) => {
      currentFilter = (e.target as HTMLInputElement).value;
      renderCards();
    });
    root.querySelector<HTMLSelectElement>("[data-control='sort']")?.addEventListener("change", (e) => {
      currentSort = (e.target as HTMLSelectElement).value as CommunitySortMode;
      currentOffset = 0;
      cards = [];
      void loadMore();
    });
  }

  function renderCards(): void {
    // Re-render only the cards section without rebuilding the entire panel.
    // Simplest implementation: full re-render. Performance is fine for hobby
    // scale (≤30 cards per page).
    render();
  }

  async function loadMore(): Promise<void> {
    if (!isCommunityConfigured) return;
    if (currentOffset === 0) {
      await loadMyLevels();
    }
    try {
      const next = await listCommunityLevels({
        sort: currentSort,
        offset: currentOffset,
        limit: PAGE_SIZE,
      });
      cards.push(...next);
      currentOffset += next.length;
      renderCards();
    } catch (error) {
      console.error("Community fetch failed:", error);
      const cardsHost = root.querySelector<HTMLElement>("[data-cards]");
      if (cardsHost) {
        cardsHost.innerHTML = `<p class="community-tab__error">Couldn't reach community: ${(error as Error).message}</p>`;
      }
    }
  }

  unsubscribeAuth = subscribeAuthChanges(async () => {
    await loadMyLevels();
    render();
  });
  void loadMore();

  return {
    dispose() {
      if (unsubscribeAuth) unsubscribeAuth();
      root.remove();
    },
    refresh() {
      currentOffset = 0;
      cards = [];
      void loadMore();
    },
  };
}

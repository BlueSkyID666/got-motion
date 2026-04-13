import { getMedalLabel } from "../game/simulation/campaign";
import type { OverlayActionId, OverlayState, RunSplitState } from "../game/simulation/types";
import { formatTime } from "../game/utils/math";

type OverlayAction = OverlayActionId;

export interface CampaignOverlayController {
  update(state: OverlayState): void;
  moveFocus(direction: "up" | "down" | "left" | "right"): void;
  activateFocused(): void;
  getFocusState(): { key: string | null; label: string | null };
}

interface OverlayActions {
  onAction(action: OverlayAction): void;
  onSelectLevel(index: number): void;
  onSelectSkin(skinId: string): void;
  onSelectTrail(trailId: string): void;
}

const FOCUSABLE_SELECTOR =
  "button:not([disabled])[data-action], button:not([disabled])[data-level-index], button:not([disabled])[data-skin-id], button:not([disabled])[data-trail-id]";

function getTabDownScope(view: OverlayState["view"]): string | null {
  switch (view) {
    case "routes":
      return "route-chapters";
    case "skins":
      return "garage-shells";
    default:
      return null;
  }
}

function formatBest(value: number | null): string {
  return value === null ? "--" : formatTime(value);
}

function formatDelta(value: number | null): string {
  if (value === null) {
    return "First log";
  }

  return `${value <= 0 ? "-" : "+"}${formatTime(Math.abs(value))}`;
}

function getResultDeltaTone(value: number | null): string {
  if (value === null) {
    return "neutral";
  }

  return value <= 0 ? "positive" : "negative";
}

function getSplitTone(split: RunSplitState): string {
  if (split.status === "ahead") {
    return "success";
  }

  if (split.status === "behind") {
    return "warning";
  }

  return "neutral";
}

function getSplitComparisonLabel(split: RunSplitState): string {
  if (split.deltaToTargetMs === null) {
    return "No ghost split loaded";
  }

  if (split.status === "tied") {
    return "Ghost even";
  }

  return `Ghost ${formatDelta(split.deltaToTargetMs)}`;
}

function getSplitSegmentLabel(split: RunSplitState): string {
  if (split.targetSegmentTimeMs === null) {
    return `Sector ${formatTime(split.segmentTimeMs)}`;
  }

  return `Sector ${formatTime(split.segmentTimeMs)} · Ghost ${formatTime(split.targetSegmentTimeMs)}`;
}

function renderSplitCards(splits: RunSplitState[]): string {
  return splits
    .map(
      (split) => `
        <article class="campaign-split-card campaign-split-card--${getSplitTone(split)}">
          <span>${split.label}</span>
          <strong>${formatTime(split.cumulativeTimeMs)}</strong>
          <small>${getSplitSegmentLabel(split)}</small>
          <em>${getSplitComparisonLabel(split)}</em>
        </article>
      `,
    )
    .join("");
}

function getPosterStyle(primaryColor: string, secondaryColor: string): string {
  return `--poster-primary: ${primaryColor}; --poster-secondary: ${secondaryColor};`;
}

function renderPauseSnapshot(state: OverlayState): string {
  if (state.mode !== "pause" || !state.pauseSnapshot) {
    return "";
  }

  const splitReport =
    state.pauseSnapshot.splits && state.pauseSnapshot.splits.length > 0
      ? `
        <section class="campaign-pause-splits">
          <div class="campaign-pause-splits__header">
            <span>Checkpoint Splits</span>
            <strong>${state.pauseSnapshot.splits.length} locked</strong>
          </div>
          <div class="campaign-pause-splits__grid">
            ${renderSplitCards(state.pauseSnapshot.splits)}
          </div>
        </section>
      `
      : "";

  return `
    <section class="campaign-pause-snapshot">
      <div class="campaign-pause-snapshot__copy">
        <p class="campaign-section__eyebrow">${state.pauseSnapshot.eyebrow}</p>
        <h3>${state.pauseSnapshot.title}</h3>
        <p>${state.pauseSnapshot.detail}</p>
      </div>
      <div class="campaign-pause-snapshot__grid">
        ${state.pauseSnapshot.cards
          .map(
            (card) => `
              <article class="campaign-stat campaign-stat--${card.tone}">
                <span>${card.label}</span>
                <strong>${card.value}</strong>
                <p>${card.detail}</p>
              </article>
            `,
          )
          .join("")}
      </div>
      ${splitReport}
    </section>
  `;
}

function renderTabs(state: OverlayState): string {
  if (state.tabs.length === 0) {
    return "";
  }

  const downScope = getTabDownScope(state.view);

  return `
    <nav class="campaign-tabs" aria-label="Menu Sections">
      ${state.tabs
        .map(
          (tab) => `
            <button
              class="campaign-tab${tab.active ? " is-active" : ""}"
              type="button"
              data-action="${tab.action}"
              data-nav-id="action:${tab.action}"
              data-nav-scope="tabs"
              ${tab.active ? 'data-nav-scope-default="true"' : ""}
              ${downScope ? `data-nav-down-scope="${downScope}"` : ""}
            >
              ${tab.label}
            </button>
          `,
        )
        .join("")}
    </nav>
  `;
}

function getSelectedChapter(state: OverlayState): string {
  return state.levels.find((level) => level.selected)?.chapter ?? state.levels[0]?.chapter ?? "Beginner";
}

function renderMainMenu(state: OverlayState): string {
  const selectedRoute = state.levels.find((level) => level.selected) ?? state.levels[0];
  const hero = state.hero;
  const tickerItems = [
    `${selectedRoute.name} live`,
    selectedRoute.poster.hook,
    ...(state.mainMenu?.statusChips ?? []),
  ];

  if (!state.mainMenu || !hero) {
    return "";
  }

  return `
    <section class="campaign-main-menu">
      <aside class="campaign-main-menu__rail">
        <div class="campaign-main-menu__copy">
          <p class="campaign-section__eyebrow">Main Menu</p>
          <h3>${state.mainMenu.title}</h3>
          <p>${state.mainMenu.subtitle}</p>
        </div>
        <nav class="campaign-main-menu__nav" aria-label="Game sections">
          ${state.mainMenu.entries
            .map(
              (entry) => `
                <button
                  class="campaign-menu-tile campaign-menu-tile--${entry.tone}${entry.active ? " is-active" : ""}"
                  type="button"
                  data-action="${entry.action}"
                  data-nav-id="action:${entry.action}"
                  data-nav-scope="main-menu"
                  ${entry.active ? 'data-menu-default="true"' : ""}
                >
                  <div class="campaign-menu-tile__head">
                    <span>${entry.label}</span>
                    <small>${entry.badge}</small>
                  </div>
                  ${entry.active ? `<strong>${entry.description}</strong>` : ""}
                </button>
              `,
            )
            .join("")}
        </nav>
        <div class="campaign-main-menu__chips">
          ${state.mainMenu.statusChips
            .map((chip) => `<span class="campaign-chip campaign-chip--subtle">${chip}</span>`)
            .join("")}
        </div>
        <div class="campaign-main-menu__ticker" aria-hidden="true">
          <div class="campaign-main-menu__ticker-track">
            ${tickerItems
              .map((item) => `<span class="campaign-main-menu__ticker-item">${item}</span>`)
              .join("")}
          </div>
          <div class="campaign-main-menu__ticker-track">
            ${tickerItems
              .map((item) => `<span class="campaign-main-menu__ticker-item">${item}</span>`)
              .join("")}
          </div>
        </div>
      </aside>

      <article class="campaign-main-menu__stage">
        <section class="campaign-main-menu__feature">
          <div class="campaign-main-menu__feature-copy">
            <p class="campaign-section__eyebrow">Featured Route</p>
            <h3>${selectedRoute.name}</h3>
            <p>${selectedRoute.tagline}</p>
            <div class="campaign-main-menu__feature-meta">
              <span class="campaign-chip campaign-chip--accent">${selectedRoute.chapter} Tier</span>
              <span class="campaign-chip campaign-chip--subtle">${hero.routeLabel}</span>
            </div>
            <div class="campaign-main-menu__feature-grid">
              <article class="campaign-main-menu__summary-card">
                <span>Objective</span>
                <strong>${selectedRoute.objective}</strong>
                <small>${selectedRoute.mechanicSummary}</small>
              </article>
              <article class="campaign-main-menu__summary-card">
                <span>Best Route Line</span>
                <strong>${formatBest(selectedRoute.bestTimeMs)}</strong>
                <small>${selectedRoute.nextTargetLabel}</small>
              </article>
            </div>
          </div>
          <div class="campaign-route-poster campaign-route-poster--hero" style="${getPosterStyle(
            hero.posterPrimaryColor,
            hero.posterSecondaryColor,
          )}">
            <span class="campaign-route-poster__eyebrow">${hero.posterBanner}</span>
            <strong>${hero.posterHook}</strong>
            <p>${hero.posterMotif}</p>
          </div>
        </section>

        <div class="campaign-main-menu__stage-grid">
          <article class="campaign-main-menu__summary-card campaign-main-menu__summary-card--orb">
            <span>Equipped Sphere</span>
            <div class="campaign-orb-preview campaign-orb-preview--compact" style="--skin-preview: ${hero.equippedSkinColor}; --trail-preview: ${hero.equippedTrailColor};"></div>
            <strong>${hero.equippedSkinName}</strong>
            <small>${hero.equippedTrailName} trail equipped. Open customization to swap shell identity without changing route tuning.</small>
            <em class="campaign-main-menu__summary-trace">Route Signal · ${selectedRoute.poster.banner}</em>
          </article>
          <article class="campaign-main-menu__summary-card">
            <span>Quick Start</span>
            <strong>Launch or practice the highlighted route immediately.</strong>
            <small>The campaign browser stays chapter-filtered so the deck never dumps every route at once.</small>
            <em class="campaign-main-menu__summary-trace">Ghost Bay · ${formatBest(selectedRoute.bestTimeMs)} · ${selectedRoute.nextTargetLabel}</em>
          </article>
          <article class="campaign-main-menu__summary-card">
            <span>Cabinet Status</span>
            <strong>${state.mainMenu.statusChips[0]}</strong>
            <small>${state.mainMenu.statusChips[1] ?? selectedRoute.rivalLabel}</small>
            <em class="campaign-main-menu__summary-trace">Cabinet Pulse · ${selectedRoute.mechanicSummary}</em>
          </article>
        </div>
      </article>
    </section>
  `;
}

function renderRouteBrowser(state: OverlayState): string {
  const selectedChapter = state.campaignBrowser?.activeChapter ?? getSelectedChapter(state);
  const chapterLevels = state.campaignLevels ?? state.levels.filter((level) => level.chapter === selectedChapter);
  const selectedLevel = chapterLevels.find((level) => level.selected) ?? chapterLevels[0];
  const hero = state.hero;
  const activeChapterState = state.campaignBrowser?.chapters.find((chapter) => chapter.active);
  const totalRoutes = state.levels.length;
  const unlockedRoutes = state.levels.filter((level) => level.unlocked).length;
  const clearedRoutes = state.levels.filter((level) => level.medal !== "none").length;
  const chapterOpenRoutes = chapterLevels.filter((level) => level.unlocked).length;
  const chapterClearedRoutes = chapterLevels.filter((level) => level.medal !== "none").length;
  const selectedRouteIndex = Math.max(
    0,
    chapterLevels.findIndex((level) => level.index === selectedLevel?.index),
  );
  const routeLabel = `Route ${String(selectedRouteIndex + 1).padStart(2, "0")}`;

  if (!selectedLevel || !hero) {
    return "";
  }

  return `
    <section class="campaign-route-browser">
      <aside class="campaign-route-browser__rail">
        <div class="campaign-route-browser__copy">
          <p class="campaign-section__eyebrow">Campaign Browser</p>
          <h3>${selectedChapter} Routes</h3>
          <p>${state.campaignBrowser?.summary ?? "Keep the chapter filter active so the cabinet browser stays focused instead of dumping the full route list at once."}</p>
        </div>

        <div class="campaign-route-browser__rail-strip">
          <article class="campaign-route-browser__rail-card">
            <span>Chapter Deck</span>
            <strong>${chapterLevels.length} routes visible</strong>
            <small>${activeChapterState?.summary ?? `${chapterOpenRoutes}/${chapterLevels.length} open`}</small>
          </article>
          <article class="campaign-route-browser__rail-card campaign-route-browser__rail-card--accent">
            <span>Cabinet Status</span>
            <strong>${unlockedRoutes} / ${totalRoutes} open</strong>
            <small>${clearedRoutes} cleared across the full cabinet</small>
          </article>
        </div>

        <nav class="campaign-route-browser__chapters" aria-label="Difficulty tiers">
          ${(state.campaignBrowser?.chapters ?? [])
            .map(
              (chapter) => `
                <button
                  class="campaign-route-browser__chapter${chapter.active ? " is-active" : ""}"
                  type="button"
                  data-action="${chapter.action}"
                  data-nav-id="action:${chapter.action}"
                  data-nav-scope="route-chapters"
                  ${chapter.active ? 'data-nav-scope-default="true"' : ""}
                  data-nav-down-scope="route-list"
                  data-nav-up-scope="tabs"
                >
                  <span>${chapter.label}</span>
                  <strong>${chapter.routeCount} routes</strong>
                  <small>${chapter.summary}</small>
                </button>
              `,
            )
            .join("")}
        </nav>

        <div class="campaign-route-browser__list">
          ${chapterLevels
            .map(
              (level, chapterIndex) => `
                <button
                  class="campaign-route-browser__route${level.selected ? " is-selected" : ""}${level.unlocked ? "" : " is-locked"}"
                  type="button"
                  data-level-index="${level.index}"
                  data-nav-id="route:${level.index}"
                  data-nav-scope="route-list"
                  data-nav-up-scope="route-chapters"
                  ${level.selected ? 'data-menu-default="true"' : ""}
                >
                  <div class="campaign-route-browser__route-copy">
                    <span>${selectedChapter} · Route ${String(chapterIndex + 1).padStart(2, "0")}</span>
                    <strong>${level.name}</strong>
                    <small>${level.tagline}</small>
                  </div>
                  <div class="campaign-route-browser__route-meta">
                    <strong class="medal-chip medal-chip--${level.medal}">${getMedalLabel(level.medal)}</strong>
                    <small>${level.unlocked ? `Best ${formatBest(level.bestTimeMs)}` : level.lockReason ?? "Locked"}</small>
                    <em>${level.unlocked ? `Goal ${level.nextTargetLabel}` : "Cabinet lock"}</em>
                  </div>
                </button>
              `,
            )
            .join("")}
        </div>
      </aside>

      <div class="campaign-route-browser__stage">
        ${renderPauseSnapshot(state)}
        <section class="campaign-route-browser__feature">
          <div class="campaign-route-browser__feature-copy">
            <p class="campaign-section__eyebrow">Route Deck</p>
            <h3>${selectedLevel.name}</h3>
            <p>${selectedLevel.tagline}</p>
            <div class="campaign-route-browser__feature-meta">
              <span class="campaign-chip campaign-chip--accent">${selectedChapter} Tier</span>
              <span class="campaign-chip campaign-chip--subtle">${routeLabel}</span>
              <span class="campaign-chip campaign-chip--subtle">${
                selectedLevel.unlocked ? "Route Online" : "Locked"
              }</span>
            </div>
            <div class="campaign-route-browser__feature-grid">
              <article class="campaign-route-browser__summary-card">
                <span>Objective</span>
                <strong>${selectedLevel.objective}</strong>
                <small>${selectedLevel.mechanicSummary}</small>
              </article>
              <article class="campaign-route-browser__summary-card">
                <span>Route Clock</span>
                <strong>${selectedLevel.estimatedTimeLabel}</strong>
                <small>${selectedLevel.nextTargetLabel}</small>
              </article>
            </div>
            <section class="campaign-medal-track">
              ${hero.medalTargets
                .map(
                  (target) => `
                    <article class="campaign-medal-step campaign-medal-step--${target.status}">
                      <span>${getMedalLabel(target.medal)}</span>
                      <strong>${target.timeLabel}</strong>
                    </article>
                  `,
                )
                .join("")}
            </section>
          </div>

          <div class="campaign-route-browser__feature-side">
            <article class="campaign-route-poster campaign-route-poster--hero" style="${getPosterStyle(
              selectedLevel.poster.primaryColor,
              selectedLevel.poster.secondaryColor,
            )}">
              <span class="campaign-route-poster__eyebrow">${selectedLevel.poster.banner}</span>
              <strong>${selectedLevel.poster.hook}</strong>
              <p>${selectedLevel.poster.motif}</p>
            </article>
            <article class="campaign-route-browser__summary-card campaign-route-browser__summary-card--signal">
              <span>Route Signal</span>
              <strong>${selectedLevel.unlocked ? "Ready for launch" : "Cabinet lock active"}</strong>
              <small>${
                selectedLevel.unlocked ? `Best ${formatBest(selectedLevel.bestTimeMs)}` : selectedLevel.lockReason ?? "Locked"
              }</small>
              <em class="campaign-route-browser__summary-trace">${
                selectedLevel.unlocked ? `Target · ${selectedLevel.nextTargetLabel}` : `Status · ${selectedLevel.chapter}`
              }</em>
            </article>
          </div>
        </section>

        <section class="campaign-route-browser__stage-grid">
          <article class="campaign-route-browser__summary-card">
            <span>Best Route Line</span>
            <strong>${selectedLevel.unlocked ? formatBest(selectedLevel.bestTimeMs) : "Locked"}</strong>
            <small>${
              selectedLevel.unlocked ? selectedLevel.nextTargetLabel : selectedLevel.lockReason ?? "Unlock required"
            }</small>
            <em class="campaign-route-browser__summary-trace">Clock Window · ${selectedLevel.estimatedTimeLabel}</em>
          </article>
          <article class="campaign-route-browser__summary-card">
            <span>Cabinet Rival</span>
            <strong>${selectedLevel.rivalLabel}</strong>
            <small>${selectedLevel.eggLabel}</small>
            <em class="campaign-route-browser__summary-trace">Pressure Deck · ${getMedalLabel(selectedLevel.medal)}</em>
          </article>
          <article class="campaign-route-browser__summary-card">
            <span>Chapter Status</span>
            <strong>${chapterOpenRoutes} / ${chapterLevels.length} open</strong>
            <small>${chapterClearedRoutes} cleared in ${selectedChapter}</small>
            <em class="campaign-route-browser__summary-trace">${
              activeChapterState?.summary ?? `${chapterOpenRoutes}/${chapterLevels.length} open`
            }</em>
          </article>
          <article class="campaign-route-browser__summary-card campaign-route-browser__summary-card--orb">
            <span>Equipped Sphere</span>
            <div class="campaign-orb-preview campaign-orb-preview--compact" style="--skin-preview: ${hero.equippedSkinColor}; --trail-preview: ${hero.equippedTrailColor};"></div>
            <strong>${hero.equippedSkinName}</strong>
            <small>${hero.equippedTrailName} trail armed for this route.</small>
            <em class="campaign-route-browser__summary-trace">Cabinet Open · ${unlockedRoutes}/${totalRoutes}</em>
          </article>
        </section>
      </div>
    </section>
  `;
}

function renderAccolades(state: OverlayState): string {
  const summary = state.accoladeSummary;

  return `
    <section class="campaign-section">
      <div class="campaign-section__header">
        <div>
          <p class="campaign-section__eyebrow">Cabinet Meta</p>
          <h3>Accolades and hidden eggs</h3>
        </div>
        <p>Track long-term completion pressure without cluttering the live run HUD.</p>
      </div>

      <section class="campaign-accolade-summary">
        <article class="campaign-stat campaign-stat--accent">
          <span>Hidden Eggs</span>
          <strong>${summary?.foundEggs ?? 0} / ${summary?.totalEggs ?? 0}</strong>
        </article>
        <article class="campaign-stat campaign-stat--success">
          <span>Accolades</span>
          <strong>${summary?.unlockedAchievements ?? 0} / ${summary?.totalAchievements ?? 0}</strong>
        </article>
      </section>

      <section class="campaign-achievement-grid">
        ${(state.achievements ?? [])
          .map(
            (achievement) => `
              <article class="campaign-achievement-card${achievement.unlocked ? " is-unlocked" : ""}">
                <span class="campaign-achievement-card__icon">${achievement.icon}</span>
                <div>
                  <h3>${achievement.name}</h3>
                  <p>${achievement.description}</p>
                </div>
                <strong>${achievement.unlocked ? "Unlocked" : "Locked"}</strong>
              </article>
            `,
          )
          .join("")}
      </section>
    </section>
  `;
}

function renderResultShowcase(state: OverlayState): string {
  const result = state.result;
  const selectedRoute = state.levels.find((level) => level.selected) ?? state.levels[0];
  const nextRoute =
    result?.runType === "campaign"
      ? (state.levels.find((level) => level.index === selectedRoute.index + 1) ??
          (result.nextLevelName
            ? state.levels.find((level) => level.name === result.nextLevelName)
            : undefined))
      : undefined;

  if (!result) {
    return "";
  }

  const statusCopy =
    result.runType === "practice"
      ? "Practice clear logged. Campaign medals and unlocks were left untouched."
      : result.unlockedNext && result.nextLevelName
        ? `Next route unlocked: ${result.nextLevelName}.`
        : result.isNewBest
          ? result.ghostSaved
            ? "New best recorded and the ghost line was updated."
            : "New best recorded."
          : "Campaign best still holds. Rerun the line for a tighter medal margin.";

  const skinUnlockToast =
    result.newlyUnlockedSkinNames.length > 0
      ? `
        <aside class="campaign-unlock-toast" aria-live="polite">
          <span class="campaign-unlock-toast__eyebrow">New Skin${result.newlyUnlockedSkinNames.length > 1 ? "s" : ""} Unlocked</span>
          <strong>${result.newlyUnlockedSkinNames.join(" · ")}</strong>
          <p>Open the Skins tab and equip your new sphere shell.</p>
        </aside>
      `
      : "";

  const achievementToast =
    result.newlyUnlockedAchievementNames.length > 0
      ? `
        <aside class="campaign-unlock-toast" aria-live="polite">
          <span class="campaign-unlock-toast__eyebrow">Accolade${result.newlyUnlockedAchievementNames.length > 1 ? "s" : ""} Unlocked</span>
          <strong>${result.newlyUnlockedAchievementNames.join(" · ")}</strong>
          <p>The cabinet board has new meta progress logged.</p>
        </aside>
      `
      : "";

  const ceremonyHighlights = [
    result.medal !== "none" ? `${getMedalLabel(result.medal)} secured` : "Clear logged",
    result.isNewBest ? "New best" : null,
    result.ghostSaved ? "Ghost updated" : null,
    result.rivalStatus === "ahead" ? `Beat ${result.rivalName}` : null,
    result.newlyUnlockedSkinNames.length > 0
      ? `${result.newlyUnlockedSkinNames.length} shell${result.newlyUnlockedSkinNames.length > 1 ? "s" : ""}`
      : null,
    result.newlyUnlockedAchievementNames.length > 0
      ? `${result.newlyUnlockedAchievementNames.length} accolade${result.newlyUnlockedAchievementNames.length > 1 ? "s" : ""}`
      : null,
    result.newlyFoundEggLabels.length > 0
      ? `${result.newlyFoundEggLabels.length} hidden egg${result.newlyFoundEggLabels.length > 1 ? "s" : ""}`
      : null,
  ].filter((value): value is string => value !== null);

  const ceremonyTitle =
    result.runType === "practice"
      ? "Practice line closed clean."
      : result.medal === "ultra"
        ? "Ultra route secured."
        : result.isNewBest && result.rivalStatus === "ahead"
          ? `New best. ${result.rivalName} is behind.`
          : result.isNewBest
            ? "New best secured."
            : result.rivalStatus === "ahead"
              ? `${result.rivalName} was beaten.`
              : "Run locked to the cabinet.";

  const ceremonyCopy =
    result.runType === "practice"
      ? "Use the data pass, keep the pressure off, and drill the next section immediately."
      : result.rivalStatus === "ahead"
        ? `This line is now ahead of ${result.rivalName}. Push the next medal or package the ghost for another device.`
        : result.nextTargetMedal
          ? `The next pressure point is ${getMedalLabel(result.nextTargetMedal)}. Trim the line or move on while the route is still warm.`
          : "The route already holds the top medal. Share the ghost or hunt a cleaner line anyway.";

  const resultStatusLine =
    result.runType === "practice"
      ? "Practice route complete. Campaign saves were left untouched."
      : result.unlockedNext && result.nextLevelName
        ? `${result.nextLevelName} is ready in the next cabinet slot.`
        : result.nextTargetMedal
          ? `${getMedalLabel(result.nextTargetMedal)} pace is the next pressure target.`
          : "Top medal is already secured on this route.";

  const nextActionTitle =
    result.runType === "practice"
      ? "Keep drilling checkpoints"
      : result.unlockedNext && result.nextLevelName
        ? `Load ${result.nextLevelName}`
        : result.nextTargetMedal
          ? `Chase ${getMedalLabel(result.nextTargetMedal)}`
          : "Share the ghost";

  const nextActionDetail =
    result.runType === "practice"
      ? "Stay off the campaign ladder and use the current checkpoint to tighten the section immediately."
      : result.unlockedNext && result.nextLevelName
        ? "The next route is already unlocked. Keep momentum and move forward while the line is warm."
        : result.nextTargetMedal
          ? `The next real gain is ${getMedalLabel(result.nextTargetMedal)} pace. Trim the route instead of idling in the menu.`
          : "This route already holds the top medal. Export or race the ghost to keep pressure on the cabinet.";

  const rivalryTitle =
    result.rivalDeltaMs === null
      ? "Cabinet rival unlogged"
      : result.rivalStatus === "ahead"
        ? `${result.rivalName} behind`
        : result.rivalStatus === "behind"
          ? `${result.rivalName} ahead`
          : `${result.rivalName} tied`;

  const rivalryDetail =
    result.rivalDeltaMs === null
      ? "No rival delta is logged yet. Set a cleaner best and the cabinet pressure will populate."
      : result.rivalStatus === "ahead"
        ? `Current line stands ${formatTime(Math.abs(result.rivalDeltaMs))} ahead of ${result.rivalName}.`
        : result.rivalStatus === "behind"
          ? `Current line trails by ${formatTime(result.rivalDeltaMs)}.`
          : `Current line is dead even with ${result.rivalName}.`;

  const progressionTitle =
    result.nextTargetMedal === null
      ? "Top medal secured"
      : `${getMedalLabel(result.nextTargetMedal)} remains`;

  const progressionDetail =
    result.nextTargetTimeMs === null
      ? "The remaining progression pressure is cabinet rivalry, cleaner ghosts, and hidden-route mastery."
      : `${formatDelta(result.nextTargetDeltaMs)} to ${formatTime(result.nextTargetTimeMs)}.`;

  const medalRanks = {
    none: 0,
    bronze: 1,
    silver: 2,
    gold: 3,
    ultra: 4,
  } as const;

  const medalLadder = (["bronze", "silver", "gold", "ultra"] as const).map((medal) => ({
    medal,
    status:
      medalRanks[result.medal] >= medalRanks[medal]
        ? "earned"
        : result.nextTargetMedal === medal
          ? "next"
          : "locked",
  }));

  const nextRouteShowcase =
    result.runType === "campaign" && result.unlockedNext && nextRoute
      ? `
        <section class="campaign-results-next">
          <article
            class="campaign-route-poster campaign-results-next__poster"
            style="${getPosterStyle(nextRoute.poster.primaryColor, nextRoute.poster.secondaryColor)}"
          >
            <span class="campaign-route-poster__eyebrow">${nextRoute.poster.banner}</span>
            <strong>${nextRoute.poster.hook}</strong>
            <p>${nextRoute.poster.motif}</p>
          </article>
          <div class="campaign-results-next__copy">
            <p class="campaign-section__eyebrow">${
              result.newlyUnlockedChapterNames.length > 0 ? "Chapter Promotion" : "Next Route Online"
            }</p>
            <h3>${nextRoute.name}</h3>
            <p>${nextRoute.tagline}</p>
            <div class="campaign-results-chips">
              <span class="campaign-results-chip">${nextRoute.chapter} Tier</span>
              <span class="campaign-results-chip">Route ${String(nextRoute.index + 1).padStart(2, "0")}</span>
              <span class="campaign-results-chip">${
                result.newlyUnlockedChapterNames.length > 0
                  ? `${result.newlyUnlockedChapterNames.join(" · ")} open`
                  : "Cabinet lane online"
              }</span>
            </div>
            <div class="campaign-results-next__grid">
              <article class="campaign-results-next__card">
                <span>Objective</span>
                <strong>${nextRoute.objective}</strong>
                <p>${nextRoute.mechanicSummary}</p>
              </article>
              <article class="campaign-results-next__card">
                <span>Opening Medal</span>
                <strong>${nextRoute.nextTargetLabel}</strong>
                <p>${nextRoute.estimatedTimeLabel} clear window</p>
              </article>
              <article class="campaign-results-next__card">
                <span>Cabinet Gate</span>
                <strong>${
                  result.newlyUnlockedChapterNames.length > 0
                    ? `${result.newlyUnlockedChapterNames.join(" · ")} promoted`
                    : "Route ladder advanced"
                }</strong>
                <p>Launch the new route immediately while the medal ladder and route read are still fresh.</p>
              </article>
            </div>
          </div>
        </section>
      `
      : "";

  const splitReport =
    result.splits.length > 0
      ? `
        <section class="campaign-results-splits">
          <div class="campaign-results-splits__header">
            <div>
              <span class="campaign-section__eyebrow">Sector Report</span>
              <h4>Checkpoint and finish splits</h4>
            </div>
            <p>${
              result.runType === "practice"
                ? "Practice still logs sector timing so you can tighten the route without touching campaign progression."
                : "Checkpoint locks now pay off as real split reads, with ghost pressure when a reference line is loaded."
            }</p>
          </div>
          <div class="campaign-results-splits__grid">
            ${renderSplitCards(result.splits)}
          </div>
        </section>
      `
      : "";

  return `
    <section class="campaign-results-stage">
      <article
        class="campaign-results-marquee campaign-results-marquee--${result.medal}"
        style="${getPosterStyle(selectedRoute.poster.primaryColor, selectedRoute.poster.secondaryColor)}"
      >
        <div class="campaign-results-marquee__poster">
          <span>${selectedRoute.poster.banner}</span>
          <strong>${selectedRoute.poster.hook}</strong>
        </div>
        <span class="campaign-results-marquee__eyebrow">${
          result.runType === "practice" ? "Practice Route" : "Route Finish"
        }</span>
        <strong class="campaign-results-marquee__time">${formatTime(result.timeMs)}</strong>
        <small class="campaign-results-marquee__route">${state.result?.levelName}</small>
        <div class="campaign-results-marquee__medal">
          <span>Medal</span>
          <strong>${getMedalLabel(result.medal)}</strong>
        </div>
        <div class="campaign-results-marquee__stamp">${
          result.runType === "practice"
            ? "Practice"
            : result.isNewBest
              ? "New Best"
              : result.rivalStatus === "ahead"
                ? "Rival Down"
                : "Clear Logged"
        }</div>
        <div class="campaign-results-marquee__grid">
          <article>
            <span>Vs Best</span>
            <strong>${formatDelta(result.deltaToPreviousBestMs)}</strong>
          </article>
          <article>
            <span>Rival</span>
            <strong>${
              result.rivalDeltaMs === null
                ? "Unlogged"
                : result.rivalStatus === "ahead"
                  ? `-${formatTime(Math.abs(result.rivalDeltaMs))}`
                  : result.rivalStatus === "behind"
                    ? `+${formatTime(result.rivalDeltaMs)}`
                    : "Even"
            }</strong>
          </article>
          <article>
            <span>Clock</span>
            <strong>${result.timeBonusesSavedMs > 0 ? formatTime(result.timeBonusesSavedMs) : "--"}</strong>
          </article>
          <article>
            <span>Cores</span>
            <strong>${result.pickupsCollected}/${result.pickupsTotal}</strong>
          </article>
        </div>
        <p class="campaign-results-marquee__summary">${selectedRoute.poster.motif}. ${resultStatusLine}</p>
      </article>

      <div class="campaign-results-copy">
        <p class="campaign-section__eyebrow">Route Summary</p>
        <h3>${state.result?.levelName}</h3>
        <p>${statusCopy}</p>
        <section class="campaign-results-ribbon campaign-results-ribbon--${result.medal}">
          <span>${result.runType === "practice" ? "Training Pass" : "Cabinet Verdict"}</span>
          <strong>${ceremonyTitle}</strong>
          <p>${ceremonyCopy}</p>
        </section>
        <section class="campaign-results-callouts">
          <article class="campaign-results-callout campaign-results-callout--accent">
            <span>Immediate Next</span>
            <strong>${nextActionTitle}</strong>
            <p>${nextActionDetail}</p>
          </article>
          <article class="campaign-results-callout campaign-results-callout--${
            result.rivalStatus === "ahead" ? "success" : result.rivalStatus === "behind" ? "warning" : "neutral"
          }">
            <span>Cabinet Rival</span>
            <strong>${rivalryTitle}</strong>
            <p>${rivalryDetail}</p>
          </article>
          <article class="campaign-results-callout campaign-results-callout--${
            result.nextTargetMedal === null ? "success" : "warning"
          }">
            <span>Progression</span>
            <strong>${progressionTitle}</strong>
            <p>${progressionDetail}</p>
          </article>
        </section>
        ${splitReport}
        <section class="campaign-results-ladder">
          ${medalLadder
            .map(
              (entry) => `
                <article class="campaign-results-ladder__step campaign-results-ladder__step--${entry.status}">
                  <span>${getMedalLabel(entry.medal)}</span>
                  <strong>${
                    entry.status === "earned"
                      ? "Secured"
                      : entry.status === "next"
                        ? "Next"
                        : "Locked"
                  }</strong>
                </article>
              `,
            )
            .join("")}
        </section>
        <section class="campaign-results-hero campaign-results-hero--${result.medal}">
          <div>
            <span class="campaign-results-hero__eyebrow">Scene Read</span>
            <strong>${ceremonyTitle}</strong>
            <p>${selectedRoute.poster.hook} ${statusCopy}</p>
          </div>
          <div class="campaign-results-chips">
            ${ceremonyHighlights
              .map(
                (entry) => `
                  <span class="campaign-results-chip">${entry}</span>
                `,
              )
              .join("")}
            </div>
        </section>
        ${skinUnlockToast}
        ${achievementToast}
        ${nextRouteShowcase}

       <div class="campaign-results-grid">
          <article class="campaign-stat campaign-stat--success">
            <span>Campaign Best</span>
            <strong>${formatTime(result.bestTimeMs)}</strong>
          </article>
          <article class="campaign-stat campaign-stat--${getResultDeltaTone(result.deltaToPreviousBestMs)}">
            <span>Vs Previous</span>
            <strong>${formatDelta(result.deltaToPreviousBestMs)}</strong>
          </article>
          <article class="campaign-stat campaign-stat--${
            result.nextTargetMedal ? "warning" : "success"
          }">
            <span>${result.nextTargetMedal ? `Next ${getMedalLabel(result.nextTargetMedal)}` : "Top Medal"}</span>
            <strong>${
              result.nextTargetTimeMs === null
                ? "Ultra secured"
                : `${formatDelta(result.nextTargetDeltaMs)} to ${formatTime(result.nextTargetTimeMs)}`
            }</strong>
          </article>
          <article class="campaign-stat campaign-stat--neutral">
            <span>Penalty Time</span>
            <strong>${result.penaltyMs > 0 ? formatTime(result.penaltyMs) : "Clean"}</strong>
          </article>
          <article class="campaign-stat campaign-stat--neutral">
            <span>Clock Savings</span>
            <strong>${result.timeBonusesSavedMs > 0 ? formatTime(result.timeBonusesSavedMs) : "--"}</strong>
          </article>
          <article class="campaign-stat campaign-stat--neutral">
            <span>Flow Cores</span>
            <strong>${result.pickupsCollected} / ${result.pickupsTotal}</strong>
          </article>
          <article class="campaign-stat campaign-stat--neutral">
            <span>Hidden Eggs</span>
            <strong>${
              result.newlyFoundEggLabels.length > 0
                ? result.newlyFoundEggLabels.join(" · ")
                : `${result.eggsFoundOnRoute} / ${result.eggsTotalOnRoute} logged`
            }</strong>
          </article>
          <article class="campaign-stat campaign-stat--neutral">
            <span>Ghost Status</span>
            <strong>${result.ghostSaved ? "Updated" : result.savedToCampaign ? "Standing" : "Practice"}</strong>
          </article>
          <article class="campaign-stat campaign-stat--${
            result.rivalStatus === "ahead" ? "success" : result.rivalStatus === "behind" ? "negative" : "neutral"
          }">
            <span>Rival Delta</span>
            <strong>${
              result.rivalDeltaMs === null
                ? "Unlogged"
                : result.rivalStatus === "ahead"
                  ? `-${formatTime(Math.abs(result.rivalDeltaMs))}`
                  : result.rivalStatus === "behind"
                    ? `+${formatTime(result.rivalDeltaMs)}`
                    : "Even"
            }</strong>
          </article>
          <article class="campaign-stat campaign-stat--neutral">
            <span>Chapter Gates</span>
            <strong>${
              result.newlyUnlockedChapterNames.length > 0
                ? result.newlyUnlockedChapterNames.join(" · ")
                : "No new chapter unlock"
            }</strong>
          </article>
        </div>
      </div>
    </section>
  `;
}

function renderNotice(state: OverlayState): string {
  if (!state.notice) {
    return "";
  }

  return `
    <aside class="campaign-inline-notice campaign-inline-notice--${state.notice.tone}">
      ${state.notice.message}
    </aside>
  `;
}

function renderStaging(state: OverlayState): string {
  if (!state.staging?.visible) {
    return "";
  }

  return `
    <aside class="campaign-staging" aria-live="polite">
      <div class="campaign-staging__copy">
        <p class="campaign-section__eyebrow">${state.staging.eyebrow}</p>
        <h3>${state.staging.title}</h3>
        <p>${state.staging.detail}</p>
      </div>
      <div class="campaign-staging__grid">
        ${state.staging.chips
          .map(
            (chip) => `
              <article class="campaign-staging__chip">
                <span>${chip.label}</span>
                <strong>${chip.value}</strong>
              </article>
            `,
          )
          .join("")}
      </div>
    </aside>
  `;
}

function renderCompetition(state: OverlayState): string {
  return `
    <section class="campaign-section">
      <div class="campaign-section__header">
        <div>
          <p class="campaign-section__eyebrow">Competition Deck</p>
          <h3>Ghosts, rivals, and medal pressure</h3>
        </div>
        <p>Review the loaded ghost, the cabinet rival, and the current medal ladder before you launch.</p>
      </div>

      <div class="campaign-results-grid">
        ${(state.competitionCards ?? [])
          .map(
            (card) => `
              <article class="campaign-stat campaign-stat--${card.tone}">
                <span>${card.title}</span>
                <strong>${card.value}</strong>
                <p>${card.detail}</p>
              </article>
            `,
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderMultiplayer(): string {
  return `
    <section class="campaign-section">
      <div class="campaign-section__header">
        <div>
          <p class="campaign-section__eyebrow">Multiplayer Staging</p>
          <h3>Live race play is still in production</h3>
        </div>
        <p>Use this shell as the future lane for race rooms and gem-hunt style modes while the async rivalry deck carries the cabinet pressure.</p>
      </div>

      <div class="campaign-results-grid">
        <article class="campaign-stat campaign-stat--warning">
          <span>Status</span>
          <strong>Prototype Only</strong>
          <p>Real-time multiplayer and matchmaking are not wired into this build yet.</p>
        </article>
        <article class="campaign-stat campaign-stat--accent">
          <span>Available Today</span>
          <strong>Ghost Competition</strong>
          <p>Cabinet rivals, ghost imports, and live delta pressure are already active in the competition deck.</p>
        </article>
        <article class="campaign-stat campaign-stat--neutral">
          <span>Planned Modes</span>
          <strong>Race · Gem Hunt · Battle</strong>
          <p>This screen is reserved for the future lobby, room selection, and mode routing flow.</p>
        </article>
      </div>
    </section>
  `;
}

function renderSettings(state: OverlayState): string {
  return `
    <section class="campaign-section">
      <div class="campaign-section__header">
        <div>
          <p class="campaign-section__eyebrow">Gameplay Settings</p>
          <h3>Readable by default</h3>
        </div>
        <p>Put infrequent information here so the run itself stays visible.</p>
      </div>

      <section class="settings-panel">
        ${(state.settingsGroups ?? [])
          .map(
            (group) => `
              <article class="settings-group">
                <h3>${group.title}</h3>
                <ul class="settings-list">
                  ${group.items.map((item) => `<li>${item}</li>`).join("")}
                </ul>
              </article>
            `,
          )
          .join("")}
        ${(state.settingsActions ?? [])
          .map(
            (setting) => `
              <article class="settings-toggle-card">
                <div>
                  <h3>${setting.label}</h3>
                  <p>${setting.description}</p>
                </div>
                <button class="campaign-button" type="button" data-action="${setting.action}">
                  ${setting.valueLabel}
                </button>
              </article>
            `,
          )
          .join("")}
      </section>
    </section>
  `;
}

function renderSkins(state: OverlayState): string {
  const skins = state.skins ?? [];
  const trails = state.trails ?? [];
  const selectedSkin = skins.find((skin) => skin.selected) ?? skins.find((skin) => skin.equipped) ?? skins[0];
  const selectedTrail = trails.find((trail) => trail.selected) ?? trails.find((trail) => trail.equipped) ?? trails[0];

  if (!selectedSkin || !selectedTrail) {
    return "";
  }

  const collectionOrder = ["Stock", "Clear", "Medal", "Archive", "Mastery"];
  const groupedSkinCollections = collectionOrder
    .map((collection) => ({
      collection,
      skins: skins.filter((skin) => skin.collection === collection),
    }))
    .filter((group) => group.skins.length > 0);
  const groupedTrailCollections = collectionOrder
    .map((collection) => ({
      collection,
      trails: trails.filter((trail) => trail.collection === collection),
    }))
    .filter((group) => group.trails.length > 0);

  return `
    <section class="campaign-section campaign-section--garage">
      <div class="campaign-section__header">
        <div>
          <p class="campaign-section__eyebrow">Sphere Garage</p>
          <h3>Shells, trails, and unlock pressure</h3>
        </div>
        <p>Marble Blast Ultra treated the marble like a player identity. This garage now splits shell and trail channels so cosmetics feel like a loadout instead of one flat unlock grid.</p>
      </div>

      <section class="garage-layout">
        <article class="garage-showcase">
          <div class="garage-showcase__copy">
            <div class="garage-showcase__chips">
              <span class="campaign-chip campaign-chip--accent">${selectedSkin.collection} · ${selectedSkin.rarity}</span>
              <span class="campaign-chip campaign-chip--subtle">${selectedTrail.collection} · ${selectedTrail.rarity}</span>
            </div>
            <h4>${selectedSkin.name}</h4>
            <p>${selectedSkin.description}</p>
            <p class="garage-showcase__trail-copy">${selectedTrail.name} trail: ${selectedTrail.description}</p>
          </div>

          <div class="garage-orb-stage" style="--skin-preview: ${selectedSkin.previewColor}; --skin-emissive: ${selectedSkin.emissiveColor}; --skin-glow: ${selectedSkin.glowColor}; --trail-preview: ${selectedTrail.previewColor}; --trail-accent: ${selectedTrail.accentColor};">
            <div class="garage-orb-stage__halo"></div>
            <div class="garage-orb-stage__orb"></div>
            <div class="garage-orb-stage__ring garage-orb-stage__ring--outer"></div>
            <div class="garage-orb-stage__ring garage-orb-stage__ring--inner"></div>
            <div class="garage-orb-stage__trail-ring garage-orb-stage__trail-ring--outer"></div>
            <div class="garage-orb-stage__trail-ring garage-orb-stage__trail-ring--inner"></div>
          </div>

          <div class="garage-showcase__facts">
            <article class="garage-fact-card">
              <span>Finish</span>
              <strong>${selectedSkin.finishLabel}</strong>
            </article>
            <article class="garage-fact-card">
              <span>Pattern</span>
              <strong>${selectedSkin.patternLabel}</strong>
            </article>
            <article class="garage-fact-card">
              <span>Shell Effect</span>
              <strong>${selectedSkin.effectLabel}</strong>
            </article>
            <article class="garage-fact-card">
              <span>Trail Style</span>
              <strong>${selectedTrail.styleLabel}</strong>
            </article>
            <article class="garage-fact-card">
              <span>Trail Cadence</span>
              <strong>${selectedTrail.cadenceLabel}</strong>
            </article>
          </div>

          <div class="garage-status-stack">
            <article class="garage-status-card${selectedSkin.unlocked ? "" : " is-locked"}">
              <span>${selectedSkin.unlocked ? "Shell Ready" : "Shell Unlock Pressure"}</span>
              <strong>${selectedSkin.unlocked ? selectedSkin.unlockLabel : "Locked"}</strong>
              <p>${selectedSkin.progressLabel}</p>
            </article>
            <article class="garage-status-card${selectedTrail.unlocked ? "" : " is-locked"}">
              <span>${selectedTrail.unlocked ? "Trail Ready" : "Trail Unlock Pressure"}</span>
              <strong>${selectedTrail.unlocked ? selectedTrail.unlockLabel : "Locked"}</strong>
              <p>${selectedTrail.progressLabel}</p>
            </article>
          </div>
        </article>

        <div class="garage-libraries">
          <section class="garage-library">
            <header class="garage-library__header">
              <div>
                <p class="campaign-section__eyebrow">Shell Library</p>
                <h4>Body shells</h4>
              </div>
              <span class="campaign-chip campaign-chip--subtle">${skins.filter((skin) => skin.unlocked).length} / ${skins.length} open</span>
            </header>

            ${groupedSkinCollections
            .map(
              (group) => `
                <section class="garage-collection-group">
                  <header class="garage-collection-group__header">
                    <div>
                      <p class="campaign-section__eyebrow">${group.collection}</p>
                      <h4>${group.collection} shells</h4>
                    </div>
                    <span class="campaign-chip campaign-chip--subtle">${group.skins.filter((skin) => skin.unlocked).length} / ${group.skins.length} open</span>
                  </header>
                  <div class="garage-skin-strip">
                    ${group.skins
                      .map(
                        (skin) => `
                            <button
                              class="skin-card${skin.unlocked ? "" : " is-locked"}${skin.equipped ? " is-equipped" : ""}${skin.selected ? " is-selected" : ""}"
                              type="button"
                              data-skin-id="${skin.id}"
                              data-nav-id="skin:${skin.id}"
                              data-nav-scope="garage-shells"
                              data-nav-right-scope="garage-trails"
                              data-nav-up-scope="tabs"
                              ${skin.selected ? 'data-menu-default="true"' : ""}
                            >
                            <div class="skin-card__preview" style="--skin-preview: ${skin.previewColor}; --skin-emissive: ${skin.emissiveColor}; --skin-glow: ${skin.glowColor};">
                              <span class="skin-card__rarity">${skin.rarity}</span>
                            </div>
                            <div class="skin-card__header">
                              <h3>${skin.name}</h3>
                              <strong>${skin.statusLabel}</strong>
                            </div>
                            <div class="skin-card__facts">
                              <small>${skin.finishLabel}</small>
                              <small>${skin.effectLabel}</small>
                            </div>
                            <p>${skin.description}</p>
                            <small>${skin.progressLabel}</small>
                          </button>
                        `,
                      )
                      .join("")}
                  </div>
                </section>
              `,
            )
            .join("")}
          </section>

          <section class="garage-library">
            <header class="garage-library__header">
              <div>
                <p class="campaign-section__eyebrow">Trail Library</p>
                <h4>Wake effects</h4>
              </div>
              <span class="campaign-chip campaign-chip--subtle">${trails.filter((trail) => trail.unlocked).length} / ${trails.length} open</span>
            </header>

            ${groupedTrailCollections
              .map(
                (group) => `
                  <section class="garage-collection-group">
                    <header class="garage-collection-group__header">
                      <div>
                        <p class="campaign-section__eyebrow">${group.collection}</p>
                        <h4>${group.collection} trails</h4>
                      </div>
                      <span class="campaign-chip campaign-chip--subtle">${group.trails.filter((trail) => trail.unlocked).length} / ${group.trails.length} open</span>
                    </header>
                    <div class="garage-trail-strip">
                      ${group.trails
                        .map(
                          (trail) => `
                            <button
                              class="trail-card${trail.unlocked ? "" : " is-locked"}${trail.equipped ? " is-equipped" : ""}${trail.selected ? " is-selected" : ""}"
                              type="button"
                              data-trail-id="${trail.id}"
                              data-nav-id="trail:${trail.id}"
                              data-nav-scope="garage-trails"
                              data-nav-left-scope="garage-shells"
                              data-nav-up-scope="tabs"
                              ${trail.selected ? 'data-menu-default="true"' : ""}
                            >
                              <div class="trail-card__preview" style="--trail-preview: ${trail.previewColor}; --trail-accent: ${trail.accentColor};">
                                <span class="trail-card__rarity">${trail.rarity}</span>
                              </div>
                              <div class="trail-card__header">
                                <h3>${trail.name}</h3>
                                <strong>${trail.statusLabel}</strong>
                              </div>
                              <div class="trail-card__facts">
                                <small>${trail.styleLabel}</small>
                                <small>${trail.cadenceLabel}</small>
                              </div>
                              <p>${trail.description}</p>
                              <small>${trail.progressLabel}</small>
                            </button>
                          `,
                        )
                        .join("")}
                    </div>
                  </section>
                `,
              )
              .join("")}
          </section>
        </div>
      </section>
    </section>
  `;
}

export function createCampaignOverlay(
  root: HTMLElement,
  actions: OverlayActions,
): CampaignOverlayController {
  let focusedKey: string | null = null;
  let focusedElement: HTMLElement | null = null;
  let lastView: OverlayState["view"] | null = null;
  let lastMode: OverlayState["mode"] | null = null;

  const getFocusableElements = () =>
    [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
      (element) => !element.hasAttribute("disabled"),
    );

  const getNavKey = (element: HTMLElement | null) => element?.dataset.navId ?? null;
  const getNavScope = (element: HTMLElement | null) => element?.dataset.navScope ?? null;
  const getDirectionalScope = (
    element: HTMLElement | null,
    direction: "up" | "down" | "left" | "right",
  ) => {
    if (!element) {
      return null;
    }

    switch (direction) {
      case "up":
        return element.dataset.navUpScope ?? null;
      case "down":
        return element.dataset.navDownScope ?? null;
      case "left":
        return element.dataset.navLeftScope ?? null;
      case "right":
        return element.dataset.navRightScope ?? null;
    }
  };

  const clearFocusedElement = () => {
    if (focusedElement) {
      delete focusedElement.dataset.navFocus;
    }
    focusedElement = null;
  };

  const setFocusedElement = (element: HTMLElement | null) => {
    clearFocusedElement();

    if (!element) {
      focusedKey = null;
      return;
    }

    focusedElement = element;
    focusedKey = getNavKey(element);
    element.dataset.navFocus = "true";
    element.focus({ preventScroll: true });
    element.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  };

  const syncFocusedElement = () => {
    const focusable = getFocusableElements();

    if (focusable.length === 0) {
      setFocusedElement(null);
      return;
    }

    const exactMatch = focusedKey
      ? focusable.find((element) => getNavKey(element) === focusedKey) ?? null
      : null;
    const defaultTarget =
      focusable.find((element) => element.dataset.menuDefault === "true") ?? focusable[0];

    setFocusedElement(exactMatch ?? defaultTarget);
  };

  const getCenter = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  };

  const pickBestDirectionalCandidate = (
    current: HTMLElement,
    candidates: HTMLElement[],
    direction: "up" | "down" | "left" | "right",
  ) => {
    const currentCenter = getCenter(current);
    let best: { element: HTMLElement; score: number } | null = null;

    for (const candidate of candidates) {
      if (candidate === current) {
        continue;
      }

      const candidateCenter = getCenter(candidate);
      const dx = candidateCenter.x - currentCenter.x;
      const dy = candidateCenter.y - currentCenter.y;

      if (direction === "up" && dy >= -4) {
        continue;
      }

      if (direction === "down" && dy <= 4) {
        continue;
      }

      if (direction === "left" && dx >= -4) {
        continue;
      }

      if (direction === "right" && dx <= 4) {
        continue;
      }

      const primary = Math.abs(direction === "left" || direction === "right" ? dx : dy);
      const secondary = Math.abs(direction === "left" || direction === "right" ? dy : dx);
      const score = primary + secondary * 0.38;

      if (!best || score < best.score) {
        best = {
          element: candidate,
          score,
        };
      }
    }

    if (best) {
      return best.element;
    }

    return null;
  };

  const findDefaultInScope = (scope: string, focusable: HTMLElement[]) => {
    const scoped = focusable.filter((element) => getNavScope(element) === scope);

    if (scoped.length === 0) {
      return null;
    }

    return (
      scoped.find((element) => element.dataset.navScopeDefault === "true") ??
      scoped.find((element) => element.dataset.menuDefault === "true") ??
      scoped[0]
    );
  };

  const pickDirectionalCandidate = (
    current: HTMLElement,
    direction: "up" | "down" | "left" | "right",
  ) => {
    const focusable = getFocusableElements();

    if (focusable.length === 0) {
      return null;
    }

    const currentScope = getNavScope(current);
    const scopedFocusable = currentScope
      ? focusable.filter((element) => getNavScope(element) === currentScope)
      : focusable;
    const scopedCandidate = pickBestDirectionalCandidate(current, scopedFocusable, direction);

    if (scopedCandidate) {
      return scopedCandidate;
    }

    const targetScope = getDirectionalScope(current, direction);
    if (targetScope) {
      const targetedFocusable = focusable.filter((element) => getNavScope(element) === targetScope);
      const targetedCandidate =
        findDefaultInScope(targetScope, focusable) ??
        pickBestDirectionalCandidate(current, targetedFocusable, direction);

      if (targetedCandidate) {
        return targetedCandidate;
      }
    }

    if (currentScope) {
      return null;
    }

    const currentIndex = focusable.indexOf(current);
    if (currentIndex === -1) {
      return focusable[0];
    }

    if (direction === "up" || direction === "left") {
      return focusable[(currentIndex - 1 + focusable.length) % focusable.length];
    }

    return focusable[(currentIndex + 1) % focusable.length];
  };

  root.addEventListener("click", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    const focusable = target.closest<HTMLElement>(FOCUSABLE_SELECTOR);

    if (focusable && !focusable.hasAttribute("disabled")) {
      setFocusedElement(focusable);
    }

    const action = target.closest<HTMLElement>("[data-action]")?.dataset.action as
      | OverlayAction
      | undefined;

    if (action) {
      actions.onAction(action);
      return;
    }

    const levelIndexValue = target.closest<HTMLElement>("[data-level-index]")?.dataset.levelIndex;

    if (levelIndexValue) {
      actions.onSelectLevel(Number(levelIndexValue));
      return;
    }

    const skinId = target.closest<HTMLElement>("[data-skin-id]")?.dataset.skinId;

    if (skinId) {
      actions.onSelectSkin(skinId);
      return;
    }

    const trailId = target.closest<HTMLElement>("[data-trail-id]")?.dataset.trailId;

    if (trailId) {
      actions.onSelectTrail(trailId);
    }
  });

  root.addEventListener("focusin", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    const focusable = target.closest<HTMLElement>(FOCUSABLE_SELECTOR);

    if (focusable && !focusable.hasAttribute("disabled")) {
      setFocusedElement(focusable);
    }
  });

  return {
    update(state) {
      root.className = `campaign-overlay campaign-overlay--${state.mode} campaign-overlay--${state.view}${
        state.visible ? "" : " is-hidden"
      }`;

      if (!state.visible) {
        clearFocusedElement();
        lastView = null;
        lastMode = null;
        root.innerHTML = "";
        return;
      }

      const viewChanged = lastView !== state.view || lastMode !== state.mode;
      lastView = state.view;
      lastMode = state.mode;

      if (viewChanged) {
        focusedKey = null;
      }

      const overviewMarkup =
        state.mode === "results" && state.view === "routes"
          ? `${renderResultShowcase(state)}${renderRouteBrowser(state)}`
          : state.view === "main"
            ? renderMainMenu(state)
            : renderRouteBrowser(state);

      const contentMarkup =
        state.view === "settings"
          ? renderSettings(state)
          : state.view === "competition"
            ? renderCompetition(state)
          : state.view === "multiplayer"
            ? renderMultiplayer()
          : state.view === "skins"
            ? renderSkins(state)
            : state.view === "accolades"
              ? renderAccolades(state)
              : overviewMarkup;
      const showHeader = !(state.mode === "title" && state.view === "main");
      const stagingVisible = state.staging?.visible ?? false;

      root.innerHTML = `
        <div class="campaign-overlay__scrim"></div>
        <section class="campaign-panel${stagingVisible ? " is-staging" : ""}" aria-busy="${stagingVisible}">
          ${
            showHeader
              ? `
                <header class="campaign-panel__header">
                  <div>
                    <p class="campaign-panel__eyebrow">${
                      state.mode === "results"
                        ? state.result?.runType === "practice"
                          ? "Practice Complete"
                          : "Run Complete"
                        : state.mode === "pause"
                          ? "Run Paused"
                          : "Arcade Menu"
                    }</p>
                    <h2>${state.headline}</h2>
                    <p>${state.subtitle}</p>
                  </div>
                  ${renderTabs(state)}
                </header>
              `
              : ""
          }

          <div class="campaign-body">
            ${contentMarkup}
          </div>

          ${renderStaging(state)}
          ${renderNotice(state)}

          <footer class="campaign-actions">
            <button class="campaign-button campaign-button--primary" type="button" data-action="${
              state.primaryAction.action
            }" data-nav-id="action:${state.primaryAction.action}" data-nav-scope="footer-actions"${
              stagingVisible ? " disabled" : ""
            }>
              ${state.primaryAction.label}
            </button>
            ${state.secondaryActions
              .map(
                (action) => `
                  <button class="campaign-button" type="button" data-action="${action.action}" data-nav-id="action:${action.action}" data-nav-scope="footer-actions"${
                    stagingVisible ? " disabled" : ""
                  }>
                    ${action.label}
                  </button>
                `,
              )
              .join("")}
          </footer>
        </section>
      `;

      syncFocusedElement();
    },
    moveFocus(direction) {
      if (!focusedElement) {
        syncFocusedElement();
      }

      if (!focusedElement) {
        return;
      }

      const next = pickDirectionalCandidate(focusedElement, direction);
      if (next) {
        setFocusedElement(next);
      }
    },
    activateFocused() {
      if (!focusedElement) {
        syncFocusedElement();
      }

      focusedElement?.click();
    },
    getFocusState() {
      return {
        key: focusedKey,
        label: focusedElement?.innerText.replace(/\s+/g, " ").trim() ?? null,
      };
    },
  };
}

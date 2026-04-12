import type { HudState } from "../game/simulation/types";
import { formatTime } from "../game/utils/math";

export interface HudController {
  update(state: HudState): void;
}

function getPowerupDockCode(type: HudState["powerupType"]) {
  switch (type) {
    case "superJump":
      return "JMP";
    case "superBounce":
      return "BNC";
    case "superSpeed":
      return "SPD";
    case "megaMarble":
      return "MEG";
    case "shockwave":
      return "WAV";
    case "shockAbsorber":
      return "ABS";
    case "gravityModifier":
      return "GRV";
    case "gyrocopter":
      return "GYR";
    default:
      return "--";
  }
}

function getPowerupDockState(status: HudState["powerupStatus"]) {
  if (status === "active") {
    return "Live";
  }

  if (status === "held") {
    return "Loaded";
  }

  return "Empty";
}

export function createHud(root: HTMLElement): HudController {
  root.innerHTML = `
    <div class="hud">
      <div class="hud-launch-gate is-hidden" data-launch-gate>
        <span class="hud-launch-gate__eyebrow" data-launch-eyebrow>Beginner Tier</span>
        <strong class="hud-launch-gate__title" data-launch-title>Route Ready</strong>
        <small class="hud-launch-gate__detail" data-launch-detail>Route pressure</small>
      </div>

      <div class="hud-intro is-hidden" data-intro>
        <span class="hud-intro__eyebrow" data-intro-eyebrow>Beginner Tier</span>
        <strong class="hud-intro__title" data-intro-title>Route Title</strong>
        <p class="hud-intro__subtitle" data-intro-subtitle>Route tagline</p>
        <small class="hud-intro__detail" data-intro-detail>Target callout</small>
      </div>

      <div class="hud-countdown is-hidden" data-countdown>
        <span class="hud-countdown__label" data-countdown-label>3</span>
        <small class="hud-countdown__detail" data-countdown-detail>Hold the line</small>
      </div>

      <section class="hud-card hud-card--mission">
        <span class="hud-card__eyebrow" data-run-label>Arcade Trial</span>
        <h2 data-level-name></h2>
        <p data-objective></p>
      </section>

      <div class="hud-top-right">
        <section class="hud-card hud-card--stats">
          <div class="hud-stat">
            <span>Run Time</span>
            <strong data-time>0:00.00</strong>
          </div>
          <div class="hud-stat">
            <span>Best</span>
            <strong data-best>--</strong>
          </div>
          <div class="hud-stat">
            <span>Cores</span>
            <strong data-cores>0 / 0</strong>
          </div>
          <div class="hud-stat">
            <span>Speed</span>
            <strong data-speed>0.0 u/s</strong>
          </div>
          <div class="hud-stat">
            <span>Medal</span>
            <strong data-medal>Unranked</strong>
          </div>
        </section>

        <section class="hud-perf is-hidden" data-perf>
          <div class="hud-perf__stat">
            <span>FPS</span>
            <strong data-perf-fps>60</strong>
          </div>
          <div class="hud-perf__stat">
            <span>Frm</span>
            <strong data-perf-frame>16.7ms</strong>
          </div>
          <div class="hud-perf__stat">
            <span>Sim</span>
            <strong data-perf-sim>0.0ms</strong>
          </div>
          <div class="hud-perf__stat">
            <span>Drw</span>
            <strong data-perf-render>0.0ms</strong>
          </div>
          <div class="hud-perf__stat">
            <span>Lag</span>
            <strong data-perf-latency>16.7ms</strong>
          </div>
        </section>

        <section class="hud-pace" data-pace>
          <div class="hud-pace__chip" data-pace-best>
            <span data-pace-best-label>Best Window</span>
            <strong data-pace-best-value>Unlogged</strong>
          </div>
          <div class="hud-pace__chip" data-pace-target>
            <span data-pace-target-label>Bronze Pace</span>
            <strong data-pace-target-value>+0:00.00</strong>
          </div>
        </section>

        <section class="hud-competition is-hidden" data-competition>
          <span data-competition-label>Ghost Delta</span>
          <strong data-competition-value>--</strong>
        </section>
      </div>

      <div class="hud-status" data-status>
        Booting run...
      </div>

      <div class="hud-footer">
        <section class="hud-card hud-card--energy">
          <div class="hud-energy__header">
            <div>
              <span class="hud-card__eyebrow">Blast Meter</span>
              <strong data-energy-label>Charging</strong>
            </div>
            <span class="hud-energy__value" data-energy-value>0%</span>
          </div>
          <div class="hud-energy__bar" data-energy-bar></div>
          <p class="hud-energy__copy" data-prompt></p>
        </section>

        <section class="hud-powerup-dock is-empty" data-powerup-dock>
          <div class="hud-powerup-dock__icon" data-powerup-icon>--</div>
          <div class="hud-powerup-dock__copy">
            <span class="hud-card__eyebrow">Loaded Powerup</span>
            <div class="hud-powerup-dock__headline">
              <strong data-powerup>Empty</strong>
              <span class="hud-powerup-dock__state" data-powerup-state>Empty</span>
            </div>
            <small data-powerup-detail>Collect one</small>
          </div>
          <div class="hud-powerup-dock__key" data-powerup-key>--</div>
        </section>
      </div>
    </div>
  `;

  const hud = root.querySelector<HTMLElement>(".hud");
  const launchGate = root.querySelector<HTMLElement>("[data-launch-gate]");
  const launchEyebrow = root.querySelector<HTMLElement>("[data-launch-eyebrow]");
  const launchTitle = root.querySelector<HTMLElement>("[data-launch-title]");
  const launchDetail = root.querySelector<HTMLElement>("[data-launch-detail]");
  const intro = root.querySelector<HTMLElement>("[data-intro]");
  const introEyebrow = root.querySelector<HTMLElement>("[data-intro-eyebrow]");
  const introTitle = root.querySelector<HTMLElement>("[data-intro-title]");
  const introSubtitle = root.querySelector<HTMLElement>("[data-intro-subtitle]");
  const introDetail = root.querySelector<HTMLElement>("[data-intro-detail]");
  const missionCard = root.querySelector<HTMLElement>(".hud-card--mission");
  const runLabel = root.querySelector<HTMLElement>("[data-run-label]");
  const levelName = root.querySelector<HTMLElement>("[data-level-name]");
  const objective = root.querySelector<HTMLElement>("[data-objective]");
  const countdown = root.querySelector<HTMLElement>("[data-countdown]");
  const countdownLabel = root.querySelector<HTMLElement>("[data-countdown-label]");
  const countdownDetail = root.querySelector<HTMLElement>("[data-countdown-detail]");
  const time = root.querySelector<HTMLElement>("[data-time]");
  const best = root.querySelector<HTMLElement>("[data-best]");
  const cores = root.querySelector<HTMLElement>("[data-cores]");
  const speed = root.querySelector<HTMLElement>("[data-speed]");
  const medal = root.querySelector<HTMLElement>("[data-medal]");
  const powerupDock = root.querySelector<HTMLElement>("[data-powerup-dock]");
  const powerupIcon = root.querySelector<HTMLElement>("[data-powerup-icon]");
  const powerup = root.querySelector<HTMLElement>("[data-powerup]");
  const powerupState = root.querySelector<HTMLElement>("[data-powerup-state]");
  const powerupKey = root.querySelector<HTMLElement>("[data-powerup-key]");
  const powerupDetail = root.querySelector<HTMLElement>("[data-powerup-detail]");
  const perf = root.querySelector<HTMLElement>("[data-perf]");
  const perfFps = root.querySelector<HTMLElement>("[data-perf-fps]");
  const perfFrame = root.querySelector<HTMLElement>("[data-perf-frame]");
  const perfSim = root.querySelector<HTMLElement>("[data-perf-sim]");
  const perfRender = root.querySelector<HTMLElement>("[data-perf-render]");
  const perfLatency = root.querySelector<HTMLElement>("[data-perf-latency]");
  const pace = root.querySelector<HTMLElement>("[data-pace]");
  const paceBest = root.querySelector<HTMLElement>("[data-pace-best]");
  const paceBestLabel = root.querySelector<HTMLElement>("[data-pace-best-label]");
  const paceBestValue = root.querySelector<HTMLElement>("[data-pace-best-value]");
  const paceTarget = root.querySelector<HTMLElement>("[data-pace-target]");
  const paceTargetLabel = root.querySelector<HTMLElement>("[data-pace-target-label]");
  const paceTargetValue = root.querySelector<HTMLElement>("[data-pace-target-value]");
  const competition = root.querySelector<HTMLElement>("[data-competition]");
  const competitionLabel = root.querySelector<HTMLElement>("[data-competition-label]");
  const competitionValue = root.querySelector<HTMLElement>("[data-competition-value]");
  const status = root.querySelector<HTMLElement>("[data-status]");
  const energyBar = root.querySelector<HTMLElement>("[data-energy-bar]");
  const energyValue = root.querySelector<HTMLElement>("[data-energy-value]");
  const energyLabel = root.querySelector<HTMLElement>("[data-energy-label]");
  const prompt = root.querySelector<HTMLElement>("[data-prompt]");

  if (
    !hud ||
    !launchGate ||
    !launchEyebrow ||
    !launchTitle ||
    !launchDetail ||
    !intro ||
    !introEyebrow ||
    !introTitle ||
    !introSubtitle ||
    !introDetail ||
    !missionCard ||
    !runLabel ||
    !levelName ||
    !objective ||
    !countdown ||
    !countdownLabel ||
    !countdownDetail ||
    !time ||
    !best ||
    !cores ||
    !speed ||
    !medal ||
    !powerupDock ||
    !powerupIcon ||
    !powerup ||
    !powerupState ||
    !powerupKey ||
    !powerupDetail ||
    !perf ||
    !perfFps ||
    !perfFrame ||
    !perfSim ||
    !perfRender ||
    !perfLatency ||
    !pace ||
    !paceBest ||
    !paceBestLabel ||
    !paceBestValue ||
    !paceTarget ||
    !paceTargetLabel ||
    !paceTargetValue ||
    !competition ||
    !competitionLabel ||
    !competitionValue ||
    !status ||
    !energyBar ||
    !energyValue ||
    !energyLabel ||
    !prompt
  ) {
    throw new Error("HUD mount failed.");
  }

  return {
    update(state) {
      hud.classList.toggle("is-hidden", !state.visible);
      launchGate.classList.toggle("is-hidden", !state.launchGate.visible);
      launchEyebrow.textContent = state.launchGate.eyebrow;
      launchTitle.textContent = state.launchGate.title;
      launchDetail.textContent = state.launchGate.detail;
      intro.classList.toggle("is-hidden", !state.introVisible);
      introEyebrow.textContent = state.introEyebrow;
      introTitle.textContent = state.introTitle;
      introSubtitle.textContent = state.introSubtitle;
      introDetail.textContent = state.introDetail;
      missionCard.classList.toggle("is-temporarily-hidden", state.introVisible);
      runLabel.textContent = state.runLabel;
      levelName.textContent = state.levelName;
      objective.textContent = state.objective;
      countdownLabel.textContent = state.countdownLabel;
      countdownDetail.textContent = state.countdownDetail;
      countdown.classList.toggle("is-hidden", !state.countdownVisible);
      time.textContent = formatTime(state.timeMs);
      best.textContent = state.bestTimeMs === null ? "--" : formatTime(state.bestTimeMs);
      cores.textContent = `${state.pickupsCollected} / ${state.totalPickups}`;
      speed.textContent = `${state.speed.toFixed(1)} u/s`;
      medal.textContent = state.medalLabel;
      powerupDock.className = "hud-powerup-dock";
      powerupDock.classList.add(`hud-powerup-dock--${state.powerupType ?? "empty"}`);
      powerupDock.classList.toggle("is-active", state.powerupStatus === "active");
      powerupDock.classList.toggle("is-held", state.powerupStatus === "held");
      powerupDock.classList.toggle("is-empty", state.powerupStatus === "empty");
      powerupIcon.textContent = getPowerupDockCode(state.powerupType);
      powerup.textContent = state.powerupLabel;
      powerupState.textContent = getPowerupDockState(state.powerupStatus);
      powerupKey.textContent =
        state.powerupStatus === "held" ? "E" : state.powerupStatus === "active" ? "LIVE" : "--";
      powerupDetail.textContent = state.powerupDetail;
      perf.classList.toggle("is-hidden", !state.performanceVisible);
      perfFps.textContent = state.performance.fps.toFixed(0);
      perfFrame.textContent = `${state.performance.frameMs.toFixed(1)}ms`;
      perfSim.textContent = `${state.performance.simMs.toFixed(1)}ms`;
      perfRender.textContent = `${state.performance.renderMs.toFixed(1)}ms`;
      perfLatency.textContent = `${state.performance.latencyEstimateMs.toFixed(1)}ms`;
      paceBest.className = "hud-pace__chip";
      paceTarget.className = "hud-pace__chip";
      paceBest.classList.add(`is-${state.pace.bestTone}`);
      paceTarget.classList.add(`is-${state.pace.targetTone}`);
      paceBestLabel.textContent = state.pace.bestLabel;
      paceBestValue.textContent = state.pace.bestValue;
      paceTargetLabel.textContent = state.pace.targetLabel;
      paceTargetValue.textContent = state.pace.targetValue;
      competition.className = "hud-competition";
      competition.classList.toggle("is-hidden", !state.competition.visible);
      competition.classList.add(`is-${state.competition.tone}`);
      competitionLabel.textContent = state.competition.label;
      competitionValue.textContent = state.competition.value;
      status.textContent = state.message;
      status.classList.toggle("is-hidden", !state.tipsVisible);
      status.classList.toggle("is-alert", state.variant === "alert");
      status.classList.toggle("is-won", state.variant === "won");
      energyBar.style.setProperty("--fill", `${state.energy.toFixed(1)}%`);
      energyValue.textContent = `${Math.round(state.energy)}%`;
      energyLabel.textContent = state.energyLabel;
      prompt.textContent = state.prompt;
      prompt.classList.toggle("is-hidden", !state.tipsVisible);
    },
  };
}

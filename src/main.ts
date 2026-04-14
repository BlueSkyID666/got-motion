import "./style.css";

// Register the PWA service worker in production builds only. Vite's dev
// server handles HMR differently and an active service worker would fight
// the module graph. Service workers need a secure context (HTTPS or
// localhost/127.0.0.1) — both conditions hold for `npm run preview` and
// the GitHub Pages deploy.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker.register(swUrl).catch((error) => {
      // Non-fatal. The game still works without the service worker — it just
      // won't be installable as a PWA or playable offline.
      console.warn("Service worker registration failed:", error);
    });
  });
}

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Missing #app root.");
}

app.innerHTML = `
  <main class="app-shell">
    <section class="hero-banner">
      <div class="hero-banner__brand">
        <p class="hero-banner__eyebrow">Arcade Cabinet</p>
        <h1>Got Motion</h1>
      </div>
      <p class="hero-banner__tag">
        Blast-driven marble routing, cabinet medals, ghost rivalry, and progression pressure.
      </p>
      <div class="hero-banner__status">
        <span class="hero-banner__status-chip">Campaign</span>
        <span class="hero-banner__status-chip">Competition</span>
        <span class="hero-banner__status-chip">Customization</span>
        <span class="hero-banner__status-chip">Settings</span>
      </div>
    </section>

    <section class="viewport-frame">
      <div class="viewport-glow viewport-glow--cyan"></div>
      <div class="viewport-glow viewport-glow--amber"></div>
      <div class="viewport-scanline"></div>
      <div class="boot-screen" data-boot-screen>
        <div class="boot-screen__panel">
          <p class="boot-screen__eyebrow">Arcade Systems Boot</p>
          <h2>Got Motion</h2>
          <p class="boot-screen__title">Linking cabinet video, route deck, and rival telemetry.</p>
          <p class="boot-screen__copy" data-boot-copy>
            Loading route deck, rival telemetry, and shell inventory.
          </p>
          <div class="boot-screen__meter">
            <span class="boot-screen__meter-fill"></span>
          </div>
          <div class="boot-screen__chips">
            <span class="boot-screen__chip">Route Deck</span>
            <span class="boot-screen__chip">Ghost Cache</span>
            <span class="boot-screen__chip">Cabinet Audio</span>
          </div>
        </div>
      </div>
      <div class="game-surface" data-game-surface>
        <div class="game-viewport" data-viewport></div>
        <div class="hud-layer" data-hud></div>
        <div class="overlay-layer" data-overlay></div>
      </div>
    </section>
  </main>
`;

const gameSurface = app.querySelector<HTMLElement>("[data-game-surface]");
const appShell = app.querySelector<HTMLElement>(".app-shell");
const bootScreen = app.querySelector<HTMLElement>("[data-boot-screen]");
const bootCopy = app.querySelector<HTMLElement>("[data-boot-copy]");

if (!gameSurface || !appShell || !bootScreen || !bootCopy) {
  throw new Error("Missing game surface.");
}

const bootStartedAt = performance.now();
const bootMessages = [
  "Loading route deck, rival telemetry, and shell inventory.",
  "Pressurizing tracks, medals, and checkpoint state.",
  "Syncing ghost cache, cabinet skins, and accolade board.",
];
let bootMessageIndex = 0;
const bootInterval = window.setInterval(() => {
  bootMessageIndex = (bootMessageIndex + 1) % bootMessages.length;
  bootCopy.textContent = bootMessages[bootMessageIndex];
}, 260);

void import("./game/createGame")
  .then(({ createGame }) => createGame(gameSurface))
  .then(async () => {
    const minBootMs = 900;
    const remaining = Math.max(0, minBootMs - (performance.now() - bootStartedAt));

    if (remaining > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remaining));
    }

    window.clearInterval(bootInterval);
    appShell.classList.add("is-ready");
    bootScreen.classList.add("is-hidden");
    window.setTimeout(() => {
      bootScreen.remove();
    }, 220);
  })
  .catch((error: unknown) => {
    window.clearInterval(bootInterval);
    bootScreen.classList.add("is-hidden");
    console.error(error);
    app.insertAdjacentHTML(
      "beforeend",
      `
        <aside class="fatal-card">
          <p class="fatal-card__eyebrow">Boot Error</p>
          <strong>The prototype failed to start.</strong>
          <p>Open the dev console for the full stack trace.</p>
        </aside>
      `,
    );
  });

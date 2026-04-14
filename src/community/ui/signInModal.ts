import { signInWith } from "../auth";

export interface SignInModalHandle {
  dispose(): void;
}

/**
 * Shows a modal with three OAuth provider buttons and an explanatory reason.
 * The user clicks a provider; signInWith redirects to the OAuth flow. When the
 * page reloads, the auth store picks up the new session.
 */
export function showSignInModal(reason: string): SignInModalHandle {
  const root = document.createElement("div");
  root.className = "community-sign-in-modal";
  root.innerHTML = `
    <div class="community-sign-in-modal__panel">
      <h2>Sign In</h2>
      <p class="community-sign-in-modal__reason"></p>
      <div class="community-sign-in-modal__providers">
        <button type="button" data-provider="github">Sign in with GitHub</button>
        <button type="button" data-provider="google">Sign in with Google</button>
        <button type="button" data-provider="discord">Sign in with Discord</button>
      </div>
      <button type="button" class="community-sign-in-modal__cancel">Cancel</button>
    </div>
  `;
  root.querySelector<HTMLElement>(".community-sign-in-modal__reason")!.textContent = reason;
  document.body.appendChild(root);

  const handlers: Array<() => void> = [];

  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-provider]")) {
    const handler = () => {
      const provider = button.dataset.provider as "github" | "google" | "discord";
      void signInWith(provider).catch((error) => {
        window.alert(`Sign-in failed: ${(error as Error).message}`);
      });
    };
    button.addEventListener("click", handler);
    handlers.push(() => button.removeEventListener("click", handler));
  }

  const cancelButton = root.querySelector<HTMLButtonElement>(".community-sign-in-modal__cancel")!;
  const cancelHandler = () => dispose();
  cancelButton.addEventListener("click", cancelHandler);
  handlers.push(() => cancelButton.removeEventListener("click", cancelHandler));

  function dispose(): void {
    for (const off of handlers) off();
    root.remove();
  }

  return { dispose };
}

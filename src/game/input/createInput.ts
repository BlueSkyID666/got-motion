export interface InputController {
  getMoveAxes(): { x: number; y: number };
  getCameraAxes(): { x: number; y: number };
  setMenuMode(active: boolean): void;
  consumeMenuNavigate(): "up" | "down" | "left" | "right" | null;
  consumeMenuConfirm(): boolean;
  consumeJump(): boolean;
  consumeSurge(): boolean;
  consumePowerup(): boolean;
  consumeMenu(): boolean;
  consumeRestart(): boolean;
  consumeCheckpointReset(): boolean;
  consumePerformanceToggle(): boolean;
  consumeCameraReset(): boolean;
  dispose(): void;
}

interface GamepadButtonsState {
  jump: boolean;
  surge: boolean;
  powerup: boolean;
  menu: boolean;
  restart: boolean;
  checkpointReset: boolean;
  performanceToggle: boolean;
  cameraReset: boolean;
}

const EMPTY_GAMEPAD_BUTTONS: GamepadButtonsState = {
  jump: false,
  surge: false,
  powerup: false,
  menu: false,
  restart: false,
  checkpointReset: false,
  performanceToggle: false,
  cameraReset: false,
};

export function createInput(): InputController {
  const pressed = new Set<string>();
  const menuNavigationQueue: Array<"up" | "down" | "left" | "right"> = [];
  let menuMode = true;
  let menuConfirmQueued = false;
  let jumpQueued = false;
  let surgeQueued = false;
  let powerupQueued = false;
  let menuQueued = false;
  let restartQueued = false;
  let checkpointResetQueued = false;
  let performanceToggleQueued = false;
  let cameraResetQueued = false;
  let gamepadMoveX = 0;
  let gamepadMoveY = 0;
  let gamepadCameraX = 0;
  let gamepadCameraY = 0;
  let previousGamepadButtons = { ...EMPTY_GAMEPAD_BUTTONS };
  let previousMenuDirections = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  const preventScrollCodes = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);
  const preventMenuDefaultCodes = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "Enter",
    "Space",
    "Escape",
    "Backspace",
    "KeyM",
  ]);

  const onKeyDown = (event: KeyboardEvent) => {
    // Forge (and other UI) text inputs need to receive raw keystrokes. If the
    // event target is a text-entry element, skip everything: don't track the
    // key in `pressed`, don't queue menu navigation, and never preventDefault
    // — otherwise typing 'a' in a forge palette search bar would be eaten by
    // the menu-navigation guard below.
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
    ) {
      return;
    }

    pressed.add(event.code);

    if (!event.repeat) {
      if (menuMode) {
        if (event.code === "ArrowUp" || event.code === "KeyW") {
          menuNavigationQueue.push("up");
        }

        if (event.code === "ArrowDown" || event.code === "KeyS") {
          menuNavigationQueue.push("down");
        }

        if (event.code === "ArrowLeft" || event.code === "KeyA") {
          menuNavigationQueue.push("left");
        }

        if (event.code === "ArrowRight" || event.code === "KeyD") {
          menuNavigationQueue.push("right");
        }

        if (event.code === "Enter" || event.code === "Space") {
          menuConfirmQueued = true;
        }

        if (event.code === "Escape" || event.code === "Backspace" || event.code === "KeyM") {
          menuQueued = true;
        }
      } else {
        if (event.code === "Space") {
          jumpQueued = true;
        }

        if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
          surgeQueued = true;
        }

        if (event.code === "KeyE") {
          powerupQueued = true;
        }

        if (event.code === "Escape" || event.code === "KeyM") {
          menuQueued = true;
        }

        if (event.code === "KeyR") {
          restartQueued = true;
        }

        if (event.code === "KeyT") {
          checkpointResetQueued = true;
        }

        if (event.code === "KeyP") {
          performanceToggleQueued = true;
        }

        if (event.code === "KeyC") {
          cameraResetQueued = true;
        }
      }

      if (event.code === "KeyP") {
        performanceToggleQueued = true;
      }
    }

    if (menuMode && preventMenuDefaultCodes.has(event.code)) {
      event.preventDefault();
    } else if (preventScrollCodes.has(event.code)) {
      event.preventDefault();
    }
  };

  const onKeyUp = (event: KeyboardEvent) => {
    pressed.delete(event.code);
  };

  const applyDeadzone = (value: number, deadzone = 0.18) => {
    if (Math.abs(value) <= deadzone) {
      return 0;
    }

    const sign = Math.sign(value);
    const normalized = (Math.abs(value) - deadzone) / (1 - deadzone);
    return sign * Math.min(1, normalized);
  };

  const getPrimaryGamepad = () => {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
      return null;
    }

    const pads = navigator.getGamepads();

    for (const pad of pads) {
      if (pad?.connected) {
        return pad;
      }
    }

    return null;
  };

  const readButtonPressed = (gamepad: Gamepad | null, index: number, threshold = 0.45) => {
    const button = gamepad?.buttons[index];
    return !!button && (button.pressed || button.value >= threshold);
  };

  const queueIfPressed = (current: boolean, previous: boolean, enqueue: () => void) => {
    if (current && !previous) {
      enqueue();
    }
  };

  const syncGamepadState = () => {
    const gamepad = getPrimaryGamepad();

    if (!gamepad) {
      gamepadMoveX = 0;
      gamepadMoveY = 0;
      gamepadCameraX = 0;
      gamepadCameraY = 0;
      previousGamepadButtons = { ...EMPTY_GAMEPAD_BUTTONS };
      return;
    }

    const leftStickX = applyDeadzone(-(gamepad.axes[0] ?? 0));
    const leftStickY = applyDeadzone(-(gamepad.axes[1] ?? 0));
    const rightStickX = applyDeadzone(gamepad.axes[2] ?? 0);
    const rightStickY = applyDeadzone(gamepad.axes[3] ?? 0);
    const dpadX = (readButtonPressed(gamepad, 14) ? 1 : 0) - (readButtonPressed(gamepad, 15) ? 1 : 0);
    const dpadY = (readButtonPressed(gamepad, 12) ? 1 : 0) - (readButtonPressed(gamepad, 13) ? 1 : 0);
    const nextMenuDirections = {
      up: dpadY > 0 || leftStickY > 0.66,
      down: dpadY < 0 || leftStickY < -0.66,
      left: dpadX > 0 || leftStickX > 0.66,
      right: dpadX < 0 || leftStickX < -0.66,
    };

    gamepadMoveX = Math.abs(dpadX) > Math.abs(leftStickX) ? dpadX : leftStickX;
    gamepadMoveY = Math.abs(dpadY) > Math.abs(leftStickY) ? dpadY : leftStickY;
    gamepadCameraX = rightStickX;
    gamepadCameraY = rightStickY;

    const nextButtons = {
      jump: readButtonPressed(gamepad, 0),
      surge: readButtonPressed(gamepad, 7) || readButtonPressed(gamepad, 5),
      powerup: readButtonPressed(gamepad, 2),
      menu: readButtonPressed(gamepad, 9) || (menuMode && readButtonPressed(gamepad, 1)),
      restart: readButtonPressed(gamepad, 3),
      checkpointReset: readButtonPressed(gamepad, 4),
      performanceToggle: readButtonPressed(gamepad, 8),
      cameraReset: readButtonPressed(gamepad, 11),
    };

    if (menuMode) {
      queueIfPressed(nextMenuDirections.up, previousMenuDirections.up, () => {
        menuNavigationQueue.push("up");
      });
      queueIfPressed(nextMenuDirections.down, previousMenuDirections.down, () => {
        menuNavigationQueue.push("down");
      });
      queueIfPressed(nextMenuDirections.left, previousMenuDirections.left, () => {
        menuNavigationQueue.push("left");
      });
      queueIfPressed(nextMenuDirections.right, previousMenuDirections.right, () => {
        menuNavigationQueue.push("right");
      });
      queueIfPressed(nextButtons.jump, previousGamepadButtons.jump, () => {
        menuConfirmQueued = true;
      });
    } else {
      queueIfPressed(nextButtons.jump, previousGamepadButtons.jump, () => {
        jumpQueued = true;
      });
      queueIfPressed(nextButtons.surge, previousGamepadButtons.surge, () => {
        surgeQueued = true;
      });
      queueIfPressed(nextButtons.powerup, previousGamepadButtons.powerup, () => {
        powerupQueued = true;
      });
    }

    queueIfPressed(nextButtons.menu, previousGamepadButtons.menu, () => {
      menuQueued = true;
    });
    if (!menuMode) {
      queueIfPressed(nextButtons.restart, previousGamepadButtons.restart, () => {
        restartQueued = true;
      });
      queueIfPressed(nextButtons.checkpointReset, previousGamepadButtons.checkpointReset, () => {
        checkpointResetQueued = true;
      });
    }
    queueIfPressed(
      nextButtons.performanceToggle,
      previousGamepadButtons.performanceToggle,
      () => {
        performanceToggleQueued = true;
      },
    );
    if (!menuMode) {
      queueIfPressed(nextButtons.cameraReset, previousGamepadButtons.cameraReset, () => {
        cameraResetQueued = true;
      });
    }

    previousGamepadButtons = nextButtons;
    previousMenuDirections = nextMenuDirections;
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  return {
    setMenuMode(active) {
      if (menuMode === active) {
        return;
      }

      menuMode = active;
      pressed.clear();
      menuNavigationQueue.length = 0;
      menuConfirmQueued = false;
      jumpQueued = false;
      surgeQueued = false;
      powerupQueued = false;
      restartQueued = false;
      checkpointResetQueued = false;
      cameraResetQueued = false;
      gamepadMoveX = 0;
      gamepadMoveY = 0;

      const gamepad = getPrimaryGamepad();
      previousGamepadButtons = gamepad
        ? {
            jump: readButtonPressed(gamepad, 0),
            surge: readButtonPressed(gamepad, 7) || readButtonPressed(gamepad, 5),
            powerup: readButtonPressed(gamepad, 2),
            menu: readButtonPressed(gamepad, 9) || (active && readButtonPressed(gamepad, 1)),
            restart: readButtonPressed(gamepad, 3),
            checkpointReset: readButtonPressed(gamepad, 4),
            performanceToggle: readButtonPressed(gamepad, 8),
            cameraReset: readButtonPressed(gamepad, 11),
          }
        : { ...EMPTY_GAMEPAD_BUTTONS };
      previousMenuDirections = gamepad
        ? {
            up: (readButtonPressed(gamepad, 12) ? 1 : 0) - (readButtonPressed(gamepad, 13) ? 1 : 0) > 0 || applyDeadzone(-(gamepad.axes[1] ?? 0)) > 0.66,
            down: (readButtonPressed(gamepad, 12) ? 1 : 0) - (readButtonPressed(gamepad, 13) ? 1 : 0) < 0 || applyDeadzone(-(gamepad.axes[1] ?? 0)) < -0.66,
            left: (readButtonPressed(gamepad, 14) ? 1 : 0) - (readButtonPressed(gamepad, 15) ? 1 : 0) > 0 || applyDeadzone(-(gamepad.axes[0] ?? 0)) > 0.66,
            right: (readButtonPressed(gamepad, 14) ? 1 : 0) - (readButtonPressed(gamepad, 15) ? 1 : 0) < 0 || applyDeadzone(-(gamepad.axes[0] ?? 0)) < -0.66,
          }
        : {
            up: false,
            down: false,
            left: false,
            right: false,
          };
    },
    consumeMenuNavigate() {
      syncGamepadState();
      return menuNavigationQueue.shift() ?? null;
    },
    consumeMenuConfirm() {
      syncGamepadState();
      const queued = menuConfirmQueued;
      menuConfirmQueued = false;
      return queued;
    },
    getMoveAxes() {
      syncGamepadState();

      const keyboardX =
        (pressed.has("KeyA") || pressed.has("ArrowLeft") ? 1 : 0) -
        (pressed.has("KeyD") || pressed.has("ArrowRight") ? 1 : 0);
      const keyboardY =
        (pressed.has("KeyW") || pressed.has("ArrowUp") ? 1 : 0) -
        (pressed.has("KeyS") || pressed.has("ArrowDown") ? 1 : 0);

      return {
        x: keyboardX !== 0 ? keyboardX : gamepadMoveX,
        y: keyboardY !== 0 ? keyboardY : gamepadMoveY,
      };
    },
    getCameraAxes() {
      syncGamepadState();
      return {
        x: gamepadCameraX,
        y: gamepadCameraY,
      };
    },
    consumeJump() {
      syncGamepadState();
      const queued = jumpQueued;
      jumpQueued = false;
      return queued;
    },
    consumeSurge() {
      syncGamepadState();
      const queued = surgeQueued;
      surgeQueued = false;
      return queued;
    },
    consumePowerup() {
      syncGamepadState();
      const queued = powerupQueued;
      powerupQueued = false;
      return queued;
    },
    consumeMenu() {
      syncGamepadState();
      const queued = menuQueued;
      menuQueued = false;
      return queued;
    },
    consumeRestart() {
      syncGamepadState();
      const queued = restartQueued;
      restartQueued = false;
      return queued;
    },
    consumeCheckpointReset() {
      syncGamepadState();
      const queued = checkpointResetQueued;
      checkpointResetQueued = false;
      return queued;
    },
    consumePerformanceToggle() {
      syncGamepadState();
      const queued = performanceToggleQueued;
      performanceToggleQueued = false;
      return queued;
    },
    consumeCameraReset() {
      syncGamepadState();
      const queued = cameraResetQueued;
      cameraResetQueued = false;
      return queued;
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    },
  };
}

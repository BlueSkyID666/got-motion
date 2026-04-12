import {
  validateSerializedLevelDefinition,
  type SerializedLevelDefinition,
} from "../game/content/serialized/schema";

export interface ForgeValidationResult {
  schemaValid: boolean;
  playable: boolean;
  messages: string[];
}

export function validateForgeLevel(level: SerializedLevelDefinition): ForgeValidationResult {
  const messages: string[] = [];
  let schemaValid = true;

  try {
    validateSerializedLevelDefinition(level);
  } catch (error) {
    schemaValid = false;
    messages.push(`Schema: ${(error as Error).message}`);
  }

  // Playability checks — only meaningful if schema-valid
  if (schemaValid) {
    // IMPORTANT: Got Motion schema uses level.start (Vec3 tuple) not level.spawn.position
    // Goal is level.goal with position and radius
    if (!level.start) messages.push("No spawn placed.");
    if (!level.goal) messages.push("No goal placed.");
  }

  const playable = schemaValid && messages.length === 0;
  return { schemaValid, playable, messages };
}

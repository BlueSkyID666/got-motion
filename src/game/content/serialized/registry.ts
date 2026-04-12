import type { LevelDefinition } from "../types";
import {
  deserializeSerializedLevel,
  type SerializedLevelDefinition,
  validateSerializedLevelDefinition,
} from "./schema";

export interface SerializedLevelRecord {
  sourcePath: string;
  serialized: SerializedLevelDefinition;
  level: LevelDefinition;
}

const serializedModules = import.meta.glob("./levels/*.level.json", {
  eager: true,
  import: "default",
}) as Record<string, unknown>;

function sortSerializedRecords(a: SerializedLevelRecord, b: SerializedLevelRecord) {
  return (
    a.serialized.editor.campaignOrder - b.serialized.editor.campaignOrder ||
    a.level.name.localeCompare(b.level.name) ||
    a.sourcePath.localeCompare(b.sourcePath)
  );
}

export const serializedLevelRegistry: SerializedLevelRecord[] = Object.entries(serializedModules)
  .map(([sourcePath, raw]) => {
    const serialized = validateSerializedLevelDefinition(raw);
    return {
      sourcePath,
      serialized,
      level: deserializeSerializedLevel(serialized),
    };
  })
  .sort(sortSerializedRecords);

export const serializedLevelLibrary = serializedLevelRegistry.map((record) => ({
  id: record.level.id,
  name: record.level.name,
  chapter: record.level.chapter,
  sourcePath: record.sourcePath,
  serialized: record.serialized,
}));

export function getSerializedCampaignLevels(): LevelDefinition[] {
  return serializedLevelRegistry.map((record) => record.level);
}

export function getSerializedLevelById(levelId: string): LevelDefinition | null {
  return serializedLevelRegistry.find((record) => record.level.id === levelId)?.level ?? null;
}

export function getSerializedLevelTemplateById(levelId: string): SerializedLevelDefinition | null {
  return serializedLevelRegistry.find((record) => record.level.id === levelId)?.serialized ?? null;
}

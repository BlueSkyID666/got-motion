import type { LevelDefinition } from "../types";
import serializedBounceFoundry from "../serialized/levels/bounceFoundry.level.json";
import { deserializeSerializedLevel } from "../serialized/schema";

export const bounceFoundryLevel: LevelDefinition = deserializeSerializedLevel(serializedBounceFoundry);

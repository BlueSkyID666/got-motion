import type { LevelDefinition } from "./types";
import { launchLiftLevel } from "./levels/launchLift";
import { cushionDropLevel } from "./levels/cushionDrop";
import { beaconBendLevel } from "./levels/beaconBend";
import { gravityArcLevel } from "./levels/gravityArc";
import { neonAscentLevel } from "./levels/neonAscent";
import { relaySpiralLevel } from "./levels/relaySpiral";
import { signalForkLevel } from "./levels/signalFork";
import { skylineSwitchbacksLevel } from "./levels/skylineSwitchbacks";
import { orbitalDropLevel } from "./levels/orbitalDrop";
import { crownCascadeLevel } from "./levels/crownCascade";
import { auroraMeridianLevel } from "./levels/auroraMeridian";
import { validateCampaignLevels } from "./validateLevels";
import { loadRequestedDraftRuntimeLevel } from "./serialized/draft";
import { getSerializedCampaignLevels, getSerializedLevelById } from "./serialized/registry";

const builtInStaticLevels: LevelDefinition[] = [
  launchLiftLevel,
  cushionDropLevel,
  beaconBendLevel,
  neonAscentLevel,
  gravityArcLevel,
  relaySpiralLevel,
  signalForkLevel,
  skylineSwitchbacksLevel,
  orbitalDropLevel,
  crownCascadeLevel,
  auroraMeridianLevel,
];

const serializedLevels = getSerializedCampaignLevels();
const builtInSerializedIds = new Set<string>(["bounce-foundry"]);
const bounceFoundryLevel = getSerializedLevelById("bounce-foundry");

if (!bounceFoundryLevel) {
  throw new Error('Missing required serialized level "bounce-foundry".');
}

const customSerializedLevels = serializedLevels.filter((level) => !builtInSerializedIds.has(level.id));
const draftPreviewLevel = loadRequestedDraftRuntimeLevel();

export const campaignLevels: LevelDefinition[] = validateCampaignLevels(
  draftPreviewLevel
    ? [draftPreviewLevel]
    : [bounceFoundryLevel, ...builtInStaticLevels, ...customSerializedLevels],
);

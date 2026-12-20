// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/** When its Thing dies (onDeath), spawns a prefab (an explosion, a pickup) where the Thing was. The prefab needs a "transform". */
export class SpawnOnDeath extends Component {
  prefab = "explosion";
  /** Extra property overrides for the spawned prefab, per component key. */
  overrides: Record<string, Record<string, unknown>> = {};
  transform: Address = { component: "transform" };

  onDeath(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  onPose({ x, y, z }: Pose): void {
    this.spawn(this.prefab, { overrides: { ...this.overrides, transform: { ...this.overrides.transform, x, y, z } } });
  }
}

export default SpawnOnDeath;

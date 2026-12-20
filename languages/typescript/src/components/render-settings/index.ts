// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/**
 * Scene-wide look (Unity's RenderSettings and Lighting window, PlayCanvas's scene settings): the background
 * color, an ambient light, and distance fog. Applied to the renderer at start and on setProps; destroy takes the
 * ambient light and the fog away again.
 *
 * @tags rendering, unity
 */
export class RenderSettings extends Component {
  /** Background color; "" leaves it to the cameras. */
  background = "";
  /** Ambient light (RenderSettings.ambientLight); intensity 0 adds none. */
  ambientColor = "#ffffff";
  ambientIntensity = 0;
  /** Distance fog (RenderSettings.fog, linear): things fade into fogColor from fogNear to fogFar. */
  fog = false;
  fogColor = "#1b2230";
  fogNear = 10;
  fogFar = 60;
  renderer: Address = { thing: "screen", component: "renderer" };

  start(): void {
    this.#apply();
  }

  /** Change any of the settings. */
  setProps(props: { background?: string; ambientColor?: string; ambientIntensity?: number; fog?: boolean; fogColor?: string; fogNear?: number; fogFar?: number }): void {
    for (const key of ["background", "ambientColor", "ambientIntensity", "fog", "fogColor", "fogNear", "fogFar"] as const) {
      if (props[key] !== undefined) (this as unknown as Record<string, unknown>)[key] = props[key];
    }
    this.#apply();
  }

  destroy(): void {
    this.send(this.renderer, "removeLight", { id: this.#ambient() });
    this.send(this.renderer, "setFog", { fog: null });
  }

  #apply(): void {
    if (this.background) this.send(this.renderer, "setBackground", { color: this.background });
    if (this.ambientIntensity > 0) this.send(this.renderer, "setLight", { id: this.#ambient(), light: { kind: "ambient", color: this.ambientColor, intensity: this.ambientIntensity } });
    else this.send(this.renderer, "removeLight", { id: this.#ambient() });
    const far = Math.max(this.fogFar, this.fogNear + 0.001);
    this.send(this.renderer, "setFog", { fog: this.fog ? { color: this.fogColor, near: Math.max(0, this.fogNear), far } : null });
  }

  #ambient(): string {
    return `${this.thingId}/${this.componentKey}`;
  }
}

export default RenderSettings;

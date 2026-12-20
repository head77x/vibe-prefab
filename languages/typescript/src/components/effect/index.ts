// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { uiClient } from "../../interfaces/ui.js";

/** One visual effect (FireMonkey's TEffect classes). Colors are CSS colors; sizes are px. */
export type EffectSpec =
  | { kind: "shadow"; color?: string; distance?: number; direction?: number; softness?: number }
  | { kind: "glow"; color?: string; softness?: number }
  | { kind: "innerGlow"; color?: string; softness?: number }
  | { kind: "blur"; softness?: number }
  | { kind: "reflection"; opacity?: number; offset?: number; length?: number }
  | { kind: "bevel"; depth?: number }
  | { kind: "monochrome" | "sepia" | "invert"; amount?: number }
  | { kind: "brightness" | "contrast" | "saturation"; amount: number }
  | { kind: "hueRotate"; angle: number };

/** The CSS that draws a list of effects (filter, box-shadow, and -webkit-box-reflect; null clears one). */
export function effectStyle(effects: EffectSpec[]): Record<string, string | null> {
  const filter: string[] = [];
  const shadows: string[] = [];
  let reflect: string | null = null;
  for (const e of effects) {
    switch (e.kind) {
      case "shadow": {
        const rad = ((e.direction ?? 45) * Math.PI) / 180;
        const d = e.distance ?? 4;
        filter.push(`drop-shadow(${(Math.cos(rad) * d).toFixed(1)}px ${(Math.sin(rad) * d).toFixed(1)}px ${e.softness ?? 4}px ${e.color ?? "rgba(0,0,0,.5)"})`);
        break;
      }
      case "glow":
        filter.push(`drop-shadow(0 0 ${e.softness ?? 6}px ${e.color ?? "#ffd700"})`);
        break;
      case "innerGlow":
        shadows.push(`inset 0 0 ${e.softness ?? 8}px ${e.color ?? "#ffd700"}`);
        break;
      case "bevel": {
        const d = e.depth ?? 3;
        shadows.push(`inset ${d}px ${d}px ${d}px rgba(255,255,255,.55)`, `inset -${d}px -${d}px ${d}px rgba(0,0,0,.35)`);
        break;
      }
      case "blur":
        filter.push(`blur(${e.softness ?? 3}px)`);
        break;
      case "reflection": {
        const o = e.opacity ?? 0.5;
        reflect = `below ${e.offset ?? 2}px linear-gradient(transparent ${Math.round((1 - (e.length ?? 0.5)) * 100)}%, rgba(0,0,0,${o}))`;
        break;
      }
      case "monochrome":
        filter.push(`grayscale(${e.amount ?? 1})`);
        break;
      case "sepia":
        filter.push(`sepia(${e.amount ?? 1})`);
        break;
      case "invert":
        filter.push(`invert(${e.amount ?? 1})`);
        break;
      case "brightness":
        filter.push(`brightness(${e.amount})`);
        break;
      case "contrast":
        filter.push(`contrast(${e.amount})`);
        break;
      case "saturation":
        filter.push(`saturate(${e.amount})`);
        break;
      case "hueRotate":
        filter.push(`hue-rotate(${e.angle}deg)`);
        break;
    }
  }
  return { filter: filter.length > 0 ? filter.join(" ") : null, "box-shadow": shadows.length > 0 ? shadows.join(", ") : null, "-webkit-box-reflect": reflect };
}

/**
 * Visual effects on the control of this Thing (FireMonkey's TShadowEffect, TGlowEffect, TInnerGlowEffect,
 * TBlurEffect, TReflectionEffect, TBevelEffect, and the color effects TMonochromeEffect, TSepiaEffect,
 * TInvertEffect, TContrastEffect, THueAdjustEffect…). In FMX each effect is a child object; here one
 * component holds the list, so several effects combine.
 *
 * @tags ui, fmx, effects
 */
export class Effect extends Component {
  effects: EffectSpec[] = [];
  /** Effects are drawn only while enabled (Enabled / Trigger). */
  enabled = true;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#apply();
  }

  setEffects({ effects }: { effects: EffectSpec[] }): void {
    this.effects = effects.map((e) => ({ ...e }));
    this.#apply();
  }

  setEnabled({ enabled }: { enabled: boolean }): void {
    this.enabled = enabled;
    this.#apply();
  }

  /** Turn on or off (for a button's OnClick, or an IsMouseOver-like trigger). */
  toggle(): void {
    this.setEnabled({ enabled: !this.enabled });
  }

  #apply(): void {
    this.#ui.style(effectStyle(this.enabled ? this.effects : []));
  }
}

export default Effect;

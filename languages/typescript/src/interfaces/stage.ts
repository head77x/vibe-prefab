// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * stage: places page panels (HTML sections, cards, slides) in 3D space and moves a camera among them.
 *
 * Panels are identified by id; an implementation finds the panel's element by an id attribute.
 * Positions are in CSS pixels (x right, y down, z toward the viewer); yaw and pitch are degrees.
 * Views: "flat" (a normal page), "scroll" (scrolling flies the camera from panel to panel),
 * "orbit" (drag to look around, click a panel to fly to it). Listeners hear onFocus({ id }).
 */

export type PanelPose = { x: number; y: number; z: number; yaw: number; pitch: number };
export type StageMode = "flat" | "scroll" | "orbit";
export type StagePanel = { id: string; pose: PanelPose };
export type StageState = {
  mode: StageMode;
  /** The view actually shown: 3D views fall back to "flat" on narrow screens or when reduced motion is requested. */
  effectiveMode: StageMode;
  panels: StagePanel[];
  focus: string | null;
};

export type StagePlaceRequest = { id: string; pose?: Partial<PanelPose> };
export type StageGetRequest = { reply?: Reply };

export const STAGE_MODES: readonly StageMode[] = ["flat", "scroll", "orbit"];
export type LayoutKind = "line" | "arc" | "depth" | "spiral";
export const LAYOUTS: readonly LayoutKind[] = ["line", "arc", "depth", "spiral"];

/** Fill missing pose fields with 0 and check every value is a finite number. */
export function normalizePose(pose: Partial<PanelPose> = {}): PanelPose {
  const out = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, ...pose };
  for (const [key, value] of Object.entries(out)) {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`Invalid panel pose: ${key} must be a finite number.`);
  }
  return out;
}

/**
 * Positions for `count` panels in a ready-made arrangement. `spacing` is the distance between panel centers in pixels.
 *   line    side by side, left to right
 *   arc     on a curve around the viewer, each panel facing the center
 *   depth   one behind the other, zig-zagging left and right
 *   spiral  around a vertical axis, rising one step per panel
 */
export function autoLayout(count: number, kind: LayoutKind = "line", spacing = 1350): PanelPose[] {
  const n = Math.max(0, Math.floor(count));
  const round = (v: number) => Math.round(v);
  return Array.from({ length: n }, (_, i) => {
    switch (kind) {
      case "arc": {
        const step = 32;
        const angle = (i - (n - 1) / 2) * step;
        const radius = spacing / (2 * Math.sin((step * Math.PI) / 360));
        const a = (angle * Math.PI) / 180;
        return { x: round(Math.sin(a) * radius), y: 0, z: round(radius - Math.cos(a) * radius), yaw: -angle || 0, pitch: 0 };
      }
      case "depth":
        return { x: round((i % 2 === 0 ? -1 : 1) * spacing * 0.35), y: 0, z: -i * spacing, yaw: i % 2 === 0 ? 12 : -12, pitch: 0 };
      case "spiral": {
        const angle = i * 60;
        const a = (angle * Math.PI) / 180;
        const radius = spacing;
        return { x: round(Math.sin(a) * radius), y: -i * spacing * 0.45, z: round(-Math.cos(a) * radius), yaw: -angle || 0, pitch: 0 };
      }
      default:
        return { x: i * spacing, y: 0, z: 0, yaw: 0, pitch: 0 };
    }
  });
}

const reply = { type: "Reply", description: "Where to send the answer.", required: true };

export const stageInterface: InterfaceDefinition = {
  name: "stage",
  description:
    "Places panels (by id) in 3D space and shows them as a flat page, a scroll flight, or an orbit view. Poses are CSS pixels and degrees. Listeners hear onFocus({ id }). Invalid input throws a TypeError.",
  actions: {
    place: {
      description: "Add or move a panel. Missing pose fields are 0.",
      payload: {
        id: { type: "string", description: "Panel id (matched to an element's id attribute).", required: true },
        pose: { type: "Partial<PanelPose>", description: "{ x, y, z, yaw, pitch } in pixels and degrees." },
      },
    },
    remove: { description: "Remove a panel.", payload: { id: { type: "string", description: "Panel id.", required: true } } },
    setView: { description: "Choose the view.", payload: { mode: { type: '"flat" | "scroll" | "orbit"', description: "The view.", required: true } } },
    focus: {
      description: "Bring a panel into view (scrolls to it or flies the camera to it); without an id, show the overview.",
      payload: { id: { type: "string", description: "Panel id." } },
    },
    get: {
      description: "Answer the current state.",
      payload: { reply },
      replies: {
        mode: { type: "StageMode", description: "The chosen view." },
        effectiveMode: { type: "StageMode", description: "The view actually shown." },
        panels: { type: "StagePanel[]", description: "Panels in the order they were placed." },
        focus: { type: "string | null", description: "Focused panel id." },
      },
    },
  },
};

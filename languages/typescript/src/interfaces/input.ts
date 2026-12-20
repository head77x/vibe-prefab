// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * input: a device-independent snapshot of game controls. Keyboard, touch, gamepad, or a scripted
 * sequence can all be the "input" component; readers never know which one it is.
 *
 * Each input component takes one snapshot per Program tick in its `update`, so every reader in the
 * same tick sees the same controls (and a press of start or pause is seen by all of them once).
 */

export type Controls = {
  /** -1 to 1 per axis; +x right, +y up; length at most 1. */
  move: { x: number; y: number };
  /** Held this tick. */
  fire: boolean;
  /** Pressed since the previous tick. */
  start: boolean;
  /** Pressed since the previous tick. */
  pause: boolean;
};

export type InputReadRequest = { reply?: Reply };

export const idleControls = (): Controls => ({ move: { x: 0, y: 0 }, fire: false, start: false, pause: false });

/** Clamp each axis to [-1, 1] and scale the vector down to length 1 when it is longer. */
export function normalizeMove(x: number, y: number): { x: number; y: number } {
  const cx = Math.max(-1, Math.min(1, Number.isFinite(x) ? x : 0));
  const cy = Math.max(-1, Math.min(1, Number.isFinite(y) ? y : 0));
  const length = Math.hypot(cx, cy);
  return length > 1 ? { x: cx / length, y: cy / length } : { x: cx, y: cy };
}

export const inputInterface: InterfaceDefinition = {
  name: "input",
  description: "Answers read requests with this tick's Controls snapshot: move { x, y } in [-1, 1] (length at most 1), fire held, start and pause pressed since the previous tick.",
  actions: {
    read: {
      description: "Answer with this tick's controls. Every read in the same tick gets the same snapshot.",
      payload: { reply: { type: "Reply", description: "Where to send the controls.", required: true } },
      replies: { controls: { type: "Controls", description: "{ move: { x, y }, fire, start, pause }" } },
    },
  },
};

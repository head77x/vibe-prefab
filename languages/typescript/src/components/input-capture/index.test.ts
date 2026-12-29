// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { type CaptureElement, type CapturePage, InputCapture } from "./index.js";

const C = { thing: "game", component: "capture" };
const event = (type: string, fields: object = {}) => Object.assign(new Event(type, { cancelable: true }), fields);

function setup(props: Record<string, unknown> = {}, refuse?: (options?: { unadjustedMovement?: boolean }) => Error | undefined) {
  const canvas = new EventTarget() as EventTarget & CaptureElement;
  const window = new EventTarget();
  const page = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    querySelector: (s: string) => (s === "canvas" || s === "html" ? canvas : null),
    exitPointerLock: () => lock(null),
    defaultView: window,
  }) as unknown as EventTarget & CapturePage;
  const lock = (element: unknown) => {
    page.pointerLockElement = element;
    page.dispatchEvent(event("pointerlockchange"));
  };
  const asked: unknown[] = [];
  canvas.requestPointerLock = async (options) => {
    asked.push(options);
    const error = refuse?.(options);
    if (error) throw error;
    lock(canvas);
  };
  canvas.requestFullscreen = async () => void asked.push("fullscreen");
  const keyboard = { lock: async (codes?: string[]) => void asked.push(codes), unlock: () => undefined };
  const all = Object.fromEntries(["onKey", "onText", "onMove", "onButton", "onWheel", "onCapture"].map((h) => [h, PROBE]));
  const t = createTestProgram([{ id: "game", components: [{ key: "capture", type: InputCapture, props: { page, keyboard, ...all, ...props } }] }]);
  const capture = (payload = {}) => t.request(C, "capture", { ...payload, reply: t.replyTo("captured") });
  const settle = () => t.program.whenIdle();
  const said = (action: string) => t.payloads(action).map(({ sender: _, ...rest }) => rest);
  return { t, page, canvas, window, lock, asked, capture, settle, said };
}

test("input-capture: sends keys, text, movement, buttons and wheel notches while captured", async () => {
  const { page, canvas, capture, settle, said, asked } = setup();
  page.dispatchEvent(event("keydown", { code: "KeyW", key: "w" }));
  await capture();
  assert.deepEqual([said("captured"), said("onCapture"), asked], [[{ captured: true }], [{ captured: true }], [{ unadjustedMovement: true }]]);
  const down = event("keydown", { code: "KeyW", key: "w", repeat: false });
  page.dispatchEvent(down);
  assert.equal(down.defaultPrevented, true);
  page.dispatchEvent(event("keydown", { code: "ShiftLeft", key: "Shift", repeat: false }));
  page.dispatchEvent(event("keyup", { code: "KeyW", key: "w" }));
  page.dispatchEvent(event("mousemove", { movementX: 3, movementY: -2 }));
  canvas.dispatchEvent(event("mousedown", { button: 0 }));
  page.dispatchEvent(event("mouseup", { button: 0 }));
  canvas.dispatchEvent(event("wheel", { deltaY: 60, deltaMode: 0 }));
  canvas.dispatchEvent(event("wheel", { deltaY: 60, deltaMode: 0 }));
  canvas.dispatchEvent(event("wheel", { deltaY: -3, deltaMode: 1 }));
  await settle();
  assert.deepEqual(said("onKey"), [{ code: "KeyW", down: true, repeat: false }, { code: "ShiftLeft", down: true, repeat: false }, { code: "KeyW", down: false, repeat: false }]);
  assert.deepEqual(said("onText"), [{ text: "w" }]);
  assert.deepEqual(said("onMove"), [{ dx: 3, dy: -2 }]);
  assert.deepEqual(said("onButton"), [{ button: 0, down: true }, { button: 0, down: false }]);
  assert.deepEqual(said("onWheel").map((w) => w.steps), [1]);
});

test("input-capture: leaves browser keys and shortcuts alone, and does not type them", async () => {
  const { page, capture, settle, said } = setup();
  await capture();
  const keys = [event("keydown", { code: "F5", key: "F5" }), event("keydown", { code: "KeyR", key: "r", metaKey: true }), event("keydown", { code: "KeyC", key: "c", ctrlKey: true })];
  for (const k of keys) page.dispatchEvent(k);
  await settle();
  assert.deepEqual(keys.map((k) => k.defaultPrevented), [false, false, true]);
  assert.deepEqual([said("onKey").map((k) => k.code), said("onText")], [["KeyC"], []]);
});

test("input-capture: when the browser ends the lock, held keys come up and nothing more is sent", async () => {
  const { page, canvas, lock, capture, settle, said } = setup();
  await capture();
  page.dispatchEvent(event("keydown", { code: "KeyW", key: "w" }));
  canvas.dispatchEvent(event("mousedown", { button: 2 }));
  lock(null);
  page.dispatchEvent(event("keydown", { code: "KeyA", key: "a" }));
  await settle();
  assert.deepEqual(said("onKey").map((k) => [k.code, k.down]), [["KeyW", true], ["KeyW", false]]);
  assert.deepEqual(said("onButton"), [{ button: 2, down: true }, { button: 2, down: false }]);
  assert.deepEqual(said("onCapture"), [{ captured: true }, { captured: false }]);
});

test("input-capture: release unlocks; another window taking the focus lets keys go", async () => {
  const { t, page, window, capture, settle, said } = setup();
  await capture();
  page.dispatchEvent(event("keydown", { code: "KeyW", key: "w" }));
  window.dispatchEvent(event("blur"));
  await settle();
  assert.deepEqual(said("onKey").map((k) => k.down), [true, false]);
  await t.request(C, "release");
  assert.equal(page.pointerLockElement, null);
  assert.deepEqual(said("onCapture").at(-1), { captured: false });
});

test("input-capture: full screen first with Escape handed over; a browser without raw movement is asked again", async () => {
  const unsupported = Object.assign(new Error("no raw movement"), { name: "NotSupportedError" });
  const { capture, asked, said } = setup({}, (o) => (o?.unadjustedMovement ? unsupported : undefined));
  await capture({ fullscreen: true });
  assert.deepEqual(said("captured"), [{ captured: true }]);
  assert.equal(asked[0], "fullscreen");
  assert.ok(asked.some((a) => Array.isArray(a) && a[0] === "Escape"));
  assert.ok(asked.includes(undefined), "asked again without raw movement");
});

test("input-capture: a refusal is answered and reported", async () => {
  const { capture, said, settle, page } = setup({}, () => Object.assign(new Error("needs a click"), { name: "NotAllowedError" }));
  await capture();
  page.dispatchEvent(event("keydown", { code: "KeyW", key: "w" }));
  await settle();
  assert.deepEqual([said("captured"), said("onCapture"), said("onKey")], [[{ captured: false, error: "needs a click" }], [{ captured: false, error: "needs a click" }], []]);
});

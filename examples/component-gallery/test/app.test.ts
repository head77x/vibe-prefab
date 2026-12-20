// SPDX-License-Identifier: Apache-2.0
// Headless tests for the gallery Program: ui-memory instead of the DOM, a probe instead of the printer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "../../../languages/typescript/src/catalog.js";
import { RendererMemory } from "../../../languages/typescript/src/components/renderer-memory/index.js";
import { UiMemory } from "../../../languages/typescript/src/components/ui-memory/index.js";
import type { ComponentClass, Payload } from "../../../languages/typescript/src/framework/component.js";
import { use } from "../../../languages/typescript/src/framework/program.js";
import { Probe, type Received } from "../../../languages/typescript/src/framework/testing.js";
import { interfaces } from "../../../languages/typescript/src/interfaces/index.js";
import { checkComponent, type ComponentManifest } from "../../../languages/typescript/src/schema.js";
import { GalleryDirector } from "../components/gallery-director/index.js";
import directorManifest from "../components/gallery-director/component.json" with { type: "json" };
import { createGalleryProgram, galleryThings } from "../things.js";
import { nodeNetworkThings } from "../node-things.js";
import { createTestProgram } from "../../../languages/typescript/src/framework/testing.js";

const UI = { thing: "ui", component: "ui" };

async function setup() {
  const errors: unknown[] = [];
  const printed: Received[] = [];
  const frames: unknown[] = [];
  const program = createGalleryProgram({ ui: use("ui", UiMemory, { width: 1280, height: 800 }), renderer: use("renderer", RendererMemory, { frames: frames as never, keep: 2 }), printer: { key: "print", type: Probe, props: { received: printed } }, program: { onError: (e) => errors.push(e) } });
  program.addThing({ id: "probe", components: [{ key: "probe", type: Probe, props: { received: [] } }] });
  const answers: Received[] = [];
  program.addThing({ id: "answers", components: [{ key: "probe", type: Probe, props: { received: answers } }] });
  program.tick(0.016);
  await program.whenIdle();
  let n = 0;
  const ask = async (action: string, payload: Payload) => {
    const name = `a${n++}`;
    program.send(UI, action, { ...payload, reply: { to: { thing: "answers", component: "probe" }, action: name } });
    await program.whenIdle();
    return answers.find((a) => a.action === name)?.payload as Record<string, unknown>;
  };
  const inspect = async (id: string) => (await ask("inspect", { id }))?.element as { text: string; value: string; layout: { visible: boolean }; attrs: Record<string, string>; style: Record<string, string>; nodes: { text?: string; attrs?: Record<string, string>; children?: { text?: string }[] }[] };
  const dispatch = async (id: string, event: string, extra: Payload = {}) => {
    program.send(UI, "dispatch", { id, event, ...extra });
    await program.whenIdle();
  };
  const log = async () => ((await inspect("log"))?.nodes ?? []).map((li) => li.children?.map((c) => c.text ?? "").join("") ?? "");
  return { program, errors, printed, ask, inspect, dispatch, log, frames };
}

test("the gallery's own component matches its manifest", () => {
  const problems = checkComponent(GalleryDirector as ComponentClass, directorManifest as ComponentManifest, interfaces);
  assert.deepEqual(problems, []);
});

test("the gallery uses every stage 1-4 component (benchmark coverage; Node-only ones in its Node side)", () => {
  const used = new Set([...galleryThings(), ...nodeNetworkThings({ component: "x" })].flatMap((t) => t.components.map((c) => c.type)));
  const stage1 = Object.entries(catalog).filter(([name, e]) => !name.startsWith("ui-") && e.manifest.tags?.some((t) => ["vcl", "dialogs", "data", "network", "fmx", "sensor"].includes(t)));
  const missing = stage1.filter(([name, e]) => !used.has(e.type) && name !== "print").map(([name]) => name);
  assert.ok(stage1.length >= 52, `found ${stage1.length} stage-1 components`);
  assert.deepEqual(missing, []);
});

test("the gallery starts cleanly and draws its frame", async () => {
  const g = await setup();
  assert.deepEqual(g.errors, []);
  for (const id of ["main", "menu", "toolbar", "status", "tree", "tabs", "pageStandard", "grid", "calendar", "log"]) assert.ok(await g.inspect(id), `${id} is drawn`);
  const bounds = async (id: string) => ((await g.ask("get", { id })) as { bounds: { left: number; top: number; width: number; height: number } }).bounds;
  assert.deepEqual(await bounds("tree"), { left: 0, top: 66, width: 200, height: 710 });
  assert.deepEqual(await bounds("tabs"), { left: 205, top: 66, width: 750, height: 710 });
  assert.equal((await g.ask("get", { id: "pageWin32" }))?.visible, false);
});

test("events reach the log and the status bar", async () => {
  const g = await setup();
  await g.dispatch("edit", "input", { value: "hello" });
  await g.dispatch("listMulti", "click", { data: { index: "2" } });
  const lines = await g.log();
  assert.equal(lines[0], "listMulti.OnClick  itemIndex=2 item=Arrow keys selected=[2]");
  assert.equal(lines[1], "edit.OnChange  text=hello");
  assert.equal(lines[2], "paint.OnPaint");
  assert.equal((await g.inspect("status"))?.nodes[1]?.text, "3 event(s)");
});

test("controls are wired together: slider → progress, tree → tabs, timer → label", async () => {
  const g = await setup();
  await g.dispatch("slider", "input", { value: "7" });
  assert.equal((await g.inspect("progress"))?.attrs["aria-valuenow"], "70");
  await g.dispatch("tree", "click", { data: { path: "2" } });
  assert.equal((await g.ask("get", { id: "pageWin32" }))?.visible, true);
  for (let i = 0; i < 3; i++) g.program.tick(0.4);
  await g.program.whenIdle();
  assert.match((await g.inspect("timerLabel"))?.text ?? "", /TTimer: 1 tick/);
});

test("menu, toolbar, buttons, and shortcuts run actions: dialogs, clipboard, grid, print", async () => {
  const g = await setup();
  await g.dispatch("@root", "keydown", { key: "F1" });
  assert.equal((await g.inspect("dialogs"))?.layout.visible, true);
  assert.match((await g.inspect("dialogs"))?.text ?? "", /component gallery/);
  await g.dispatch("dialogs", "keydown", { key: "Enter" });
  assert.equal((await g.inspect("dialogs"))?.layout.visible, false);
  assert.equal((await g.log())[0], "dialogs.ModalResult  button=OK");

  await g.dispatch("edit", "input", { value: "TForm1" });
  await g.dispatch("toolbar", "click", { data: { name: "copy" } });
  await g.dispatch("sysPaste", "click");
  assert.match((await g.inspect("memo"))?.value ?? "", /\nTForm1$/);

  await g.dispatch("menu", "click", { data: { path: "0/0" } });
  await g.dispatch("menu", "click", { data: { path: "2/0" } });
  assert.equal((await g.inspect("grid"))?.layout.visible, false);
  await g.dispatch("sysPrint", "click");
  assert.equal(g.printed[0]?.action, "printText");

  await g.dispatch("@root", "keydown", { key: "m", ctrl: true });
  assert.match((await g.inspect("dialogs"))?.text ?? "", /Save changes/);
  await g.dispatch("dialogs", "click", { data: { button: "No" } });
  assert.equal((await g.log())[0], "dialogs.ModalResult  button=No");
  await g.dispatch("sysFind", "click");
  assert.equal((await g.inspect("finder"))?.layout.visible, true);
  assert.deepEqual(g.errors, []);
});

test("the Data tab: master-detail, data-aware controls, navigator, filter, and aggregate", async () => {
  const g = await setup();
  type N = { tag: string; text?: string; attrs?: Record<string, string>; children?: N[] };
  const rows = async (id: string) => (((await g.inspect(id))?.nodes as unknown as N[])[0]?.children?.find((c) => c.tag === "tbody")?.children ?? []).map((tr) => (tr.children ?? []).map((td) => td.text ?? ""));
  assert.deepEqual((await rows("dbGrid")).map((r) => r[1]), ["Ada Lovelace", "Linus Torvalds", "Grace Hopper", "Sejong"]);
  assert.deepEqual((await rows("dbOrders")).map((r) => r[1]), ["Analytical Engine", "Notes"]);
  assert.equal((await g.inspect("ordersTotal"))?.text, "Orders total: 1960");
  assert.equal((await g.inspect("dbName"))?.value, "Ada Lovelace");

  await g.dispatch("dbGrid", "click", { data: { row: "2", col: "1" } });
  assert.equal((await g.inspect("dbText"))?.text, "Grace Hopper");
  assert.deepEqual((await rows("dbOrders")).map((r) => r[1]), ["Compiler", "Debugger"]);
  assert.equal((await g.inspect("ordersTotal"))?.text, "Orders total: 1260");

  await g.dispatch("dbName", "input", { value: "Rear Admiral Hopper" });
  await g.dispatch("dbNav", "click", { data: { name: "post" } });
  assert.equal((await rows("dbGrid"))[2]?.[1], "Rear Admiral Hopper");
  assert.match((await g.log())[0] ?? "", /customers.OnAfterPost/);

  await g.dispatch("dbOrdersNav", "click", { data: { name: "append" } });
  await g.dispatch("dbOrders", "dblclick", { data: { row: "2", col: "1" } });
  await g.dispatch("dbOrders", "change", { value: "Nanosecond wire" });
  await g.dispatch("dbOrders", "dblclick", { data: { row: "2", col: "2" } });
  await g.dispatch("dbOrders", "change", { value: "40" });
  assert.deepEqual((await rows("dbOrders")).map((r) => r[1]), ["Compiler", "Debugger", "Nanosecond wire"]);
  assert.equal((await g.inspect("ordersTotal"))?.text, "Orders total: 1300");

  await g.dispatch("dbFilter", "keydown", { key: "Enter" });
  await g.dispatch("dbFilter", "input", { value: "vip" });
  await g.dispatch("dbFilter", "keydown", { key: "Enter" });
  assert.deepEqual((await rows("dbGrid")).map((r) => r[1]), ["Ada Lovelace", "Rear Admiral Hopper"]);
  await g.dispatch("dbFilter", "input", { value: "credit >" });
  await g.dispatch("dbFilter", "keydown", { key: "Enter" });
  assert.ok((await g.log()).slice(0, 2).some((l) => /customers.OnPostError .*filter/.test(l)));
  assert.deepEqual(g.errors, []);
});

test("the Network tab: the built-in demo API over HTTP and REST into a dataset", async () => {
  const g = await setup();
  await g.dispatch("btnHttpGet", "click");
  assert.match((await g.inspect("netResponse"))?.value ?? "", /^200 OK\n\{"items":\[/);
  await g.dispatch("netUrl", "input", { value: "https://demo.local/api/hello" });
  await g.dispatch("netUrl", "keydown", { key: "Enter" });
  assert.equal((await g.inspect("netResponse"))?.value, "200 OK\nHello from the built-in demo API");
  await g.dispatch("netUrl", "input", { value: "https://demo.local/api/customers" });
  await g.dispatch("btnRest", "click");
  type N = { tag: string; text?: string; children?: N[] };
  const rows = (((await g.inspect("netGrid"))?.nodes as unknown as N[])[0]?.children?.find((c) => c.tag === "tbody")?.children ?? []).map((tr) => (tr.children ?? []).map((td) => td.text ?? ""));
  assert.deepEqual(rows.map((r) => r[1]), ["Ada Lovelace", "Grace Hopper", "Sejong"]);
  assert.match((await g.log()).join("\n"), /rest.OnAfterExecute .*status=200/);
  await g.dispatch("netUrl", "input", { value: "https://demo.local/api/nothing" });
  await g.dispatch("btnHttpGet", "click");
  assert.match((await g.inspect("netResponse"))?.value ?? "", /^404 Not Found/);
  assert.deepEqual(g.errors, []);
});

test("the Node side: HTTP server + http-fetch, TCP echo, UDP echo, and SMTP errors", async () => {
  const t = createTestProgram(nodeNetworkThings({ thing: "probe", component: "probe" }, { smtpPort: 1 }));
  await t.program.whenIdle();
  const url = String(t.payloads("apiListening")[0]?.url);
  const res = await fetch(`${url}/api/customers`);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(((await res.json()) as { items: unknown[] }).items.length, 3);
  const wait = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)).then(() => t.program.whenIdle());
  };
  await t.request({ thing: "tcpClient", component: "client" }, "connect", { port: t.payloads("tcpListening")[0]?.port });
  await t.request({ thing: "tcpClient", component: "client" }, "sendText", { text: "hello tcp" });
  await wait(() => t.payloads("tcpData").length > 0);
  assert.equal(t.payloads("tcpData")[0]?.text, "hello tcp");
  await t.request({ thing: "udpClient", component: "udp" }, "sendText", { port: t.payloads("udpListening")[0]?.port, text: "hello udp" });
  await wait(() => t.payloads("udpData").length > 0);
  assert.equal(t.payloads("udpData")[0]?.text, "hello udp");
  await t.request({ thing: "mailer", component: "smtp" }, "sendMail", { to: "a@example.test", subject: "x", text: "y" });
  assert.match(String(t.payloads("mailError")[0]?.error), /ECONNREFUSED/);
  t.program.end();
  await t.program.whenIdle();
});

test("the FMX tab: aligns, shapes and effects, animations, the 3D scene, sensors, camera, and media", async () => {
  const g = await setup();
  const bounds = async (id: string) => ((await g.ask("get", { id })) as { bounds: Record<string, number> }).bounds;
  assert.deepEqual(await bounds("fmxTop"), { left: 6, top: 6, width: 288, height: 26 });
  assert.deepEqual(await bounds("fmxCenter"), { left: 128, top: 79, width: 44, height: 44 });
  assert.deepEqual(await bounds("fmxPinned"), { left: 114, top: 144, width: 180, height: 22 });
  assert.equal((await bounds("fmxScaled")).scale, 2.125);
  assert.match((await g.inspect("fmxStar"))?.style.filter ?? "", /drop-shadow/);
  assert.equal((await g.inspect("fmxPhotoFx"))?.style.filter, "grayscale(1)");
  await g.dispatch("fmxPhotoFx", "click");
  assert.equal((await g.inspect("fmxPhotoFx"))?.style.filter, undefined);

  for (let i = 0; i < 5; i++) g.program.tick(0.25);
  await g.program.whenIdle();
  const angle = Number.parseFloat((await g.inspect("fmxSpinner"))?.style.rotate ?? "0");
  assert.ok(Math.abs(angle - 180) < 5, `rotated ${angle}deg after 1.25 s of a 2.5 s turn`);
  await g.dispatch("btnRun", "click");
  for (let i = 0; i < 10; i++) g.program.tick(0.25);
  await g.program.whenIdle();
  assert.deepEqual(await bounds("fmxRunner"), { left: 4, top: 52, width: 22, height: 22 });
  assert.match((await g.log()).join("\n"), /fmxRunner.OnFinish/);

  const frame = g.frames.at(-1) as { objects: { shape: string }[]; lights: { kind: string }[]; background: string };
  assert.deepEqual(frame.objects.map((o) => o.shape).sort(), ["box", "plane", "sphere", "torus"]);
  assert.deepEqual(frame.lights.map((l) => l.kind).sort(), ["ambient", "directional"]);
  assert.equal(frame.background, "#1c2230");

  await g.dispatch("btnLocate", "click");
  assert.match((await g.inspect("fmxSensorText"))?.text ?? "", /Location: .*no location/);
  await g.dispatch("btnCamOpen", "click");
  await g.dispatch("btnCamShot", "click");
  assert.match(String((await g.inspect("fmxPhoto"))?.nodes[0]?.attrs?.src), /^data:image\/png/);
  assert.match(String((await g.inspect("fmxPlayer"))?.nodes[0]?.attrs?.src), /^data:audio\/wav;base64,UklGR/);
  assert.deepEqual(g.errors, []);
});

// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../../../languages/typescript/src/framework/component.js";

const at = (thing: string, component: string): Address => ({ thing, component });
const LOG = at("log", "list");
const STATUS = at("status", "status");

/**
 * The gallery's own glue (the code a Delphi demo keeps in its form unit): writes every event to the event
 * log and the status bar, and wires a few controls together (the slider drives a progress bar, the tree
 * picks a tab, the timer moves a progress bar, the actions open dialogs).
 */
export class GalleryDirector extends Component {
  /** How many log lines to keep. */
  logSize = 200;

  #lines = 0;
  #gridShown = true;
  #ticks = 0;
  #card = 0;
  #real = false;
  #motion = "";
  #heading = "";

  /** Any control event: { sender, event, ...details } (handlers add event in their payload). */
  event(payload: Record<string, unknown>): void {
    this.#log(payload);
  }

  /** The paint box asks for painting. */
  paint(payload: Record<string, unknown>): void {
    const commands = [
      { op: "fillRect", x: 10, y: 10, width: 80, height: 50, color: "#0a64d6" },
      { op: "fillCircle", x: 150, y: 40, radius: 28, color: "#e8a317" },
      { op: "line", x1: 10, y1: 90, x2: 230, y2: 90, color: "#c42b1c", lineWidth: 3 },
      { op: "strokeRect", x: 190, y: 14, width: 40, height: 40, color: "#2e7d32", lineWidth: 2 },
      { op: "text", x: 12, y: 120, text: "TPaintBox.Canvas", color: "#555", font: "13px system-ui, sans-serif" },
    ];
    this.send(at("paint", "paint"), "draw", { commands });
    this.#log({ ...payload, event: "OnPaint" });
  }

  /** A click on the paint box: a dot where it was. */
  dot(payload: { x?: number; y?: number } & Record<string, unknown>): void {
    this.send(at("paint", "paint"), "draw", { commands: [{ op: "fillCircle", x: payload.x ?? 0, y: payload.y ?? 0, radius: 4, color: "#7b1fa2" }] });
    this.#log({ ...payload, event: "OnMouseDown" });
  }

  /** The track bar moved: the progress bar follows. */
  slide(payload: { position?: number } & Record<string, unknown>): void {
    this.send(at("progress", "progress"), "setPosition", { position: (payload.position ?? 0) * 10 });
    this.#log({ ...payload, event: "OnChange" });
  }

  /** The tree picked a node: its category's tab opens. */
  pickTree(payload: { path?: string } & Record<string, unknown>): void {
    const tab = Number(String(payload.path ?? "").split("/")[0]);
    if (Number.isInteger(tab)) this.send(at("tabs", "tabs"), "setTabIndex", { tabIndex: tab });
    this.#log({ ...payload, event: "OnChange" });
  }

  /** The timer fired: the marquee bar steps and the clock label updates. */
  tick(payload: Record<string, unknown>): void {
    this.#ticks += 1;
    this.send(at("timerProgress", "progress"), "setPosition", { position: (this.#ticks % 11) * 10 });
    this.send(at("timerLabel", "label"), "setCaption", { caption: `TTimer: ${this.#ticks} tick(s)` });
    if (this.#ticks % 10 === 1) this.#log({ ...payload, event: "OnTimer" });
  }

  /** An action ran (from the menu, the toolbar, a button, or a shortcut). */
  run(payload: { name?: string } & Record<string, unknown>): void {
    this.#log({ ...payload, event: "OnExecute" });
    const dialog = at("dialogs", "message");
    switch (payload.name) {
      case "about":
        return this.send(dialog, "show", { title: "About", message: "Vibe Prefab component gallery\nDelphi / C++Builder benchmark, stage 1.", reply: this.replyTo("answered") });
      case "message":
        return this.send(dialog, "show", { kind: "confirm", message: "Save changes before closing?", buttons: ["Yes", "No", "Cancel"], reply: this.replyTo("answered") });
      case "input":
        return this.send(dialog, "show", { title: "InputBox", message: "Your name:", input: "Ada", buttons: ["OK", "Cancel"], reply: this.replyTo("answered") });
      case "find":
        return this.send(at("finder", "find"), "execute");
      case "copy":
        return this.send(at("edit", "edit"), "getText", { reply: this.replyTo("copy") });
      case "paste":
        return this.send(at("clipboard", "clipboard"), "getText", { reply: this.replyTo("pasted") });
      case "new":
        return this.send(at("grid", "grid"), "addRow", { cells: ["New", String(new Date().getFullYear()), "—"] });
      case "print":
        return this.send(at("printer", "print"), "printText", { title: "Gallery", text: "Printed from the Vibe Prefab component gallery." });
      case "popup":
        return this.send(at("popup", "menu"), "popup", { x: 260, y: 200 });
      case "grid":
        this.#gridShown = !this.#gridShown;
        this.send(at("menu", "menu"), "setChecked", { name: "grid", checked: this.#gridShown });
        return this.send(at("grid", "control"), "setVisible", { visible: this.#gridShown });
      case "exit":
        return this.send(dialog, "show", { kind: "warning", message: "A page cannot close itself — this is where Application.Terminate would go." });
    }
  }

  /** A toolbar button: alignment buttons are only logged, the others run their action. */
  toolbar(payload: { name?: string } & Record<string, unknown>): void {
    if (payload.name === "left" || payload.name === "center") return this.#log({ ...payload, event: "OnClick" });
    this.send(at("actions", "actions"), "execute", { name: payload.name });
  }

  /** Show the other card of the card panel. */
  nextCard(payload: Record<string, unknown>): void {
    this.#card = (this.#card + 1) % 2;
    this.send(at("cards", "panel"), "setActiveCard", { index: this.#card });
    this.#log({ ...payload, event: "OnClick" });
  }

  /** The filter box: apply its text as the customers' filter (empty clears it). */
  filter(payload: { text?: string } & Record<string, unknown>): void {
    this.send(at("customers", "dataset"), "setFilter", { filter: payload.text ?? "" });
    this.#log({ ...payload, event: "OnInvokeSearch" });
  }

  /** The orders changed or scrolled: ask for their total. */
  orderTotal(): void {
    this.send(at("orders", "dataset"), "aggregate", { field: "amount", op: "sum", reply: this.replyTo("total") });
  }

  /** From the orders: their total. */
  total({ value }: { value?: number | null }): void {
    this.send(at("ordersTotal", "label"), "setCaption", { caption: `Orders total: ${value ?? 0}` });
  }

  /** The "real network" check box. */
  netMode(payload: { checked?: boolean } & Record<string, unknown>): void {
    this.#real = !!payload.checked;
    this.#log({ ...payload, event: "OnClick" });
  }

  /** GET the URL in the URL box. */
  httpGet(): void {
    this.send(at("netUrl", "edit"), "getText", { reply: this.replyTo("withUrl", "get") });
  }

  /** Load the URL's records into the dataset through the REST client. */
  restLoad(): void {
    this.send(at("netUrl", "edit"), "getText", { reply: this.replyTo("withUrl", "rest") });
  }

  /** From the URL box: its text, and what to do with it. */
  withUrl({ text = "", context }: { text?: string; context?: string }): void {
    const http = at(this.#real ? "realHttp" : "demoApi", "http");
    this.send(at("netResponse", "memo"), "setText", { text: `${context === "rest" ? "REST GET" : "GET"} ${text} …` });
    if (context === "get") return this.send(http, "request", { url: text, reply: this.replyTo("httpDone") });
    let base = "";
    let resource = "";
    try {
      const url = new URL(text);
      resource = url.pathname.split("/").pop() ?? "";
      base = new URL("./", url).href;
    } catch {
      base = text;
    }
    this.send(at("rest", "rest"), "setBaseURL", { baseURL: base, http });
    this.send(at("rest", "rest"), "execute", { resource, reply: this.replyTo("httpDone") });
  }

  /** From http or REST: the answer. */
  httpDone(r: { status?: number; statusText?: string; body?: string; data?: unknown; error?: string }): void {
    const body = r.body ?? (r.data === undefined ? "" : JSON.stringify(r.data, null, 2));
    const text = r.error !== undefined ? `Error: ${r.error}` : `${r.status ?? ""} ${r.statusText ?? ""}\n${body}`;
    this.send(at("netResponse", "memo"), "setText", { text });
    this.#log({ sender: this.#real ? "realHttp" : "demoApi", event: "Response", ...(r.error !== undefined ? { error: r.error } : { status: r.status }) });
  }

  /** Connect the WebSocket to the URL in its box. */
  wsOpen(): void {
    this.send(at("wsUrl", "edit"), "getText", { reply: this.replyTo("wsConnect") });
  }

  /** From the WebSocket URL box. */
  wsConnect({ text }: { text?: string }): void {
    this.send(at("wsState", "label"), "setCaption", { caption: `WebSocket: connecting to ${text} …` });
    this.send(at("ws", "ws"), "open", { url: text });
  }

  /** Send the message box's text over the WebSocket. */
  wsSend(payload: { text?: string } & Record<string, unknown>): void {
    this.send(at("ws", "ws"), "sendText", { text: payload.text ?? "" });
    this.send(at("wsText", "edit"), "clear");
  }

  /** From the WebSocket: open, message, close, error. */
  wsEvent(payload: Record<string, unknown>): void {
    const what = "url" in payload ? "open" : "data" in payload ? `message: ${String(payload.data)}` : "error" in payload ? `error: ${String(payload.error)}` : `closed (${String(payload.code)})`;
    this.send(at("wsState", "label"), "setCaption", { caption: `WebSocket: ${what}` });
    this.#log({ ...payload, event: "url" in payload ? "OnOpen" : "data" in payload ? "OnMessage" : "error" in payload ? "OnError" : "OnClose" });
  }

  /** Ask for the location once (TLocationSensor). */
  locate(payload: Record<string, unknown>): void {
    this.send(at("fmxSensorText", "label"), "setCaption", { caption: "Location: asking…" });
    this.send(at("gps", "sensor"), "getLocation", { reply: this.replyTo("located") });
    this.#log({ ...payload, event: "OnClick" });
  }

  /** From the location sensor. */
  located({ latitude, longitude, accuracy, error }: { latitude?: number; longitude?: number; accuracy?: number; error?: string }): void {
    const caption = error ? `Location: ${error}` : `Location: ${latitude?.toFixed(5)}, ${longitude?.toFixed(5)} (±${Math.round(accuracy ?? 0)} m)`;
    this.send(at("fmxSensorText", "label"), "setCaption", { caption });
    this.#log({ sender: "gps", event: error ? "OnError" : "OnLocationChanged", ...(error ? { error } : { latitude, longitude }) });
  }

  /** The sensors switch. */
  sensors(payload: { checked?: boolean } & Record<string, unknown>): void {
    const active = !!payload.checked;
    this.send(at("motion", "sensor"), "setActive", { active });
    this.send(at("compass", "sensor"), "setActive", { active });
    if (active) {
      this.send(at("motion", "sensor"), "requestPermission", {});
      this.send(at("compass", "sensor"), "requestPermission", {});
    }
    this.send(at("fmxSensorText", "label"), "setCaption", { caption: active ? "Sensors: waiting for data (a phone or tablet reports motion)…" : "Sensors: off" });
    this.#log({ ...payload, event: "OnClick" });
  }

  /** From the motion sensor. */
  motionData({ acceleration }: { acceleration?: { x: number; y: number; z: number } }): void {
    const a = acceleration ?? { x: 0, y: 0, z: 0 };
    this.#motion = `acceleration ${a.x.toFixed(1)}, ${a.y.toFixed(1)}, ${a.z.toFixed(1)} m/s²`;
    this.send(at("fmxSensorText", "label"), "setCaption", { caption: `Sensors: ${this.#motion}${this.#heading ? ` · ${this.#heading}` : ""}` });
  }

  /** From the orientation sensor. */
  orientationData({ heading, beta, gamma }: { heading?: number | null; beta?: number; gamma?: number }): void {
    this.#heading = `heading ${heading === null || heading === undefined ? "?" : Math.round(heading)}°, tilt ${Math.round(beta ?? 0)}° / ${Math.round(gamma ?? 0)}°`;
    this.send(at("fmxSensorText", "label"), "setCaption", { caption: `Sensors: ${this.#motion ? `${this.#motion} · ` : ""}${this.#heading}` });
  }

  /** A sensor could not work here. */
  sensorError(payload: { error?: string } & Record<string, unknown>): void {
    this.send(at("fmxSensorText", "label"), "setCaption", { caption: `Sensors: ${payload.error ?? "not available"}` });
    this.#log({ ...payload, event: "OnError" });
  }

  /** From the edit: its text, to copy. */
  copy({ text }: { text?: string }): void {
    this.send(at("clipboard", "clipboard"), "setText", { text: text ?? "" });
    this.#log({ sender: "clipboard", event: "Copy", text });
  }

  /** From the clipboard. */
  pasted({ text }: { text?: string }): void {
    this.send(at("memo", "memo"), "append", { line: text ?? "" });
    this.#log({ sender: "clipboard", event: "Paste", text });
  }

  /** From a message box. */
  answered({ button, value }: { button?: string; value?: string }): void {
    this.#log({ sender: "dialogs", event: "ModalResult", button, ...(value ? { value } : {}) });
  }

  #log(payload: Record<string, unknown>): void {
    const { sender = "?", event = "event", ...rest } = payload;
    const details = Object.entries(rest)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
      .join(" ");
    const line = `${String(sender)}.${String(event)}${details ? `  ${details}` : ""}`;
    this.send(LOG, "add", { item: line, index: 0 });
    this.#lines += 1;
    if (this.#lines > this.logSize) this.send(LOG, "remove", { index: this.logSize });
    this.send(STATUS, "setPanel", { index: 0, text: line });
    this.send(STATUS, "setPanel", { index: 1, text: `${this.#lines} event(s)` });
  }
}

export default GalleryDirector;

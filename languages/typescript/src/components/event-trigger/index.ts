// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

export type TriggerEvent =
  | "pointerEnter" | "pointerExit" | "pointerDown" | "pointerUp" | "pointerClick" | "scroll"
  | "beginDrag" | "drag" | "endDrag" | "drop"
  | "select" | "deselect" | "updateSelected" | "submit" | "cancel" | "move";

const DOM: Record<string, TriggerEvent> = { pointerenter: "pointerEnter", pointerleave: "pointerExit", pointerdown: "pointerDown", pointerup: "pointerUp", click: "pointerClick", wheel: "scroll" };

/**
 * Sends Handlers for the pointer, drag, selection, and keyboard events of a control (Unity's EventTrigger).
 * Each entry pairs an event with a Handler, which gets { sender, event, x?, y?, … } (drag adds dx, dy; drop
 * adds dragged; endDrag adds dropped; move adds direction). Pointer events come from its own element; drags,
 * drops, selection, submit, cancel, and move come from the event-system it reports to.
 *
 * @tags ui, events, unity
 */
export class EventTrigger extends Component {
  /** Which Handler hears which event. A Handler without action gets on<Event> (onPointerClick, onDrop…). */
  triggers: { event: TriggerEvent; handler: Handler }[] = [];
  eventSystem: Address = { thing: "events", component: "event-system" };
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    for (const event of Object.keys(DOM)) this.#ui.listen(event, this.#me(), "uiEvent");
  }

  /** Change the trigger list. */
  setTriggers({ triggers }: { triggers: { event: TriggerEvent; handler: Handler }[] }): void {
    this.triggers = triggers;
  }

  /** From the ui: a pointer event on its element. */
  uiEvent(e: UiEvent): void {
    const event = DOM[e.event];
    if (!event) return;
    if (event === "pointerDown") this.send(this.eventSystem, "press", { to: this.#me() });
    if (event === "pointerUp") this.send(this.eventSystem, "release", { to: this.#me() });
    this.#emit(event, { ...(e.x !== undefined ? { x: e.x, y: e.y } : {}), ...(e.button !== undefined ? { button: e.button } : {}) });
  }

  /** From the event-system: drag, drop, selection, and keyboard events. */
  onSystemEvent({ event, ...data }: { event: TriggerEvent } & Record<string, unknown>): void {
    this.#emit(event, data);
  }

  #emit(event: TriggerEvent, data: Record<string, unknown>): void {
    const name = `on${event[0]?.toUpperCase()}${event.slice(1)}`;
    for (const t of this.triggers) if (t.event === event) fire((to, a, p) => this.send(to, a, p), t.handler, name, { sender: this.thingId, event, ...data });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default EventTrigger;

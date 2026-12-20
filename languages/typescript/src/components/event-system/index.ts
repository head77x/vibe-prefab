// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { ROOT, type UiEvent, uiClient } from "../../interfaces/ui.js";

const ARROWS: Record<string, string> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/**
 * The page-wide half of pointer and keyboard events (Unity's EventSystem with its input module): it keeps the
 * selected object, turns a press followed by movement past dragThreshold into beginDrag / drag / endDrag, finds
 * the drop target, and sends submit (Enter), cancel (Escape), and move (arrow keys) to the selected object.
 * event-trigger components report presses and releases to it and hear back through onSystemEvent.
 * Element listeners run before page listeners, so a press reaches it before the page's pointerdown.
 *
 * @tags ui, events, unity
 */
export class EventSystem extends Component {
  /** Pointer movement in px before a press becomes a drag. */
  dragThreshold = 10;
  /** Send updateSelected to the selected object every update. */
  sendUpdateSelected = false;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => ROOT);
  #selected: ResolvedAddress | null = null;
  #pressed: ResolvedAddress | null = null;
  /** A press was reported for the page pointerdown that comes next. */
  #fresh = false;
  #from: { x: number; y: number } | null = null;
  #at: { x: number; y: number } = { x: 0, y: 0 };
  #dragging = false;
  #drop: ResolvedAddress | null = null;

  start(): void {
    const me = { thing: this.thingId, component: this.componentKey };
    for (const event of ["pointerdown", "pointermove", "pointerup", "keydown"]) this.#ui.listen(event, me, "uiEvent");
  }

  update(): void {
    if (this.sendUpdateSelected && this.#selected) this.#tell(this.#selected, "updateSelected", {});
  }

  /** From an event-trigger: the pointer went down on it. It becomes the selected object and may start a drag. */
  press({ to }: { to: ResolvedAddress }): void {
    this.#pressed = to;
    this.#fresh = true;
    this.#from = null;
    this.#dragging = false;
    this.#drop = null;
    this.setSelected({ to });
  }

  /** From an event-trigger: the pointer came up on it (it is the drop target when something is dragged). */
  release({ to }: { to: ResolvedAddress }): void {
    if (this.#dragging && !same(to, this.#pressed)) this.#drop = to;
  }

  /** Select an object (null clears the selection): the old one hears deselect, the new one select. */
  setSelected({ to }: { to: ResolvedAddress | null }): void {
    if (same(to, this.#selected)) return;
    if (this.#selected) this.#tell(this.#selected, "deselect", {});
    this.#selected = to;
    if (to) this.#tell(to, "select", {});
  }

  /**
   * Answer what is selected and dragged.
   * @replies selected: string - Thing id of the selected object ("" for none).
   * @replies dragging: string - Thing id of the object being dragged ("" for none).
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { selected: this.#selected?.thing ?? "", dragging: this.#dragging ? (this.#pressed?.thing ?? "") : "" });
  }

  /** From the ui: a page-wide pointer or key event. */
  uiEvent(e: UiEvent): void {
    const x = e.x ?? this.#at.x;
    const y = e.y ?? this.#at.y;
    switch (e.event) {
      case "pointerdown":
        if (!this.#fresh) {
          this.#pressed = null;
          this.setSelected({ to: null }); // pressed on nothing: Unity clears the selection
        } else this.#from = { x, y };
        this.#fresh = false;
        break;
      case "pointermove": {
        const p = this.#pressed;
        if (p && this.#from) {
          if (!this.#dragging && Math.hypot(x - this.#from.x, y - this.#from.y) >= this.dragThreshold) {
            this.#dragging = true;
            this.#tell(p, "beginDrag", { x: this.#from.x, y: this.#from.y });
            this.#at = this.#from;
          }
          if (this.#dragging) this.#tell(p, "drag", { x, y, dx: x - this.#at.x, dy: y - this.#at.y });
        }
        break;
      }
      case "pointerup": {
        const p = this.#pressed;
        if (p && this.#dragging) {
          if (this.#drop) this.#tell(this.#drop, "drop", { x, y, dragged: p.thing });
          this.#tell(p, "endDrag", { x, y, dropped: this.#drop?.thing ?? "" });
        }
        this.#pressed = null;
        this.#from = null;
        this.#dragging = false;
        this.#drop = null;
        break;
      }
      case "keydown": {
        const s = this.#selected;
        if (!s) break;
        if (e.key === "Enter") this.#tell(s, "submit", {});
        else if (e.key === "Escape") this.#tell(s, "cancel", {});
        else if (e.key && ARROWS[e.key]) this.#tell(s, "move", { direction: ARROWS[e.key] });
        break;
      }
    }
    this.#at = { x, y };
  }

  #tell(to: ResolvedAddress, event: string, data: Record<string, unknown>): void {
    this.send(to, "onSystemEvent", { event, ...data });
  }
}

const same = (a: ResolvedAddress | null, b: ResolvedAddress | null) => a === b || (!!a && !!b && a.thing === b.thing && a.component === b.component);

export default EventSystem;

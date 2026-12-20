import { type Address, Component } from "vibe-prefab/framework/component.js";

/** Counts clicks and shows the count on a label. An app's own component: it lives in this repository, not in the catalog. */
export class ClickCounter extends Component {
  /** How many times the button was clicked. */
  count = 0;
  /** The label that shows the count. */
  label: Address = { thing: "title", component: "label" };

  start(): void {
    this.#show();
  }

  /** Adds one to the count. Wire a button's onClick to it. */
  increment(): void {
    this.count += 1;
    this.#show();
  }

  #show(): void {
    this.send(this.label, "setCaption", { caption: `Clicked ${this.count} ${this.count === 1 ? "time" : "times"}` });
  }
}

export default ClickCounter;

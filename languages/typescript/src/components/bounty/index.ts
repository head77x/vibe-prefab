// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** When its Thing dies (onDeath), adds points to a ScoreKeeper. */
export class Bounty extends Component {
  points = 100;
  scoreKeeper: Address = { thing: "director", component: "score" };

  onDeath(): void {
    this.send(this.scoreKeeper, "add", { points: this.points });
  }
}

export default Bounty;

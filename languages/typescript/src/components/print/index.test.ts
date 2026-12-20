// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { createTestProgram } from "../../framework/testing.js";
import { Print } from "./index.js";

test("print: prints a document of its own through a hidden frame", async () => {
  const window = new Window();
  const document = window.document as unknown as Document;
  const t = createTestProgram([{ id: "printer", components: [{ key: "print", type: Print, props: { document } }] }]);
  await t.request({ thing: "printer", component: "print" }, "printText", { text: "a < b", title: "Report" });
  const frame = document.querySelector("iframe");
  assert.ok(frame);
  assert.match(frame.srcdoc, /<title>Report<\/title>/);
  assert.match(frame.srcdoc, /a &lt; b/);
  assert.equal(frame.getAttribute("aria-hidden"), "true");
  await window.happyDOM.close();
});

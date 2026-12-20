// SPDX-License-Identifier: Apache-2.0
import { createTestProgram } from "../../framework/testing.js";
import { CONFORMANCE_ROUTES, runHttpConformance } from "../../interfaces/http.testkit.js";
import { HttpServer } from "../http-server/index.js";
import { HttpFetch } from "./index.js";

// The real network, against a local http-server serving the conformance routes.
runHttpConformance("http-fetch", HttpFetch, async () => {
  const t = createTestProgram([{ id: "server", components: [{ key: "server", type: HttpServer, props: { routes: CONFORMANCE_ROUTES, onListening: { thing: "probe", component: "probe" } } }] }]);
  await t.program.whenIdle();
  const base = String(t.payloads("onListening")[0]?.url);
  return { props: {}, base, close: async () => (t.program.end(), await t.program.whenIdle()) };
});

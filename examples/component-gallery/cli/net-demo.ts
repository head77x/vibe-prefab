// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../../languages/typescript/src/framework/component.js";
import { Program } from "../../../languages/typescript/src/framework/program.js";
import { nodeNetworkThings } from "../node-things.js";

/** Prints what the servers report. */
class Console extends Component {
  apiListening({ url }: { url: string }): void {
    console.log(`demo API: ${url}/api/customers (CORS on: the gallery page can call it with "Use the real network")`);
  }
  tcpListening({ port }: { port: number }): void {
    console.log(`TCP echo: 127.0.0.1:${port}`);
  }
  udpListening({ port }: { port: number }): void {
    console.log(`UDP echo: 127.0.0.1:${port}`);
  }
  netError({ error }: { error: string }): void {
    console.error(error);
  }
}

/** Start the Node.js side of the gallery; resolves with the demo API's base URL. */
export async function startNetDemo(httpPort = 0): Promise<{ url: string; stop: () => Promise<void> }> {
  let url = "";
  class Capture extends Console {
    override apiListening(p: { url: string }): void {
      url = p.url;
      if (process.env.GALLERY_QUIET !== "1") super.apiListening(p);
    }
  }
  const program = new Program();
  program.addThing({ id: "console", components: [{ key: "console", type: Capture }] });
  for (const thing of nodeNetworkThings({ thing: "console", component: "console" }, { httpPort })) program.addThing(thing);
  await program.whenIdle();
  return { url, stop: async () => (program.end(), await program.whenIdle()) };
}

if (process.argv[1] && /net-demo\.m?js$/.test(process.argv[1])) {
  await startNetDemo(Number(process.env.PORT ?? 8787));
  console.log("Ctrl+C to stop.");
}

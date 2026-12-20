// SPDX-License-Identifier: Apache-2.0
import { HttpServer } from "../../languages/typescript/src/components/http-server/index.js";
import { Smtp } from "../../languages/typescript/src/components/smtp/index.js";
import { TcpClient } from "../../languages/typescript/src/components/tcp-client/index.js";
import { TcpServer } from "../../languages/typescript/src/components/tcp-server/index.js";
import { Udp } from "../../languages/typescript/src/components/udp/index.js";
import type { Address } from "../../languages/typescript/src/framework/component.js";
import { type ThingSpec, use } from "../../languages/typescript/src/framework/program.js";
import { DEMO_ROUTES } from "./things.js";

/**
 * The gallery's Node.js side: the network components that cannot run in a page (Indy-style servers and
 * sockets). The HTTP server serves the same demo API as the page's built-in one, with CORS, so the page can
 * switch to the real network and talk to it. The TCP and UDP servers echo what they get. Events go to report.
 */
export function nodeNetworkThings(report: Address, options: { httpPort?: number; smtpHost?: string; smtpPort?: number } = {}): ThingSpec[] {
  const to = (action: string) => ({ ...report, action });
  return [
    { id: "apiServer", components: [use("server", HttpServer, { port: options.httpPort ?? 0, routes: DEMO_ROUTES, onListening: to("apiListening"), onError: to("netError") })] },
    // TIdTCPServer whose OnExecute writes each line back: onData goes straight to its own sendText.
    { id: "tcpEcho", components: [use("server", TcpServer, { onListening: to("tcpListening"), onData: { thing: "tcpEcho", component: "server", action: "sendText" } })] },
    { id: "tcpClient", components: [use("client", TcpClient, { onConnected: to("tcpConnected"), onData: to("tcpData"), onError: to("netError") })] },
    // A UDP echo: each datagram goes back to its sender.
    { id: "udpEcho", components: [use("udp", Udp, { onListening: to("udpListening"), onData: { thing: "udpEcho", component: "udp", action: "sendText" } })] },
    { id: "udpClient", components: [use("udp", Udp, { onData: to("udpData") })] },
    { id: "mailer", components: [use("smtp", Smtp, { host: options.smtpHost ?? "127.0.0.1", port: options.smtpPort ?? 25, secure: "none", from: "Gallery <gallery@example.test>", onSent: to("mailSent"), onError: to("mailError") })] },
  ];
}

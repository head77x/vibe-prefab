// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { HtmlPageWriter, type PageNode, safeHref, safeSrc } from "./index.js";

const W = { thing: "w", component: "writer" };
const n = (id: string, type: string, props: Record<string, unknown> = {}, children: PageNode[] = []): PageNode => ({ id, type, props, children });

async function call(action: string, payload: Record<string, unknown>) {
  const t = createTestProgram([{ id: "w", components: [{ key: "writer", type: HtmlPageWriter }] }]);
  await t.request(W, action, { ...payload, reply: t.replyTo("out") });
  return t.payloads("out")[0] as { html?: string; css?: string };
}

const site = n("site", "site", { title: "My <Site>", lang: "ko", accent: "#ff0000" }, [
  n("s1", "section", { background: "#f0f0f0" }, [
    n("c1", "column", {}, [n("h", "heading", { text: "Hello & <world>", level: 1, align: "center" }), n("t", "text", { text: "one\ntwo\n\nthree" })]),
    n("c2", "column", {}, [n("b", "button", { label: "Go", href: "javascript:alert(1)" }), n("i", "image", { src: "data:image/png;base64,AAAA", alt: "pic" })]),
  ]),
]);

test("write makes one complete document with escaped text, theme CSS, and columns", async () => {
  const { html = "" } = await call("write", { tree: site });
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /<title>My &lt;Site&gt;<\/title>/);
  assert.match(html, /--pc-accent:#ff0000/);
  assert.match(html, /<h1 class="pc-block pc-heading pc-center">Hello &amp; &lt;world&gt;<\/h1>/);
  assert.match(html, /<p>one<br>two<\/p><p>three<\/p>/);
  assert.match(html, /pc-row pc-cols-2/);
  assert.match(html, /href="#">Go/, "javascript: links are neutralized");
  assert.match(html, /<img src="data:image\/png;base64,AAAA" alt="pic"/);
  assert.doesNotMatch(html, /data-pc-id/);
});

test("annotate marks every node; scripts are inlined safely at the end of the body", async () => {
  const { html = "" } = await call("write", { tree: site, annotate: true, scripts: ['console.log("</script>")'] });
  for (const id of ["site", "s1", "c1", "h", "t", "b", "i"]) assert.match(html, new RegExp(`data-pc-id="${id}"`));
  assert.match(html, /<script>console.log\("<\\\/script>"\)<\/script>\n<\/body>/);
});

test("every block type renders; unknown types become a comment", async () => {
  const blocks = [
    n("sp", "spacer", { height: 40 }),
    n("d", "divider"),
    n("cd", "card", { title: "T", text: "x", linkLabel: "More", href: "https://example.com" }),
    n("nv", "nav", { brand: "Brand", links: [{ label: "Home", href: "#top" }] }),
    n("f", "form", { email: "me@example.com", fields: [{ label: "Name", type: "text" }, { label: "Msg", type: "textarea" }], submit: "Send" }),
    n("sc", "scene3d", { height: 300, objects: [{ shape: "box", color: "#ff0000" }] }),
    n("zz", "mystery"),
  ];
  const { html = "" } = await call("fragment", { node: n("c", "column", {}, blocks) });
  assert.match(html, /height:40px/);
  assert.match(html, /<hr class="pc-block pc-divider">/);
  assert.match(html, /<h3>T<\/h3>.*href="https:\/\/example.com">More/);
  assert.match(html, /pc-brand">Brand<.*href="#top">Home/);
  assert.match(html, /action="mailto:me@example.com".*<textarea name="field2"/);
  assert.match(html, /class="pc-block pc-scene" style="height:300px;background:#0b1020" data-pc-scene="\{&quot;background&quot;:&quot;#0b1020&quot;/);
  assert.match(html, /<!-- unknown block "mystery" -->/);
});

test("styles answers the theme stylesheet with responsive columns", async () => {
  const { css = "" } = await call("styles", { site: { font: "serif", background: "#000000" } });
  assert.match(css, /--pc-bg:#000000/);
  assert.match(css, /Georgia/);
  assert.match(css, /@media \(max-width:720px\)/);
});

test("only safe link and image schemes pass", () => {
  assert.equal(safeHref("https://a.b"), "https://a.b");
  assert.equal(safeHref("mailto:x@y.z"), "mailto:x@y.z");
  assert.equal(safeHref("#part"), "#part");
  assert.equal(safeHref("page.html"), "page.html");
  assert.equal(safeHref("JavaScript:alert(1)"), "#");
  assert.equal(safeHref("data:text/html,x"), "#");
  assert.equal(safeSrc("data:image/jpeg;base64,xx"), "data:image/jpeg;base64,xx");
  assert.equal(safeSrc("data:text/html;base64,xx"), "");
  assert.equal(safeSrc("javascript:x"), "");
});

test("3D views mark sections as stage panels with poses from the layout, overridden per section", async () => {
  const tree = n("site", "site", { viewMode: "orbit", layout: "line", backdrop: "#112233" }, [
    n("a", "section", {}, [n("ca", "column")]),
    n("b", "section", { panelX: 5, panelYaw: 30 }, [n("cb", "column")]),
  ]);
  const { html = "" } = await call("write", { tree });
  assert.match(html, /<main class="pc-site" data-pc-view="orbit" data-pc-backdrop="#112233">/);
  assert.match(html, /data-stage-id="a" data-pc-pose="\{&quot;x&quot;:0,&quot;y&quot;:0,&quot;z&quot;:0,&quot;yaw&quot;:0,&quot;pitch&quot;:0\}"/);
  assert.match(html, /data-stage-id="b" data-pc-pose="\{&quot;x&quot;:5,&quot;y&quot;:0,&quot;z&quot;:0,&quot;yaw&quot;:30,&quot;pitch&quot;:0\}"/);
  const flat = await call("write", { tree: { ...tree, props: { viewMode: "flat" } } });
  assert.doesNotMatch(flat.html ?? "", /data-stage-id|data-pc-view/);
});

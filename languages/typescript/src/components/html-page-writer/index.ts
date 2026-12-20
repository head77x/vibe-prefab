// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { autoLayout, LAYOUTS, type LayoutKind, type PanelPose } from "../../interfaces/stage.js";

/** The node shape this writer reads (the same as document-tree snapshots). */
export type PageNode = { id: string; type: string; props: Record<string, unknown>; children: PageNode[] };

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const str = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T => (options.includes(value as T) ? (value as T) : fallback);
const color = (value: unknown, fallback: string) => (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback);

/** Links: http(s), mailto, tel, page anchors, and relative paths. Anything else (javascript:, data:) becomes "#". */
export function safeHref(value: unknown): string {
  const href = str(value).trim();
  if (href === "") return "#";
  if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/)/i.test(href)) return href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return "#";
  return href;
}

/** Images: data:image/*, http(s), and relative paths. Anything else becomes "". */
export function safeSrc(value: unknown): string {
  const src = str(value).trim();
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(src) || /^(https?:|\/|\.\/|\.\.\/)/i.test(src)) return src;
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return "";
  return src;
}

const FONTS = {
  sans: 'system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
  serif: 'Georgia, "Times New Roman", "Nanum Myeongjo", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
} as const;

const PADDING = { s: 24, m: 56, l: 96 } as const;

/**
 * Writes a web page tree (site > section > column > block) as static HTML and CSS: one self-contained
 * document, a fragment of any node, or just the stylesheet. Text is escaped and links and images are
 * limited to safe schemes. Blocks: heading, text, button, image, spacer, divider, card, nav, form, scene3d.
 * scene3d blocks become <div class="pc-scene" data-pc-scene="…"> placeholders for a runtime script.
 *
 * 3D views: when the site's viewMode is "scroll" or "orbit", <main> gets data-pc-view (and data-pc-backdrop),
 * and each section becomes a stage panel: data-stage-id plus data-pc-pose (its 3D pose). A section's
 * panelX / panelY / panelZ / panelYaw / panelPitch override the position from the site's layout
 * ("line", "arc", "depth", "spiral"; see autoLayout in interfaces/stage.ts).
 */
export class HtmlPageWriter extends Component {
  /** Default lang attribute when the site has none. */
  lang = "en";
  /** <meta name="generator"> content. */
  generator = "Vibe Prefab";

  write({ tree, scripts = [], annotate = false, reply }: { tree: PageNode; scripts?: string[]; annotate?: boolean; reply?: Reply }): void {
    const site = tree.props;
    const body = this.#node(tree, annotate);
    const inline = scripts.map((code) => `<script>${code.replace(/<\/(script)/gi, "<\\/$1")}</script>`).join("\n");
    const html = `<!doctype html>
<html lang="${esc(str(site.lang, this.lang))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${esc(this.generator)}">
<title>${esc(str(site.title, "Untitled"))}</title>
<style>
${this.#css(site)}
</style>
</head>
<body>
${body}
${inline}
</body>
</html>
`;
    this.reply(reply, { html });
  }

  fragment({ node, annotate = false, reply }: { node: PageNode; annotate?: boolean; reply?: Reply }): void {
    this.reply(reply, { html: this.#node(node, annotate) });
  }

  styles({ site, reply }: { site: Record<string, unknown>; reply?: Reply }): void {
    this.reply(reply, { css: this.#css(site) });
  }

  #attrs(node: PageNode, annotate: boolean): string {
    return annotate ? ` data-pc-id="${esc(node.id)}" data-pc-type="${esc(node.type)}"` : "";
  }

  #node(node: PageNode, annotate: boolean): string {
    const p = node.props;
    const a = this.#attrs(node, annotate);
    const align = pick(p.align, ["left", "center", "right"] as const, "left");
    switch (node.type) {
      case "site": {
        const view = pick(p.viewMode, ["flat", "scroll", "orbit"] as const, "flat");
        if (view === "flat") return `<main class="pc-site"${a}>\n${node.children.map((c) => this.#node(c, annotate)).join("\n")}\n</main>`;
        const layout = autoLayout(node.children.length, pick(p.layout, LAYOUTS, "arc" as LayoutKind));
        const sections = node.children.map((c, i) => (c.type === "section" ? this.#section(c, annotate, this.#pose(c.props, layout[i] as PanelPose)) : this.#node(c, annotate)));
        return `<main class="pc-site"${a} data-pc-view="${view}" data-pc-backdrop="${color(p.backdrop, "#0b1020")}">\n${sections.join("\n")}\n</main>`;
      }
      case "section":
        return this.#section(node, annotate);
      case "column":
        return `<div class="pc-col"${a}>${node.children.map((c) => this.#node(c, annotate)).join("")}</div>`;
      case "heading": {
        const level = num(p.level, 2, 1, 3);
        return `<h${level} class="pc-block pc-heading pc-${align}"${a}>${esc(p.text)}</h${level}>`;
      }
      case "text": {
        const paragraphs = str(p.text)
          .split(/\n\s*\n/)
          .map((para) => `<p>${esc(para).replace(/\n/g, "<br>")}</p>`)
          .join("");
        return `<div class="pc-block pc-text pc-${align}"${a}>${paragraphs}</div>`;
      }
      case "button": {
        const variant = pick(p.variant, ["solid", "outline"] as const, "solid");
        return `<div class="pc-block pc-${align}"${a}><a class="pc-button pc-button-${variant}" href="${esc(safeHref(p.href))}">${esc(str(p.label, "Button"))}</a></div>`;
      }
      case "image": {
        const src = safeSrc(p.src);
        const width = num(p.width, 100, 10, 100);
        const inner = src ? `<img src="${esc(src)}" alt="${esc(p.alt)}" style="width:${width}%;border-radius:${num(p.radius, 8, 0, 64)}px">` : `<div class="pc-placeholder">${esc(p.alt || "Image")}</div>`;
        return `<figure class="pc-block pc-image pc-${align}"${a}>${inner}</figure>`;
      }
      case "spacer":
        return `<div class="pc-block pc-spacer"${a} style="height:${num(p.height, 32, 0, 400)}px"></div>`;
      case "divider":
        return `<hr class="pc-block pc-divider"${a}>`;
      case "card": {
        const src = safeSrc(p.image);
        const image = src ? `<img src="${esc(src)}" alt="">` : "";
        const title = str(p.title) ? `<h3>${esc(p.title)}</h3>` : "";
        const text = str(p.text) ? `<p>${esc(p.text).replace(/\n/g, "<br>")}</p>` : "";
        const link = str(p.linkLabel) ? `<a href="${esc(safeHref(p.href))}">${esc(p.linkLabel)}</a>` : "";
        return `<article class="pc-block pc-card"${a}>${image}<div class="pc-card-body">${title}${text}${link}</div></article>`;
      }
      case "nav": {
        const links = Array.isArray(p.links) ? (p.links as { label?: unknown; href?: unknown }[]) : [];
        return `<nav class="pc-block pc-nav"${a}><span class="pc-brand">${esc(p.brand)}</span><span class="pc-links">${links
          .map((l) => `<a href="${esc(safeHref(l.href))}">${esc(l.label)}</a>`)
          .join("")}</span></nav>`;
      }
      case "form": {
        const fields = Array.isArray(p.fields) ? (p.fields as { label?: unknown; type?: unknown }[]) : [];
        const action = str(p.email) ? `mailto:${encodeURIComponent(str(p.email)).replace(/%40/g, "@")}` : "#";
        const inputs = fields
          .map((f, i) => {
            const type = pick(f.type, ["text", "email", "textarea"] as const, "text");
            const name = `field${i + 1}`;
            const control = type === "textarea" ? `<textarea name="${name}" rows="4"></textarea>` : `<input type="${type}" name="${name}">`;
            return `<label>${esc(f.label)}${control}</label>`;
          })
          .join("");
        return `<form class="pc-block pc-form"${a} action="${esc(action)}" method="post" enctype="text/plain">${inputs}<button type="submit" class="pc-button pc-button-solid">${esc(str(p.submit, "Send"))}</button></form>`;
      }
      case "scene3d": {
        const scene = {
          background: color(p.background, "#0b1020"),
          cameraDistance: num(p.cameraDistance, 6, 2, 50),
          objects: Array.isArray(p.objects) ? p.objects : [],
        };
        return `<div class="pc-block pc-scene"${a} style="height:${num(p.height, 320, 120, 1200)}px;background:${scene.background}" data-pc-scene="${esc(JSON.stringify(scene))}"></div>`;
      }
      default:
        return `<!-- unknown block "${esc(node.type)}" -->`;
    }
  }

  #section(node: PageNode, annotate: boolean, pose?: PanelPose): string {
    const p = node.props;
    const pad = PADDING[pick(p.padding, ["s", "m", "l"] as const, "m")];
    const bg = typeof p.background === "string" && /^#[0-9a-fA-F]{6}$/.test(p.background) ? `background:${p.background};` : "";
    const cols = Math.max(1, node.children.length);
    const panel = pose ? ` data-stage-id="${esc(node.id)}" data-pc-pose="${esc(JSON.stringify(pose))}"` : "";
    return `<section class="pc-section"${this.#attrs(node, annotate)}${panel} style="${bg}padding:${pad}px 0"><div class="pc-row pc-cols-${cols}">${node.children.map((c) => this.#node(c, annotate)).join("")}</div></section>`;
  }

  /** A section's pose: its own panelX… values where set, otherwise the layout position. */
  #pose(props: Record<string, unknown>, fallback: PanelPose): PanelPose {
    const value = (key: string, base: number) => (typeof props[key] === "number" && Number.isFinite(props[key]) ? (props[key] as number) : base);
    return {
      x: value("panelX", fallback.x),
      y: value("panelY", fallback.y),
      z: value("panelZ", fallback.z),
      yaw: value("panelYaw", fallback.yaw),
      pitch: value("panelPitch", fallback.pitch),
    };
  }

  #css(site: Record<string, unknown>): string {
    const font = FONTS[pick(site.font, ["sans", "serif", "mono"] as const, "sans")];
    // Theme variables and base text live on .pc-site (not :root / body), so the same CSS also works inside a shadow root.
    return `.pc-site{--pc-bg:${color(site.background, "#ffffff")};--pc-text:${color(site.text, "#1d1d1f")};--pc-accent:${color(site.accent, "#2f5bd3")};--pc-max:${num(site.maxWidth, 1080, 480, 1600)}px;display:block;min-height:100vh;background:var(--pc-bg);color:var(--pc-text);font:17px/1.6 ${font}}
.pc-site *{box-sizing:border-box}
body{margin:0;background:${color(site.background, "#ffffff")}}
.pc-row{max-width:var(--pc-max);margin:0 auto;padding:0 24px;display:grid;gap:32px;grid-template-columns:1fr}
.pc-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.pc-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
@media (max-width:720px){.pc-cols-2,.pc-cols-3{grid-template-columns:1fr}}
.pc-col{min-width:0;display:flex;flex-direction:column;gap:16px}
.pc-block{margin:0}
.pc-left{text-align:left}.pc-center{text-align:center}.pc-right{text-align:right}
.pc-heading{line-height:1.2;word-break:keep-all;overflow-wrap:anywhere}
h1.pc-heading{font-size:clamp(32px,5vw,56px)}h2.pc-heading{font-size:clamp(26px,3.6vw,38px)}h3.pc-heading{font-size:22px}
.pc-text p{margin:0 0 12px;word-break:keep-all;overflow-wrap:anywhere}.pc-text p:last-child{margin-bottom:0}
.pc-button{display:inline-block;padding:10px 22px;border-radius:999px;font-weight:600;text-decoration:none;border:2px solid var(--pc-accent)}
.pc-button-solid{background:var(--pc-accent);color:#fff}.pc-button-outline{color:var(--pc-accent);background:transparent}
button.pc-button{font:inherit;cursor:pointer}
.pc-image img{max-width:100%;height:auto;display:inline-block}
.pc-placeholder{padding:48px 16px;border:2px dashed currentColor;opacity:.4;text-align:center;border-radius:8px}
.pc-divider{border:0;border-top:1px solid currentColor;opacity:.2}
.pc-card{border:1px solid rgba(127,127,127,.25);border-radius:12px;overflow:hidden;background:rgba(127,127,127,.06)}
.pc-card img{width:100%;display:block}.pc-card-body{padding:18px}.pc-card h3{margin:0 0 8px;font-size:20px}.pc-card p{margin:0 0 10px}
.pc-card a{color:var(--pc-accent);font-weight:600}
.pc-nav{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:space-between}
.pc-brand{font-weight:700;font-size:20px}.pc-links{display:flex;flex-wrap:wrap;gap:8px 20px}.pc-links a{color:inherit;text-decoration:none;opacity:.8}
.pc-form{display:flex;flex-direction:column;gap:12px}.pc-form label{display:flex;flex-direction:column;gap:4px;font-size:15px}
.pc-form input,.pc-form textarea{font:inherit;padding:10px 12px;border:1px solid rgba(127,127,127,.4);border-radius:8px;background:transparent;color:inherit}
.pc-form button{align-self:flex-start}
.pc-scene{width:100%;border-radius:12px;overflow:hidden;position:relative}
.pc-scene canvas{display:block;width:100%;height:100%}`;
  }
}

export default HtmlPageWriter;

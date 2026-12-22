// SPDX-License-Identifier: Apache-2.0
import type { NewNode, TreeNode } from "../document-tree/index.js";
import { flowProps, marksOf, normalizeDocument, type RichBlock, type RichDocument, type RichListItem, type RichParagraphProps, type RichRun, runWith } from "./document.js";

/**
 * The codec's document as a document-tree, in the rich-text-editor's tree:
 *   doc { page, headers, footers, media, preservedParts, preservedRels, preservedPackageRels }
 *     block { style: paragraph | heading | bullet | number, level, listLevel, align, spacing, indents }
 *       run { text, …marks }   image { media, width, height, alt }
 *     table { borders, width } → row → cell { colSpan, vMerge, shading, borders } → run / image
 * Headers and footers are not edited in the page, so they ride on the root as data.
 */
const DOC_KEYS = ["page", "headers", "footers", "media", "preservedParts", "preservedRels", "preservedPackageRels"] as const;

function runNodes(runs: RichRun[]): NewNode[] {
  const nodes: NewNode[] = [];
  for (const run of runs) {
    if (run.image) nodes.push({ type: "image", props: { ...run.image } });
    else if (run.text) nodes.push({ type: "run", props: { ...marksOf(run), text: run.text } });
  }
  return nodes;
}

const block = (props: Record<string, unknown>, runs: RichRun[]): NewNode => ({ type: "block", props, children: runNodes(runs) });

/** The document as a tree for document-tree's load. */
export function toTree(document: RichDocument): NewNode {
  const props: Record<string, unknown> = {};
  for (const key of DOC_KEYS) if (document[key] !== undefined) props[key] = structuredClone(document[key]);
  const children: NewNode[] = [];
  for (const item of document.blocks) {
    if (item.type === "paragraph") children.push(block({ style: "paragraph", ...flowProps(item) }, item.runs));
    else if (item.type === "heading") children.push(block({ style: "heading", level: item.level, ...flowProps(item) }, item.runs));
    else if (item.type === "list") {
      for (const entry of item.items) children.push(block({ style: item.ordered ? "number" : "bullet", ...(entry.level ? { listLevel: entry.level } : {}), ...flowProps(entry) }, entry.runs));
    } else {
      children.push({
        type: "table",
        props: { ...(item.borders ? { borders: item.borders } : {}), ...(item.width ? { width: item.width } : {}) },
        children: item.rows.map((row) => ({
          type: "row",
          children: row.cells.map(({ runs, ...cell }) => ({ type: "cell", props: { ...cell }, children: runNodes(runs) })),
        })),
      });
    }
  }
  return { id: "root", type: "doc", props, children };
}

function runsOf(node: NewNode): RichRun[] {
  const runs: RichRun[] = [];
  for (const child of node.children ?? []) {
    const p = child.props ?? {};
    if (child.type === "run" && typeof p.text === "string" && p.text) runs.push(runWith(p.text, p as RichRun));
    else if (child.type === "image" && typeof p.media === "string") runs.push(runWith("\uFFFC", p as RichRun, { media: p.media, width: p.width as number, height: p.height as number, alt: p.alt as string }));
  }
  return runs.length > 0 ? runs : [{ text: "" }];
}

const flowOf = (props: Record<string, unknown>): RichParagraphProps => flowProps(props as RichParagraphProps);

/** The tree that document-tree holds (from get or onChanged), as the codec's document; null when it is not one. */
export function fromTree(tree: NewNode | TreeNode): RichDocument | null {
  if (!tree || typeof tree !== "object" || !Array.isArray(tree.children)) return null;
  const blocks: RichBlock[] = [];
  for (const node of tree.children as NewNode[]) {
    const props = node.props ?? {};
    if (node.type === "block") {
      const style = props.style;
      if (style === "bullet" || style === "number") {
        const ordered = style === "number";
        const item: RichListItem = { runs: runsOf(node), ...flowOf(props), ...(typeof props.listLevel === "number" && props.listLevel > 0 ? { level: props.listLevel } : {}) };
        const last = blocks[blocks.length - 1];
        if (last?.type === "list" && last.ordered === ordered) last.items.push(item);
        else blocks.push({ type: "list", ordered, items: [item] });
      } else if (style === "heading") blocks.push({ type: "heading", level: Number(props.level) || 1, runs: runsOf(node), ...flowOf(props) });
      else blocks.push({ type: "paragraph", runs: runsOf(node), ...flowOf(props) });
    } else if (node.type === "table") {
      const rows = (node.children ?? [])
        .filter((row) => row.type === "row")
        .map((row) => ({ cells: (row.children ?? []).filter((cell) => cell.type === "cell").map((cell) => ({ ...(cell.props ?? {}), runs: runsOf(cell) })) }));
      blocks.push({ type: "table", rows, ...(props.borders ? { borders: props.borders } : {}), ...(typeof props.width === "number" ? { width: props.width } : {}) } as RichBlock);
    }
  }
  const document: Record<string, unknown> = { blocks: blocks.length > 0 ? blocks : [{ type: "paragraph", runs: [{ text: "" }] }] };
  const rootProps = tree.props ?? {};
  for (const key of DOC_KEYS) if (rootProps[key] !== undefined) document[key] = rootProps[key];
  return normalizeDocument(document);
}

// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import type { NewNode, TreeNode } from "../document-tree/index.js";
import { DocumentTree } from "../document-tree/index.js";
import { OoxmlPackageCodec } from "../ooxml-package/index.js";
import type { OoxmlPackage } from "../ooxml-package/package.js";
import { RichTextEditor } from "../rich-text-editor/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { ZipCodec } from "../zip-codec/index.js";
import { packZip, unpackZip } from "../zip-codec/zip.js";
import { DocxCodec } from "./index.js";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const at = (key: string) => ({ thing: "word", component: key });

/** One Thing with the parts an app combines: zip-codec, ooxml-package, docx-codec. */
function setup() {
  const t = createTestProgram([{ id: "word", components: [{ key: "zip", type: ZipCodec }, { key: "package", type: OoxmlPackageCodec }, { key: "docx", type: DocxCodec }] }]);
  let n = 0;
  const ask = async (key: string, action: string, payload: Record<string, unknown>) => {
    const name = `a${n++}`;
    await t.request(at(key), action, { ...payload, reply: t.replyTo(name) });
    return (t.payloads(name)[0] ?? {}) as Record<string, unknown>;
  };
  /** .docx bytes → tree (and the package, to keep its other parts on save). */
  const open = async (bytes: Uint8Array) => {
    const unpacked = await ask("zip", "unpack", { bytes });
    if (unpacked.error) return { error: unpacked.error as string };
    const read = await ask("package", "read", { files: unpacked.files });
    if (read.error) return { error: read.error as string };
    const decoded = await ask("docx", "decode", { package: read.package });
    return { tree: decoded.tree as NewNode | undefined, package: read.package as OoxmlPackage, error: decoded.error as string | undefined };
  };
  /** tree → .docx bytes. */
  const save = async (tree: NewNode, base?: OoxmlPackage) => {
    const encoded = await ask("docx", "encode", { tree, ...(base ? { package: base } : {}) });
    if (encoded.error) return { error: encoded.error as string };
    const written = await ask("package", "write", { package: encoded.package });
    const packed = await ask("zip", "pack", { entries: written.files });
    return { bytes: packed.bytes as Uint8Array };
  };
  return { t, ask, open, save };
}

const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);
const filesOf = (bytes: Uint8Array) => {
  const z = unpackZip(bytes, 1 << 26);
  if ("error" in z) throw new Error(z.error);
  return Object.fromEntries(z.files.map((f) => [f.name, f.data]));
};
const run = (t: string, marks: Record<string, unknown> = {}): NewNode => ({ type: "run", props: { ...marks, text: t } });
const block = (props: Record<string, unknown>, ...children: NewNode[]): NewNode => ({ type: "block", props, children });
const cell = (props: Record<string, unknown>, ...children: NewNode[]): NewNode => ({ type: "cell", props, children });
/** The tree without node ids, for comparing two decodes. */
const plain = (node: NewNode | TreeNode): NewNode => ({ type: node.type, props: node.props ?? {}, children: (node.children ?? []).map(plain) });

function sample(): NewNode {
  return {
    id: "root",
    type: "doc",
    props: {
      page: { width: 15840, height: 12240, orient: "landscape", marginTop: 720, marginRight: 720, marginBottom: 720, marginLeft: 900, marginHeader: 360, marginFooter: 360 },
      media: { "word/media/image1.png": { contentType: "image/png", data: PNG } },
    },
    children: [
      block({ style: "heading", level: 1, align: "center", spaceBefore: 240, spaceAfter: 120, line: 360, lineRule: "auto", indentLeft: 720, indentRight: 360, indentFirst: 360 }, run("한글 제목", { fontFamily: "Malgun Gothic", fontSize: 16, bold: true, italic: true, underline: true, strike: true, color: "#c0392b", background: "#fff2cc" })),
      ...[2, 3, 4, 5, 6].map((level) => block({ style: "heading", level }, run(`제목 ${level}`))),
      block({ style: "paragraph", align: "justify", pageBreakBefore: true }, run("본문 A & B < C", { background: "#ffff00" })),
      block({ style: "bullet" }, run("글머리")),
      block({ style: "bullet", listLevel: 1 }, run("둘")),
      block({ style: "number" }, run("번호")),
      block({ style: "number" }, run("다음")),
      {
        type: "table",
        props: { width: 4800, borders: { top: { style: "single", size: 8, color: "#112233" } } },
        children: [
          { type: "row", children: [cell({ colSpan: 2, shading: "#ddeeff" }, run("병합"))] },
          { type: "row", children: [cell({ vMerge: "restart" }, run("세로")), cell({}, run("오른쪽\n둘째 줄"))] },
          { type: "row", children: [cell({ vMerge: "continue" }), cell({}, run("아래"))] },
        ],
      },
      block({ style: "paragraph" }, { type: "image", props: { media: "word/media/image1.png", width: 914400, height: 457200, alt: "빨간 점" } }),
      { type: "header", props: { kind: "default" }, children: [block({ style: "paragraph" }, run("머리글"))] },
      { type: "footer", props: { kind: "even" }, children: [block({ style: "paragraph", align: "right" }, run("바닥글"))] },
    ],
  };
}

test("docx-codec: a tree saves through ooxml-package and zip-codec as a .docx and opens back the same", async () => {
  const { open, save } = setup();
  const saved = await save(sample());
  assert.ok(saved.bytes, String(saved.error));
  const files = filesOf(saved.bytes!);
  for (const name of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/header1.xml", "word/footer1.xml", "word/media/image1.png", "word/_rels/document.xml.rels"]) assert.ok(files[name], name);
  const doc = text(files["word/document.xml"]);
  for (const pattern of [/한글 제목/, /w:gridSpan w:val="2"/, /w:vMerge w:val="restart"/, /w:orient="landscape"/, /w:pageBreakBefore/, /w:ilvl w:val="1"/, /r:embed="rId\d+"/]) assert.match(doc, pattern);
  assert.match(text(files["word/numbering.xml"]), /bullet[\s\S]*decimal/);
  assert.deepEqual(files["word/media/image1.png"], Uint8Array.from(Buffer.from(PNG, "base64")));
  const back = await open(saved.bytes!);
  assert.equal(back.error, undefined);
  assert.deepEqual(plain(back.tree!), plain(sample()));
  const again = await open((await save(back.tree!, back.package)).bytes!);
  assert.deepEqual(plain(again.tree!), plain(sample()));
});

function foreignDocx(): Uint8Array {
  const png = Buffer.from(PNG, "base64");
  const xml = (body: string) => new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`);
  return packZip([
    { name: "[Content_Types].xml", data: xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`) },
    { name: "_rels/.rels", data: xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rIdCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`) },
    { name: "word/_rels/document.xml.rels", data: xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/><Relationship Id="rIdComment" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rIdNotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>`) },
    { name: "word/styles.xml", data: xml(`<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`) },
    { name: "word/numbering.xml", data: xml(`<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`) },
    { name: "word/header1.xml", data: xml(`<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>머리글</w:t></w:r></w:p></w:hdr>`) },
    { name: "word/footer1.xml", data: xml(`<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>바닥글</w:t></w:r></w:p></w:ftr>`) },
    { name: "word/media/image1.png", data: png },
    { name: "word/comments.xml", data: xml(`<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="0"><w:p><w:r><w:t>메모</w:t></w:r></w:p></w:comment></w:comments>`) },
    { name: "word/footnotes.xml", data: xml(`<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="1"><w:p><w:r><w:t>각주</w:t></w:r></w:p></w:footnote></w:footnotes>`) },
    { name: "docProps/core.xml", data: xml(`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">한글 문서</dc:title></cp:coreProperties>`) },
    {
      name: "word/document.xml",
      data: xml(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/><w:jc w:val="center"/><w:spacing w:before="240" w:after="120" w:line="360" w:lineRule="auto"/><w:ind w:left="720" w:right="360" w:firstLine="360"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:eastAsia="Malgun Gothic"/><w:b/><w:i/><w:u w:val="single"/><w:strike/><w:sz w:val="24"/><w:color w:val="C0392B"/><w:shd w:val="clear" w:fill="FFF2CC"/></w:rPr><w:t>한글 제목</w:t></w:r></w:p>
        <w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t xml:space="preserve">본문 &amp; 다음</w:t></w:r></w:p>
        <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>글머리</w:t></w:r></w:p>
        <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>번호</w:t></w:r></w:p>
        <w:tbl><w:tblPr><w:tblW w:w="4800" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="112233"/><w:left w:val="single" w:sz="8" w:space="0" w:color="112233"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/></w:tblGrid>
          <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:shd w:val="clear" w:fill="DDEEFF"/></w:tcPr><w:p><w:r><w:t>병합</w:t></w:r></w:p></w:tc></w:tr>
          <w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>세로</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>오른쪽</w:t></w:r></w:p></w:tc></w:tr>
          <w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p><w:r><w:t></w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>아래</w:t></w:r></w:p></w:tc></w:tr>
        </w:tbl>
        <w:p><w:r><w:drawing><wp:inline><wp:extent cx="914400" cy="457200"/><wp:docPr id="1" name="점" descr="빨간 점"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rIdImg"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
        <w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="900" w:header="360" w:footer="360"/></w:sectPr>
      </w:body></w:document>`),
    },
  ]);
}

test("docx-codec: reads a Word package it did not write, and keeps its comments, footnotes, and properties on save", async () => {
  const { open, save } = setup();
  const opened = await open(foreignDocx());
  assert.equal(opened.error, undefined);
  const tree = opened.tree!;
  const [title, body, bullet, number, table, picture] = tree.children ?? [];
  assert.deepEqual(title?.props, { style: "heading", level: 1, align: "center", spaceBefore: 240, spaceAfter: 120, line: 360, lineRule: "auto", indentLeft: 720, indentRight: 360, indentFirst: 360 });
  assert.deepEqual(title?.children?.[0]?.props, { fontFamily: "Malgun Gothic", bold: true, italic: true, underline: true, strike: true, fontSize: 16, color: "#c0392b", background: "#fff2cc", text: "한글 제목" });
  assert.deepEqual(body?.props, { style: "paragraph", pageBreakBefore: true });
  assert.equal(body?.children?.[0]?.props?.text, "본문 & 다음");
  assert.equal(bullet?.props?.style, "bullet");
  assert.equal(number?.props?.style, "number");
  assert.deepEqual([table?.props?.width, (table?.props?.borders as { top: { size: number } }).top.size], [4800, 8]);
  assert.deepEqual(table?.children?.map((row) => row.children?.map((c) => c.props)), [[{ colSpan: 2, shading: "#ddeeff" }], [{ vMerge: "restart" }, {}], [{ vMerge: "continue" }, {}]]);
  assert.deepEqual(picture?.children?.[0]?.props, { media: "word/media/image1.png", width: 914400, height: 457200, alt: "빨간 점" });
  assert.deepEqual(tree.children?.slice(-2).map((s) => [s.type, s.props?.kind, s.children?.[0]?.children?.[0]?.props?.text]), [["header", "default", "머리글"], ["footer", "default", "바닥글"]]);
  assert.deepEqual([(tree.props?.page as { orient: string }).orient, (tree.props?.page as { marginLeft: number }).marginLeft], ["landscape", 900]);
  const saved = await save(tree, opened.package);
  const files = filesOf(saved.bytes!);
  assert.match(text(files["word/comments.xml"]), /메모/);
  assert.match(text(files["word/footnotes.xml"]), /각주/);
  assert.match(text(files["docProps/core.xml"]), /한글 문서/);
  assert.match(text(files["word/_rels/document.xml.rels"]), /Id="rIdComment"[^>]*Target="comments.xml"/);
  assert.match(text(files["_rels/.rels"]), /docProps\/core.xml/);
  assert.match(text(files["[Content_Types].xml"]), /comments\+xml/);
  const twice = await open(saved.bytes!);
  assert.deepEqual(plain(twice.tree!), plain(tree));
});

test("docx-codec: answers errors for a package without a Word document, a missing picture, and a bad tree", async () => {
  const { ask, open, save } = setup();
  const notWord = packZip([{ name: "[Content_Types].xml", data: new TextEncoder().encode(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`) }]);
  assert.match(String((await open(notWord)).error), /main document/);
  const missing = await save({ type: "doc", children: [block({ style: "paragraph" }, { type: "image", props: { media: "word/media/none.png" } })] });
  assert.match(String(missing.error), /none\.png/);
  assert.match(String((await ask("docx", "encode", { tree: { type: "doc" } })).error), /not a rich-text document/);
});

test("docx-codec: opened into document-tree, typed into with rich-text-editor, and saved back", async () => {
  const t = createTestProgram([
    { id: "ui", components: [{ key: "ui", type: UiMemory }] },
    { id: "word", components: [{ key: "zip", type: ZipCodec }, { key: "package", type: OoxmlPackageCodec }, { key: "docx", type: DocxCodec }] },
    { id: "page", components: [{ key: "document", type: DocumentTree, props: { listeners: [{ component: "editor" }] } }, { key: "editor", type: RichTextEditor }] },
  ]);
  const step = async (to: { thing: string; component: string }, action: string, payload: Record<string, unknown>, name: string) => {
    await t.request(to, action, { ...payload, reply: t.replyTo(name) });
    return t.payloads(name)[0] as Record<string, unknown>;
  };
  const source = await setup().save({ type: "doc", children: [block({ style: "paragraph", align: "center" }, run("안녕", { bold: true }))] });
  const files = (await step(at("zip"), "unpack", { bytes: source.bytes }, "u")).files;
  const pkg = (await step(at("package"), "read", { files }, "r")).package;
  const tree = (await step(at("docx"), "decode", { package: pkg }, "d")).tree;
  await t.request({ thing: "page", component: "document" }, "load", { tree });
  await t.request({ thing: "page", component: "editor" }, "setSelection", { anchor: { slot: 0, offset: 2 } });
  await t.request({ thing: "page", component: "editor" }, "insertText", { text: "하세요" });
  const edited = (await step({ thing: "page", component: "document" }, "get", {}, "g")).node;
  const encoded = (await step(at("docx"), "encode", { tree: edited, package: pkg }, "e")).package;
  const written = (await step(at("package"), "write", { package: encoded }, "w")).files;
  const bytes = (await step(at("zip"), "pack", { entries: written }, "p")).bytes as Uint8Array;
  assert.match(text(filesOf(bytes)["word/document.xml"]), /<w:jc w:val="center"\/>.*<w:b\/>.*안녕하세요/);
  assert.deepEqual(t.errors, []);
});

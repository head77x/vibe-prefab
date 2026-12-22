// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { normalizeDocument, type RichDocument, type RichTable } from "./document.js";
import { fromTree, toTree } from "./tree.js";
import type { NewNode } from "../document-tree/index.js";
import { packZip, unpackZip } from "../zip-codec/zip.js";
import { OoxmlCodec } from "./index.js";

const CODEC = { thing: "doc", component: "codec" };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const program = () => createTestProgram([{ id: "doc", components: [{ key: "codec", type: OoxmlCodec }] }]);

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

// The tests speak the codec's document; the component speaks trees and package files (zip-codec packs them).
async function encode(document: RichDocument): Promise<{ bytes?: Uint8Array; error?: string }> {
  const t = program();
  await t.request(CODEC, "encode", { tree: toTree(document), reply: t.replyTo("out") });
  const payload = t.payloads("out")[0] ?? {};
  const files = payload.files as Record<string, Uint8Array> | undefined;
  return { bytes: files ? packZip(Object.entries(files).map(([name, data]) => ({ name, data }))) : undefined, error: payload.error as string | undefined };
}

async function decode(bytes: Uint8Array): Promise<{ document?: RichDocument; error?: string }> {
  const unpacked = unpackZip(bytes, 64 * 1024 * 1024);
  if ("error" in unpacked) return { error: unpacked.error };
  const t = program();
  await t.request(CODEC, "decode", { files: unpacked.files, reply: t.replyTo("out") });
  const payload = t.payloads("out")[0] ?? {};
  const tree = payload.tree as NewNode | undefined;
  return { document: tree ? (fromTree(tree) ?? undefined) : undefined, error: payload.error as string | undefined };
}

function runsOf(document: RichDocument, block: number): { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; background?: string; fontFamily?: string; fontSize?: number }[] {
  const item = document.blocks[block];
  if (!item || (item.type !== "paragraph" && item.type !== "heading")) return [];
  return item.runs.map((run) => ({
    text: run.text,
    bold: run.bold,
    italic: run.italic,
    underline: run.underline,
    strike: run.strike,
    color: run.color,
    background: run.background,
    fontFamily: run.fontFamily,
    fontSize: run.fontSize,
  }));
}

test("ooxml-codec: round-trips Korean text, formatting, lists, merged tables, images, headers, and page setup", async () => {
  const document: RichDocument = {
    blocks: [
      {
        type: "heading",
        level: 1,
        align: "center",
        spaceBefore: 240,
        spaceAfter: 120,
        line: 360,
        lineRule: "auto",
        indentLeft: 720,
        indentRight: 360,
        indentFirst: 360,
        runs: [{ text: "한글 제목", fontFamily: "Malgun Gothic", fontSize: 16, bold: true, italic: true, underline: true, strike: true, color: "#c0392b", background: "#fff2cc" }],
      },
      { type: "heading", level: 2, runs: [{ text: "둘째" }] },
      { type: "heading", level: 3, runs: [{ text: "셋째" }] },
      { type: "heading", level: 4, runs: [{ text: "넷째" }] },
      { type: "heading", level: 5, runs: [{ text: "다섯째" }] },
      { type: "heading", level: 6, runs: [{ text: "여섯째" }] },
      { type: "paragraph", align: "justify", pageBreakBefore: true, runs: [{ text: "본문 A & B < C", background: "#ffff00" }] },
      { type: "list", ordered: false, items: [{ runs: [{ text: "글머리" }] }, { runs: [{ text: "둘" }], level: 1 }] },
      { type: "list", ordered: true, items: [{ runs: [{ text: "번호" }] }, { runs: [{ text: "다음" }] }] },
      {
        type: "table",
        width: 4800,
        borders: { top: { style: "single", size: 8, color: "#112233" }, left: { style: "single", size: 8, color: "#112233" }, bottom: { style: "single", size: 4, color: "#000000" }, right: { style: "single", size: 4, color: "#000000" } },
        rows: [
          { cells: [{ runs: [{ text: "병합" }], colSpan: 2, shading: "#ddeeff" }] },
          { cells: [{ runs: [{ text: "세로" }], vMerge: "restart" }, { runs: [{ text: "오른쪽" }] }] },
          { cells: [{ runs: [{ text: "" }], vMerge: "continue" }, { runs: [{ text: "아래" }] }] },
        ],
      },
      { type: "paragraph", runs: [{ text: "\uFFFC", image: { media: "word/media/image1.png", width: 914400, height: 457200, alt: "빨간 점" } }] },
    ],
    headers: [{ kind: "default", blocks: [{ type: "paragraph", runs: [{ text: "머리글" }] }] }],
    footers: [{ kind: "even", blocks: [{ type: "paragraph", align: "right", runs: [{ text: "바닥글" }] }] }],
    page: { width: 15840, height: 12240, orient: "landscape", marginTop: 720, marginRight: 720, marginBottom: 720, marginLeft: 900, marginHeader: 360, marginFooter: 360 },
    media: { "word/media/image1.png": { contentType: "image/png", data: PNG } },
    preservedParts: {
      "word/comments.xml": { contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml", encoding: "utf8", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="0"><w:p><w:r><w:t>메모</w:t></w:r></w:p></w:comment></w:comments>` },
      "word/theme/theme1.xml": { contentType: "application/vnd.openxmlformats-officedocument.theme+xml", encoding: "utf8", data: `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Test"/>` },
      "docProps/core.xml": { contentType: "application/vnd.openxmlformats-package.core-properties+xml", encoding: "utf8", data: `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">한글 제목</dc:title></cp:coreProperties>` },
      "word/embeddings/ole.bin": { contentType: "application/octet-stream", encoding: "base64", data: Buffer.from([0, 1, 2, 255]).toString("base64") },
    },
    preservedRels: [
      { id: "rIdComment", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments", target: "comments.xml" },
      { id: "rIdTheme", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme", target: "theme/theme1.xml" },
    ],
    preservedPackageRels: [{ id: "rIdCore", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" }],
  };
  const written = await encode(document);
  assert.equal(written.error, undefined);
  assert.ok(written.bytes instanceof Uint8Array);
  const zip = unpackZip(written.bytes!, 8 * 1024 * 1024);
  assert.ok(!("error" in zip));
  if ("error" in zip) return;
  const names = zip.files.map((file) => file.name);
  for (const name of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/header1.xml", "word/footer1.xml", "word/media/image1.png", "word/_rels/document.xml.rels", "word/comments.xml", "word/theme/theme1.xml", "docProps/core.xml"]) {
    assert.ok(names.includes(name), name);
  }
  const files = Object.fromEntries(zip.files.map((file) => [file.name, file.data]));
  assert.match(text(files["word/document.xml"]!), /한글 제목/);
  assert.match(text(files["word/document.xml"]!), /w:gridSpan w:val="2"/);
  assert.match(text(files["word/document.xml"]!), /w:vMerge w:val="restart"/);
  assert.match(text(files["word/document.xml"]!), /w:orient="landscape"/);
  assert.match(text(files["word/header1.xml"]!), /머리글/);
  assert.match(text(files["word/footer1.xml"]!), /바닥글/);
  assert.match(text(files["word/numbering.xml"]!), /bullet/);
  assert.match(text(files["word/numbering.xml"]!), /decimal/);
  assert.match(text(files["word/comments.xml"]!), /메모/);
  assert.match(text(files["[Content_Types].xml"]!), /comments\+xml/);
  assert.match(text(files["word/_rels/document.xml.rels"]!), /rIdComment/);
  assert.deepEqual(files["word/media/image1.png"], Uint8Array.from(Buffer.from(PNG, "base64")));
  const once = await decode(written.bytes!);
  assert.equal(once.error, undefined);
  const back = once.document!;
  assert.deepEqual(normalizeDocument(back), back);
  assert.deepEqual(runsOf(back, 0), [{ text: "한글 제목", bold: true, italic: true, underline: true, strike: true, color: "#c0392b", background: "#fff2cc", fontFamily: "Malgun Gothic", fontSize: 16 }]);
  assert.deepEqual(
    back.blocks.slice(0, 6).map((block) => (block.type === "heading" ? block.level : 0)),
    [1, 2, 3, 4, 5, 6],
  );
  const title = back.blocks[0];
  assert.equal(title?.type, "heading");
  if (title?.type === "heading") assert.deepEqual({ align: title.align, spaceBefore: title.spaceBefore, spaceAfter: title.spaceAfter, line: title.line, lineRule: title.lineRule, indentLeft: title.indentLeft, indentRight: title.indentRight, indentFirst: title.indentFirst }, { align: "center", spaceBefore: 240, spaceAfter: 120, line: 360, lineRule: "auto", indentLeft: 720, indentRight: 360, indentFirst: 360 });
  const body = back.blocks[6];
  assert.equal(body?.type, "paragraph");
  if (body?.type === "paragraph") {
    assert.equal(body.align, "justify");
    assert.equal(body.pageBreakBefore, true);
    assert.equal(body.runs.map((run) => run.text).join(""), "본문 A & B < C");
    assert.equal(body.runs[0]?.background, "#ffff00");
  }
  const bullets = back.blocks[7];
  const numbers = back.blocks[8];
  assert.equal(bullets?.type, "list");
  assert.equal(numbers?.type, "list");
  if (bullets?.type === "list" && numbers?.type === "list") {
    assert.equal(bullets.ordered, false);
    assert.deepEqual(bullets.items.map((item) => item.runs.map((run) => run.text).join("")), ["글머리", "둘"]);
    assert.equal(bullets.items[1]?.level, 1);
    assert.equal(numbers.ordered, true);
    assert.deepEqual(numbers.items.map((item) => item.runs.map((run) => run.text).join("")), ["번호", "다음"]);
  }
  const table = back.blocks[9] as RichTable;
  assert.equal(table.type, "table");
  assert.equal(table.width, 4800);
  assert.equal(table.borders?.top?.style, "single");
  assert.equal(table.borders?.top?.size, 8);
  assert.equal(table.borders?.top?.color, "#112233");
  assert.equal(table.rows[0]?.cells[0]?.colSpan, 2);
  assert.equal(table.rows[0]?.cells[0]?.shading, "#ddeeff");
  assert.equal(table.rows[1]?.cells[0]?.vMerge, "restart");
  assert.equal(table.rows[2]?.cells[0]?.vMerge, "continue");
  assert.equal(table.rows[2]?.cells[1]?.runs.map((run) => run.text).join(""), "아래");
  const picture = back.blocks[10];
  assert.equal(picture?.type, "paragraph");
  if (picture?.type === "paragraph") {
    assert.equal(picture.runs[0]?.image?.media, "word/media/image1.png");
    assert.equal(picture.runs[0]?.image?.width, 914400);
    assert.equal(picture.runs[0]?.image?.height, 457200);
    assert.equal(picture.runs[0]?.image?.alt, "빨간 점");
  }
  assert.equal(back.media?.["word/media/image1.png"]?.contentType, "image/png");
  assert.equal(back.media?.["word/media/image1.png"]?.data, PNG);
  assert.equal(back.headers?.[0]?.kind, "default");
  assert.equal(back.headers?.[0]?.blocks[0]?.type === "paragraph" ? back.headers[0].blocks[0].runs.map((run) => run.text).join("") : "", "머리글");
  assert.equal(back.footers?.[0]?.kind, "even");
  assert.equal(back.footers?.[0]?.blocks[0]?.type === "paragraph" ? back.footers[0].blocks[0].align : "", "right");
  assert.deepEqual(back.page, document.page);
  assert.match(back.preservedParts?.["word/comments.xml"]?.data ?? "", /메모/);
  assert.match(back.preservedParts?.["word/theme/theme1.xml"]?.data ?? "", /Test/);
  assert.match(back.preservedParts?.["docProps/core.xml"]?.data ?? "", /한글 제목/);
  assert.equal(back.preservedParts?.["word/embeddings/ole.bin"]?.encoding, "base64");
  assert.deepEqual(Buffer.from(back.preservedParts?.["word/embeddings/ole.bin"]?.data ?? "", "base64"), Buffer.from([0, 1, 2, 255]));
  assert.deepEqual(back.preservedRels, document.preservedRels);
  assert.deepEqual(back.preservedPackageRels, document.preservedPackageRels);
  const again = await decode((await encode(back)).bytes!);
  assert.deepEqual(again.document, back);
});

test("ooxml-codec: reads a WordprocessingML package it did not write", async () => {
  const png = Buffer.from(PNG, "base64");
  const xml = (body: string) => new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`);
  const archive = packZip([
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
  const once = await decode(archive);
  assert.equal(once.error, undefined);
  const doc = once.document!;
  assert.equal(doc.blocks[0]?.type, "heading");
  if (doc.blocks[0]?.type === "heading") {
    assert.equal(doc.blocks[0].level, 1);
    assert.equal(doc.blocks[0].align, "center");
    assert.equal(doc.blocks[0].line, 360);
    assert.equal(doc.blocks[0].indentFirst, 360);
    assert.equal(doc.blocks[0].runs[0]?.text, "한글 제목");
    assert.equal(doc.blocks[0].runs[0]?.bold, true);
    assert.equal(doc.blocks[0].runs[0]?.fontFamily, "Malgun Gothic");
    assert.equal(doc.blocks[0].runs[0]?.fontSize, 16);
    assert.equal(doc.blocks[0].runs[0]?.color, "#c0392b");
    assert.equal(doc.blocks[0].runs[0]?.background, "#fff2cc");
  }
  const paragraph = doc.blocks[1];
  assert.equal(paragraph?.type, "paragraph");
  if (paragraph?.type === "paragraph") {
    assert.equal(paragraph.pageBreakBefore, true);
    assert.equal(paragraph.runs.map((run) => run.text).join(""), "본문 & 다음");
  }
  assert.equal(doc.blocks[2]?.type, "list");
  assert.equal(doc.blocks[3]?.type, "list");
  if (doc.blocks[2]?.type === "list") assert.equal(doc.blocks[2].ordered, false);
  if (doc.blocks[3]?.type === "list") assert.equal(doc.blocks[3].ordered, true);
  const table = doc.blocks[4] as RichTable;
  assert.equal(table.rows[0]?.cells[0]?.colSpan, 2);
  assert.equal(table.rows[0]?.cells[0]?.shading, "#ddeeff");
  assert.equal(table.rows[1]?.cells[0]?.vMerge, "restart");
  assert.equal(table.rows[2]?.cells[0]?.vMerge, "continue");
  assert.equal(table.borders?.top?.size, 8);
  const image = doc.blocks[5];
  assert.equal(image?.type === "paragraph" ? image.runs[0]?.image?.alt : "", "빨간 점");
  assert.equal(image?.type === "paragraph" ? image.runs[0]?.image?.width : 0, 914400);
  assert.equal(doc.headers?.[0]?.blocks[0]?.type === "paragraph" ? doc.headers[0].blocks[0].runs[0]?.text : "", "머리글");
  assert.equal(doc.footers?.[0]?.blocks[0]?.type === "paragraph" ? doc.footers[0].blocks[0].runs[0]?.text : "", "바닥글");
  assert.equal(doc.page?.orient, "landscape");
  assert.equal(doc.page?.marginLeft, 900);
  assert.match(doc.preservedParts?.["word/comments.xml"]?.data ?? "", /메모/);
  assert.match(doc.preservedParts?.["word/footnotes.xml"]?.data ?? "", /각주/);
  assert.match(doc.preservedParts?.["docProps/core.xml"]?.data ?? "", /한글 문서/);
  assert.equal(doc.preservedParts?.["word/styles.xml"], undefined);
  assert.ok(doc.preservedRels?.some((rel) => rel.id === "rIdComment" && rel.target === "comments.xml"));
  assert.ok(doc.preservedRels?.some((rel) => rel.id === "rIdNotes"));
  assert.ok(doc.preservedPackageRels?.some((rel) => rel.target === "docProps/core.xml"));
  const saved = await encode(doc);
  const twice = await decode(saved.bytes!);
  const thrice = await decode((await encode(twice.document!)).bytes!);
  assert.deepEqual(thrice.document, twice.document);
  assert.match(twice.document?.preservedParts?.["word/comments.xml"]?.data ?? "", /메모/);
  assert.match(twice.document?.preservedParts?.["word/footnotes.xml"]?.data ?? "", /각주/);
  const repacked = unpackZip(saved.bytes!, 8 * 1024 * 1024);
  assert.ok(!("error" in repacked));
  if ("error" in repacked) return;
  const savedFiles = Object.fromEntries(repacked.files.map((file) => [file.name, text(file.data)]));
  assert.match(savedFiles["word/comments.xml"] ?? "", /메모/);
  assert.match(savedFiles["word/footnotes.xml"] ?? "", /각주/);
  assert.match(savedFiles["docProps/core.xml"] ?? "", /한글 문서/);
});

test("ooxml-codec: rejects a bad package, a document without a body, and a missing image", async () => {
  const bad = await decode(Uint8Array.from([1, 2, 3, 4]));
  assert.match(bad.error ?? "", /ZIP|document/);
  const empty = packZip([{ name: "hello.txt", data: new TextEncoder().encode("no") }]);
  const missing = await decode(empty);
  assert.match(missing.error ?? "", /document\.xml/);
  const broken = await encode({ blocks: [{ type: "paragraph", runs: [{ text: "x", image: { media: "word/media/missing.png" } }] }] });
  assert.match(broken.error ?? "", /missing\.png/);
  const t = program();
  await t.request(CODEC, "encode", { tree: { type: "doc" }, reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /not a rich-text document/);
});

test("ooxml-codec: a .docx opens into a document-tree through zip-codec, is typed into, and saves back", async () => {
  const { DocumentTree } = await import("../document-tree/index.js");
  const { ZipCodec } = await import("../zip-codec/index.js");
  const source = await encode({ blocks: [{ type: "paragraph", align: "center", runs: [{ text: "안녕", bold: true }] }] });
  assert.ok(source.bytes);
  const t = createTestProgram([
    { id: "doc", components: [{ key: "codec", type: OoxmlCodec }, { key: "zip", type: ZipCodec }, { key: "document", type: DocumentTree }] },
  ]);
  const ZIP = { thing: "doc", component: "zip" };
  const DOC = { thing: "doc", component: "document" };
  await t.request(ZIP, "unpack", { bytes: source.bytes, reply: t.replyTo("unpacked") });
  await t.request(CODEC, "decode", { files: t.payloads("unpacked")[0]?.files, reply: t.replyTo("decoded") });
  const tree = t.payloads("decoded")[0]?.tree as NewNode;
  assert.deepEqual(tree.children?.[0]?.props, { style: "paragraph", align: "center" });
  await t.request(DOC, "load", { tree });
  await t.request(DOC, "get", { reply: t.replyTo("got") });
  const loaded = t.payloads("got")[0]?.node as { children: { children: { id: string }[] }[] };
  const run = loaded.children[0]?.children[0]?.id as string;
  await t.request(DOC, "apply", { ops: [{ op: "update", id: run, props: { text: "안녕하세요" } }] });
  await t.request(DOC, "get", { reply: t.replyTo("edited") });
  await t.request(CODEC, "encode", { tree: t.payloads("edited")[0]?.node, reply: t.replyTo("encoded") });
  await t.request(ZIP, "pack", { entries: t.payloads("encoded")[0]?.files, reply: t.replyTo("packed") });
  const back = await decode(t.payloads("packed")[0]?.bytes as Uint8Array);
  assert.deepEqual(runsOf(back.document as RichDocument, 0).map((r) => [r.text, r.bold]), [["안녕하세요", true]]);
  assert.deepEqual(t.errors, []);
});

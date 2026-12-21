// DOCX output. The docx library is imported on first use, so the web app only
// downloads it when someone asks for a Word file.
import { NOTE_LABEL, missingText, type Block, type Inline, type RenderedDocument } from './blocks.ts';

export async function toDocx(doc: RenderedDocument): Promise<Uint8Array> {
  const d = await import('docx');
  const runs = (inl: Inline[], base: { bold?: boolean } = {}) => inl.flatMap(i => {
    if (i.t === 'missing') return [new d.TextRun({ text: missingText(i.label), bold: true, highlight: 'yellow' })];
    const s = i.t === 'cite' ? i.ref : i.s;
    return s.split('\n').map((line, n) => new d.TextRun({ text: line, bold: base.bold || (i.t === 'text' && i.b) || undefined, break: n ? 1 : undefined }));
  });
  const heading = { 1: d.HeadingLevel.HEADING_1, 2: d.HeadingLevel.HEADING_2, 3: d.HeadingLevel.HEADING_3 } as const;
  const cell = (inl: Inline[], bold = false) => new d.TableCell({ children: [new d.Paragraph({ children: runs(inl, { bold }) })] });
  const children = doc.blocks.flatMap((b: Block) => {
    if (b.t === 'h') return [new d.Paragraph({ heading: heading[b.level], children: runs(b.inl) })];
    if (b.t === 'p') return [new d.Paragraph({ children: runs(b.inl), spacing: { after: 120 } })];
    if (b.t === 'ul') return b.items.map(i => new d.Paragraph({ children: runs(i), bullet: { level: 0 } }));
    if (b.t === 'note') {
      return [new d.Paragraph({
        children: [new d.TextRun({ text: NOTE_LABEL[b.kind] + '. ', bold: true }), ...runs(b.inl)],
        shading: { type: d.ShadingType.CLEAR, color: 'auto', fill: b.kind === 'info' ? 'EEF2F7' : b.kind === 'ai' ? 'EAF1FF' : 'FFF4CE' },
        spacing: { before: 120, after: 120 },
      })];
    }
    return [
      new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        rows: [new d.TableRow({ tableHeader: true, children: b.head.map(c => cell(c, true)) }), ...b.rows.map(r => new d.TableRow({ children: r.map(c => cell(c)) }))],
      }),
      new d.Paragraph({ children: [] }),
    ];
  });
  const file = new d.Document({
    title: doc.title,
    creator: 'Cited',
    description: `Generated ${doc.meta.generated_on} from template ${doc.id} ${doc.meta.template_version}`,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ children }],
  });
  return new Uint8Array(await d.Packer.toArrayBuffer(file));
}

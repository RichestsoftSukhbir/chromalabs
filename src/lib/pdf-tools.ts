import { degrees, PDFDocument, StandardFonts, type PDFPage } from 'pdf-lib';
import { matchesImageSource } from './image-formats';

export type PdfNote = { page: number; text: string; size: number; left: number; top: number };

export async function openPdf(file: Blob) {
  return PDFDocument.load(await file.arrayBuffer());
}

export function parsePageList(value: string, count: number) {
  const pages = new Set<number>();
  for (const part of value.trim().split(',')) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    if (!match) throw new Error('Enter page numbers or ranges like 1-3, 7.');
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first < 1 || last < first || last > count) throw new Error(`Choose page numbers from 1 to ${count} in ascending ranges.`);
    for (let page = first; page <= last; page++) pages.add(page - 1);
  }
  return [...pages];
}

export async function copyPdfPages(sources: readonly { document: PDFDocument; pages: number[] }[]) {
  const output = await PDFDocument.create();
  for (const { document, pages } of sources) {
    const copies = await output.copyPages(document, pages);
    copies.forEach((page) => output.addPage(page));
  }
  return output;
}

export async function imagesToPdf(files: readonly File[], size: 'a4' | 'letter') {
  const document = await PDFDocument.create();
  for (const file of files) {
    const { convertImage } = await import('./image-converter');
    const jpeg = matchesImageSource(file, 'jpeg') || matchesImageSource(file, 'heic');
    const { blob } = await convertImage(file, { output: jpeg ? 'jpeg' : 'png', quality: 92, background: '#ffffff', edge: 3600, iconSize: 64 });
    const bytes = await blob.arrayBuffer();
    const image = jpeg ? await document.embedJpg(bytes) : await document.embedPng(bytes);
    const page = document.addPage(size === 'a4' ? [595.28, 841.89] : [612, 792]);
    const margin = 24;
    const ratio = Math.min((page.getWidth() - margin * 2) / image.width, (page.getHeight() - margin * 2) / image.height);
    const { width, height } = image.scale(ratio);
    page.drawImage(image, { x: (page.getWidth() - width) / 2, y: (page.getHeight() - height) / 2, width, height });
  }
  return document;
}

function notePoint(page: PDFPage, note: PdfNote, textWidth: number) {
  const { x, y, width, height } = page.getCropBox();
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const turn = angle === 90 || angle === 270;
  const visibleWidth = turn ? height : width;
  const visibleHeight = turn ? width : height;
  if (textWidth + 12 > visibleWidth || note.size + 12 > visibleHeight) throw new Error('The annotation is too wide or large for this page. Try shorter text or a smaller size.');
  const horizontal = 6 + (visibleWidth - textWidth - 12) * note.left / 100;
  const vertical = visibleHeight - note.size - 6 - (visibleHeight - note.size - 12) * note.top / 100;
  if (angle === 90) return { x: x + width - vertical, y: y + horizontal, rotate: degrees(angle) };
  if (angle === 180) return { x: x + width - horizontal, y: y + height - vertical, rotate: degrees(angle) };
  if (angle === 270) return { x: x + vertical, y: y + height - horizontal, rotate: degrees(angle) };
  return { x: x + horizontal, y: y + vertical, rotate: degrees(0) };
}

export async function annotatePdf(file: File, notes: readonly PdfNote[]) {
  const document = await openPdf(file);
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const note of notes) {
    let textWidth: number;
    try { textWidth = font.widthOfTextAtSize(note.text, note.size); }
    catch { throw new Error('The PDF font cannot display some annotation characters. Try Western Latin text.'); }
    const page = document.getPage(note.page);
    page.drawText(note.text, { ...notePoint(page, note, textWidth), font, size: note.size });
  }
  return document;
}

export async function pdfBlob(document: PDFDocument) {
  return new Blob([await document.save().then((bytes) => new Uint8Array(bytes))], { type: 'application/pdf' });
}

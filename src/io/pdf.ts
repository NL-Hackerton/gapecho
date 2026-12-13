/**
 * Extracts the text layer of a PDF in the browser. PDF.js (about 1.7 MB with its
 * worker) is imported lazily so students who paste text never download it.
 */
export async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    let page = '';
    for (const item of content.items) {
      if (!('str' in item)) continue;
      page += item.str;
      page += item.hasEOL ? '\n' : ' ';
    }
    pages.push(page);
  }
  await task.destroy();
  const text = pages.join('\n\n').replace(/[ \t]+\n/g, '\n').trim();
  if (!text) throw new Error('This PDF has no text layer (it may be a scan). Paste the text instead.');
  return text;
}

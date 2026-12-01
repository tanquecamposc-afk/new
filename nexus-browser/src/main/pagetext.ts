// Extracción del contenido de pestañas (HTML y PDF) para la IA y las herramientas.
import { app } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Tab } from './window';

export interface PageContent {
  tabId: number;
  title: string;
  url: string;
  text: string;
  kind: 'html' | 'pdf' | 'internal' | 'unavailable';
  description?: string;
}

const EXTRACT_SCRIPT = `(() => {
  const pick = document.querySelector('article, main, [role="main"]');
  const root = (pick && pick.innerText.length > 600) ? pick : document.body;
  const clone = root ? root.cloneNode(true) : null;
  if (clone) clone.querySelectorAll('script,style,noscript,nav,footer,aside,iframe,svg,[aria-hidden="true"]').forEach(n => n.remove());
  const text = (clone ? (clone.innerText || clone.textContent || '') : '').replace(/\\n{3,}/g, '\\n\\n').trim();
  const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
  const isPdf = document.contentType === 'application/pdf';
  return { text: text.slice(0, 400000), title: document.title, description: desc, isPdf, contentType: document.contentType };
})()`;

async function loadPdfjs() {
  let file = path.join(app.getAppPath(), 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs');
  file = file.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  const importer = new Function('u', 'return import(u)') as (u: string) => Promise<typeof import('pdfjs-dist')>;
  return importer(pathToFileURL(file).href);
}

/** Extrae el texto de un PDF (bytes) con pdf.js. */
export async function pdfToText(data: Uint8Array, maxPages = 300): Promise<{ text: string; pages: number; title: string }> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false });
  const doc = await task.promise;
  const pages = doc.numPages;
  const parts: string[] = [];
  for (let i = 1; i <= Math.min(pages, maxPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const line = content.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('');
    parts.push(`--- Página ${i} ---\n${line.trim()}`);
  }
  let title = '';
  try {
    const meta = await doc.getMetadata();
    title = String((meta.info as Record<string, unknown>)?.Title ?? '');
  } catch {
    /* sin metadatos */
  }
  await task.destroy();
  return { text: parts.join('\n\n'), pages, title };
}

export async function extractTab(tab: Tab): Promise<PageContent> {
  const base = { tabId: tab.id, title: tab.title, url: tab.url };
  if (tab.url.startsWith('nexus://')) return { ...base, text: '', kind: 'internal' };
  if (tab.suspended) tab.owner.activate(tab.id);
  const wc = tab.wc;
  if (!wc) return { ...base, text: '', kind: 'unavailable' };
  const looksPdf = /\.pdf($|[?#])/i.test(tab.url);
  let info: { text: string; title: string; description: string; isPdf: boolean } | null = null;
  if (!looksPdf) {
    try {
      info = await wc.executeJavaScript(EXTRACT_SCRIPT, true);
    } catch {
      info = null;
    }
  }
  if (looksPdf || info?.isPdf || (info && !info.text && /pdf/i.test(tab.title))) {
    try {
      const res = await tab.owner.ctx.session.fetch(tab.url, { signal: AbortSignal.timeout(30000) });
      const buf = new Uint8Array(await res.arrayBuffer());
      const pdf = await pdfToText(buf);
      return { ...base, title: pdf.title || tab.title, text: pdf.text, kind: 'pdf', description: `PDF de ${pdf.pages} páginas` };
    } catch (e) {
      return { ...base, text: '', kind: 'unavailable', description: `No se pudo leer el PDF: ${(e as Error).message}` };
    }
  }
  if (!info) return { ...base, text: '', kind: 'unavailable' };
  return { ...base, title: info.title || tab.title, text: info.text, kind: 'html', description: info.description };
}

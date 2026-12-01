// Importación/exportación de marcadores en formato Netscape HTML (compatible con Chrome, Firefox, Edge, Brave).
import type { Bookmark } from './types';
import { decodeEntities } from './text';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function exportNetscape(bookmarks: Bookmark[]): string {
  const children = (parent: number | null) => bookmarks.filter((b) => b.parentId === parent).sort((a, b) => a.position - b.position);
  const render = (parent: number | null, depth: number): string => {
    const pad = '    '.repeat(depth);
    return children(parent)
      .map((b) => {
        const date = Math.floor(b.createdAt / 1000);
        if (b.url === null) return `${pad}<DT><H3 ADD_DATE="${date}">${esc(b.title)}</H3>\n${pad}<DL><p>\n${render(b.id, depth + 1)}${pad}</DL><p>\n`;
        return `${pad}<DT><A HREF="${esc(b.url)}" ADD_DATE="${date}">${esc(b.title)}</A>\n`;
      })
      .join('');
  };
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<!-- Exportado por NEXUS Browser -->\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n${render(null, 1)}</DL><p>\n`;
}

export interface ImportedNode {
  title: string;
  url: string | null;
  children?: ImportedNode[];
}

/** Analiza un archivo de marcadores Netscape y devuelve un árbol. */
export function parseNetscape(html: string): ImportedNode[] {
  const root: ImportedNode = { title: '', url: null, children: [] };
  const stack: ImportedNode[] = [root];
  let pendingFolder: ImportedNode | null = null;
  const tokenRe = /<DT><H3[^>]*>([\s\S]*?)<\/H3>|<DT><A\s+([^>]*)>([\s\S]*?)<\/A>|<DL>|<\/DL>/gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) {
      pendingFolder = { title: decodeEntities(m[1].trim()), url: null, children: [] };
      top.children!.push(pendingFolder);
    } else if (m[2] !== undefined) {
      const href = /HREF="([^"]*)"/i.exec(m[2])?.[1];
      if (href && /^(https?|ftp|file):/i.test(decodeEntities(href))) {
        top.children!.push({ title: decodeEntities(m[3].replace(/<[^>]*>/g, '').trim()) || href, url: decodeEntities(href) });
      }
    } else if (m[0].toUpperCase() === '<DL>') {
      if (pendingFolder) {
        stack.push(pendingFolder);
        pendingFolder = null;
      }
    } else if (stack.length > 1) {
      stack.pop();
    }
  }
  return root.children!;
}

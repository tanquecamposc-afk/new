// Exportación de registros de red al formato HAR 1.2 (http://www.softwareishard.com/blog/har-12-spec/).
import type { NetworkEntry } from './types';

function headersToHar(h: Record<string, string>) {
  return Object.entries(h).map(([name, value]) => ({ name, value: String(value) }));
}

function queryToHar(url: string) {
  try {
    return [...new URL(url).searchParams.entries()].map(([name, value]) => ({ name, value }));
  } catch {
    return [];
  }
}

export function buildHar(entries: NetworkEntry[], pageUrl: string, pageTitle: string, version: string) {
  const sorted = [...entries].sort((a, b) => a.startedAt - b.startedAt);
  const started = sorted[0]?.startedAt ?? Date.now();
  return {
    log: {
      version: '1.2',
      creator: { name: 'NEXUS Browser', version },
      browser: { name: 'NEXUS Browser', version },
      pages: [
        {
          startedDateTime: new Date(started).toISOString(),
          id: 'page_1',
          title: pageTitle || pageUrl,
          pageTimings: { onContentLoad: -1, onLoad: -1 },
        },
      ],
      entries: sorted.map((e) => {
        const t = e.timing ?? { blocked: -1, dns: -1, connect: -1, ssl: -1, send: 0, wait: e.duration, receive: 0 };
        return {
          pageref: 'page_1',
          startedDateTime: new Date(e.startedAt).toISOString(),
          time: Math.max(0, e.duration),
          request: {
            method: e.method,
            url: e.url,
            httpVersion: e.protocol || 'HTTP/1.1',
            cookies: [],
            headers: headersToHar(e.requestHeaders),
            queryString: queryToHar(e.url),
            ...(e.postData ? { postData: { mimeType: e.requestHeaders['Content-Type'] ?? e.requestHeaders['content-type'] ?? 'application/octet-stream', text: e.postData } } : {}),
            headersSize: -1,
            bodySize: e.postData ? e.postData.length : 0,
          },
          response: {
            status: e.status,
            statusText: e.statusText || '',
            httpVersion: e.protocol || 'HTTP/1.1',
            cookies: [],
            headers: headersToHar(e.responseHeaders),
            content: { size: e.encodedSize > 0 ? e.encodedSize : -1, mimeType: e.mimeType || 'x-unknown' },
            redirectURL: e.responseHeaders['location'] ?? e.responseHeaders['Location'] ?? '',
            headersSize: -1,
            bodySize: e.encodedSize > 0 ? e.encodedSize : -1,
            ...(e.error ? { _error: e.error } : {}),
          },
          cache: {},
          timings: {
            blocked: t.blocked,
            dns: t.dns,
            connect: t.connect,
            ssl: t.ssl,
            send: Math.max(0, t.send),
            wait: Math.max(0, t.wait),
            receive: Math.max(0, t.receive),
          },
          serverIPAddress: e.remoteIp || undefined,
          _resourceType: e.type,
          _fromCache: e.fromCache,
        };
      }),
    },
  };
}

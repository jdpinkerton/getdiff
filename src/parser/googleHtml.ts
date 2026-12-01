import { Parser } from 'htmlparser2';
import { GoogleActivityCollector, parseGoogleDate } from './google';

/** SAX parsing: no DOM, scripts, image loads, links followed, or HTML rendering. */
export function collectGoogleHtml(html: string, collector: GoogleActivityCollector): number {
  let depth = 0;
  let cardDepth = -1;
  let primaryDepth = -1;
  let headerDepth = -1;
  let linkDepth = -1;
  let header = '';
  let primary = '';
  let all = '';
  let link = '';
  let href = '';
  let links: Array<{ name: string; url: string }> = [];
  let cards = 0;
  const parser = new Parser({
    onopentag(name, attrs) {
      depth++;
      const classes = (attrs.class ?? '').split(/\s+/);
      if (name === 'div' && classes.includes('outer-cell')) {
        cardDepth = depth; primary = ''; header = ''; all = ''; links = []; cards++;
      }
      if (cardDepth < 0) return;
      if (name === 'div' && classes.includes('header-cell')) headerDepth = depth;
      if (name === 'div' && classes.includes('content-cell') && classes.includes('mdl-typography--body-1') && !classes.includes('mdl-typography--text-right')) primaryDepth = depth;
      if (name === 'br' && primaryDepth >= 0) primary += '\n';
      if (name === 'a' && primaryDepth >= 0) { linkDepth = depth; link = ''; href = attrs.href ?? ''; }
    },
    ontext(text) {
      if (cardDepth < 0) return;
      all += text;
      if (headerDepth >= 0) header += text;
      if (primaryDepth >= 0) primary += text;
      if (linkDepth >= 0) link += text;
    },
    onclosetag() {
      if (depth === linkDepth) { links.push({ name: link.trim(), url: href }); linkDepth = -1; }
      if (depth === primaryDepth) primaryDepth = -1;
      if (depth === headerDepth) headerDepth = -1;
      if (depth === cardDepth) {
        const lines = primary.split('\n').map((line) => line.trim()).filter(Boolean);
        const time = lines.find((line) => parseGoogleDate(line) !== null);
        collector.add({ header: header.trim() || 'Google activity', title: lines[0] ?? '', titleUrl: links[0]?.url, subtitles: links.slice(1), time,
          details: /from google ads/i.test(all) ? [{ name: 'From Google Ads' }] : [] });
        cardDepth = -1;
      }
      depth--;
    },
  }, { decodeEntities: true });
  for (let start = 0; start < html.length; start += 64 * 1024) parser.write(html.slice(start, start + 64 * 1024));
  parser.end();
  return cards;
}

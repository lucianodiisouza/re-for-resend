// Email HTML as plain text, for bodies shown in Text views. The HTML is untrusted and can be huge, so every
// step is linear in its length: a body of "<<<<…" or of unclosed "<style" tags must not freeze the app.

// More than anyone reads on a phone; the full email is one tap away in the rendered view.
export const MAX_TEXT = 20_000;
// Input past this is not converted. Markup is usually several times the text it holds.
const MAX_HTML = 200_000;

const BLOCKS = ['style', 'script', 'head'];

// Drops <style>, <script> and <head> with their content. An unclosed one stays, as with the regex this
// replaces, and stops the search for that tag, since no later close can match.
function dropBlocks(html: string) {
  let s = html;
  for (const tag of BLOCKS) {
    const lower = s.toLowerCase();
    const open = `<${tag}`;
    const close = `</${tag}>`;
    let out = '';
    let i = 0;
    for (;;) {
      const a = lower.indexOf(open, i);
      if (a < 0) break;
      const b = lower.indexOf(close, a + open.length);
      if (b < 0) break;
      out += `${s.slice(i, a)} `;
      i = b + close.length;
    }
    s = out + s.slice(i);
  }
  return s;
}

export function htmlToText(html: string) {
  return (
    dropBlocks(html.length > MAX_HTML ? html.slice(0, MAX_HTML) : html)
      // Whitespace in HTML source is not content: only tags break lines.
      .replace(/\s+/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n')
      // [^<>] (not [^>]): a "<" with no ">" fails at the next "<" instead of scanning to the end.
      .replace(/<[^<>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
  );
}

export const capText = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}\n…` : s);

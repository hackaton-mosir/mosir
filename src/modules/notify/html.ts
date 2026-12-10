/** Minimal, dependency-free HTML for mail clients: inline styles only, plain-text body stays the source of truth. */
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** `\u0000` delimits embed markers in rendered DSL messages; a URL never swallows one. */
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"'\u0000]+/g;
/** Escapes text, turns bare URLs into links and newlines into `<br>`. */
export function inlineHtml(text: string): string {
  let out = ""; let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    out += escapeHtml(text.slice(last, match.index));
    const url = escapeHtml(match[0]);
    out += `<a href="${url}" style="color:#0f5132">${url}</a>`;
    last = match.index + match[0].length;
  }
  return (out + escapeHtml(text.slice(last))).replace(/\r?\n/g, "<br>\n");
}

const LAYOUT_END = `</div></div></body></html>`;
/** Wraps already-safe inner HTML in the shared mail layout. */
export function mailLayout(innerHtml: string, title: string): string {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>`
    + `<body style="margin:0;background:#f4f5f2;font-family:Arial,Helvetica,sans-serif;color:#1d2420">`
    + `<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:12px;padding:24px;font-size:15px;line-height:1.5">`
    + innerHtml + LAYOUT_END;
}

/** Appends safe inner HTML at the end of a `mailLayout` document. */
export function appendToLayout(document: string, innerHtml: string): string {
  return document.endsWith(LAYOUT_END) ? document.slice(0, -LAYOUT_END.length) + innerHtml + LAYOUT_END : document + innerHtml;
}

/** Plain-text body → full HTML document. */
export function textToHtml(body: string, title: string): string {
  return mailLayout(inlineHtml(body), title);
}

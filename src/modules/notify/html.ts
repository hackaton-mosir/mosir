/** The portal's light palette in sRGB for email clients. */
const ink = "#121212";
const muted = "#595959";
const surface = "#f0f0f0";
const border = "#dedede";
const font = "Arial,Helvetica,sans-serif";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const mailSignature = "Sport po dzwonku · MOSiR Lublin";
export const privateManageLink = "Zachowaj ten link dla siebie — daje dostęp do Twojej rezerwacji.";

export function mailLink(label: string, href: string, button = false): string {
  const text = escapeHtml(label);
  if (!/^https?:\/\//i.test(href)) return text;

  const style = button
    ? `display:inline-block;background-color:${ink};color:#ffffff;border:1px solid ${ink};border-radius:24px;padding:12px 20px;mso-padding-alt:0;font:700 15px/20px ${font};text-decoration:none`
    : `color:${ink};text-decoration:underline;overflow-wrap:anywhere;word-break:break-word`;
  const spacing = button ? '<!--[if mso]><i style="letter-spacing:20px;mso-font-width:-100%;mso-text-raise:18pt">&nbsp;</i><![endif]-->' : "";
  const endSpacing = button ? '<!--[if mso]><i style="letter-spacing:20px;mso-font-width:-100%">&nbsp;</i><![endif]-->' : "";
  return `<a href="${escapeHtml(href)}" style="${style}">${spacing}${text}${endSpacing}</a>`;
}

/** NUL delimits DSL embed markers, so a URL must stop before it. */
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"'\u0000]+/g;

export function inlineHtml(text: string): string {
  let out = "";
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    out += escapeHtml(text.slice(last, match.index));
    out += mailLink(match[0], match[0]);
    last = match.index + match[0].length;
  }
  return (out + escapeHtml(text.slice(last))).replace(/\r?\n/g, "<br>\n");
}

export function mailNote(text: string): string {
  return `<p style="margin:12px 0 0;color:${muted};font-size:13px;line-height:20px">${escapeHtml(text)}</p>`;
}

export function mailAction(label: string, href: string): string {
  return `<p style="margin:20px 0 0">${mailLink(label, href, true)}</p>`;
}

export function mailCard(innerHtml: string): string {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;border:1px solid ${border};border-radius:14px">
    <tr><td style="padding:18px;overflow-wrap:anywhere">${innerHtml}</td></tr>
  </table>`;
}

export function mailCode(value: string, size = 28): string {
  return `<div style="background-color:${surface};border-radius:10px;padding:10px 12px;color:${ink};font:700 ${size}px/1.3 'Courier New',monospace;letter-spacing:0.12em;overflow-wrap:anywhere">${escapeHtml(value)}</div>`;
}

const LAYOUT_END = `</td></tr></table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td></tr></table>
    </body></html>`;

/** Wraps safe inner HTML in the common layout. Tables and inline styles support email clients. */
export function mailLayout(innerHtml: string, title: string): string {
  const heading = escapeHtml(title);
  return `<!doctype html>
    <html lang="pl">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${heading}</title>
    </head>
    <body style="margin:0;padding:0;background-color:${surface};color:${ink};font-family:${font}">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${surface}">
      <tr><td align="center" style="padding:24px 12px">
        <!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid ${border};border-radius:18px">
          <tr><td bgcolor="${ink}" style="padding:18px 24px;border-radius:17px 17px 0 0;color:#ffffff;font-family:${font}">
            <div style="font-size:18px;line-height:24px;font-weight:800;letter-spacing:-0.3px">Sport po dzwonku</div>
            <div style="font-size:12px;line-height:18px;color:#dedede">MOSiR Lublin</div>
          </td></tr>
          <tr><td style="padding:24px;font:400 15px/23px ${font};color:${ink};overflow-wrap:anywhere">
            <h1 style="margin:0 0 12px;font-size:28px;line-height:32px;font-weight:800;letter-spacing:-0.7px">${heading}</h1>
            ${innerHtml}${LAYOUT_END}`;
}

/** Appends safe inner HTML before the shared layout's closing tags. */
export function appendToLayout(document: string, innerHtml: string): string {
  return document.endsWith(LAYOUT_END) ? document.slice(0, -LAYOUT_END.length) + innerHtml + LAYOUT_END : document + innerHtml;
}

export function textToHtml(body: string, title: string): string {
  return mailLayout(inlineHtml(body), title);
}

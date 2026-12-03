// A QR code as inline SVG, for a pairing link the iPhone's camera opens in the app. Drawn from uqr's matrix
// (MIT; Project Nayuki's encoder) as one path of dark runs on a white square, with no style attribute and no script,
// so the page's strict policy holds. Medium error correction and the standard quiet zone of four modules.
import { encode } from "uqr";
import { html, type Html } from "../html.ts";

/** The SVG of `text`'s QR code, `label` naming it for screen readers. */
export function qrCode(text: string, label: string): Html {
  const { data, size } = encode(text, { ecc: "M", border: 4 });
  let path = "";
  data.forEach((row, y) => {
    for (let x = 0; x < size; x++) {
      if (!row[x]) continue;
      let run = 1;
      while (x + run < size && row[x + run]) run++;
      path += `M${x} ${y}h${run}v1h-${run}z`;
      x += run - 1;
    }
  });
  return html`<svg class="qr" viewBox="0 0 ${String(size)} ${String(size)}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${String(size)}" height="${String(size)}" fill="#ffffff"/><path d="${path}" fill="#000000"/></svg>`;
}

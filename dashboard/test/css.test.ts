// The dashboard's own CSS uses only the design system's variables: no variables, colours, sizes or fonts of its own.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

const own = readFileSync(new URL("../assets/dashboard.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = readFileSync(new URL("../../design/dist/web/tokens.css", import.meta.url), "utf8");
const defined = new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]!));

/** Each declaration as [property, value], from every rule. */
const declarations = [...own.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1]!, m[2]!.trim()] as const);

/** The rules outside any media query, and each media query's rules by its condition. */
const media = new Map<string, string>();
let topLevel = "";
for (let at = 0; at < own.length; ) {
  const start = own.indexOf("@media", at);
  if (start < 0) {
    topLevel += own.slice(at);
    break;
  }
  topLevel += own.slice(at, start);
  const open = own.indexOf("{", start);
  let depth = 1;
  let end = open + 1;
  for (; end < own.length && depth > 0; end++) depth += own[end] === "{" ? 1 : own[end] === "}" ? -1 : 0;
  media.set(own.slice(start + "@media".length, open).trim(), own.slice(open + 1, end - 1));
  at = end;
}

/** The declarations of the rules whose selector list is exactly `selector`, in `css`, later ones winning. */
function declarationsOf(css: string, selector: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (m[1]!.trim() !== selector) continue;
    for (const d of m[2]!.matchAll(/([a-z-]+)\s*:\s*([^;]+)/g)) found.set(d[1]!, d[2]!.trim());
  }
  return found;
}

const NAMED_COLOURS =
  /\b(white|black|red|green|blue|gray|grey|silver|orange|yellow|purple|pink|brown|navy|teal|olive|maroon|lime|aqua|fuchsia|gold|beige|ivory|coral|salmon|tomato|crimson|indigo|violet)\b/i;

describe("dashboard.css", () => {
  test("every variable it reads is defined by the design system", () => {
    const used = new Set([...own.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]!));
    assert.ok(used.size > 40);
    for (const name of used) assert.ok(defined.has(name), `${name} is not in tokens.css`);
  });

  test("it defines no variables of its own", () => {
    assert.doesNotMatch(own, /(^|[;{\s])--[a-z0-9-]+\s*:/);
  });

  test("it has no colour literals", () => {
    for (const [property, value] of declarations) {
      assert.doesNotMatch(value, /#[0-9a-f]{3,8}\b/i, `${property}: ${value}`);
      assert.doesNotMatch(value, /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i, `${property}: ${value}`);
      if (!/^(display|position|list-style|cursor|user-select|resize|white-space|text-decoration|overflow|font-synthesis|align|justify|flex|clip|transform|transition|-webkit)/.test(property)) {
        assert.doesNotMatch(value, NAMED_COLOURS, `${property}: ${value}`);
      }
    }
  });

  test("it has no lengths of its own: only 0, percentages and multiples of tokens", () => {
    for (const [property, value] of declarations) {
      assert.doesNotMatch(value, /\d(px|rem|em|vh|vw|dvh|svh|vmin|vmax|pt|pc|cm|mm|in|ch|ex|lh)\b/, `${property}: ${value}`);
    }
  });

  test("media queries break only at the four widths the file names, in em so they follow the reader's text size", () => {
    const widths = [...own.matchAll(/@media\s*([^{]+)\{/g)].map((m) => m[1]!.trim());
    assert.ok(widths.length >= 4);
    for (const query of widths) assert.match(query, /^\(min-width: (40|60|64|90)em\)$/, query);
  });

  test("the open menu takes the screen and scrolls on its own, with the page behind it hidden (the reviews of 2026-12-01)", () => {
    // A sticky bar with an absolute panel ran past a short screen (200% zoom, a phone on its side): Sign out couldn't be
    // scrolled to, and a field tabbed to next lay under the panel. Put in the page's flow instead, the bar stopped
    // sticking, so on a page scrolled down the menu opened at the page's top, off the screen.
    const outside = declarationsOf(topLevel, ".top:has(.menu[open])");
    assert.equal(outside.get("position"), "fixed");
    assert.equal(outside.get("inset"), "0");
    assert.equal(outside.get("overflow-y"), "auto");
    assert.equal(outside.get("overscroll-behavior"), "contain");
    assert.equal(declarationsOf(topLevel, "body:has(.menu[open]) > :not(.top)").get("visibility"), "hidden");
    assert.equal(declarationsOf(topLevel, "html:has(.menu[open])").get("overflow"), "hidden");
    assert.match(declarationsOf(topLevel, ".menu-panel").get("position") ?? "static", /^static$/);
  });

  test("from 60em, where the menu is hidden, a menu left open (an iPad turned) changes nothing", () => {
    // Every property an open menu sets outside itself is set back in the 60em block: the bar sticks and the page shows.
    const wide = media.get("(min-width: 60em)") ?? "";
    const opened = [...topLevel.matchAll(/([^{}]*:has\(\.menu\[open\]\)[^{}]*)\{([^}]*)\}/g)].map((m) => m[1]!.trim());
    assert.ok(opened.length >= 4, opened.join(" / "));
    for (const selector of opened) {
      const back = declarationsOf(wide, selector);
      for (const property of declarationsOf(topLevel, selector).keys()) {
        assert.ok(back.has(property), `${selector} { ${property} } is not set back from 60em`);
      }
    }
    assert.equal(declarationsOf(wide, ".top:has(.menu[open])").get("position"), "sticky");
    assert.equal(declarationsOf(wide, ".top:has(.menu[open])").get("inset"), "0 auto auto");
    assert.equal(declarationsOf(wide, "body:has(.menu[open]) > :not(.top)").get("visibility"), "visible");
    assert.equal(declarationsOf(wide, ".top-inner:has(.menu[open])").get("padding-top"), "0");
    assert.equal(declarationsOf(wide, ".top-inner:has(.menu[open])").get("flex-wrap"), "nowrap");
    assert.equal(declarationsOf(wide, "html:has(.menu[open])").get("overflow"), "visible");
  });

  test("type comes only from the type roles and font families", () => {
    for (const [property, value] of declarations) {
      if (property === "font") assert.match(value, /^(var\(--type-[a-z]+\)|inherit)$/, value);
      if (property === "font-family") assert.match(value, /^var\(--font-family-[a-z]+\)$/, value);
      if (property === "font-weight") assert.match(value, /^var\(--font-weight-[a-z]+\)$/, value);
      if (property === "font-size" || property === "line-height") assert.fail(`${property} is set directly: ${value}`);
      if (property === "letter-spacing") assert.match(value, /^(var\(--type-[a-z]+-tracking\)|inherit)$/, value);
    }
  });

  test("the hats come from data-hat, not from colours written here", () => {
    assert.match(own, /var\(--hat-fill\)/);
    assert.match(own, /var\(--hat-tint\)/);
    assert.match(own, /var\(--hat-on\)/);
  });
});

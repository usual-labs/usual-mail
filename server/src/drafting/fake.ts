// The fake models' draft (docs/contract-drafting.md), for demo mode, the development-only switch and tests: read by rule
// from only what a real model is sent, so the same mail always gets the same answer. No model, no network.

import type { ObjectRequest } from "../ai/models.ts";

interface Item {
  subject?: string;
  from?: string;
  text?: string;
  answer?: boolean;
  yours?: string;
}

/** A JSON string the server's words quote after `label`, or "". */
function quoted(instructions: string, label: RegExp): string {
  const at = label.exec(instructions);
  if (!at) return "";
  const text = /^"(?:[^"\\]|\\.)*"/.exec(instructions.slice(at.index + at[0].length))?.[0];
  return text ? JSON.parse(text) as string : "";
}

export function guessDraft(request: Pick<ObjectRequest, "instructions" | "data">): { answer: string; check: string[]; instead: string[] } {
  const items = request.data.split("\n").slice(1, -1).map((line) => JSON.parse(line) as Item);
  const answered = items.find((item) => item.answer);
  const nudge = answered?.from === "you";
  const them = nudge ? items.find((item) => item.from && item.from !== "you")?.from : answered?.from;
  const greeting = them && them !== "someone" ? `Hi ${them.split(" ")[0]},` : "Hello,";
  const points = quoted(request.instructions, /nothing of it left out or changed in meaning\. It counts above every rule here: |this is what they said: /);
  const name = quoted(request.instructions, /Their name on mail: /) || "[name]";
  // They sign off as in the newest of their own mails that has a sign-off; not at all when none has.
  const yours = items.flatMap((item) => item.yours ?? []);
  const signed = yours.map((words) => /\n\n([^\n]{2,30},\n[^\n]{1,40})$/.exec(words)?.[1]).find(Boolean);
  const signOff = signed ? `\n\n${signed}` : yours.length ? "" : `\n\nBest,\n${name}`;
  const asked = /[^.!?\n]*\?/.exec(answered?.text ?? "")?.[0]?.trim();
  const said = points ? { words: sentence(points), check: [], instead: [] }
    : nudge ? { words: "Did you get the chance to look at this?", check: [], instead: ["Ask for a date"] }
    : asked && / or /.test(asked) ? { words: "[which one]", check: [], instead: ["Ask for more time"] }
    : { words: "Yes, that works for me.", check: ["You say yes to what they ask."], instead: ["Say no", "Ask for more time"] };
  return { answer: `${greeting}\n\n${said.words}${signOff}`, check: said.check, instead: said.instead };
}

function sentence(points: string): string {
  const text = points.trim();
  return `${text[0]?.toUpperCase() ?? ""}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}`;
}

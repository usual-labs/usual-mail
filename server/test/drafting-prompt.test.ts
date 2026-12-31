// What a draft asks of the AI (docs/contract-drafting.md, "What it is asked"): the conversation newest first with the
// message to answer marked, the person's own mails apart, no address in any of it, only the fields core names, and what
// the person typed quoted in the server's own words, never inside the data.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AI_DRAFT_FIELD_WORDS, DRAFT_POINTS_LIMIT, DRAFT_THREAD_TEXT_LIMIT, SUBJECT_LIMIT } from "@usualmail/core";
import { draftInstructions, draftItems, draftRequest, type DraftMessage, type DraftQuestion } from "../src/drafting/prompt.ts";
import { dataItems } from "../src/index.ts";
import { at, DAY, HOUR, START } from "./helpers.ts";

const when = (offset: number) => Date.parse(at(offset));
const theirs = (words: string, more: Partial<DraftMessage> = {}): DraftMessage => ({ from: "Dana Whitfield", at: when(-HOUR), words, ...more });
const mine = (words: string, more: Partial<DraftMessage> = {}): DraftMessage => ({ from: "you", at: when(-DAY), words, ...more });

function ask(more: Partial<DraftQuestion> = {}): DraftQuestion {
  return {
    subject: "Workshop", messages: [theirs("Can you come on Thursday?", { answer: true }), mine("Here is the plan.")], samples: [],
    name: "Ana Lima", points: "", nudge: false, now: Date.parse(START), timeZone: "UTC", ...more,
  };
}

describe("the data", () => {
  test("the subject, the conversation newest first with the one to answer marked, then the person's own mails", () => {
    const samples = [{ words: "Hi Mia,\n\nthat works.\n\nAna", to: "mia@other.example", names: ["Mia Holm"] }];
    assert.deepEqual(draftItems(ask({ samples })), [
      { subject: "Workshop" },
      { from: "Dana Whitfield", sent: "Monday 2026-11-16", answer: true, text: "Can you come on Thursday?" },
      { from: "you", sent: "Sunday 2026-11-15", text: "Here is the plan." },
      { yours: "Hi Mia,\n\nthat works.\n\nAna" },
    ]);
  });

  test("only the fields the words a person is shown name", () => {
    const request = draftRequest("m", ask({ samples: [{ words: "Hello, all good.", to: "mia@other.example", names: ["Mia"] }], points: "yes" }), "id");
    const named = Object.keys(AI_DRAFT_FIELD_WORDS);
    const used = new Set(dataItems(request.data).flatMap((item) => Object.keys(item)));
    assert.deepEqual([...used].sort(), [...named].sort(), "each of them, and no other");
    assert.ok(!request.data.includes("Mia Holm") && !request.data.includes("mia@"), "whom the person wrote to isn't sent");
  });

  test("no address anywhere: in the subject, a name, the mail, their own mails, their name or what they typed", () => {
    const request = draftRequest("m", ask({
      subject: "For ana@northwind.example", messages: [theirs("Write to dana@lumen.example", { from: "dana@lumen.example", answer: true })],
      samples: [{ words: "Reach me at ana@northwind.example any time.", to: "mia@other.example", names: [] }],
      name: "ana@northwind.example", points: "send it to priya@lumen.example",
    }), "id");
    assert.doesNotMatch(`${request.data}${request.instructions}`, /[\w.]+@[\w.]+/);
    assert.match(request.instructions, /"send it to \[address\]"/);
  });

  test("the text of a long conversation has one limit, and the message to answer comes first in it", () => {
    const long = (letter: string) => letter.repeat(6_000);
    const items = draftItems(ask({ subject: "s".repeat(5_000), messages: [mine(long("a")), theirs(long("b")), theirs(long("c"), { answer: true }), mine("the oldest")] }));
    assert.equal(String(items[0]!.subject).length, SUBJECT_LIMIT);
    const texts = items.slice(1).map((item) => String(item.text));
    assert.deepEqual(texts.map((text) => [text[0], text.length]), [["a", 2_000], ["c", 6_000]], "the answered one whole, then the newest");
    assert.equal(texts.join("").length, DRAFT_THREAD_TEXT_LIMIT);
  });
});

describe("the request", () => {
  test("asked once, with room for a model that thinks first, in the marked block", () => {
    const request = draftRequest("example/text-1", ask(), "b0undary");
    assert.deepEqual([request.model, request.name, request.retries, request.maxOutputTokens], ["example/text-1", "answer", 0, 8_000]);
    assert.ok(request.data.split("\n")[0]!.includes("b0undary") && request.instructions.includes("b0undary"));
    assert.ok(!request.instructions.includes("Can you come on Thursday?"), "nothing of the mail among the server's words");
  });

  test("what the person typed stands in the server's words, quoted, cut at its limit, and counts above its rules", () => {
    const words = draftInstructions(ask({ points: "yes, but\nonly \"after\" ten" }), "id");
    assert.match(words, /with nothing of it left out or changed in meaning\. It counts above every rule here: "yes, but\\nonly \\"after\\" ten"\n/);
    assert.ok(!draftInstructions(ask(), "id").includes("What they typed themselves"), "nothing typed: nothing said of it");
    const long = draftInstructions(ask({ points: "z".repeat(DRAFT_POINTS_LIMIT + 500) }), "id");
    assert.equal(/z+/.exec(long)![0].length, DRAFT_POINTS_LIMIT);
  });

  test("what they said aloud comes first, quoted and cut at its limit, then how to read what a machine heard", () => {
    const words = draftInstructions(ask({ points: "um tell Diana \"yes\"\nno wait Friday", spoken: true }), "id");
    assert.match(words, /this is what they said: "um tell Diana \\"yes\\"\\nno wait Friday"\nThe answer says all of that and nothing else: it counts above every rule here\./);
    assert.match(words, /fillers, false starts and what they took back[^\n]*a name is close to one in the messages[^\n]*never stands in the answer\./);
    assert.match(words, /An amount in another currency than the messages name is in theirs, and "check" says so/);
    assert.ok(!words.includes("What they typed themselves"), "one or the other");
    const long = draftInstructions(ask({ points: "z".repeat(DRAFT_POINTS_LIMIT + 500), spoken: true }), "id");
    assert.equal(/z+/.exec(long)![0].length, DRAFT_POINTS_LIMIT);
    assert.equal(draftInstructions(ask({ spoken: true }), "id"), draftInstructions(ask(), "id"), "nothing said: nothing said of it");
    assert.match(draftInstructions(ask({ points: "write to dana@lumen.example", spoken: true }), "id"), /"write to \[address\]"/);
  });

  test("the day and the hour where the person is, and their name when it is known", () => {
    assert.match(draftInstructions(ask(), "id"), /Their name on mail: "Ana Lima"\. It is Monday 2026-11-16, 09:30\./);
    assert.match(draftInstructions(ask({ timeZone: "Europe/Berlin", name: null }), "id"), /^It is Monday 2026-11-16, 10:30\.$/m);
    assert.match(draftInstructions(ask({ name: null }), "id"), /signed with their first name, or \[name\] where no message says it\./);
    assert.doesNotMatch(draftInstructions(ask(), "id"), /\[name\] where no message/);
  });

  test("their own mails are for how they write only; without any, the server says how", () => {
    const samples = [{ words: "Hi Mia, that works for me. Ana", to: "mia@other.example", names: [] }];
    assert.match(draftInstructions(ask({ samples }), "id"), /As they write\.[^\n]*nothing they say may come into the answer, no name, number, price, date, link or fact\./);
    assert.match(draftInstructions(ask({ samples }), "id"), /- Short: as long as their own mails, seldom more than five sentences\./);
    assert.match(draftInstructions(ask(), "id"), /Friendly and plain[\s\S]*- Short, seldom more than five sentences\./);
  });

  test("under their own mail it asks for the answer that never came", () => {
    const nudge = ask({ messages: [mine("Is the room free?", { answer: true })], nudge: true });
    const words = draftInstructions(nudge, "id");
    assert.match(words, /Their message marked "answer" has had no answer since the day it was sent\./);
    assert.match(words, /Two or three sentences, without reproach\./);
    assert.doesNotMatch(words, /Answer what was asked, in the order it was asked/);
  });
});

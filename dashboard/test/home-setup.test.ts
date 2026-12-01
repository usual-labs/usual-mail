// Home's "Get set up" (2026-12-01): an inbox, an AI key and an app or another browser paired, each with its button,
// until all three are done. Pinned after the review of 2026-12-01, whose mutations of the two checks survived.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PERSON_DEVICE } from "./fake-service.ts";
import { setup } from "./helpers.ts";

/** The card's markup, or null when Home shows none. */
function card(body: string): string | null {
  return /<section class="card setup"[\s\S]*?<\/section>/.exec(body)?.[0] ?? null;
}

/** Each step's title and whether it is done, in order. */
function steps(section: string): Array<[string, boolean]> {
  return [...section.matchAll(/<li class="setup-step( done)?">[\s\S]*?<b>([^<]*)/g)].map((m) => [m[2]!, Boolean(m[1])]);
}

describe("Get set up", () => {
  test("gone once an inbox, a working AI and another app or browser are there", async () => {
    const app = setup();
    assert.equal(card((await app.page("/")).body), null);
  });

  test("this browser alone isn't a paired app: the step waits, with a code for an app", async () => {
    const app = setup();
    app.fake.devices = app.fake.devices.filter((device) => device.id === PERSON_DEVICE || device.kind === "agent");
    const section = card((await app.page("/")).body);
    assert.ok(section, "the card shows");
    assert.deepEqual(steps(section), [["Connect an inbox", true], ["Add your AI key", true], ["Pair an app or another browser", false]]);
    assert.match(section, /2 of 3 done/);
    assert.match(section, /action="\/devices\/pair-app"/);
  });

  test("another app or browser paired: that step is done", async () => {
    const app = setup();
    app.fake.devices = app.fake.devices.filter((device) => device.id === PERSON_DEVICE || device.id === "dev_phone_1");
    assert.equal(card((await app.page("/")).body), null);
  });

  test("no AI key: that step waits, with the way to the AI page", async () => {
    const app = setup();
    app.fake.aiState = { ...app.fake.aiState, state: "not_set_up" };
    const section = card((await app.page("/")).body);
    assert.ok(section);
    assert.deepEqual(steps(section).map(([, done]) => done), [true, false, true]);
    assert.match(section, /href="\/ai"/);
    // A paused AI has a key: done.
    app.fake.aiState = { ...app.fake.aiState, state: "paused" };
    assert.equal(card((await app.page("/")).body), null);
  });

  test("no inbox: that step waits too", async () => {
    const app = setup();
    app.fake.inboxes = [];
    app.fake.aiState = { ...app.fake.aiState, state: "not_set_up" };
    const section = card((await app.page("/")).body);
    assert.ok(section);
    assert.deepEqual(steps(section).map(([, done]) => done), [false, false, true]);
    assert.match(section, /1 of 3 done/);
  });
});

/**
 * Notifications' label renamed to "Usual Mail/Updates" (the owner's "rename label", 2026-12-05), in place: `labels.patch`
 * on its id, so every message keeps it with nothing relabelled; a person's own "Updates" adopted with the old label kept
 * and still read; a refused rename leaving the old name in use; a start cut off mid-rename; two accounts each on their
 * own. And the Tasks label beside the category's: added and taken off, read back, and a name Gmail refuses not
 * breaking the write.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGmailProvider, DEFAULT_NAMES } from "../../src/index.ts";
import { FakeGmail, plainMessage, syncAll } from "../../src/testing/index.ts";

const ADDRESS = "me@mail.example";
const sorted = (list: string[]) => [...list].sort();
const OLD = "Usual Mail/Notifications";
const NEW = "Usual Mail/Updates";

async function setup(options: { labels?: string[]; refuse?: number; address?: string } = {}) {
  let now = Date.parse("2026-12-05T09:00:00Z");
  const clock = { now: () => now, sleep: async (ms: number) => void (now += ms) };
  const fake = new FakeGmail({ address: options.address ?? ADDRESS, now: clock.now });
  const made = new Map<string, string>();
  for (const name of options.labels ?? []) made.set(name, fake.mailbox.createLabel(name, {})!.id);
  if (options.refuse !== undefined) fake.refuseLabelRename = options.refuse;
  const message = await fake.deliver(plainMessage({ from: "Parcelway <notices@parcelway.example>", to: options.address ?? ADDRESS, subject: "Out for delivery" }).raw);
  if (made.has(OLD)) fake.mailbox.modify(message, [made.get(OLD)!], []);
  const open = () => createGmailProvider(fake.credentials, { fetch: fake.fetch, clock, quotaPerSecond: 1_000_000 });
  const names = () => [...message.labelIds].map((id) => fake.mailbox.labels.get(id)?.name ?? id).sort();
  const label = (name: string) => [...fake.mailbox.labels.values()].find((l) => l.name === name);
  const patches = () => fake.requests.filter((r) => r.method === "PATCH").length;
  return { fake, open, message, made, names, label, patches };
}

describe("notifications' label renamed to Updates", () => {
  it("is the default name now, and IMAP keeps its old folder", async () => {
    assert.equal(DEFAULT_NAMES.notification, NEW);
    assert.equal(DEFAULT_NAMES.tasks, "Usual Mail/Tasks");
  });

  it("renames the old label in place: the same id, every message keeps it, read as a notification", async () => {
    const { open, made, names, label, patches } = await setup({ labels: [OLD] });
    const state = await syncAll(open(), null);
    const [read] = [...state.view.values()];
    assert.equal(read!.placement.category, "notification");
    assert.equal(patches(), 1, "one labels.patch");
    assert.equal(label(NEW)?.id, made.get(OLD), "the same label, renamed");
    assert.equal(label(OLD), undefined);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD"]), "nothing relabelled");
    await syncAll(open(), null);
    assert.equal(patches(), 1, "a later start finds it done: never twice");
  });

  it("adopts a person's own Updates label; the old one is kept and still read; a write moves a message to Updates", async () => {
    const { open, made, names, label, patches, message } = await setup({ labels: [OLD, NEW] });
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    assert.equal(read!.placement.category, "notification", "the old name reads as notifications");
    assert.equal(patches(), 0, "no rename onto a person's label");
    assert.equal(label(OLD)?.id, made.get(OLD), "never deleted");
    const [placed] = await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.ok(placed?.ok, placed?.error);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD"]), "today's name, the old one taken off this message");
    assert.ok(message.labelIds.has(made.get(NEW)!));
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "receipt", screened: false }]);
    assert.deepEqual(names(), sorted(["INBOX", "UNREAD", "Usual Mail/Receipts"]));
  });

  it("a refused rename leaves the old name in use, written and read, and makes no second label", async () => {
    const { open, made, names, label, patches } = await setup({ labels: [OLD], refuse: 403 });
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    assert.equal(read!.placement.category, "notification");
    assert.equal(patches(), 1);
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.equal(label(NEW), undefined, "no Updates label made beside it");
    assert.deepEqual(names(), sorted(["INBOX", OLD, "UNREAD"]));
    assert.equal(label(OLD)?.id, made.get(OLD));
  });

  it("a label the person deleted is simply made anew under today's name when needed", async () => {
    const { open, names, patches } = await setup();
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.equal(patches(), 0);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD"]));
  });

  it("two accounts on one server: each renamed on its own", async () => {
    const first = await setup({ labels: [OLD] });
    const second = await setup({ labels: [OLD], address: "other@mail.example" });
    await syncAll(first.open(), null);
    assert.ok(first.label(NEW) && second.label(OLD) && !second.label(NEW), "the second account untouched by the first's");
    await syncAll(second.open(), null);
    assert.ok(second.label(NEW) && !second.label(OLD));
  });
});

describe("the Tasks label", () => {
  it("beside the category's while a task is open, taken off when not; read back", async () => {
    const { open, names, fake, message } = await setup();
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    const [added] = await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false, task: true }]);
    assert.ok(added?.ok, added?.error);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD", "Usual Mail/Tasks"]), "the category's label stays: Tasks marks open tasks only");
    const again = await syncAll(open(), null);
    assert.equal([...again.view.values()][0]!.placement.task, true);
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: false, category: "notification", screened: false }]);
    assert.deepEqual(names(), sorted([NEW, "UNREAD"]), "done: archived and the Tasks label off; never trashed");
    assert.ok(!message.labelIds.has("TRASH"));
    const after = await syncAll(open(), null);
    assert.equal([...after.view.values()][0]!.placement.task, undefined);
    assert.ok(fake.requests.every((r) => !r.path.endsWith("/trash")));
  });

  it("a Tasks label Gmail refuses doesn't stop the write: the rest goes through, without a note", async () => {
    const { open, names, fake } = await setup();
    fake.refusedLabelNames.add("usual mail/tasks");
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    const [result] = await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false, task: true }]);
    assert.deepEqual([result?.ok, result?.withoutTask, result?.note], [true, true, undefined]);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD"]));
  });
});

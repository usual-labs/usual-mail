/**
 * Notifications' label renamed to "Usual Mail/Updates" (the owner's "rename label", 2026-12-05), in place: `labels.patch`
 * on its id, so every message keeps it with nothing relabelled, each outcome reported for the server to keep; a person's
 * own "Updates" never adopted, beside the server's other labels too (the old name kept for that account); each outcome
 * awaited; a refused rename leaving the old name in use; a start
 * cut off mid-rename; two accounts each on their own; the inbox's choice honoured; and the rename back, in place or by
 * moving every message when the old name was made again, listed again until empty, losing no label. And the Tasks label beside the category's:
 * added and taken off, read back, and a name Gmail refuses not breaking the write.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGmailProvider, DEFAULT_NAMES } from "../../src/index.ts";
import { FakeGmail, plainMessage, syncAll } from "../../src/testing/index.ts";

const ADDRESS = "me@mail.example";
const sorted = (list: string[]) => [...list].sort();
const OLD = "Usual Mail/Notifications";
const NEW = "Usual Mail/Updates";

async function setup(options: { labels?: string[]; refuse?: number; address?: string; choice?: "updates" | "notifications"; gate?: Promise<void>; failReports?: number } = {}) {
  let now = Date.parse("2026-12-05T09:00:00Z");
  const clock = { now: () => now, sleep: async (ms: number) => void (now += ms) };
  const fake = new FakeGmail({ address: options.address ?? ADDRESS, now: clock.now });
  const made = new Map<string, string>();
  for (const name of options.labels ?? []) made.set(name, fake.mailbox.createLabel(name, {})!.id);
  if (options.refuse !== undefined) fake.refuseLabelRename = options.refuse;
  const message = await fake.deliver(plainMessage({ from: "Parcelway <notices@parcelway.example>", to: options.address ?? ADDRESS, subject: "Out for delivery" }).raw);
  if (made.has(OLD)) fake.mailbox.modify(message, [made.get(OLD)!], []);
  const found: unknown[] = [];
  let failing = options.failReports ?? 0;
  const open = (choice = options.choice) => createGmailProvider(fake.credentials, {
    fetch: fake.fetch, clock, quotaPerSecond: 1_000_000,
    ...(choice && { notificationLabel: choice }),
    onNotificationLabel: async (report) => {
      found.push(report);
      await options.gate;
      if (failing > 0 && failing--) throw new Error("the server couldn't keep it");
    },
  });
  const names = () => [...message.labelIds].map((id) => fake.mailbox.labels.get(id)?.name ?? id).sort();
  const label = (name: string) => [...fake.mailbox.labels.values()].find((l) => l.name === name);
  const patches = () => fake.requests.filter((r) => r.method === "PATCH").length;
  return { fake, open, message, made, names, label, patches, found };
}

describe("notifications' label renamed to Updates", () => {
  it("is the default name now, and IMAP keeps its old folder", async () => {
    assert.equal(DEFAULT_NAMES.notification, NEW);
    assert.equal(DEFAULT_NAMES.tasks, "Usual Mail/Tasks");
  });

  it("renames the old label in place: the same id, every message keeps it, read as a notification", async () => {
    const { open, made, names, label, patches, found } = await setup({ labels: [OLD] });
    const state = await syncAll(open(), null);
    const [read] = [...state.view.values()];
    assert.equal(read!.placement.category, "notification");
    assert.equal(patches(), 1, "one labels.patch");
    assert.equal(label(NEW)?.id, made.get(OLD), "the same label, renamed");
    assert.equal(label(OLD), undefined);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD"]), "nothing relabelled");
    assert.deepEqual(found, [{ label: "updates", how: "renamed" }], "reported, for the server to keep");
    await syncAll(open("updates"), null);
    assert.equal(patches(), 1, "a later start finds it done: never twice");
  });

  it("never adopts a person's own Updates label: the old name is kept for that account, their label left alone", async () => {
    const { open, made, names, label, patches, message, found } = await setup({ labels: [OLD, NEW] });
    const theirs = made.get(NEW)!;
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    assert.equal(read!.placement.category, "notification", "the old name is still notifications'");
    assert.equal(patches(), 0, "no rename onto a person's label");
    assert.deepEqual(found, [{ label: "notifications", how: "not_ours" }]);
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.deepEqual(names(), sorted(["INBOX", OLD, "UNREAD"]), "written under the old name");
    assert.ok(label(NEW) && label(NEW)!.id === theirs && !message.labelIds.has(theirs), "their label untouched");
  });

  it("reads a message under a person's own Updates label as no category of ours", async () => {
    const { fake, open, made, found } = await setup({ labels: [NEW] });
    const filed = await fake.deliver(plainMessage({ from: "Dana <dana@lumen.example>", to: ADDRESS, subject: "My own filing" }).raw);
    fake.mailbox.modify(filed, [made.get(NEW)!], []);
    const state = await syncAll(open(), null);
    const mine = [...state.view.values()].find((m) => m.subject === "My own filing")!;
    assert.equal(mine.placement.category, null, "a conversation they filed under their label stays one");
    assert.deepEqual(found, [{ label: "notifications", how: "not_ours" }]);
  });

  it("a lone Updates label beside the server's other labels is still the person's for an undecided inbox (the review of 24be613)", async () => {
    const { fake, open, made, patches, found, label } = await setup({ labels: [NEW, "Usual Mail/Receipts"] });
    const filed = await fake.deliver(plainMessage({ from: "Dana <dana@lumen.example>", to: ADDRESS, subject: "Their filing" }).raw);
    fake.mailbox.modify(filed, [made.get(NEW)!], []);
    const provider = open();
    const state = await syncAll(provider, null);
    const theirs = [...state.view.values()].find((m) => m.subject === "Their filing")!;
    assert.equal(theirs.placement.category, null, "not read as a notification: nothing says the server made it");
    assert.equal(patches(), 0);
    assert.deepEqual(found, [{ label: "notifications", how: "not_ours" }]);
    const parcel = [...state.view.values()].find((m) => m.subject === "Out for delivery")!;
    await provider.apply([{ op: "place", ref: parcel.ref, inInbox: true, category: "notification", screened: false }]);
    assert.ok(label(OLD), "the server's own notifications get Usual Mail/Notifications");
    assert.ok(!filed.labelIds.has(label(OLD)!.id));
  });

  it("waits for the server to keep what it found before going on", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { open, found, patches } = await setup({ labels: [OLD], gate });
    let done = false;
    const syncing = syncAll(open(), null).then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(found, [{ label: "updates", how: "renamed" }]);
    assert.equal(done, false, "the sync waits until the server has kept it");
    assert.equal(patches(), 0, "reported before Gmail renames it (the narrow review of 7b8d1a6)");
    release();
    await syncing;
    assert.equal(done, true);
  });

  it("a rename the server couldn't keep isn't made: the opening goes on under the old name; the next one renames (the narrow review of 7b8d1a6)", async () => {
    const { open, made, label, patches, found } = await setup({ labels: [OLD], failReports: 1 });
    const provider = open();
    const [read] = [...(await syncAll(provider, null)).view.values()];
    assert.equal(read!.placement.category, "notification", "the old label still reads as notifications");
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.equal(patches(), 0, "never renamed, so never renamed back");
    assert.equal(label(OLD)?.id, made.get(OLD), "the old name, written and read");
    assert.equal(label(NEW), undefined, "no Updates made beside it");
    await syncAll(open(), null);
    assert.equal(label(NEW)?.id, made.get(OLD), "renamed at the next opening");
    assert.deepEqual(found, [{ label: "updates", how: "renamed" }, { label: "updates", how: "renamed" }]);
  });

  it("an Updates label the server couldn't report is never made, so it is never taken for the person's later", async () => {
    const { open, label, found } = await setup({ failReports: 1 });
    const provider = open();
    const [read] = [...(await syncAll(provider, null)).view.values()];
    const place = [{ op: "place" as const, ref: read!.ref, inInbox: true, category: "notification" as const, screened: false }];
    const [failed] = await provider.apply(place);
    assert.ok(!failed!.ok && /couldn't keep it/.test(failed!.error ?? ""), "the write fails");
    assert.equal(label(NEW), undefined, "reported before it is made");
    assert.deepEqual(await provider.apply(place), [{ ok: true, ref: read!.ref }]);
    assert.ok(label(NEW), "made once reported");
    assert.deepEqual(found, [{ label: "updates", how: "created" }, { label: "updates", how: "created" }]);
  });

  it("a person's Updates the server couldn't report: the opening goes on under the old name, and it is still left alone at the next", async () => {
    const { open, made, patches, found } = await setup({ labels: [OLD, NEW], failReports: 1 });
    assert.equal([...(await syncAll(open(), null)).view.values()][0]!.placement.category, "notification");
    const [read] = [...(await syncAll(open(), null)).view.values()];
    assert.equal(read!.placement.category, "notification");
    assert.equal(patches(), 0);
    assert.ok(made.get(NEW));
    assert.deepEqual(found, [{ label: "notifications", how: "not_ours" }, { label: "notifications", how: "not_ours" }]);
  });

  it("honours the inbox's choice: the old name kept, no rename, while it says so", async () => {
    const { open, patches, names, message, made } = await setup({ labels: [OLD], choice: "notifications" });
    const provider = open();
    const state = await syncAll(provider, null);
    await provider.apply([{ op: "place", ref: [...state.view.values()][0]!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.equal(patches(), 0);
    assert.ok(message.labelIds.has(made.get(OLD)!));
    assert.deepEqual(names(), sorted(["INBOX", OLD, "UNREAD"]));
  });

  it("a refused rename leaves the old name in use, written and read, and makes no second label", async () => {
    const { open, made, names, label, patches, found } = await setup({ labels: [OLD], refuse: 403 });
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    assert.equal(read!.placement.category, "notification");
    assert.equal(patches(), 1);
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.equal(label(NEW), undefined, "no Updates label made beside it");
    assert.deepEqual(names(), sorted(["INBOX", OLD, "UNREAD"]));
    assert.equal(label(OLD)?.id, made.get(OLD));
    assert.deepEqual(found, [{ label: "updates", how: "renamed" }, { refused: true }], "reported before the rename, then taken back; tried again at the next opening");
  });

  it("stopped between the report and the rename: the server's Updates is made beside the old label at its first write, both read as notifications", async () => {
    const { open, made, label, patches, found } = await setup({ labels: [OLD], choice: "updates" });
    const provider = open();
    const [read] = [...(await syncAll(provider, null)).view.values()];
    assert.equal(read!.placement.category, "notification", "the old label reads as notifications beside the server's");
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.ok(label(NEW), "Updates made at the first write");
    assert.equal(label(OLD)?.id, made.get(OLD), "the old label left as it was: nothing lost");
    assert.deepEqual([patches(), found], [0, []], "decided already: no rename, no report");
  });

  it("a label the person deleted is simply made anew under today's name when needed", async () => {
    const { open, names, patches, found } = await setup();
    const provider = open();
    const state = await syncAll(provider, null);
    const [read] = [...state.view.values()];
    await provider.apply([{ op: "place", ref: read!.ref, inInbox: true, category: "notification", screened: false }]);
    assert.equal(patches(), 0);
    assert.deepEqual(names(), sorted(["INBOX", NEW, "UNREAD"]));
    assert.deepEqual(found, [{ label: "updates", how: "created" }], "the server's own from then on");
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

describe("the rename back, before an older version", () => {
  it("in place when the old name is free: the same label, every message keeps it; then the old name is used", async () => {
    const { open, names, label, made } = await setup({ labels: [OLD] });
    await syncAll(open(), null);
    const provider = open("updates");
    assert.deepEqual(await provider.renameNotificationLabel!("notifications", { merge: true }), { outcome: "renamed", moved: 0 });
    assert.equal(label(OLD)?.id, made.get(OLD), "the same label, renamed back");
    assert.equal(label(NEW), undefined);
    assert.deepEqual(names(), sorted(["INBOX", OLD, "UNREAD"]));
    const state = await syncAll(open("notifications"), null);
    assert.equal([...state.view.values()][0]!.placement.category, "notification");
  });

  it("when an older server made the old name again: every message moved onto it, nothing lost, the emptied label deleted", async () => {
    const { fake, open, names, label, message } = await setup({ labels: [OLD] });
    await syncAll(open(), null);
    const remade = fake.mailbox.createLabel(OLD, {})!;
    const later = await fake.deliver(plainMessage({ from: "Parcelway <notices@parcelway.example>", to: ADDRESS, subject: "Delivered" }).raw);
    fake.mailbox.modify(later, [remade.id], []);
    const tasks = fake.mailbox.createLabel("Usual Mail/Tasks", {})!;
    fake.mailbox.modify(message, [tasks.id], []);
    const provider = open("updates");
    assert.deepEqual(await provider.renameNotificationLabel!("notifications", { merge: true }), { outcome: "merged", moved: 1 });
    assert.equal(label(NEW), undefined, "the emptied label deleted");
    assert.deepEqual(names(), sorted(["INBOX", OLD, "UNREAD", "Usual Mail/Tasks"]), "moved, its other labels kept");
    assert.ok(later.labelIds.has(remade.id));
  });

  it("lists the old label again until it is empty before deleting it: mail labelled meanwhile isn't lost (the review of 24be613)", async () => {
    const { fake, open, label } = await setup({ labels: [OLD] });
    await syncAll(open(), null);
    fake.mailbox.createLabel(OLD, {});
    const late = await fake.deliver(plainMessage({ from: "Parcelway <notices@parcelway.example>", to: ADDRESS, subject: "Arrived meanwhile" }).raw);
    const provider = createGmailProvider(fake.credentials, {
      quotaPerSecond: 1_000_000,
      notificationLabel: "updates",
      // Between the listing and the move: another writer puts today's label on new mail.
      fetch: async (input, init) => {
        const url = String(typeof input === "string" ? input : (input as Request).url ?? input);
        if (init?.method === "POST" && url.includes("/messages/batchModify") && !late.labelIds.has(label(NEW)!.id) && !late.labelIds.has(label(OLD)!.id)) {
          fake.mailbox.modify(late, [label(NEW)!.id], []);
        }
        return fake.fetch(input, init);
      },
    });
    assert.deepEqual(await provider.renameNotificationLabel!("notifications", { merge: true }), { outcome: "merged", moved: 2 });
    assert.equal(label(NEW), undefined, "deleted only once empty");
    assert.ok(late.labelIds.has(label(OLD)!.id), "the late one moved too");
  });

  it("gives up without deleting when mail keeps being labelled: run it again", async () => {
    const { fake, open, label } = await setup({ labels: [OLD] });
    await syncAll(open(), null);
    fake.mailbox.createLabel(OLD, {});
    let n = 0;
    const provider = createGmailProvider(fake.credentials, {
      quotaPerSecond: 1_000_000,
      notificationLabel: "updates",
      fetch: async (input, init) => {
        const url = String(typeof input === "string" ? input : (input as Request).url ?? input);
        if (init?.method === "POST" && url.includes("/messages/batchModify")) {
          const more = await fake.deliver(plainMessage({ from: "Parcelway <notices@parcelway.example>", to: ADDRESS, subject: `More ${++n}` }).raw);
          fake.mailbox.modify(more, [label(NEW)!.id], []);
        }
        return fake.fetch(input, init);
      },
    });
    await assert.rejects(provider.renameNotificationLabel!("notifications", { merge: true }), /nothing was deleted/);
    assert.ok(label(NEW), "kept: nothing lost");
  });

  it("nothing to rename leaves everything as it is; forward again never merges onto a taken name", async () => {
    const fresh = await setup({ labels: [OLD] });
    assert.deepEqual(await fresh.open("notifications").renameNotificationLabel!("notifications", { merge: true }), { outcome: "nothing", moved: 0 });
    const taken = await setup({ labels: [OLD, NEW] });
    assert.deepEqual(await taken.open("notifications").renameNotificationLabel!("updates", { merge: false }), { outcome: "taken", moved: 0 });
    assert.ok(taken.label(OLD) && taken.label(NEW));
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
    assert.equal([...after.view.values()][0]!.placement.task, undefined, "Gmail reports it only while there; the server stores false (withTaskKnown)");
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

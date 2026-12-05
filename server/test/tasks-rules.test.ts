// The rules every app follows for Tasks and Updates (core's tasks.ts; docs/contract.md, "Tasks"): which tasks are open
// on the person's date, their sections and order, and which threads Tasks takes from Updates, a notification group
// deciding by its newest thread.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addCalendarDays, compareTasks, tabRows, takenByTasks, taskOpen, taskSection, TASKS_TAKE_FROM, threadArrival, type Category, type Task, type TabThread } from "@usualmail/core";

const TODAY = "2026-12-05";
const due = (date: string, time: string | null = null) => ({ date, time, endTime: null });
const task = (kind: Task["kind"], when: ReturnType<typeof due> | null): Task => ({ kind, action: "Do it", due: when, source: "ai" });

describe("open tasks and their sections", () => {
  test("an appointment whose date passed is no longer open; a to-do or a request past its date is overdue", () => {
    assert.equal(taskOpen(task("appointment", due("2026-12-04")), TODAY), false);
    assert.equal(taskOpen(task("appointment", due(TODAY)), TODAY), true, "today's appointment stays all day");
    assert.equal(taskSection(task("appointment", due("2026-12-04")), TODAY), null);
    assert.equal(taskSection(task("todo", due("2026-12-01")), TODAY), "overdue");
    assert.equal(taskSection(task("request", due("2026-12-04")), TODAY), "overdue");
  });

  test("today, tomorrow, this week up to six days ahead, later, and no date", () => {
    assert.equal(taskSection(task("todo", due(TODAY)), TODAY), "today");
    assert.equal(taskSection(task("appointment", due("2026-12-06", "10:00")), TODAY), "tomorrow");
    assert.equal(taskSection(task("todo", due("2026-12-07")), TODAY), "this_week");
    assert.equal(taskSection(task("todo", due("2026-12-11")), TODAY), "this_week");
    assert.equal(taskSection(task("todo", due("2026-12-12")), TODAY), "later");
    assert.equal(taskSection(task("todo", null), TODAY), "no_date");
    assert.equal(taskSection(task("appointment", null), TODAY), "no_date", "an appointment with no date stays open");
    assert.equal(addCalendarDays("2026-12-31", 1), "2027-01-01");
  });

  test("ordered by date, then time with none first, then newest mail; undated ones newest mail first", () => {
    const rows = [
      { id: "a", lastMessageAt: "2026-12-01T10:00:00Z", task: task("todo", due("2026-12-07", "09:00")) },
      { id: "b", lastMessageAt: "2026-12-02T10:00:00Z", task: task("todo", due("2026-12-07")) },
      { id: "c", lastMessageAt: "2026-12-03T10:00:00Z", task: task("todo", due("2026-12-06")) },
      { id: "d", lastMessageAt: "2026-12-04T10:00:00Z", task: task("todo", null) },
      { id: "e", lastMessageAt: "2026-12-04T11:00:00Z", task: task("todo", null) },
    ];
    assert.deepEqual([...rows].sort(compareTasks).map((row) => row.id), ["c", "b", "a", "e", "d"]);
  });

  test("a snoozed task that came back arrived again: first among the undated, and first in a tie (the apps' order)", () => {
    const rows = [
      { id: "new", lastMessageAt: "2026-12-04T10:00:00Z", task: task("todo", null) },
      { id: "back", lastMessageAt: "2026-11-20T10:00:00Z", comeBackAt: "2026-12-05T07:00:00Z", task: task("todo", null) },
      { id: "dated-new", lastMessageAt: "2026-12-04T09:00:00Z", task: task("todo", due("2026-12-07")) },
      { id: "dated-back", lastMessageAt: "2026-11-21T09:00:00Z", comeBackAt: "2026-12-05T06:00:00.000Z", task: task("todo", due("2026-12-07")) },
    ];
    assert.deepEqual([...rows].sort(compareTasks).map((row) => row.id), ["dated-back", "dated-new", "back", "new"]);
    assert.equal(threadArrival({ lastMessageAt: "2026-12-04T10:00:00Z", comeBackAt: "2026-12-01T08:00:00Z" }), Date.parse("2026-12-04T10:00:00Z"),
      "new mail after the come-back time is the arrival");
    assert.equal(threadArrival({ lastMessageAt: "2026-12-04T10:00:00Z", comeBackAt: null }), Date.parse("2026-12-04T10:00:00Z"));
  });
});

describe("Updates and Tasks", () => {
  const thread = (id: string, category: Category, at: string, extra: Partial<TabThread> = {}): TabThread =>
    ({ id, inboxId: "inb_1", category, lastMessageAt: at, ...extra });

  test("a notification with an open task is in Tasks only; Home keeps a conversation's (TASKS_TAKE_FROM)", () => {
    assert.deepEqual([...TASKS_TAKE_FROM], ["notification"]);
    assert.equal(takenByTasks({ category: "notification", task: task("todo", null) }, TODAY), true);
    assert.equal(takenByTasks({ category: "conversation", task: task("request", null) }, TODAY), false);
    assert.equal(takenByTasks({ category: "notification", task: task("appointment", due("2026-12-01")) }, TODAY), false, "a past appointment is back in Updates");
    assert.equal(takenByTasks({ category: "notification" }, TODAY), false);
  });

  test("rows: a group's newest thread decides, so a move replaces the older task and a cancellation ends it", () => {
    const confirmed = thread("confirmed", "notification", "2026-12-01T09:00:00Z", { event: { group: "g1" }, task: task("appointment", due("2026-12-10", "12:00")) });
    const moved = thread("moved", "notification", "2026-12-02T09:00:00Z", { event: { group: "g1" }, task: task("appointment", due("2026-12-10", "09:40")) });
    const booked = thread("booked", "notification", "2026-12-01T08:00:00Z", { event: { group: "g2" }, task: task("appointment", due("2026-12-12")) });
    const cancelled = thread("cancelled", "notification", "2026-12-03T08:00:00Z", { event: { group: "g2" } });
    const parcel = thread("parcel", "notification", "2026-12-04T08:00:00Z");
    const request = thread("request", "conversation", "2026-12-04T09:00:00Z", { task: task("request", due("2026-12-04")) });
    const code = thread("code", "otp", "2026-12-04T10:00:00Z", { task: task("todo", null) });
    const updates = [confirmed, moved, booked, cancelled, parcel, code];
    const tasks = [confirmed, moved, booked, request, code];
    const rows = tabRows(updates, tasks, TODAY);
    assert.deepEqual(rows.tasks.map((row) => [row.shown.id, row.threads.map((t) => t.id), row.section]), [
      ["request", ["request"], "overdue"],
      ["moved", ["moved", "confirmed"], "this_week"],
      ["code", ["code"], "no_date"],
    ]);
    assert.deepEqual(rows.updates.map((row) => [row.shown.id, row.threads.map((t) => t.id)]), [
      ["code", ["code"]],
      ["parcel", ["parcel"]],
      ["cancelled", ["cancelled", "booked"]],
    ], "newest first; a code a person added stays in Updates too, as only notifications are taken");
  });

  test("a snoozed update that came back is at the top of Updates, and the row its group shows (the review of 2026-12-05)", () => {
    const recent = thread("recent", "notification", "2026-12-04T18:00:00Z");
    const back = thread("back", "notification", "2026-11-28T09:00:00Z", { comeBackAt: "2026-12-05T08:00:00Z" });
    const older = thread("older", "notification", "2026-12-02T09:00:00Z", { event: { group: "g1" } });
    const snoozedInGroup = thread("snoozed-in-group", "notification", "2026-11-30T09:00:00Z", { event: { group: "g1" }, comeBackAt: "2026-12-05T07:00:00Z" });
    const rows = tabRows([recent, back, older, snoozedInGroup], [], TODAY);
    assert.deepEqual(rows.updates.map((row) => [row.shown.id, row.threads.map((t) => t.id)]), [
      ["back", ["back"]],
      ["snoozed-in-group", ["snoozed-in-group", "older"]],
      ["recent", ["recent"]],
    ]);
    const withTask = thread("task-back", "notification", "2026-11-29T09:00:00Z", { event: { group: "g2" }, comeBackAt: "2026-12-05T09:00:00Z", task: task("todo", null) });
    const later = thread("later", "notification", "2026-12-03T09:00:00Z", { event: { group: "g2" } });
    const grouped = tabRows([withTask, later], [withTask], TODAY);
    assert.deepEqual([grouped.tasks.map((row) => row.shown.id), grouped.updates.length], [["task-back"], 0],
      "the group's latest arrival decides: its task takes the row to Tasks");
  });
});

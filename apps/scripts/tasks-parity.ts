// Writes the Tasks parity fixture: core's own rules (core/src/tasks.ts: tabRows, taskSection, takenByTasks and
// threadArrival) run on a seeded set of made-up threads, and what they answer, for UsualMailUI's TasksParityTests to
// check the Swift port against (TaskRules, TabRows, MailThread.arrival). The threads cover notification groups across
// two inboxes, codes, conversations and invoices, every task kind with and without a date or a time, snoozed threads that
// came back (before and after their newest mail), equal arrival times, and days around Berlin's daylight saving changes,
// a year's end and a leap day. Dates are always real "YYYY-MM-DD" dates, as the server only accepts those.
//
// The same seed gives the same file. Run it again after changing core's Tasks rules or the Swift port:
//   node apps/scripts/tasks-parity.ts
// (Node 22.18 or newer runs TypeScript as it is.) Nothing in core changes.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { addCalendarDays, tabRows, takenByTasks, taskSection, threadArrival } from "../../core/src/tasks.ts";
import type { TabThread, TaskKind } from "../../core/src/tasks.ts";

const out = join(
  dirname(fileURLToPath(import.meta.url)),
  "../Packages/UsualMailUI/Tests/UsualMailUITests/Resources/tasks-parity.json",
);

// mulberry32: a small seeded generator, so the fixture is the same each run.
let seed = 20261205;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
const chance = (p: number) => random() < p;

// The person's dates: an ordinary Monday, Berlin's spring and autumn changes, a year's end and a leap day.
const TODAYS = ["2026-11-16", "2026-03-29", "2026-10-25", "2026-12-31", "2027-01-01", "2028-02-28", "2028-02-29"];
const CATEGORIES = ["notification", "notification", "notification", "otp", "conversation", "invoice"] as const;
const KINDS: readonly TaskKind[] = ["todo", "appointment", "request"];
const GROUPS = ["parcel", "checkup", "booking"];
const INBOXES = ["inb_a", "inb_b"];
const TIMES = [null, null, "00:00", "09:30", "12:00", "23:59"];

/** A moment around `today` (UTC noon of a day within ten days either side, plus some hours), as an ISO time. */
function momentNear(today: string): string {
  const day = addCalendarDays(today, Math.floor(random() * 21) - 10);
  const minutes = Math.floor(random() * 48) * 30; // half hours, so equal times happen
  return new Date(Date.parse(`${day}T00:00:00Z`) + minutes * 60_000).toISOString().replace(".000Z", "Z");
}

interface FixtureThread extends TabThread {
  id: string;
}

function threadsFor(today: string, count: number, prefix: string): FixtureThread[] {
  const threads: FixtureThread[] = [];
  for (let index = 0; index < count; index += 1) {
    const category = pick(CATEGORIES);
    const lastMessageAt = momentNear(today);
    const thread: FixtureThread = { id: `${prefix}_${String(index).padStart(2, "0")}`, inboxId: pick(INBOXES), category, lastMessageAt };
    // A snoozed thread that came back: sometimes after its newest mail, sometimes before.
    if (chance(0.2)) thread.comeBackAt = momentNear(today);
    if (category === "notification" && chance(0.6)) thread.event = { group: pick(GROUPS) };
    if (chance(0.55)) {
      // A conversation's: a request, or an appointment (core's TASK_AI_KINDS since the live run of 2026-12-05), or a
      // to-do a person added.
      const kind = category === "conversation" ? pick(["request", "appointment", "todo"] as const) : pick(KINDS);
      const due = chance(0.8)
        ? { date: addCalendarDays(today, Math.floor(random() * 17) - 6), time: pick(TIMES), endTime: null }
        : null;
      thread.task = { kind, due };
    }
    threads.push(thread);
  }
  return threads;
}

// Named cases for a notification group with more than one open task or a snoozed older thread back (the group rule of
// 29b37f6: a group is a Tasks row when any of its threads has an open task, its task line, section and place the
// carrier's, the latest arrival with an open task), written by the Tasks agent and kept here so regeneration keeps them.
const NAMED_CASES: { name: string; today: string; threads: FixtureThread[]; updates: string[]; tasks: string[] }[] = [
  {
    "name": "snoozed older back; the move carries the task",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "09:40",
            "endTime": null
          }
        }
      },
      {
        "id": "confirmed",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-01T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "comeBackAt": "2026-12-05T08:00:00Z"
      },
      {
        "id": "renewal",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-04T18:00:00Z",
        "task": {
          "kind": "todo",
          "due": {
            "date": "2026-12-10",
            "time": "10:00",
            "endTime": null
          }
        }
      }
    ],
    "updates": [
      "moved",
      "confirmed",
      "renewal"
    ],
    "tasks": [
      "moved",
      "renewal"
    ]
  },
  {
    "name": "undated: placed by the carrier's arrival",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "todo",
          "due": null
        }
      },
      {
        "id": "confirmed",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-01T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "comeBackAt": "2026-12-05T08:00:00Z"
      },
      {
        "id": "other",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-04T09:00:00Z",
        "task": {
          "kind": "todo",
          "due": null
        }
      }
    ],
    "updates": [
      "moved",
      "confirmed",
      "other"
    ],
    "tasks": [
      "moved",
      "other"
    ]
  },
  {
    "name": "a done older thread (not listed)",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "09:40",
            "endTime": null
          }
        }
      }
    ],
    "updates": [
      "moved"
    ],
    "tasks": [
      "moved"
    ]
  },
  {
    "name": "the newest done: the older is an Updates row",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "confirmed",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-01T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "comeBackAt": "2026-12-05T08:00:00Z"
      }
    ],
    "updates": [
      "confirmed"
    ],
    "tasks": []
  },
  {
    "name": "Not a task on the live one",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        }
      },
      {
        "id": "confirmed",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-01T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "comeBackAt": "2026-12-05T08:00:00Z"
      }
    ],
    "updates": [
      "moved",
      "confirmed"
    ],
    "tasks": []
  },
  {
    "name": "two open tasks: the latest arrival's carries",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "09:40",
            "endTime": null
          }
        }
      },
      {
        "id": "confirmed",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-01T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "12:00",
            "endTime": null
          }
        }
      }
    ],
    "updates": [
      "moved",
      "confirmed"
    ],
    "tasks": [
      "moved",
      "confirmed"
    ]
  },
  {
    "name": "two open tasks, the person's came back",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "09:40",
            "endTime": null
          }
        }
      },
      {
        "id": "confirmed",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-01T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "12:00",
            "endTime": null
          }
        },
        "comeBackAt": "2026-12-05T08:00:00Z"
      }
    ],
    "updates": [
      "moved",
      "confirmed"
    ],
    "tasks": [
      "moved",
      "confirmed"
    ]
  },
  {
    "name": "a newer past appointment carries nothing",
    "today": "2026-12-05",
    "threads": [
      {
        "id": "past",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-04T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-04",
            "time": null,
            "endTime": null
          }
        }
      },
      {
        "id": "moved",
        "inboxId": "inb_a",
        "category": "notification",
        "lastMessageAt": "2026-12-03T09:00:00Z",
        "event": {
          "group": "checkup"
        },
        "task": {
          "kind": "appointment",
          "due": {
            "date": "2026-12-10",
            "time": "09:40",
            "endTime": null
          }
        }
      }
    ],
    "updates": [
      "past",
      "moved"
    ],
    "tasks": [
      "past",
      "moved"
    ]
  }
];

/** Core's answers for one case. */
function expected(today: string, threads: FixtureThread[], updateIds: string[], taskIds: string[]) {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const updates = updateIds.map((id) => byId.get(id)!);
  const tasks = taskIds.map((id) => byId.get(id)!);
  const rows = tabRows(updates, tasks, today);
  return {
    updates: rows.updates.map((row) => row.threads.map((thread) => thread.id)),
    tasks: rows.tasks.map((row) => ({ threads: row.threads.map((thread) => thread.id), section: row.section, carrier: row.carrier?.id })),
    sections: Object.fromEntries(tasks.map((thread) => [thread.id, taskSection(thread.task!, today)])),
    taken: Object.fromEntries(threads.map((thread) => [thread.id, takenByTasks(thread, today)])),
    arrival: Object.fromEntries(threads.map((thread) => [thread.id, threadArrival(thread)])),
  };
}

const cases: object[] = NAMED_CASES.map((item) => ({ ...item, expected: expected(item.today, item.threads, item.updates, item.tasks) }));
for (const [dayIndex, today] of TODAYS.entries()) {
  for (let round = 0; round < 30; round += 1) {
    const threads = threadsFor(today, 1 + Math.floor(random() * 12), `t${dayIndex}${String(round).padStart(2, "0")}`);
    const updates = threads.filter((thread) => thread.category === "notification" || thread.category === "otp").map((thread) => thread.id);
    const tasks = threads.filter((thread) => thread.task !== undefined).map((thread) => thread.id);
    cases.push({ today, threads, updates, tasks, expected: expected(today, threads, updates, tasks) });
  }
}

// One case a line, so a change to the rules shows as the cases it changed.
const note = JSON.stringify("Written by apps/scripts/tasks-parity.ts from core/src/tasks.ts; don't edit.");
writeFileSync(out, `{"note":${note},"cases":[\n${cases.map((item) => JSON.stringify(item)).join(",\n")}\n]}\n`);
const threadCount = cases.reduce<number>((sum, item) => sum + (item as { threads: unknown[] }).threads.length, 0);
console.log(`Wrote ${cases.length} cases (${NAMED_CASES.length} named, ${threadCount} threads) to ${out}`);

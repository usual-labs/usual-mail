/**
 * Tasks (the owner's request of 2026-12-05): a mark on a thread for what needs doing or has a date, beside its
 * category. The server's AI finds to-dos and appointments in notifications, and requests and appointments in
 * conversations (a person confirming a booked date still ahead: the owner's decision of 2026-12-05); a person, an
 * agent or a rule can add any thread to Tasks or say it is none, and their choice wins over the AI's. The rules for
 * which tasks are open and in which section they show run in each app with the person's own date, as notification
 * sections do: the server's lists don't change at midnight (docs/contract.md, "Tasks").
 */
import type { Category } from "./domain.ts";

/**
 * `todo`: a notification asks the reader to act (give consent, pick up a parcel, renew, confirm by a date).
 * `appointment`: the reader is booked to attend or do something on a date (a doctor's visit, a flight, a reservation).
 * `request`: a person asks the reader to do something (not to reply: that is "To reply").
 */
export type TaskKind = "todo" | "appointment" | "request";
export const TASK_KINDS = ["todo", "appointment", "request"] as const satisfies readonly TaskKind[];

/** Who decided a thread is a task: the server's AI, a person, an outside agent, or a rule. */
export type TaskSource = "ai" | "person" | "agent" | "rule";
export const TASK_SOURCES = ["ai", "person", "agent", "rule"] as const satisfies readonly TaskSource[];

/**
 * When a task is due: a to-do's or request's deadline, an appointment's moment. A calendar date (YYYY-MM-DD), with a
 * start time and an end time (HH:MM) when known. The mail's own local reading, never converted: an app compares it
 * with the person's local date as it is.
 */
export interface TaskDue {
  date: string;
  time: string | null;
  endTime: string | null;
}

/** A thread's task, as the server serves it (`Thread.task`). Plain text, never HTML. */
export interface Task {
  kind: TaskKind;
  /**
   * What to do, a short plain line in English: an imperative for a to-do or a request ("Give consent", "Send the
   * signed contract"), a noun phrase for an appointment ("Dentist appointment"). Null when nobody named one (a person
   * added the thread without words and the AI has none): an app shows the summary, else the subject.
   */
  action: string | null;
  /** Null when no date is known: the "No date" section. */
  due: TaskDue | null;
  /** Who decided it is a task. */
  source: TaskSource;
}

/**
 * The details a person or an agent may give with "Add to Tasks" (`{ kind: "task", task }`), each optional: what is left
 * out comes from the AI's reading of the thread, else a `todo` with no words and no date. Their own words, never
 * checked against the mail.
 */
export interface TaskInput {
  kind?: TaskKind;
  action?: string;
  /** Null says there is no date, whatever the AI read. */
  due?: TaskDue | null;
}

/** The longest `Task.action` the server keeps; the AI's is shortened, a person's or an agent's longer one refused. */
export const TASK_ACTION_LIMIT = 60;

/**
 * The categories whose threads the server's AI reads a task in, with the kinds each may have: to-dos and appointments
 * in notifications; requests in conversations, and appointments there since the owner's decision after the live run
 * of 2026-12-05 (a person's mail confirming an exam, a meeting or a visit still ahead; it stays in Home, as
 * `TASKS_TAKE_FROM` has notifications only). Bills (`invoice`), receipts, newsletters and codes never get the AI's
 * task (the owner's decision of 2026-12-05: bills stay in Receipts); a person may still add any thread.
 */
export const TASK_AI_KINDS: Readonly<Partial<Record<Category, readonly TaskKind[]>>> = {
  notification: ["todo", "appointment"],
  conversation: ["request", "appointment"],
};

/**
 * The lists a thread with an open task leaves for Tasks, so it shows once (the owner's decision of 2026-12-05 for
 * notifications). Home is not among them: a person's mail with a task stays in Home with a task mark (the coordinator's
 * default, since hiding a person's mail on an AI guess is riskier). Adding "conversation" here, and in the apps' copy,
 * takes such threads out of Home as well.
 */
export const TASKS_TAKE_FROM = ["notification"] as const satisfies readonly Category[];

/** The Tasks tab's sections, in order. */
export type TaskSection = "overdue" | "today" | "tomorrow" | "this_week" | "later" | "no_date";
export const TASK_SECTIONS = ["overdue", "today", "tomorrow", "this_week", "later", "no_date"] as const satisfies readonly TaskSection[];

/** The section names apps show. */
export const TASK_SECTION_NAMES: Record<TaskSection, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  this_week: "This week",
  later: "Later",
  no_date: "No date",
};

/** A calendar date `days` after `date` (both YYYY-MM-DD). */
export function addCalendarDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Whether a task is open on `today` (the person's local date, YYYY-MM-DD): every task is, except an appointment whose
 * date has passed, which leaves Tasks by itself and is back in Updates at its arrival time. A to-do or a request past
 * its date stays open: Overdue, until checked.
 */
export function taskOpen(task: Pick<Task, "kind" | "due">, today: string): boolean {
  return !(task.kind === "appointment" && task.due !== null && task.due.date < today);
}

/** The Tasks tab's section for a task on `today`, or null when it isn't open. */
export function taskSection(task: Pick<Task, "kind" | "due">, today: string): TaskSection | null {
  if (!taskOpen(task, today)) return null;
  if (task.due === null) return "no_date";
  const date = task.due.date;
  if (date < today) return "overdue";
  if (date === today) return "today";
  if (date === addCalendarDays(today, 1)) return "tomorrow";
  if (date <= addCalendarDays(today, 6)) return "this_week";
  return "later";
}

/**
 * Whether a thread is taken out of its list by Tasks on `today`: its category is in `TASKS_TAKE_FROM` and it has an
 * open task. The Updates tab leaves such threads out.
 */
export function takenByTasks(thread: { category: Category; task?: Pick<Task, "kind" | "due"> }, today: string): boolean {
  return thread.task !== undefined && (TASKS_TAKE_FROM as readonly Category[]).includes(thread.category) && taskOpen(thread.task, today);
}

/** What `threadArrival` reads of a thread: ISO times. */
export interface Arriving {
  lastMessageAt: string;
  comeBackAt?: string | null;
}

/**
 * When a thread arrived, as Home sorts and the apps order Updates and Tasks (the review of 2026-12-05: a snoozed update
 * came back buried under Earlier): the later of its newest mail and its come-back time, in milliseconds, so a snoozed
 * thread that has come back is new again. For a thread that isn't waiting, which is all the Updates and Tasks lists
 * hold: their come-back times have passed (docs/contract.md, "Tasks").
 */
export function threadArrival(thread: Arriving): number {
  const mail = Date.parse(thread.lastMessageAt);
  const back = thread.comeBackAt ? Date.parse(thread.comeBackAt) : Number.NaN;
  return Number.isNaN(back) || back < mail ? mail : back;
}

/** Latest arrival first, equal times by id descending. */
function arrivedLater(a: Arriving & { id: string }, b: Arriving & { id: string }): number {
  const [ta, tb] = [threadArrival(a), threadArrival(b)];
  if (ta !== tb) return ta > tb ? -1 : 1;
  return a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
}

/**
 * The order within a section: by date, then time (none first, as all day), then latest arrival first
 * (`threadArrival`), then id; the "No date" section latest arrival first.
 */
export function compareTasks(
  a: Arriving & { id: string; task: Pick<Task, "due"> },
  b: Arriving & { id: string; task: Pick<Task, "due"> },
): number {
  const [da, db] = [a.task.due, b.task.due];
  if (da && db) {
    if (da.date !== db.date) return da.date < db.date ? -1 : 1;
    const [ta, tb] = [da.time ?? "", db.time ?? ""];
    if (ta !== tb) return ta < tb ? -1 : 1;
  } else if (da || db) {
    return da ? -1 : 1;
  }
  return arrivedLater(a, b);
}

/** What `tabRows` reads of a thread. */
export interface TabThread {
  id: string;
  inboxId: string;
  category: Category;
  lastMessageAt: string;
  /** A snoozed thread's come-back time, passed in these lists: it arrived again then (`threadArrival`). */
  comeBackAt?: string | null;
  event?: { group?: string | null };
  task?: Pick<Task, "kind" | "due">;
}

/** One row of the Updates or Tasks tab: a notification group's threads, or one thread; the latest arrival first. */
export interface TabRow<T extends TabThread> {
  /**
   * The thread the row shows: the latest arrival (`threadArrival`, equal times by id). An Updates row's place follows
   * it; a Tasks row's follows its `carrier`.
   */
  shown: T;
  /** Every thread the row stands for, latest arrival first (one, unless a notification group). */
  threads: T[];
  /**
   * With a Tasks row: the thread whose task the row shows (its task line, due date and section) and whose task places
   * the row in its section, the row's latest arrival with an open task. It is `shown` unless an older thread of a group
   * arrived again (a snoozed thread came back) or `shown` has no open task.
   */
  carrier?: T;
  /** With a Tasks row: its section, the carrier's. */
  section?: TaskSection;
}

/**
 * The Updates and Tasks tabs from the threads an app holds, on `today` (the person's local date): `updates`, the
 * category list the Updates tab shows (`notification` and `otp`), and `tasks`, the Tasks list. Notifications of one
 * `event.group` make one row, as the Notifications tab did. A row is a Tasks row when **any** of its threads has an open
 * task (the coordinator's rule after the narrow review of 7b8d1a6: a snoozed older thread that came back hid the
 * newest's task), its task line, due date and section the `carrier`'s, the latest arrival with an open task; it leaves
 * Updates when one of its threads is taken by Tasks (`takenByTasks`), and is an Updates row otherwise. The server serves
 * the AI's task on a group's newest thread only, so a move or a cancellation that joined an appointment's group replaces
 * or ends its older task there. A thread of another category with an open task (a conversation, a code a person added)
 * is a Tasks row and stays in its own list too. Updates rows are latest arrival first (`threadArrival`: a snoozed thread
 * that came back is new again); Tasks rows by section, then `compareTasks` on the carrier. Inside a row, threads are
 * latest arrival first. A thread in both lists counts once.
 */
export function tabRows<T extends TabThread>(updates: readonly T[], tasks: readonly T[], today: string): { updates: TabRow<T>[]; tasks: TabRow<T>[] } {
  const byId = new Map<string, T>();
  for (const thread of [...updates, ...tasks]) if (!byId.has(thread.id)) byId.set(thread.id, thread);
  const listedInUpdates = new Set(updates.map((thread) => thread.id));
  const groups = new Map<string, T[]>();
  for (const thread of byId.values()) {
    const group = thread.category === "notification" ? thread.event?.group ?? null : null;
    const key = group === null ? `thread:${thread.id}` : `group:${thread.inboxId}:${group}`;
    groups.set(key, [...(groups.get(key) ?? []), thread]);
  }
  const updateRows: TabRow<T>[] = [];
  const taskRows: TabRow<T>[] = [];
  for (const members of groups.values()) {
    const threads = [...members].sort(arrivedLater);
    const carrier = threads.find((thread) => thread.task !== undefined && taskOpen(thread.task, today));
    if (carrier) taskRows.push({ shown: threads[0]!, threads, carrier, section: taskSection(carrier.task!, today)! });
    if (!threads.some((thread) => takenByTasks(thread, today)) && threads.some((thread) => listedInUpdates.has(thread.id))) {
      const listed = threads.filter((thread) => listedInUpdates.has(thread.id));
      updateRows.push({ shown: listed[0]!, threads: listed });
    }
  }
  updateRows.sort((a, b) => arrivedLater(a.shown, b.shown));
  const order = (section: TaskSection | undefined) => TASK_SECTIONS.indexOf(section ?? "no_date");
  const placed = (row: TabRow<T>) => ({ ...row.carrier!, task: row.carrier!.task! });
  taskRows.sort((a, b) => order(a.section) - order(b.section) || compareTasks(placed(a), placed(b)));
  return { updates: updateRows, tasks: taskRows };
}

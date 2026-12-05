// A thread's task (docs/contract.md, "Tasks"; the owner's request of 2026-12-05): the AI's reading and a person's,
// agent's or rule's choice, and the task served from both. Pure: the store keeps both and the task served
// (`state.ts`, `stateColumns`), so the Tasks list and its count read one column.

import { TASK_AI_KINDS, type ActionInput, type Actor, type Category, type Task, type TaskSource } from "@usualmail/core";
import type { AiTask, TaskChoice } from "../db/index.ts";

/**
 * Who chose, as a task's source. The mailbox (null: the Tasks label added or taken off in Gmail) reads as the person, who
 * did it there. The AI and the system make no choice through an action; they read as the AI's.
 */
export function taskSourceOf(actor: Actor | null): TaskSource {
  if (actor === null) return "person";
  switch (actor.kind) {
    case "person":
    case "rule":
    case "agent":
      return actor.kind;
    default:
      return "ai";
  }
}

/** Whether the AI's task may stand on a thread of this category: only the kinds its category allows (core's `TASK_AI_KINDS`). */
export function aiTaskFits(category: Category, task: AiTask | null | undefined): task is AiTask {
  return task !== null && task !== undefined && (TASK_AI_KINDS[category] ?? []).includes(task.kind);
}

/**
 * The task served: none after "Not a task"; after "Add to Tasks", the details given, else the AI's, else a to-do with
 * no words or date, with the chooser as its source; with no choice, the AI's task, if any and not superseded by a newer
 * thread of its notification group (`AiTask.superseded`). A choice keeps taking a superseded task's words, so a person's
 * own task on an older thread stays as it was.
 */
export function servedTask(ai: AiTask | null, choice: TaskChoice | null): Task | null {
  if (choice?.task === false) return null;
  if (choice?.task === true) {
    return {
      kind: choice.kind ?? ai?.kind ?? "todo",
      action: choice.action ?? ai?.action ?? null,
      due: choice.due !== undefined ? choice.due : ai?.due ?? null,
      source: taskSourceOf(choice.by),
    };
  }
  return ai && !ai.superseded ? { kind: ai.kind, action: ai.action, due: ai.due, source: "ai" } : null;
}

/** The choice a `task` or `not_task` action makes, keys always in the same order so choices compare by their JSON. */
export function choiceOf(action: Extract<ActionInput, { kind: "task" | "not_task" }>, by: Actor | null): TaskChoice {
  if (action.kind === "not_task") return { task: false, by };
  const choice: TaskChoice = { task: true, by };
  const details = action.task;
  if (details?.kind !== undefined) choice.kind = details.kind;
  if (details?.action !== undefined) choice.action = details.action;
  if (details?.due !== undefined) choice.due = details.due === null ? null : { date: details.due.date, time: details.due.time ?? null, endTime: details.due.endTime ?? null };
  return choice;
}

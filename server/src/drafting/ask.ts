// A draft of an answer, when a person asks for one (docs/contract-drafting.md). One request on the draft job's model,
// never sent twice, given up on after a while. Nothing is saved, sent or recorded: the words go to the person who asked.
// What goes wrong is answered to them and kept as the draft job's own problem; it never touches the AI's state, so
// sorting goes on whatever happens here.

import { ServiceError, type AiState, type Caller, type DraftAskInput, type DraftAskResult } from "@usualmail/core";
import { askLimit, askOnce } from "../ai/ask-once.ts";
import { AiServiceError, scrubKey } from "../ai/models.ts";
import { sendableMessages, subjectToSend } from "../ai/process.ts";
import { boundaryId, summarizeSender } from "../ai/prompt.ts";
import { noteDraftProblem } from "../ai/settings.ts";
import { effectiveModels, loadState, openCredentials } from "../ai/state.ts";
import { modelText } from "../ai/text.ts";
import { recordUsage } from "../ai/usage.ts";
import { ownWords } from "../answers/words.ts";
import type { MessageRow } from "../db/index.ts";
import { zoneOf } from "../search/local.ts";
import { knownName } from "../sending/names.ts";
import { requirePerson, requireThread } from "../service/access.ts";
import type { Ctx } from "../service/context.ts";
import { check, DraftAskSchema } from "../service/schemas.ts";
import { checkDraft } from "./check.ts";
import { draftRequest, type DraftQuestion } from "./prompt.ts";
import { samplesOf } from "./samples.ts";

/** How many drafts one device may ask for in a minute. Going through a list of mail asks for the next one ahead. */
export const DRAFTS_PER_MINUTE = 20;
/** How long the server waits for the model. An app waits a minute for any answer. */
export const DRAFT_TIMEOUT_MS = 45_000;
/** How many messages of a long conversation are looked at; the text sent of them has its own limit. */
const MESSAGES_MAX = 30;

const limitRate = askLimit(DRAFTS_PER_MINUTE, "Too many drafts asked for in a minute; try again shortly");

export async function askDraft(ctx: Ctx, caller: Caller, input: DraftAskInput): Promise<DraftAskResult> {
  requirePerson(caller, "ask for a draft");
  const given = check(DraftAskSchema, input, "Ask");
  const zone = zoneOf(given.tz, ctx.host.timeZone);
  const { thread, inbox } = await requireThread(ctx, caller, given.threadId);
  if (thread.trashed || thread.removed) throw new ServiceError("conflict", "This mail is in the trash, so nothing of it goes to the AI");
  if (thread.category === "otp") throw new ServiceError("conflict", "A one-time code takes no answer");
  const mail = await sendableMessages(ctx, thread);
  const answered = given.messageId
    ? mail.find((message) => message.id === given.messageId)
    : mail.filter((message) => !message.outgoing).at(-1) ?? mail.at(-1);
  if (!answered) throw new ServiceError("not_found", "No such message in this conversation, or its sender is blocked");

  const row = await loadState(ctx);
  const nothing = (ai: AiState, detail: string): DraftAskResult => ({ text: "", gaps: [], check: [], instead: [], sentRead: 0, ai, detail });
  const credentials = await openCredentials(ctx, row);
  const model = effectiveModels(ctx, row)?.draft;
  if (!credentials || !model) return nothing("not_set_up", "Set an AI key to have answers drafted.");
  if (row.aiPaused) return nothing("paused", "The AI is paused: no mail is sent to it.");
  const points = given.points?.trim() ?? "";
  if (!read(answered) && !points) return nothing("working", "This mail has no words to answer. Say in a few words what you want to tell them, then ask again.");
  limitRate(ctx, caller);

  // The person it goes to: who wrote the answered mail, or whom the person's own went to.
  const to = answered.outgoing ? answered.to[0]?.email : (answered.replyTo?.[0] ?? answered.from).email;
  const samples = await samplesOf(ctx, inbox, thread.id, to?.toLowerCase() ?? null);
  const shown = mail.slice(-MESSAGES_MAX);
  if (!shown.includes(answered)) shown.unshift(answered);
  const question: DraftQuestion = {
    subject: await subjectToSend(ctx, thread, mail),
    messages: shown.reverse().map((message) => ({
      from: summarizeSender(message.from, message.outgoing),
      at: message.date,
      words: read(message),
      ...(message === answered && { answer: true }),
    })),
    samples,
    name: knownName(inbox),
    points,
    spoken: given.spoken ?? false,
    nudge: answered.outgoing,
    now: ctx.now(),
    timeZone: zone,
  };

  const request = draftRequest(model, question, boundaryId(ctx.host.random.bytes(9)));
  let answer: Awaited<ReturnType<typeof askOnce>>;
  try {
    answer = await askOnce(ctx, ctx.models.open(credentials), request, DRAFT_TIMEOUT_MS);
  } catch (error) {
    await recordUsage(ctx, "draft", model, { failed: true });
    // Only a service error's own words are kept: never the error, which may hold what was sent.
    const known = error instanceof AiServiceError ? error : new AiServiceError("unavailable", "The AI request failed in an unexpected way.");
    const words = scrubKey(known.message, credentials.apiKey);
    // One the service gets over by itself is nothing to look at in the settings later.
    if (known.failure !== "unavailable") await noteDraftProblem(ctx, words);
    return nothing(known.failure, words);
  }
  if (answer === "too_long") {
    await recordUsage(ctx, "draft", model, { failed: true });
    return nothing("unavailable", "The AI took too long to answer. Try again.");
  }
  await recordUsage(ctx, "draft", model, { usage: answer.usage, generation: answer.generation ?? null });
  await noteDraftProblem(ctx, null);

  const draft = checkDraft(answer.value, question);
  if (!draft) return nothing("working", "The AI wrote nothing that can be used. Try again, or say in a few words what you want to tell them.");
  // By kind only: never what the person or the model wrote.
  if (draft.taken.length) ctx.host.log.info(`A draft lost what only other mail holds: ${draft.taken.join(", ")}`);
  const { taken: _taken, ...shownDraft } = draft;
  return { ...shownDraft, sentRead: samples.length, ai: "working" };
}

/** What a message's writer wrote; the whole message when that is only what they passed on. */
function read(message: MessageRow): string {
  return ownWords(message.text, message.html) || modelText(message.text, message.html);
}

// The Tasks evaluation from the command line (src/ai/task-eval.ts; the private design's "Evaluation"). Offline by
// default: scores eval/tasks/mails.json against a recording of model answers and prints precision, recall, kind,
// due-date and action accuracy, and each miss by id. Nothing of the mail is printed.
//
//   node scripts/eval-tasks.ts                          scores recorded/hand-written.json (answers written by hand)
//   node scripts/eval-tasks.ts recorded/<name>.json     scores another recording
//   node scripts/eval-tasks.ts --json [recording]       the report as JSON
//   node scripts/eval-tasks.ts --record vercel:anthropic/claude-haiku-5.5 --out recorded/<name>.json
//
// `--record` asks a real model each sample's request, through the server's own model access, with the key in
// USUAL_MAIL_EVAL_KEY (vercel, openrouter, openai or anthropic before the colon). It sends the sample mails, which are
// made up, to that service and costs a little. Run it only with the owner's say-so; never on real mail from here.

import { readFileSync, writeFileSync } from "node:fs";
import type { AiCredentials } from "@usualmail/core";
import { sdkModelAccess } from "../src/ai/sdk.ts";
import { recordAnswers, reportLines, scoreRecording, type EvalRecording, type EvalSet } from "../src/ai/task-eval.ts";

const here = new URL("../eval/tasks/", import.meta.url);
const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const set = JSON.parse(readFileSync(new URL("mails.json", here), "utf8")) as EvalSet;

/** The credentials a `--record` service names, with the key from the environment; never printed. */
function credentials(service: string, apiKey: string): AiCredentials {
  if (service === "vercel" || service === "openrouter") return { kind: "gateway", gateway: service, apiKey };
  if (service === "openai" || service === "anthropic") return { kind: "direct", provider: service, apiKey };
  throw new Error(`Unknown service ${service}: vercel, openrouter, openai or anthropic`);
}

const record = flag("--record");
if (record) {
  const out = flag("--out");
  const apiKey = process.env.USUAL_MAIL_EVAL_KEY;
  const colon = record.indexOf(":");
  if (!out || !apiKey || colon < 0) {
    console.error("--record <service>:<model> needs --out <file> and the key in USUAL_MAIL_EVAL_KEY.");
    process.exit(2);
  }
  const models = sdkModelAccess().open(credentials(record.slice(0, colon), apiKey));
  const recording = await recordAnswers(set, models, record.slice(colon + 1));
  writeFileSync(new URL(out, here), `${JSON.stringify(recording, null, 2)}\n`);
  console.log(`Recorded ${Object.keys(recording.answers).length} answers to ${out}.`);
}

const named = args.find((arg, index) => !arg.startsWith("--") && !["--record", "--out"].includes(args[index - 1] ?? ""));
const path = named ?? flag("--out") ?? "recorded/hand-written.json";
const recording = JSON.parse(readFileSync(new URL(path, here), "utf8")) as EvalRecording;
const report = scoreRecording(set, recording);
console.log(args.includes("--json") ? JSON.stringify(report, null, 2) : reportLines(report).join("\n"));

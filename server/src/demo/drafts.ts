// The demo's drafted answers (docs/contract-drafting.md): written by hand for the sample's mail that waits for one, the
// way a model is asked to write them, so what the apps show can be tried without an AI account. Mail that isn't here,
// and words the person typed or said, get the fake models' guess (../drafting/fake.ts).

import type { ObjectRequest } from "../ai/models.ts";

export interface DemoDraft {
  answer: string;
  check: string[];
  instead: string[];
}

interface Written extends DemoDraft {
  /** What each of `instead` gives when it is asked for. */
  others?: Record<string, DemoDraft>;
}

const northwind = (greeting: string, words: string) => `${greeting}\n\n${words}\n\nBest,\nNorthwind`;
const only = (answer: string, instead: string[] = []): DemoDraft => ({ answer, check: [], instead });

/** By the mail's subject, without its "Re:". Every one of `instead` is among its `others`. */
export const DEMO_DRAFTS: Record<string, Written> = {
  "Brand refresh: next steps": {
    answer: northwind("Hi Sam,", "Let's take the [first, second or third] direction forward. Could you send us the next round for it?"),
    check: [],
    instead: ["Take the first one", "Ask for a call first", "Ask for more time"],
    others: {
      "Take the first one": only(northwind("Hi Sam,", "Let's take the first direction forward. Could you send us the next round for it?"), ["Ask for a call first"]),
      "Ask for a call first": only(northwind("Hi Sam,", "Before we decide, could we go through the three directions together on a call? Tell me when it suits you this week."), ["Ask for more time"]),
      "Ask for more time": only(northwind("Hi Sam,", "We need a few more days with the three directions. I'll tell you by [day] which one we take."), ["Ask for a call first"]),
    },
  },
  "Contract renewal for 2027": {
    answer: northwind("Hi Dana,", "The renewal terms are confirmed, and 60 days' notice works for us. I'll send you the contract with that change."),
    check: ["You agree to 60 days' notice.", "You say you will send the changed contract."],
    instead: ["Keep 30 days", "Ask why they want 60"],
    others: {
      "Agree to 60 days": { answer: northwind("Hi Dana,", "60 days' notice works for us, and so do the other terms. I'll send you the contract with that change."), check: ["You agree to 60 days' notice.", "You say you will send the changed contract."], instead: ["Keep 30 days"] },
      "Keep 30 days": only(northwind("Hi Dana,", "The renewal terms are confirmed. We would like to keep the notice period at 30 days, as it is this year. Does that work for you?"), ["Agree to 60 days"]),
      "Ask why they want 60": only(northwind("Hi Dana,", "The rest of the terms is confirmed. Before we change the notice period: what makes 60 days better for you than 30?"), ["Agree to 60 days"]),
    },
  },
  "Two candidates for the design role": {
    answer: northwind("Hi Marek,", "Let's make the offer to [Priya or the other candidate]. Could you prepare it and show it to me before it goes out?"),
    check: [],
    instead: ["Say yes to Priya", "Ask for a day to read the notes"],
    others: {
      "Say yes to Priya": { answer: northwind("Hi Marek,", "Yes, let's make Priya the offer. Could you prepare it and show it to me before it goes out?"), check: ["You decide for Priya."], instead: [] },
      "Ask for a day to read the notes": only(northwind("Hi Marek,", "I want to read the notes from both interviews first. You'll have my call by tomorrow evening.")),
    },
  },
  "Quick question about your API pricing": {
    answer: northwind("Hi Tomas,", "Above 500 seats, [what you offer]. How many seats do you have in mind?"),
    check: [],
    instead: ["Say yes and offer a call", "Say there is none"],
    others: {
      "Say yes and offer a call": only(northwind("Hi Tomas,", "Yes, there is volume pricing above 500 seats. Shall we talk it through on a call? Tell me what day suits you.")),
      "Say there is none": only(northwind("Hi Tomas,", "We have one price per seat, whatever the number. Is that still of interest to you?")),
    },
  },
  "Photos from the harbour shoot": {
    answer: "Hi Lotte, thank you for the full set. We would like these ten for the menu and the site: [the ten photos].",
    check: [],
    instead: ["Let Lotte choose", "Ask for a few more days"],
    others: {
      "Let Lotte choose": only("Hi Lotte, thank you for the full set. Would you pick the ten that work best for the menu and the site?"),
      "Ask for a few more days": only("Hi Lotte, thank you for the full set. We need a few more days to choose. You'll have the ten by [day]."),
    },
  },
  "Lease renewal": only("Hello,\n\nWe asked whether we can renew the lease for three years on the current terms. Could you confirm that?"),
  "Grinder on the left machine": {
    ...only("Hi Nils,\n\nDid you see my mail about the grinder on the left machine? Could you tell us when you can come by, and what a new one would cost?", ["Offer two days"]),
    others: {
      "Offer two days": only("Hi Nils,\n\nDid you see my mail about the grinder on the left machine? [One day] or [another day] would suit us. Could you also tell us what a new one would cost?"),
    },
  },
  "Big room for two days in March": {
    ...only("Hello Lea,\n\nI wrote to you about two days for 18 people in the second week of March. Could you tell us whether the big room is free then, and what lunch would cost per person?", ["Give a date for the answer"]),
    others: {
      "Give a date for the answer": only("Hello Lea,\n\nI wrote to you about two days for 18 people in the second week of March. Could you tell us by [day] whether the big room is free then, and what lunch would cost per person?"),
    },
  },
};

/** The draft written for the mail a request is about, or null. */
export function demoDraft(request: Pick<ObjectRequest, "instructions" | "data">): DemoDraft | null {
  const first = JSON.parse(request.data.split("\n")[1] ?? "{}") as { subject?: string };
  const written = DEMO_DRAFTS[(first.subject ?? "").replace(/^(?:re|aw|fwd?):\s*/i, "")];
  if (!written) return null;
  const { others = {}, ...draft } = written;
  if (!/What they typed themselves|this is what they said/.test(request.instructions)) return draft;
  // The last thing they asked for, when it is one of the answers offered instead.
  const asked = Object.keys(others).find((words) => request.instructions.includes(`${words}"\n`));
  return asked ? others[asked]! : null;
}

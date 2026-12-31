// The models a person is offered for writing their answers (docs/contract-ai.md, "Models"), for each service: the
// default first, then others that write well, from the strongest to the quickest of the two best known makers and one
// more. Every one is on its service's own list with structured output, which a draft is asked in (both gateways' public
// lists read 2026-12-31). A person may name any other model too.

import type { AiConnection, AiGateway, AiModelChoice, AiProvider } from "@usualmail/core";

const TERRA = "GPT-6.1 Terra";
const SOL = "GPT-6.2 Sol";
const LUNA = "GPT-6 Luna";
const OPUS = "Claude Opus 5.6";
const SONNET = "Claude Sonnet 5.6";
const HAIKU = "Claude Haiku 5.5";

/** Both gateways name these alike. */
const GATEWAY: readonly AiModelChoice[] = [
  { model: "openai/gpt-6.1-terra", name: TERRA },
  { model: "openai/gpt-6.2-sol", name: SOL },
  { model: "openai/gpt-6-luna", name: LUNA },
  { model: "anthropic/claude-opus-5.6", name: OPUS },
  { model: "anthropic/claude-sonnet-5.6", name: SONNET },
  { model: "anthropic/claude-haiku-5.5", name: HAIKU },
  { model: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
];

export const DRAFT_CHOICES: Record<AiGateway | AiProvider, readonly AiModelChoice[]> = {
  vercel: GATEWAY,
  openrouter: GATEWAY,
  openai: [
    { model: "gpt-6.1-terra", name: TERRA },
    { model: "gpt-6.2-sol", name: SOL },
    { model: "gpt-6-luna", name: LUNA },
  ],
  anthropic: [
    { model: "claude-sonnet-5-6", name: SONNET },
    { model: "claude-opus-5-6", name: OPUS },
    { model: "claude-haiku-5-5", name: HAIKU },
  ],
};

export const draftChoices = (connection: AiConnection): AiModelChoice[] =>
  structuredClone([...DRAFT_CHOICES[connection.kind === "gateway" ? connection.gateway : connection.provider]]);

// The real model access, written against the AI SDK 7 (`ai` 7.0.173 with its gateway, OpenAI and Anthropic
// providers, read 2026-11-17; OpenRouter's own provider 3.1.0, read 2026-12-03): Vercel's AI Gateway or OpenRouter
// with the person's gateway key, or OpenAI's or Anthropic's API with the person's own key. Decision models answer a
// choice through `experimental_decide`; language models through structured output limited to the options (Anthropic's
// native `output_config.format`, never a forced tool). No request carries tools. Nothing here logs: a failure becomes
// an `AiServiceError` whose message holds neither the key nor anything that was sent. Never run against a real
// service by any test: the tests pass `fetch`.

import { createAnthropic } from "@ai-sdk/anthropic";
import {
  GatewayAuthenticationError,
  GatewayError,
  GatewayForbiddenError,
  GatewayModelNotFoundError,
  GatewayRateLimitError,
} from "@ai-sdk/gateway";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { AiConnection, AiCredentials, AiGateway, AiJob, AiProvider } from "@usualmail/core";
import {
  APICallError,
  createGateway,
  experimental_decide as decide,
  Experimental_DecisionRefusalError,
  Experimental_DecisionUnsupportedQuestionTypeError,
  generateText,
  InvalidResponseDataError,
  JSONParseError,
  LoadAPIKeyError,
  NoContentGeneratedError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  NoSuchModelError,
  Output,
  RetryError,
  TypeValidationError,
  type LanguageModel,
} from "ai";
import { draftChoices } from "./choices.ts";
import { AiServiceError, NO_USAGE, retryAfterMs, scrubKey, unfitWords, unlistedWords, unstructuredWords, type AiAnswer, type AiModelAccess, type AiModels, type AiObjectAnswer, type AiUsageReport, type ChoiceRequest, type ObjectRequest, type TextRequest } from "./models.ts";

// The SDK logs warnings to the console by default; this server logs nothing about AI requests.
globalThis.AI_SDK_LOG_WARNINGS = false;

/**
 * The server's default model for each job, per kind of connection (chosen 2026-11-17 from the providers' and the
 * gateway's model lists). On the gateway, categorizing goes through the Decisions API with `liquid/d1.2` (the owner's
 * choice of 2026-11-18, after the server's own test of it passed on the owner's gateway account) and summarizing
 * uses Claude Haiku 5.5; with a provider's own key, its smallest current model does both (never tried). OpenRouter
 * (2026-12-03) reaches language models, so Claude Haiku 5.5 does both there, as with Anthropic's own key: it is on
 * OpenRouter's list with structured output, at Anthropic's own price (never tried with a real key).
 *
 * Drafting an answer takes a model that writes well instead: it runs once per press, and its words go out under the
 * person's name. GPT-6.1 Terra where the key reaches it, the owner's choice of 2026-12-31 (US$1 a million tokens in, US$5
 * out, on both gateways' public lists that day, structured output included: about half a US cent a draft); with
 * Anthropic's own key its middle model, as since 2026-12-24. Never tried with a real key.
 */
export const DEFAULT_MODELS: Record<AiGateway | AiProvider, Record<AiJob, string>> = {
  vercel: { categorize: "liquid/d1.2", summarize: "anthropic/claude-haiku-5.5", draft: "openai/gpt-6.1-terra" },
  openrouter: { categorize: "anthropic/claude-haiku-5.5", summarize: "anthropic/claude-haiku-5.5", draft: "openai/gpt-6.1-terra" },
  openai: { categorize: "gpt-6-luna", summarize: "gpt-6-luna", draft: "gpt-6.1-terra" },
  anthropic: { categorize: "claude-haiku-5-5", summarize: "claude-haiku-5-5", draft: "claude-sonnet-5-6" },
};

export interface SdkAccessOptions {
  /** Replaces the network, for tests. */
  fetch?: typeof globalThis.fetch;
  /** Per request. Default 60 seconds. */
  timeoutMs?: number;
  /** The SDK's own retries of a failed request (429, 5xx, network) before it counts as unavailable. Default 2. */
  maxRetries?: number;
  /** The most a model may write for one answer, thinking included. Default 4,000 tokens. */
  maxOutputTokens?: number;
}

export function sdkModelAccess(options: SdkAccessOptions = {}): AiModelAccess {
  return {
    label: "AI SDK",
    defaults: (connection) => ({ ...DEFAULT_MODELS[serviceKey(connection)] }),
    draftChoices,
    open: (credentials) => openModels(credentials, options),
  };
}

function serviceKey(connection: AiConnection): AiGateway | AiProvider {
  return connection.kind === "gateway" ? connection.gateway : connection.provider;
}

/** OpenRouter's public list of models: no key, nothing about the person or their mail. */
const OPENROUTER_MODELS = "https://openrouter.ai/api/v1/models";

/**
 * What every OpenRouter request asks of its routing (docs/contract-ai.md, "What leaves the server"): only companies
 * that, by OpenRouter's account, don't collect what they receive (`data_collection: "deny"`; not zero retention), only ones that take every part of
 * the request, so a fixed form is really enforced (`require_parameters`), and the cost of the answer with the answer
 * (`usage.include`).
 */
const OPENROUTER_SETTINGS = {
  usage: { include: true },
  provider: { data_collection: "deny", require_parameters: true },
} as const;

/** Each listed model's `supported_parameters`, by id, or null when the list can't be had. Sends nothing of the person's. */
async function openRouterParameters(fetcher: typeof globalThis.fetch): Promise<Map<string, readonly string[]> | null> {
  try {
    const response = await fetcher(OPENROUTER_MODELS, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: unknown };
    if (!Array.isArray(body.data)) return null;
    const models = new Map<string, readonly string[]>();
    for (const entry of body.data as Array<{ id?: unknown; supported_parameters?: unknown }>) {
      if (typeof entry?.id !== "string") continue;
      const parameters = Array.isArray(entry.supported_parameters) ? entry.supported_parameters.filter((item): item is string => typeof item === "string") : [];
      models.set(entry.id, parameters);
    }
    return models.size ? models : null;
  } catch {
    return null;
  }
}

function openModels(credentials: AiCredentials, options: SdkAccessOptions): AiModels {
  const settings = { apiKey: credentials.apiKey, ...(options.fetch && { fetch: options.fetch }) };
  const call = { maxRetries: options.maxRetries ?? 2, maxOutputTokens: options.maxOutputTokens ?? 4_000 };
  const signal = (request: { signal?: AbortSignal }) => {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 60_000);
    return request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
  };
  const guard = <A extends AiAnswer | AiObjectAnswer>(work: () => Promise<A>) => run(work, credentials.apiKey, serviceKey(credentials));

  if (credentials.kind === "gateway" && credentials.gateway === "openrouter") {
    const openrouter = createOpenRouter({ ...settings, compatibility: "strict" });
    const model = (id: string) => openrouter.chat(id, OPENROUTER_SETTINGS);
    // OpenRouter's own list of models, with what each can be asked for: read once per opening, never with mail.
    let listed: Promise<Map<string, readonly string[]> | null> | null = null;
    const parameters = () => (listed ??= openRouterParameters(options.fetch ?? globalThis.fetch));
    return {
      fitFor: async (job, id) => {
        const supported = (await parameters())?.get(id);
        // A list that couldn't be had says nothing; the test's own request then decides.
        if (supported === undefined) return (await parameters()) ? unlistedWords(job, id) : null;
        return supported.includes("structured_outputs") ? null : unstructuredWords(job, id);
      },
      choose: (request) => guard(() => chooseText(model(request.model), request, call, signal(request), {})),
      write: (request) => guard(() => writeText(model(request.model), request, call, signal(request), {})),
      extract: (request) => guard(() => extractObject(model(request.model), request, call, signal(request), {})),
    };
  }
  if (credentials.kind === "gateway") {
    const gateway = createGateway(settings);
    // The gateway's own list of models, with each one's kind: asked once per opening, never with mail.
    let listed: Promise<Map<string, string> | null> | null = null;
    const kinds = () => (listed ??= gateway.getAvailableModels()
      .then((list) => new Map(list.models.map((entry) => [entry.id, entry.modelType ?? "language"])))
      .catch(() => null));
    return {
      fitFor: async (job, model) => {
        const kind = (await kinds())?.get(model);
        return kind === undefined ? null : unfitWords(job, model, kind);
      },
      choose: (request) => guard(async () => {
        const result = await decide({
          model: gateway.decisionModel(request.model),
          state: request.data,
          questions: {
            kind: {
              type: "choice",
              instructions: request.instructions,
              criteria: Object.fromEntries(request.options.map((option) => [option.value, option.description])),
            },
          },
          maxRetries: call.maxRetries,
          abortSignal: signal(request),
        });
        const answer = result.answers.kind;
        return {
          value: answer?.type === "choice" ? answer.choice : null,
          usage: reported(result.usage),
          generation: generationOf(result.providerMetadata),
        };
      }),
      write: (request) => guard(() => writeText(gateway(request.model), request, call, signal(request), {})),
      extract: (request) => guard(() => extractObject(gateway(request.model), request, call, signal(request), {})),
      // The gateway's own figure for one generation: `GET /v1/generation?id=…` with the key, nothing else sent.
      lookupCost: async (generation) => {
        const info = await gateway.getGenerationInfo({ id: generation });
        if (typeof info.totalCost !== "number" || !Number.isFinite(info.totalCost) || info.totalCost < 0) throw new Error("No cost in the answer");
        return info.totalCost;
      },
    };
  }
  if (credentials.provider === "openai") {
    const openai = createOpenAI(settings);
    // Nothing is kept at OpenAI for later turns: there are none.
    const providerOptions = { openai: { store: false } };
    return {
      choose: (request) => guard(() => chooseText(openai(request.model), request, call, signal(request), providerOptions)),
      write: (request) => guard(() => writeText(openai(request.model), request, call, signal(request), providerOptions)),
      extract: (request) => guard(() => extractObject(openai(request.model), request, call, signal(request), providerOptions)),
    };
  }
  const anthropic = createAnthropic(settings);
  // Anthropic's own structured output, never the forced "json" tool older models needed.
  const providerOptions = { anthropic: { structuredOutputMode: "outputFormat" as const } };
  return {
    choose: (request) => guard(() => chooseText(anthropic(request.model), request, call, signal(request), providerOptions)),
    write: (request) => guard(() => writeText(anthropic(request.model), request, call, signal(request), {})),
    extract: (request) => guard(() => extractObject(anthropic(request.model), request, call, signal(request), providerOptions)),
  };
}

type Call = { maxRetries: number; maxOutputTokens: number };
type ProviderOptions = Record<string, Record<string, string | boolean>>;

/** A language model's choice, through structured output limited to the options. No tools. */
async function chooseText(model: LanguageModel, request: ChoiceRequest, call: Call, abortSignal: AbortSignal, providerOptions: ProviderOptions): Promise<AiAnswer> {
  const kinds = request.options.map((option) => `${option.value}: ${option.description}`).join("\n");
  const result = await generateText({
    model,
    system: `${request.instructions}\n\nThe kinds:\n${kinds}`,
    prompt: request.data,
    output: Output.choice({ options: request.options.map((option) => option.value), name: "kind" }),
    ...call,
    abortSignal,
    providerOptions,
  });
  return { value: result.output, usage: reported(result.usage, result.providerMetadata) };
}

/** A language model's plain text. No tools. */
async function writeText(model: LanguageModel, request: TextRequest, call: Call, abortSignal: AbortSignal, providerOptions: ProviderOptions): Promise<AiAnswer> {
  const result = await generateText({ model, system: request.instructions, prompt: request.data, ...call, abortSignal, providerOptions });
  return { value: result.text || null, usage: reported(result.usage, result.providerMetadata), generation: generationOf(result.providerMetadata) };
}

/**
 * A language model's object, through structured output of the request's schema (OpenAI's strict JSON schema,
 * Anthropic's native `output_config.format`; on the gateway the call's response format, which the gateway passes to
 * the model's provider). No tools.
 */
async function extractObject(model: LanguageModel, request: ObjectRequest, call: Call, abortSignal: AbortSignal, providerOptions: ProviderOptions): Promise<AiObjectAnswer> {
  const result = await generateText({
    model,
    system: request.instructions,
    prompt: request.data,
    output: Output.object({ schema: request.schema, name: request.name }),
    ...call,
    // A request a person waits on says how often it may be sent again: never (docs/contract-search.md).
    ...(request.retries !== undefined && { maxRetries: request.retries }),
    ...(request.maxOutputTokens !== undefined && { maxOutputTokens: request.maxOutputTokens }),
    abortSignal,
    providerOptions,
  });
  return { value: result.output, usage: reported(result.usage, result.providerMetadata), generation: generationOf(result.providerMetadata) };
}

/**
 * The gateway's generation id from an answer's provider metadata (`gateway.generationId`, `gen_<ulid>`), or null:
 * a provider's own key has none, and the gateway documents it for text calls (for the Decisions API only inside
 * fallback attempts, which the server doesn't ask for).
 */
function generationOf(metadata: unknown): string | null {
  const gateway = (metadata as { gateway?: { generationId?: unknown } } | undefined)?.gateway;
  const id = gateway?.generationId;
  return typeof id === "string" && /^gen_[A-Za-z0-9]{1,60}$/.test(id) ? id : null;
}

/**
 * The tokens the AI SDK reported for one call (`usage`, each field possibly undefined), as whole numbers, or null.
 * A cost only from OpenRouter, which puts each answer's cost in US dollars with it (`usage.cost`, asked for with
 * `usage.include`); no other service puts one in its answer.
 */
function reported(usage: { inputTokens?: number | undefined; outputTokens?: number | undefined } | undefined, metadata?: unknown): AiUsageReport {
  const tokens = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null);
  const cost = (metadata as { openrouter?: { usage?: { cost?: unknown } } } | undefined)?.openrouter?.usage?.cost;
  return {
    inputTokens: tokens(usage?.inputTokens),
    outputTokens: tokens(usage?.outputTokens),
    costUsd: typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : null,
  };
}

/**
 * Runs one request. A service that answered with nothing usable (no output, an answer outside the options, a
 * refusal, malformed data) gives a null value, with no usage reported; a service that couldn't be used throws
 * `AiServiceError`.
 */
async function run<A extends AiAnswer | AiObjectAnswer>(work: () => Promise<A>, key: string, service?: AiGateway | AiProvider): Promise<A> {
  try {
    return await work();
  } catch (error) {
    const failure = describeFailure(error, key, service);
    if (failure) throw failure;
    return { value: null, usage: NO_USAGE } as A;
  }
}

/**
 * What a failure means for the status, or null when the service answered and only the answer was unusable. `service`
 * says whose answer it is where the same status means something else there (OpenRouter's 403 and 503).
 */
export function describeFailure(thrown: unknown, key: string, service?: AiGateway | AiProvider): AiServiceError | null {
  const error = RetryError.isInstance(thrown) ? thrown.lastError : thrown;
  const said = (fallback: string) => safeWords(error, key, fallback);
  if (GatewayError.isInstance(error)) {
    if (GatewayAuthenticationError.isInstance(error)) return keyRefused();
    if (GatewayModelNotFoundError.isInstance(error)) return new AiServiceError("model_not_found", said("The gateway doesn't know this model."));
    if (error.statusCode === 402 || mentionsCredit(error.message)) return new AiServiceError("out_of_credit", said("The gateway account has no credit left."));
    if (GatewayForbiddenError.isInstance(error)) return keyRefused();
    if (GatewayRateLimitError.isInstance(error)) return slowDown(said("The gateway asked to slow down."), null);
    if (error.statusCode === 404) return new AiServiceError("model_not_found", said("The gateway doesn't know this model."));
    return new AiServiceError("unavailable", said("The gateway couldn't answer."));
  }
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    const body = `${error.message} ${error.responseBody ?? ""}`;
    if (service === "openrouter") {
      const known = describeOpenRouter(status, body, said);
      if (known !== undefined) return known;
    }
    if (status === 401) return keyRefused();
    if (status === 402 || mentionsCredit(body)) return new AiServiceError("out_of_credit", said("The account has no credit left or reached its limit."));
    if (status === 404 || /model[^.]{0,80}(not found|does not exist|not available|no access)/i.test(body)) {
      return new AiServiceError("model_not_found", said("The service doesn't know this model."));
    }
    if (status === 403) return keyRefused();
    if (status === 429) return slowDown(said("The service asked to slow down."), retryAfterMs(error.responseHeaders?.["retry-after"]));
    return new AiServiceError("unavailable", said(`The service answered with an error${status ? ` (${status})` : ""}.`));
  }
  if (LoadAPIKeyError.isInstance(error)) return keyRefused();
  if (NoSuchModelError.isInstance(error) || Experimental_DecisionUnsupportedQuestionTypeError.isInstance(error)) {
    return new AiServiceError("model_not_found", "This model can't answer this job's question.");
  }
  // The service answered, but not with something the server can use: no output, a refusal, malformed data.
  const unusable = [
    NoObjectGeneratedError, NoOutputGeneratedError, NoContentGeneratedError, InvalidResponseDataError,
    TypeValidationError, JSONParseError, Experimental_DecisionRefusalError,
  ];
  if (unusable.some((kind) => kind.isInstance(error))) return null;
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "TimeoutError" || error instanceof TypeError) {
    return new AiServiceError("unavailable", "The service couldn't be reached in time.");
  }
  return new AiServiceError("unavailable", "The service failed in a way the server doesn't know.");
}

/**
 * OpenRouter's own meanings (its "Errors and debugging" page, read 2026-12-03), where they differ from the other
 * services': a 403 is a spending limit reached, a request it blocked (its moderation or a guardrail of the account,
 * for this one message), or a key without the permission; a 503 or a 404 may say that no company running the model
 * meets what the request asked of the routing. Undefined: nothing special, the common reading applies.
 */
function describeOpenRouter(status: number | undefined, body: string, said: (fallback: string) => string): AiServiceError | null | undefined {
  if (status === 403) {
    if (/limit_source|budget limit|key limit|limit exceeded/i.test(body)) {
      return new AiServiceError("out_of_credit", said("The OpenRouter key or account reached its spending limit."));
    }
    // One message's request refused for what it holds (OpenRouter's moderation, or its check for injected
    // instructions): the service answered, with nothing usable for this mail. Only on the error's own typed metadata
    // (the 0.2.0 review): a guardrail on the key or the account (allowed models, providers, data policy) refuses every
    // request, which must stop the queue and say so.
    if (/"(flagged_input|reasons|patterns)"\s*:/.test(body)) return null;
    return new AiServiceError("key_refused", said("OpenRouter refused the key for this request. Check the key's permissions and guardrails, or set a new one."));
  }
  const noCompany = /no endpoints|routing requirements|data policy|no (available|allowed) (model )?providers?/i.test(body);
  if (noCompany && (status === 404 || status === 503)) {
    return new AiServiceError(
      "model_not_found",
      said("OpenRouter has no company running this model that doesn't store what it receives and answers in a fixed form. Choose another model."),
    );
  }
  if (status === 400 && /not a valid model|invalid model/i.test(body)) {
    return new AiServiceError("model_not_found", said("OpenRouter doesn't know this model."));
  }
  return undefined;
}

/** A rate limit: the queue slows down and goes on (runner.ts); only one that keeps coming is a failure. */
function slowDown(words: string, after: number | null): AiServiceError {
  return new AiServiceError("unavailable", words, { rateLimited: true, retryAfterMs: after });
}

function keyRefused(): AiServiceError {
  return new AiServiceError("key_refused", "The service refused the key. Check it, or set a new one.");
}

function mentionsCredit(text: string): boolean {
  return /insufficient[_ ](quota|credit|funds|balance)|credit balance|out of credit|no credit|billing|payment required|quota exceeded|spend limit/i.test(text);
}

/**
 * The service's own words, when it gave a short message: without the key or anything that looks like one, and
 * without anything that looks like the data that was sent. Otherwise the fallback.
 */
function safeWords(error: unknown, key: string, fallback: string): string {
  const raw = error instanceof Error ? error.message : "";
  if (!raw || raw.length > 300 || raw.includes("usual-mail-data")) return fallback;
  const text = scrubKey(raw, key);
  return text ? scrubKey(`${fallback} The service said: ${text}`, key) : fallback;
}

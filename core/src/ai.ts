/**
 * The server's own AI: the jobs it runs on mail, the person's settings for it, and its status.
 * What the AI may do, what leaves the server and how mail is passed to a model are in docs/contract-ai.md.
 */
import type { AiServiceChoice } from "./ai-words.ts";
import type { IsoTime } from "./domain.ts";
import type { BrowserAgentCredentials, BrowserAgentSettings } from "./unsubscribe.ts";

/**
 * A job the server's AI does, each with its own model. `categorize` sets a thread's category and `summarize` writes
 * its summary, or for a receipt or an invoice its payment details (`Thread.payment`): both on every inbox's mail, by
 * themselves. `draft` (since 0.4.0) writes an answer, only when a person asks for one (docs/contract-drafting.md), so
 * it never appears on a thread or an action.
 */
export type AiJob = "categorize" | "summarize" | "draft";
export const AI_JOBS = ["categorize", "summarize", "draft"] as const;

/**
 * A service whose one key reaches several providers' models. Model ids are "provider/model". On Vercel's AI Gateway
 * categorizing runs on a decision model; OpenRouter (since 0.2.0) reaches language models, which do every job.
 */
export type AiGateway = "vercel" | "openrouter";
export const AI_GATEWAYS = ["vercel", "openrouter"] as const;

/** A provider whose own key reaches only its own models. Model ids are the provider's own. */
export type AiProvider = "openai" | "anthropic";
export const AI_PROVIDERS = ["openai", "anthropic"] as const;

/**
 * How the server reaches models, without anything secret, so a form can show it again. A later revision adds a kind
 * for signing in with a provider instead of a key; these two stay as they are.
 */
export type AiConnection =
  | { kind: "gateway"; gateway: AiGateway }
  | { kind: "direct"; provider: AiProvider };

/**
 * What a person gives to set the AI up, in the shape of `AiConnection` plus the key. Stored encrypted like mailbox
 * credentials. Never returned by any route, never shown to an agent, never written to a log.
 */
export type AiCredentials =
  | { kind: "gateway"; gateway: AiGateway; apiKey: string }
  | { kind: "direct"; provider: AiProvider; apiKey: string };

/** A model to choose for a job: its id, as the service names it, and the name people know it by. */
export interface AiModelChoice {
  model: string;
  /** "GPT-6.1 Terra". */
  name: string;
}

/** One job's model. */
export interface AiJobSetting {
  job: AiJob;
  /**
   * The model the person chose, as the service names it, or null for the server's default. On Vercel's AI Gateway the
   * `categorize` job needs a decision model and the others a language model; a model that can't do its job fails the
   * test with `model_not_found` and words that say why.
   */
  model: string | null;
  /**
   * The model the server uses when `model` is null, for the current connection. The server chooses it and may change
   * it in a later version; it is shown to the person. Empty while no connection is set.
   */
  defaultModel: string;
  /**
   * Models to offer for this job on the current connection, the server's default first. Only `draft` has them (since
   * 0.6.0): the server knows which models write well. Any other model of the service may be named by its id too. Absent
   * for the other jobs, while no connection is set, and from an older server.
   */
  choices?: AiModelChoice[];
  /**
   * Why this job doesn't work, in words a person can act on, when that stops nothing else. Only `draft` has one: what
   * its last test or request ran into, gone once it answers or the settings change. Trouble with the other two jobs
   * stops all of the AI's work, so the status says it (`AiStatus`). Never a part of the key.
   */
  problem?: string;
}

/** The server's AI as the person set it up. Person only. */
export interface AiSettings {
  /** How models are reached. Absent until a person sets credentials. */
  connection?: AiConnection;
  /** Whether credentials are stored. The key itself is never returned. */
  credentialsSet: boolean;
  /** One per job, in the order of `AI_JOBS`. */
  jobs: AiJobSetting[];
  /**
   * The services this server takes a key for, in the order to offer them (`AI_SERVICE_CHOICES`): each with its name,
   * what its key reaches and the page where a person makes one. An interface that isn't built with core (the apps)
   * offers these and sends the chosen `connection` back with the key, so a service the server learns later needs no
   * new app. Since 0.2.0, and always sent since: a server that leaves it out is older, and takes the three services
   * of 0.1 (Vercel's AI Gateway, OpenAI, Anthropic).
   */
  services?: AiServiceChoice[];
  /** True while the person paused the AI: nothing is sent to the service, for any inbox. */
  paused: boolean;
  /**
   * The browser agent that opens a sender's unsubscribe page when nothing cheaper works (docs/contract.md,
   * "Unsubscribing"), without its key. Absent while none is set up. Optional, and apart from the AI's key: pausing the
   * AI doesn't stop it, and it never reads mail.
   */
  browserAgent?: BrowserAgentSettings;
  /** Rises with every change and may rise by more than one. Of two copies, keep the higher. */
  version: number;
}

/** A change to the settings. Person only. */
export interface AiSettingsPatch {
  /**
   * New credentials, which replace the stored ones whole, or null to remove them: removing the AI key is setting the
   * credentials to nothing, which stops all processing. Setting them is the person's consent to every inbox's mail,
   * now and later, going to that gateway or provider: an interface shows what is sent and to whom (`aiDisclosure`)
   * before it sends them, and again for another gateway or provider. Moving to another gateway or provider puts every
   * job back on the server's default model unless the same patch sets `models`. The server stores them without asking the service, then tests
   * them at once (see `AiStatus`), and answers only after that test has run.
   */
  credentials?: AiCredentials | null;
  /** A model id per job, as the service names it, or null for the server's default. */
  models?: Partial<Record<AiJob, string | null>>;
  paused?: boolean;
  /**
   * A browser agent's key, which replaces a stored one whole, or null to remove it. Setting it is the person's consent
   * to what `BROWSER_AGENT_DISCLOSURE` says, which an interface shows first. The server stores it, then tests it at
   * once with a request that starts nothing, and answers after that test.
   */
  browserAgent?: BrowserAgentCredentials | null;
}

/**
 * Whether the AI works. `not_set_up`: no credentials. `paused`: the person paused it. `working`: its last request was
 * answered. `key_refused`: the service refused the key. `model_not_found`: the service doesn't know a job's model, or
 * the model can't do that job (on Vercel's AI Gateway, categorizing needs a decision model), and `job` says which; `detail` says
 * why. `out_of_credit`: the account has no credit or reached its limit. `unavailable`: the service couldn't be reached
 * or failed for a while, which usually passes by itself.
 */
export type AiState =
  | "not_set_up"
  | "paused"
  | "working"
  | "key_refused"
  | "model_not_found"
  | "out_of_credit"
  | "unavailable";
export const AI_STATES = [
  "not_set_up",
  "paused",
  "working",
  "key_refused",
  "model_not_found",
  "out_of_credit",
  "unavailable",
] as const;

/** Whether the server's AI works, so an interface can say why there are no summaries. Anyone may read it. */
export interface AiStatus {
  state: AiState;
  /**
   * Why the state isn't `working`, in words a person can act on, for example the service's own message. It never
   * carries the key or any recognisable part of it, in any form (written out, in base64 or hexadecimal, spaced out or
   * broken up), and nor do events, logs or errors.
   */
  detail?: string;
  /** With `model_not_found`: the job whose model the service doesn't know. */
  job?: AiJob;
  /** When the server last processed a thread with the AI. */
  lastRunAt?: IsoTime;
  /**
   * How many threads the AI still has to process: every synced thread that isn't done or trashed and needs a category
   * or a summary, however old (the AI works through all synced mail; how far back that goes is the first sync's
   * window, `FirstSyncWindow`). Counted whatever the state, so an interface can say how much is held up.
   */
  pending: number;
  /** Rises with every change and may rise by more than one. Of two copies, keep the higher. */
  version: number;
}

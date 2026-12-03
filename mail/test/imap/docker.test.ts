/**
 * The provider contract and the IMAP scenarios against real servers in Docker: GreenMail and Dovecot,
 * pinned images, started here and removed afterwards. Without a working Docker the whole file is skipped
 * and says why. Set USUAL_MAIL_SKIP_DOCKER=1 to skip it on purpose.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createImapProvider } from "../../src/index.ts";
import { providerContract } from "../../src/testing/index.ts";
import { DOVECOT, DOVECOT_PASSWORD, GREENMAIL, dockerProblem, type Container } from "./docker.ts";
import { externalChangeScenarios } from "./scenarios.ts";

const problem = await dockerProblem();

if (problem) {
  test("IMAP against GreenMail and Dovecot in Docker", { skip: `Docker-backed IMAP tests skipped: ${problem}` }, () => {});
} else {
  for (const server of [GREENMAIL, DOVECOT]) {
    describe(server.name, () => {
      let container: Container | undefined;
      before(async () => {
        container = await server.start();
      });
      after(async () => {
        await container?.stop();
      });
      providerContract(server.name, () => server.harness(container!));
      externalChangeScenarios(server.name, (options) => server.harness(container!, options));
      if (server === DOVECOT) {
        test("a password sent in the clear is refused in words that say so, not as a wrong password", async () => {
          // Dovecot sees Docker's gateway, not this machine, so it takes no password without encryption on 31143.
          const login = { host: "127.0.0.1", port: container!.port(31143), secure: false, user: "clear@mail.example", password: DOVECOT_PASSWORD };
          const provider = createImapProvider({ imap: login, smtp: login });
          try {
            await assert.rejects(provider.verify(), /won't take a password sent without encryption \("Login is disabled"\)/);
          } finally {
            await provider.close();
          }
        });
      }
    });
  }
}

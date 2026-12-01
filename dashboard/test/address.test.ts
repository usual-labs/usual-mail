// The address to type into the apps (the owner's request of 2026-12-01: "show the mail server ip in the web dashboard.
// when user is setting up the app and tries to connect to the server, it might forget the ip or address there"): which
// address the dashboard offers, and where it shows it.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { serverAddress, type ServerWhere } from "../src/http/address.ts";
import { setup } from "./helpers.ts";

const at = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });
const network = (...addresses: string[]): ServerWhere["local"] => ({ reach: "network", addresses: () => addresses });

describe("which address the dashboard offers", () => {
  test("the host's public address wins, wherever the page was opened", () => {
    const where: ServerWhere = { publicUrl: "https://mail.example.org", local: network("192.168.1.20") };
    for (const url of ["http://127.0.0.1:8484/devices", "http://192.168.1.20:8484/", "https://other.example.net/"]) {
      const address = serverAddress(at(url), where);
      assert.equal(address.shared, "https://mail.example.org", url);
      assert.deepEqual(address.network, [], url);
      assert.equal(address.limit, null, url);
    }
    // Opened on the server's own machine, apps there can still use the address the page was opened at.
    assert.equal(serverAddress(at("http://localhost:8484/"), where).here, "http://localhost:8484");
  });

  test("without one, the address the page was opened at, when that isn't this machine's own", () => {
    assert.deepEqual(serverAddress(at("http://192.168.1.20:8484/devices"), {}), { shared: "http://192.168.1.20:8484", here: null, network: [], limit: null });
    assert.equal(serverAddress(at("https://mail.example.org/"), {}).shared, "https://mail.example.org");
    assert.equal(serverAddress(at("http://[fd00::5]:8484/"), {}).shared, "http://[fd00::5]:8484");
    // Behind a proxy that ends HTTPS: the address people use is https.
    assert.equal(serverAddress(at("http://mail.example.org/", { "x-forwarded-proto": "https" }), {}).shared, "https://mail.example.org");
    assert.equal(serverAddress(at("http://mail.example.org/", { "x-forwarded-proto": "https, http" }), {}).shared, "https://mail.example.org");
  });

  test("a public address on this machine isn't offered to other devices", () => {
    const address = serverAddress(at("http://127.0.0.1:8484/"), { publicUrl: "http://127.0.0.1:8484", local: { reach: "this-machine" } });
    assert.equal(address.shared, null);
    assert.equal(address.here, "http://127.0.0.1:8484");
    assert.equal(address.limit, "this-machine");
  });

  test("opened at localhost on a server that listens on its networks: each of the machine's addresses, with the port", () => {
    const address = serverAddress(at("http://127.0.0.1:9000/"), { local: network("192.168.1.20", "100.101.102.103", "10.0.0.7", "192.168.1.20") });
    assert.equal(address.shared, null);
    assert.equal(address.here, "http://127.0.0.1:9000");
    assert.deepEqual(address.network, [
      { url: "http://192.168.1.20:9000", tailscale: false },
      { url: "http://10.0.0.7:9000", tailscale: false },
      { url: "http://100.101.102.103:9000", tailscale: true },
    ]);
    assert.equal(address.limit, null);
    // On the default port, none is written.
    assert.deepEqual(serverAddress(at("http://localhost/"), { local: network("192.168.1.20") }).network, [{ url: "http://192.168.1.20", tailscale: false }]);
  });

  test("on no network at all, it says so", () => {
    const address = serverAddress(at("http://localhost:8484/"), { local: network() });
    assert.deepEqual(address.network, []);
    assert.equal(address.limit, "no-network");
  });

  test("listening on this machine only, or in a container, other devices get nothing to type, and are told why", () => {
    assert.deepEqual(serverAddress(at("http://127.0.0.1:8484/"), { local: { reach: "this-machine" } }), {
      shared: null,
      here: "http://127.0.0.1:8484",
      network: [],
      limit: "this-machine",
    });
    assert.equal(serverAddress(at("http://localhost:8484/"), { local: { reach: "container" } }).limit, "container");
    // Nothing known of the machine (a host that has none): only the address it was opened at.
    assert.deepEqual(serverAddress(at("http://localhost:8484/"), {}), { shared: null, here: "http://localhost:8484", network: [], limit: null });
  });

  test("a page opened over https on this machine offers no plain-http network addresses", () => {
    const address = serverAddress(at("https://localhost/"), { local: network("192.168.1.20") });
    assert.deepEqual(address.network, []);
    assert.equal(address.here, "https://localhost");
  });
});

describe("where the dashboard shows it", () => {
  const PUBLIC: ServerWhere = { publicUrl: "https://mail.example.org" };

  test("the code for an app comes with the address to type next to it, and a copy button", async () => {
    const app = setup({ where: PUBLIC });
    const body = await (await app.post("/devices/pair-app")).text();
    assert.match(body, /Server address/);
    assert.match(body, /Pairing code/);
    assert.match(body, /data-copy="https:\/\/mail\.example\.org"/);
    assert.ok(body.indexOf("mail.example.org") < body.indexOf('class="code"'), "the address comes before the code, as the app asks for them");
  });

  test("the code for an agent comes with the server's address and its connector's", async () => {
    const app = setup({ where: PUBLIC });
    const body = await (await app.post("/devices/pair-agent", { inboxIds: "inb_northwind" })).text();
    assert.match(body, /data-copy="https:\/\/mail\.example\.org"/);
    assert.match(body, /data-copy="https:\/\/mail\.example\.org\/mcp"/);
  });

  test("Devices and agents, and Home, show it", async () => {
    const app = setup({ where: PUBLIC });
    for (const path of ["/devices", "/"]) {
      const { body } = await app.page(path);
      assert.match(body, /Your server's address/, path);
      assert.match(body, /data-copy="https:\/\/mail\.example\.org"/, path);
    }
  });

  test("pages before signing in don't show it", async () => {
    const app = setup({ where: PUBLIC });
    for (const path of ["/sign-in", "/sign-in?with=code", "/forgot"]) {
      const { body } = await app.page(path, { token: null });
      assert.doesNotMatch(body, /mail\.example\.org/, path);
    }
  });

  test("at localhost on a server on the network: the network's addresses, for a phone on the same network", async () => {
    const app = setup({ origin: "http://localhost:8484", where: { local: network("192.168.1.20", "100.101.102.103") } });
    const { body } = await app.page("/devices");
    assert.match(body, /data-copy="http:\/\/192\.168\.1\.20:8484"/);
    assert.match(body, /data-copy="http:\/\/100\.101\.102\.103:8484"/);
    assert.match(body, /same Wi-Fi or network/);
    assert.match(body, /Tailscale/);
    assert.match(body, /data-copy="http:\/\/localhost:8484"/, "apps on this computer use the address the page was opened at");
  });

  test("at localhost on a server that listens on this machine only: a phone can't reach it, and the guide says what to do", async () => {
    const app = setup({ origin: "http://127.0.0.1:8484", where: { local: { reach: "this-machine" } } });
    const { body } = await app.page("/devices");
    assert.match(body, /data-copy="http:\/\/127\.0\.0\.1:8484"/);
    assert.match(body, /listens on this computer only/);
    assert.match(body, /href="https:\/\/github\.com\/usual-labs\/usual-mail\/blob\/main\/docs\/self-hosting\.md#3-who-can-reach-it"/);
  });

  test("in a container opened at localhost: what a phone needs instead", async () => {
    const app = setup({ origin: "http://127.0.0.1:8484", where: { local: { reach: "container" } } });
    const { body } = await app.page("/devices");
    assert.match(body, /container/);
    assert.match(body, /port 8484/);
  });
});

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

  test("only addresses the app takes over plain http: never a public one, so a phone is told it needs HTTPS (the review of 2026-12-01)", () => {
    // The app refuses plain http to a public host (ServerAddress.insecureHTTP): a VPS opened over an SSH tunnel.
    const vps = serverAddress(at("http://127.0.0.1:8484/"), { local: network("203.0.113.7") });
    assert.deepEqual(vps.network, []);
    assert.equal(vps.limit, "public");
    // Of a mix, the private ones; IPv6 and names as the app's own rule takes them.
    const mixed = serverAddress(at("http://127.0.0.1:8484/"), {
      local: network("203.0.113.7", "192.168.1.20", "172.20.0.4", "10.1.2.3", "172.32.0.1", "[fd00::20]", "[2001:db8::5]", "nas.local", "nas", "mail.example.org"),
    });
    assert.deepEqual(mixed.network.map((line) => line.url), [
      "http://192.168.1.20:8484", "http://172.20.0.4:8484", "http://10.1.2.3:8484", "http://[fd00::20]:8484", "http://nas.local:8484", "http://nas:8484",
    ]);
    assert.equal(mixed.limit, null);
    // A name with dots that isn't a local one is public too.
    const named = serverAddress(at("http://127.0.0.1:8484/"), { local: network("mail.example.org") });
    assert.deepEqual([named.network, named.limit], [[], "public"]);
  });

  test("172.16.0.0/12 exactly: 172.15 and 172.32 are public, so neither is offered (the re-check of 2026-12-01)", () => {
    const address = serverAddress(at("http://127.0.0.1:8484/"), { local: network("172.15.255.1", "172.16.0.1", "172.31.255.1", "172.32.0.1") });
    assert.deepEqual(address.network.map((line) => line.url), ["http://172.16.0.1:8484", "http://172.31.255.1:8484"]);
  });

  test("an address is offered as the app reads it: without a final dot, IPv6 in brackets, each once (the re-check of 2026-12-01)", () => {
    // The app refuses `nas.local.` and `10.1.2.3.` over plain http, and `fd00::20` unbracketed isn't an address.
    const address = serverAddress(at("http://127.0.0.1:8484/"), {
      local: network("nas.local.", "10.1.2.3.", "NAS.local", "fd00::20", "[fd00::20]", "fd7a:115c:a1e0::5", "100.101.102.103."),
    });
    assert.deepEqual(address.network, [
      { url: "http://nas.local:8484", tailscale: false },
      { url: "http://10.1.2.3:8484", tailscale: false },
      { url: "http://[fd00::20]:8484", tailscale: false },
      { url: "http://[fd7a:115c:a1e0::5]:8484", tailscale: true },
      { url: "http://100.101.102.103:8484", tailscale: true },
    ]);
  });

  test("a link-local address alone isn't called public: it's link-local, and a phone can't use it (the re-check of 2026-12-01)", () => {
    for (const host of ["169.254.10.20", "[fe80::1]", "fe80::1", "[febf::1]"]) {
      const address = serverAddress(at("http://127.0.0.1:8484/"), { local: network(host) });
      assert.deepEqual([address.network, address.limit], [[], "link-local"], host);
    }
    // Not link-local: fe8 alone is another group, and fec0 is past the range; with a public one it's the public words.
    for (const host of ["[fe8::1]", "[fec0::1]", "169.255.0.1"]) assert.equal(serverAddress(at("http://127.0.0.1:8484/"), { local: network(host) }).limit, "public", host);
    assert.equal(serverAddress(at("http://127.0.0.1:8484/"), { local: network("169.254.10.20", "203.0.113.7") }).limit, "public");
  });

  test("Tailscale's range is 100.64.0.0/10 exactly: 100.63 and 100.128 are public, so neither is offered", () => {
    const address = serverAddress(at("http://127.0.0.1:8484/"), {
      local: network("100.63.1.1", "100.128.0.1", "100.64.0.1", "100.127.255.1", "laptop.tail1234.ts.net", "[fd7a:115c:a1e0::5]"),
    });
    assert.deepEqual(address.network, [
      { url: "http://100.64.0.1:8484", tailscale: true },
      { url: "http://100.127.255.1:8484", tailscale: true },
      { url: "http://laptop.tail1234.ts.net:8484", tailscale: true },
      { url: "http://[fd7a:115c:a1e0::5]:8484", tailscale: true },
    ]);
  });

  test("this machine by any of its names: 127.0.0.0/8, IPv4-mapped, a trailing dot, the any-address", () => {
    for (const url of ["http://127.0.0.2:8484/", "http://[::ffff:127.0.0.1]:8484/", "http://localhost.:8484/", "http://LOCALHOST:8484/", "http://0.0.0.0:8484/", "http://[::]:8484/", "http://app.localhost:8484/"]) {
      const address = serverAddress(at(url), { local: { reach: "this-machine" } });
      assert.equal(address.shared, null, url);
      assert.equal(address.limit, "this-machine", url);
      // For the app on this computer: as the page was opened only when the app takes that name, else localhost.
      const plain = /^http:\/\/(127\.0\.0\.2|localhost)(?=:)/.exec(url)?.[1];
      assert.equal(address.here, `http://${plain ?? "localhost"}:8484`, url);
    }
    assert.equal(serverAddress(at("http://[::1]:8484/"), { local: { reach: "this-machine" } }).here, "http://[::1]:8484");
    assert.equal(serverAddress(at("http://127.0.0.1/"), { local: { reach: "this-machine" } }).here, "http://127.0.0.1");
    // A public address naming this machine isn't offered either.
    assert.equal(serverAddress(at("http://192.168.1.20:8484/"), { publicUrl: "http://127.1.2.3:8484" }).shared, "http://192.168.1.20:8484");
  });

  test("a proxy's https makes no https out of this machine's own address", () => {
    const address = serverAddress(at("http://127.0.0.1:8484/", { "x-forwarded-proto": "https" }), { local: { reach: "this-machine" } });
    assert.equal(address.here, "http://127.0.0.1:8484");
  });

  test("a page opened over https on this machine offers no plain-http network addresses", () => {
    const address = serverAddress(at("https://localhost/"), { local: network("192.168.1.20") });
    assert.deepEqual(address.network, []);
    assert.equal(address.here, "https://localhost");
  });
});

describe("where the dashboard shows it", () => {
  const PUBLIC: ServerWhere = { publicUrl: "https://mail.example.org" };

  test("every Copy button starts hidden, for the script to show: without scripts, a click selects the address", async () => {
    const app = setup({ origin: "http://localhost:8484", where: { local: network("192.168.1.20", "100.101.102.103") } });
    for (const body of [(await app.page("/devices")).body, (await app.page("/")).body, await (await app.post("/devices/pair-app")).text()]) {
      const buttons = [...body.matchAll(/<button class="button copy"[^>]*>/g)].map((m) => m[0]);
      assert.ok(buttons.length > 0);
      for (const button of buttons) assert.match(button, /\shidden>$/, button);
      assert.match(body, /class="address[^"]*" id="[^"]+"/);
    }
  });

  test("a machine on a public address alone: a phone needs HTTPS, and the guide says how", async () => {
    const app = setup({ origin: "http://127.0.0.1:8484", where: { local: network("203.0.113.7") } });
    const { body } = await app.page("/devices");
    assert.doesNotMatch(body, /203\.0\.113\.7/);
    assert.match(body, /only over HTTPS/);
    assert.match(body, /#3-who-can-reach-it/);
  });

  test("a server listening on a link-local address alone says so, rather than calling it public", async () => {
    const app = setup({ origin: "http://127.0.0.1:8484", where: { local: network("169.254.10.20") } });
    const { body } = await app.page("/devices");
    assert.doesNotMatch(body, /169\.254\.10\.20/);
    assert.doesNotMatch(body, /public ones/);
    assert.match(body, /link-local/);
    assert.match(body, /#3-who-can-reach-it/);
  });

  test("the note on plain http is for the local network: over Tailscale the app takes the password", async () => {
    const tailnet = setup({ origin: "http://localhost:8484", where: { local: network("100.101.102.103") } });
    assert.doesNotMatch((await tailnet.page("/devices")).body, /pairs with a code/);
    const both = setup({ origin: "http://localhost:8484", where: { local: network("192.168.1.20", "100.101.102.103") } });
    assert.match((await both.page("/devices")).body, /On your local network, over plain http, the app pairs with a code rather than your password; over Tailscale it takes the password/);
  });

  test("the code for an app comes with the address to type next to it, and a copy button", async () => {
    const app = setup({ where: PUBLIC });
    const body = await (await app.post("/devices/pair-app")).text();
    assert.match(body, /Server address/);
    assert.match(body, /Pairing code/);
    assert.match(body, /data-copy="https:\/\/mail\.example\.org"/);
    assert.ok(body.indexOf("mail.example.org") < body.indexOf('class="code"'), "the address comes before the code, as the app asks for them");
  });

  test("the code for an app also comes as a pairing link: a QR code of it for a phone, and a link for the app on this Mac", async () => {
    const app = setup({ where: PUBLIC });
    const body = await (await app.post("/devices/pair-app")).text();
    const link = `usualmail://pair?server=${encodeURIComponent("https://mail.example.org")}&amp;code=CODE-0003`;
    assert.match(body, /<svg class="qr" viewBox="0 0 \d+ \d+" role="img" aria-label="A QR code that opens the Usual Mail app with this server&#39;s address and code"/);
    assert.match(body, /<path d="(M\d+ \d+h\d+v1h-\d+z)+" fill="#000000"\/>/);
    assert.ok(body.includes(`href="${link}">Open in the Usual Mail app on this Mac</a>`), "the link carries the shared address and the code");
    assert.doesNotMatch(body, /style=/, "no style attribute: the policy refuses them");
  });

  test("on a server's own machine the QR code carries the address a phone reaches (Tailscale's first), and the Mac link this machine's", async () => {
    const app = setup({ origin: "http://localhost:8484", where: { local: network("192.168.1.20", "100.101.102.103") } });
    const body = await (await app.post("/devices/pair-app")).text();
    assert.ok(body.includes(`href="usualmail://pair?server=${encodeURIComponent("http://localhost:8484")}&amp;code=CODE-0003"`));
    assert.match(body, /<svg class="qr"/);
    const alone = setup({ origin: "http://localhost:8484", where: { local: { reach: "this-machine" } } });
    const lonely = await (await alone.post("/devices/pair-app")).text();
    assert.doesNotMatch(lonely, /<svg class="qr"/, "no phone reaches a server on this machine only");
    assert.match(lonely, /Open in the Usual Mail app on this Mac/);
  });

  test("the code for an agent comes with the server's address and its connector's", async () => {
    const app = setup({ where: PUBLIC });
    const body = await (await app.post("/devices/pair-agent", { inboxIds: "inb_northwind" })).text();
    assert.match(body, /data-copy="https:\/\/mail\.example\.org"/);
    assert.match(body, /data-copy="https:\/\/mail\.example\.org\/mcp"/);
    assert.doesNotMatch(body, /usualmail:\/\/|<svg class="qr"/, "an agent's code is never an app link");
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

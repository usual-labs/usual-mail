// Where the Node server is, for the address its dashboard offers to type into the apps (src/node/where.ts).
import assert from "node:assert/strict";
import type { NetworkInterfaceInfo } from "node:os";
import { test } from "node:test";
import { readConfig } from "../src/node/config.ts";
import { machineAddresses, serverWhere } from "../src/node/where.ts";

const v4 = (address: string, internal = false): NetworkInterfaceInfo =>
  ({ address, netmask: "255.255.255.0", family: "IPv4", mac: "00:00:00:00:00:00", internal, cidr: `${address}/24` }) as NetworkInterfaceInfo;
const v6 = (address: string): NetworkInterfaceInfo =>
  ({ address, netmask: "ffff:ffff:ffff:ffff::", family: "IPv6", mac: "00:00:00:00:00:00", internal: false, cidr: `${address}/64`, scopeid: 0 }) as NetworkInterfaceInfo;

const MACHINE = {
  lo0: [v4("127.0.0.1", true)],
  en0: [v4("192.168.1.20"), v6("fe80::1"), v6("fd00::20")],
  utun4: [v4("100.101.102.103")],
  en5: [v4("169.254.10.2")],
  docker0: [v4("172.17.0.1")],
  "br-1a2b3c": [v4("172.18.0.1")],
  bridge100: [v4("192.168.64.1")],
  veth9: [v4("10.200.0.1")],
};

test("the machine's addresses on its networks: IPv4, not loopback, link-local or a container's or virtual machine's bridge", () => {
  assert.deepEqual(machineAddresses(MACHINE), ["192.168.1.20", "100.101.102.103"]);
  assert.deepEqual(machineAddresses({}), []);
});

test("on every address, the machine's addresses, read each time a page asks", () => {
  let reads = 0;
  const where = serverWhere(readConfig(["--host", "0.0.0.0"], {}), {}, () => {
    reads += 1;
    return MACHINE;
  });
  assert.equal(where.local?.reach, "network");
  assert.equal(reads, 0, "nothing is read until a page asks");
  assert.deepEqual(where.local?.reach === "network" && where.local.addresses(), ["192.168.1.20", "100.101.102.103"]);
  assert.equal(reads, 1);
  assert.equal(serverWhere(readConfig(["--host", "::"], {}), {}, () => MACHINE).local?.reach, "network");
});

test("on one address of its own, that one; on this machine only, none", () => {
  const one = serverWhere(readConfig(["--host", "100.101.102.103"], {}), {}, () => MACHINE);
  assert.deepEqual(one.local?.reach === "network" && one.local.addresses(), ["100.101.102.103"]);
  const six = serverWhere(readConfig(["--host", "fd00::20"], {}), {}, () => MACHINE);
  assert.deepEqual(six.local?.reach === "network" && six.local.addresses(), ["[fd00::20]"], "IPv6 as a URL writes it");
  for (const host of ["127.0.0.1", "::1", "localhost", "127.0.0.2"]) {
    assert.deepEqual(serverWhere(readConfig(["--host", host], {}), {}, () => MACHINE).local, { reach: "this-machine" }, host);
  }
  // The default.
  assert.deepEqual(serverWhere(readConfig([], {}), {}, () => MACHINE).local, { reach: "this-machine" });
});

test("the listen address is read as a URL writes it: any case, a final dot, IPv6's long forms (the review of 2026-12-01)", () => {
  for (const host of ["LOCALHOST", "localhost.", "Localhost", "0:0:0:0:0:0:0:1", "[::1]", "::ffff:127.0.0.1", "127.1"]) {
    assert.deepEqual(serverWhere({ host, publicUrl: null }, {}, () => MACHINE).local, { reach: "this-machine" }, host);
  }
  for (const host of ["0:0:0:0:0:0:0:0", "[::]", "0.0.0.0"]) {
    assert.equal(serverWhere({ host, publicUrl: null }, {}, () => MACHINE).local?.reach, "network", host);
  }
  const one = serverWhere({ host: "FD00:0:0:0:0:0:0:20", publicUrl: null }, {}, () => MACHINE);
  assert.deepEqual(one.local?.reach === "network" && one.local.addresses(), ["[fd00::20]"]);
  const named = serverWhere({ host: "NAS.local.", publicUrl: null }, {}, () => MACHINE);
  assert.deepEqual(named.local?.reach === "network" && named.local.addresses(), ["nas.local"]);
});

test("in the image, the container's addresses aren't offered, whatever it listens on", () => {
  const where = serverWhere(readConfig([], { USUAL_MAIL_HOST: "0.0.0.0" }), { USUAL_MAIL_CONTAINER: "1" }, () => MACHINE);
  assert.deepEqual(where.local, { reach: "container" });
});

test("the host's public address goes with it", () => {
  const where = serverWhere(readConfig(["--host", "0.0.0.0", "--public-url", "https://mail.example.org/"], {}), {}, () => MACHINE);
  assert.equal(where.publicUrl, "https://mail.example.org");
  assert.equal(serverWhere(readConfig([], {}), {}).publicUrl, null);
});

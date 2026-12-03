#!/bin/sh
# Sets up a new Usual Mail server on Cloudflare in one go, from a checkout of this repository (since 0.2.0;
# docs/self-hosting.md, "On Cloudflare"). It makes the two secrets the server should have from its first request (the
# key that seals mailbox credentials, and a set-up code), deploys the Worker with them in the same step, and prints
# the set-up link that claims the server. Nothing is kept on this computer but what it prints.
#
# Needs Node 22.18 or newer and a Cloudflare account on Workers Paid, signed in with `npx wrangler login`.
#
# Usage: sh deploy/cloudflare/setup.sh [worker-name]     (default name: usual-mail)
#
# A name that already exists is refused, so a server in use never gets new secrets: update one with
# `npx wrangler deploy --name <its name>` instead.
set -eu
cd "$(dirname "$0")/../.."

name="${1:-usual-mail}"
case "$name" in
  *[!a-z0-9-]* | -* | *- | "") echo "The Worker's name is lower-case letters, digits and dashes, like usual-mail." >&2; exit 64 ;;
esac

if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)'; then
  echo "This needs Node 22.18 or newer (node --version says $(node --version))." >&2
  exit 69
fi

echo "Installing what the deploy needs (npm ci)…"
npm ci --no-audit --no-fund --loglevel=error

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT INT TERM

if ! npx wrangler whoami >/dev/null 2>&1; then
  echo "Sign in to Cloudflare first: npx wrangler login" >&2
  exit 77
fi

# Refuse a name in use: its secrets would be replaced, and a new sealing key would strand its inboxes. Only Cloudflare's
# own "does not exist" (code 10007) counts as free; any other failure (the network, several accounts) stops here.
set +e
npx wrangler deployments list --name "$name" > "$work/check.log" 2>&1
listed=$?
set -e
if [ "$listed" -eq 0 ]; then
  echo "A Worker named $name exists already. Pick another name, or update it with: npx wrangler deploy --name $name" >&2
  exit 73
fi
if ! grep -q 'code: 10007' "$work/check.log"; then
  echo "Couldn't check whether a Worker named $name exists, so nothing was deployed. Wrangler said:" >&2
  cat "$work/check.log" >&2
  exit 75
fi

secret_key="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64"))')"
setup_code="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(16).toString("hex"))')"

umask 077
printf '{"USUAL_MAIL_SECRET_KEY":"%s","USUAL_MAIL_SETUP_CODE":"%s"}\n' "$secret_key" "$setup_code" > "$work/secrets.json"

echo "Deploying the Worker $name with its two secrets…"
# Its own exit status, not a pipe's: a failed deploy prints no set-up link for a Worker that doesn't exist.
set +e
npx wrangler deploy --name "$name" --secrets-file "$work/secrets.json" --message "usual-mail set-up" > "$work/deploy.log" 2>&1
deployed=$?
set -e
cat "$work/deploy.log"
if [ "$deployed" -ne 0 ]; then
  echo "The deploy failed, so nothing was set up. Its secrets were never shown; run the script again once it is fixed." >&2
  exit 1
fi

address="$(grep -Eo 'https://[A-Za-z0-9.-]+\.workers\.dev' "$work/deploy.log" | head -n 1 || true)"

echo
echo "Done. Your Usual Mail server is $name."
if [ -n "$address" ]; then
  echo "  Its address: $address"
  echo "  Set it up (works once, until someone owns it): $address/claim?code=$setup_code"
else
  echo "  Its address is shown in the Cloudflare dashboard, Workers & Pages, $name."
  echo "  Set it up at <that address>/claim with the set-up code $setup_code"
fi
echo
echo "Keep a copy of its sealing key somewhere safe, such as your password manager. It is a Worker secret already;"
echo "you need it again only to move the server's data elsewhere:"
echo "  $secret_key"
echo
echo "Next: open the set-up link, set your password, then connect Gmail from the dashboard's Gmail page."

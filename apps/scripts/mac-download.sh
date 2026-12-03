#!/bin/sh
# Builds the Mac app for download outside the App Store (since 0.2.0): archived in Release, signed with the team's
# Developer ID, notarized by Apple, the ticket stapled, and zipped as build/Download/UsualMail-<version>.zip with its
# SHA-256 beside it, ready for a GitHub release and the Homebrew cask (usual-labs/homebrew-tap, Casks/usual-mail.rb).
#
# Needs: Xcode signed in to the team (Settings > Accounts), the team's "Developer ID Application" certificate in this
# Mac's keychain, and an App Store Connect API key that may notarize (the Developer role or higher), given as
#   ASC_KEY_PATH=/path/to/AuthKey_XXXXXXXXXX.p8 ASC_KEY_ID=XXXXXXXXXX ASC_ISSUER_ID=<uuid>
# Never printed, never kept: notarytool reads the key file itself.
#
# Usage: DEVELOPMENT_TEAM=ABCDE12345 ASC_KEY_PATH=… ASC_KEY_ID=… ASC_ISSUER_ID=… scripts/mac-download.sh
#
# BUNDLE_ID_PREFIX (default labs.usual) is the reverse-DNS prefix of the bundle ID.
set -eu
cd "$(dirname "$0")/.."
. scripts/mac-signing.sh

team="${DEVELOPMENT_TEAM:?Set DEVELOPMENT_TEAM to your team ID.}"
key="${ASC_KEY_PATH:?Set ASC_KEY_PATH to the App Store Connect API key file.}"
key_id="${ASC_KEY_ID:?Set ASC_KEY_ID.}"
issuer="${ASC_ISSUER_ID:?Set ASC_ISSUER_ID.}"
prefix="${BUNDLE_ID_PREFIX:-labs.usual}"
version=$(sed -n 's/^MARKETING_VERSION = //p' Config/Shared.xcconfig)
build=$(date -u +%Y%m%d%H%M)
out=build/Download
archive="$out/UsualMail-download.xcarchive"
rm -rf "$out"
mkdir -p "$out"

echo "Usual Mail $version ($build) for download"
xcodebuild archive -quiet -project UsualMail.xcodeproj -scheme UsualMail -configuration Release \
    -destination 'generic/platform=macOS' -archivePath "$archive" -allowProvisioningUpdates \
    CODE_SIGN_STYLE=Automatic CODE_SIGN_IDENTITY='Apple Development' \
    DEVELOPMENT_TEAM="$team" BUNDLE_ID_PREFIX="$prefix" \
    MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$build"
# The resource bundles' development signatures come off before the export, as for TestFlight (mac-signing.sh).
unsign_resource_bundles "$archive/Products/Applications/UsualMail.app"

options="$out/ExportOptions.plist"
cat > "$options" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>developer-id</string>
  <key>teamID</key><string>$team</string>
  <key>signingStyle</key><string>automatic</string>
  <key>destination</key><string>export</string>
</dict>
</plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$out/app" -exportOptionsPlist "$options" -allowProvisioningUpdates

app="$out/app/UsualMail.app"
check_one_signer "$app"
case "$(signer "$app")" in
  "Developer ID Application:"*) ;;
  *) echo "That isn't a Developer ID, which a download outside the App Store needs." >&2; exit 1 ;;
esac

# Apple notarizes a zip of the app; the ticket is then stapled to the app itself, so it opens offline too.
ditto -c -k --keepParent "$app" "$out/notarize.zip"
xcrun notarytool submit "$out/notarize.zip" --key "$key" --key-id "$key_id" --issuer "$issuer" --wait
xcrun stapler staple "$app"
xcrun stapler validate "$app"
spctl --assess --type execute --verbose=2 "$app"

zip="UsualMail-$version.zip"
ditto -c -k --keepParent "$app" "$out/$zip"
# The checksum names the zip alone, so `shasum -c` checks it in whatever folder both were downloaded to.
(cd "$out" && shasum -a 256 "$zip" | tee "$zip.sha256")
rm -f "$out/notarize.zip"
echo "Ready: $out/$zip"

# The Mac app's signing chores, shared by testflight.sh --mac and mac-download.sh. Sourced, not run.

# Every Mach-O file (an executable, a library, a loadable bundle's code) under $1, one path a line, by what `file`
# reads in it rather than by where it sits.
machos() {
    find "$1" -type f | while IFS= read -r file; do
        case "$(file -b "$file")" in *Mach-O*) printf '%s\n' "$file" ;; esac
    done
}

# The first authority of $1's signature, such as "Apple Distribution: …" or "Developer ID Application: …".
signer() {
    codesign -dvv "$1" 2>&1 | sed -n 's/^Authority=//p' | head -n 1
}

# Xcode signs each Swift package's resource bundle (Contents/Resources/*.bundle) with the archive's development
# certificate, and an export re-signs only the app and code in the usual places (Frameworks, PlugIns and the like),
# never bundles under Resources: App Store Connect refuses those (ITMS-90284, 2026-11-25). They hold no code, so
# their own signatures come off in the archived app ($1) and the export's signature of the app seals them as plain
# resources.
unsign_resource_bundles() {
    for bundle in "$1"/Contents/Resources/*.bundle; do
        [ -d "$bundle" ] || continue
        if [ -e "$bundle/Contents/MacOS" ] ||
            /usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$bundle/Contents/Info.plist" >/dev/null 2>&1 ||
            [ -n "$(machos "$bundle")" ]; then
            echo "$bundle holds code, so its signature can't simply come off." >&2
            exit 1
        fi
        rm -rf "$bundle/Contents/_CodeSignature"
    done
}

# Fails unless every signature in the exported app ($1) is the app's own: each sealed bundle, and each Mach-O file
# wherever it sits, since a Mach-O file under Resources has no _CodeSignature folder and codesign --verify --deep
# doesn't look into bundles under Resources.
check_one_signer() {
    codesign --verify --deep --strict "$1"
    want=$(signer "$1")
    echo "The app is signed by $want."
    find "$1" -type d -name _CodeSignature | while IFS= read -r seal; do
        item=$(dirname "$seal")
        [ "$(basename "$item")" = Contents ] && item=$(dirname "$item")
        got=$(signer "$item")
        [ "$got" = "$want" ] || { echo "${item#"$1"/} is signed by ${got:-nobody}, not $want." >&2; exit 1; }
    done
    machos "$1" | while IFS= read -r binary; do
        got=$(signer "$binary")
        [ "$got" = "$want" ] || { echo "${binary#"$1"/} is code signed by ${got:-nobody}, not $want." >&2; exit 1; }
    done
}

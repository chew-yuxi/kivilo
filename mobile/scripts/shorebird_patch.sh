#!/usr/bin/env bash
set -euo pipefail

# Mandatory guardrail wrapper for Kivilo Shorebird OTA patches.
# Always validates env.json, passes -- --dart-define-from-file=<abs-path>,
# auto-loads Android Keychain upload signing, and verifies the compiled binary
# snapshot actually baked SUPABASE_URL and API_BASE (rolling back if missing).

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <android|ios> <release-version> [extra shorebird patch flags...]" >&2
  exit 64
fi

PLATFORM="$1"
RELEASE_VERSION="$2"
shift 2

if [ "$PLATFORM" != "android" ] && [ "$PLATFORM" != "ios" ]; then
  echo "Error: platform must be 'android' or 'ios' (got '$PLATFORM')." >&2
  exit 64
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$MOBILE_DIR"

ENV_FILE="${KIVILO_ENV_JSON:-$MOBILE_DIR/env.json}"
if [ ! -s "$ENV_FILE" ] && [ -s "/Users/liguro/projects/mobility/mobile/env.json" ]; then
  ENV_FILE="/Users/liguro/projects/mobility/mobile/env.json"
fi

if [ ! -s "$ENV_FILE" ]; then
  echo "Error: env.json not found ($ENV_FILE). Refusing to build unconfigured Shorebird patch." >&2
  exit 1
fi

ENV_FILE="$(node -e "console.log(require('path').resolve(process.argv[1]))" "$ENV_FILE")"

# Validate required build-time keys and extract ONLY public hosts for snapshot check (never print secrets).
HOSTS="$(node -e "
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'API_BASE']) {
  if (typeof cfg[key] !== 'string' || !cfg[key].trim()) {
    console.error('Error: ' + key + ' missing or empty in ' + process.argv[1]);
    process.exit(1);
  }
}
const supaHost = new URL(cfg.SUPABASE_URL).hostname;
const apiHost = new URL(cfg.API_BASE).hostname;
if (!supaHost || !apiHost) {
  console.error('Error: invalid SUPABASE_URL or API_BASE host in ' + process.argv[1]);
  process.exit(1);
}
console.log(supaHost + ' ' + apiHost);
" "$ENV_FILE")"

SUPA_HOST="${HOSTS%% *}"
API_HOST="${HOSTS#* }"

if [ -f "$HOME/.config/kivilo/shorebird.env" ]; then
  # shellcheck disable=SC1090
  source "$HOME/.config/kivilo/shorebird.env"
fi

if [ -z "${SHOREBIRD_TOKEN:-}" ]; then
  echo "Error: SHOREBIRD_TOKEN is unset (source ~/.config/kivilo/shorebird.env)." >&2
  exit 1
fi

if [ "$PLATFORM" = "android" ]; then
  if [ -z "${KIVILO_UPLOAD_KEYSTORE:-}" ] || [ -z "${KIVILO_UPLOAD_STORE_PASSWORD:-}" ]; then
    pw="$(security find-generic-password -s one.kivilo.kivilo.upload-signing -a kivilo-android-upload -w)"
    export KIVILO_UPLOAD_KEYSTORE="$HOME/.android/kivilo-upload.jks"
    export KIVILO_UPLOAD_KEY_ALIAS="kivilo-upload"
    export KIVILO_UPLOAD_STORE_PASSWORD="$pw"
    export KIVILO_UPLOAD_KEY_PASSWORD="$pw"
  fi
fi

# Split flags cleanly so callers cannot accidentally drop `-- --dart-define-from-file=...`.
HAS_TRACK=0
for arg in "$@"; do
  if [ "$arg" = "--" ] || [[ "$arg" == --dart-define* ]]; then
    echo "Error: do not pass '--' or '--dart-define*' directly; this script manages env.json defines." >&2
    exit 64
  fi
  if [[ "$arg" == --track* ]]; then
    HAS_TRACK=1
  fi
done

CMD=(shorebird patch "$PLATFORM" "--release-version=$RELEASE_VERSION")
if [ "$HAS_TRACK" -eq 0 ]; then
  CMD+=("--track=stable")
fi
if [ "$#" -gt 0 ]; then
  CMD+=("$@")
fi
CMD+=(-- "--dart-define-from-file=$ENV_FILE")

echo "Running: ${CMD[*]}"
"${CMD[@]}"

# Verify the compiled Dart AOT snapshot baked both Supabase and API hosts before celebrating.
if [ "$PLATFORM" = "android" ]; then
  AAB_PATH="$MOBILE_DIR/build/app/outputs/bundle/release/app-release.aab"
  if [ ! -f "$AAB_PATH" ]; then
    echo "Error: expected AAB not found at $AAB_PATH" >&2
    exit 1
  fi
  TMP_BIN="$(mktemp)"
  trap 'rm -f "$TMP_BIN"' EXIT
  unzip -p "$AAB_PATH" base/lib/arm64-v8a/libapp.so > "$TMP_BIN"
  if ! LC_ALL=C grep -Fqa "$API_HOST" "$TMP_BIN" || \
     ! LC_ALL=C grep -Fqa "$SUPA_HOST" "$TMP_BIN"; then
    echo "CRITICAL: Compiled Android libapp.so is missing '$API_HOST' or '$SUPA_HOST'! Rolling back latest patch..." >&2
    LATEST_NUM="$(shorebird patches list --release-version="$RELEASE_VERSION" --json | node -e "const ps=JSON.parse(require('fs').readFileSync(0,'utf8')).data.patches.filter(p=>p.platform==='android'&&!p.is_rolled_back); console.log(ps.length ? ps[ps.length-1].number : '')")"
    if [ -n "$LATEST_NUM" ]; then
      shorebird patches rollback --release-version="$RELEASE_VERSION" --patch-number="$LATEST_NUM" --platforms=android --json || true
    fi
    exit 1
  fi
  rm -f "$TMP_BIN"
  echo "Verified Android AOT snapshot embeds $API_HOST and $SUPA_HOST."
else
  APP_BIN="$MOBILE_DIR/build/ios/archive/Runner.xcarchive/Products/Applications/Runner.app/Frameworks/App.framework/App"
  if [ ! -f "$APP_BIN" ]; then
    echo "Error: expected iOS App binary not found at $APP_BIN" >&2
    exit 1
  fi
  if ! LC_ALL=C grep -Fqa "$API_HOST" "$APP_BIN" || \
     ! LC_ALL=C grep -Fqa "$SUPA_HOST" "$APP_BIN"; then
    echo "CRITICAL: Compiled iOS App.framework is missing '$API_HOST' or '$SUPA_HOST'! Rolling back latest patch..." >&2
    LATEST_NUM="$(shorebird patches list --release-version="$RELEASE_VERSION" --json | node -e "const ps=JSON.parse(require('fs').readFileSync(0,'utf8')).data.patches.filter(p=>p.platform==='ios'&&!p.is_rolled_back); console.log(ps.length ? ps[ps.length-1].number : '')")"
    if [ -n "$LATEST_NUM" ]; then
      shorebird patches rollback --release-version="$RELEASE_VERSION" --patch-number="$LATEST_NUM" --platforms=ios --json || true
    fi
    exit 1
  fi
  echo "Verified iOS AOT snapshot embeds $API_HOST and $SUPA_HOST."
fi

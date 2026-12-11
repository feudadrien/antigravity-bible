#!/usr/bin/env bash
set -euo pipefail

# Install Firebase CLI globally if not already available
if ! command -v firebase >/dev/null 2>&1; then
  npm install -g firebase-tools --no-fund --no-audit
fi

# Materialize Firebase service account JSON outside the repository when provided
if [ -n "${FIREBASE_SERVICE_ACCOUNT_JSON:-}" ]; then
  mkdir -p "$HOME/.config/firebase"
  chmod 700 "$HOME/.config/firebase"
  printf '%s' "$FIREBASE_SERVICE_ACCOUNT_JSON" > "$HOME/.config/firebase/service-account.json"
  chmod 600 "$HOME/.config/firebase/service-account.json"
fi

# Ensure non-interactive bash shells (via BASH_ENV) load ~/.bashrc exports
touch "$HOME/.bashrc"
sed -i '/case \$- in/,/esac/d' "$HOME/.bashrc" 2>/dev/null || true

if ! grep -qF '# Firebase service account auth (env-setup)' "$HOME/.bashrc"; then
  cat <<'EOF' >> "$HOME/.bashrc"

# Firebase service account auth (env-setup)
if [ -f "$HOME/.config/firebase/service-account.json" ]; then
  export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/firebase/service-account.json"
  case "${FIREBASE_TOKEN:-}" in
    \{*) unset FIREBASE_TOKEN ;;
  esac
fi
EOF
fi

if [ -f "package-lock.json" ]; then
  npm ci --no-fund --no-audit
elif [ -f "package.json" ]; then
  npm install --no-fund --no-audit
fi


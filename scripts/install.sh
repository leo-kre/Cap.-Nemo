#!/usr/bin/env bash
# Cap. Nemo installer (DRAFT.md Section 15). Idempotent; changes only what INSTALL.md lists.
#
#   ./scripts/install.sh --dry-run        show the planned changes, change nothing
#   ./scripts/install.sh --yes            install without questions (after the user agreed to the dry run)
#   ./scripts/install.sh --check          verify an installation
#   ./scripts/install.sh --uninstall      undo what the installer did (backups are kept)
# Options: --force-defaults (overwrite an existing model / defaultMode), --wrapper (launcher script),
#          --scan-history | --no-scan-history (answer the first-run question), --dev (no plugin install;
#          use claude --plugin-dir), --smoke (one cheap `claude -p` call to prove the mod loads).
#
# Exit codes: 0 ok · 2 preflight failed · 3 settings merge refused · 4 plugin install failed · 5 verification failed
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
ID="cap-nemo@cap-nemo"
MIN_VERSION="2.1.306"
CLAUDE_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
SETTINGS="$CLAUDE_DIR/settings.json"
STATE_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/cap-nemo"
RECORD="$STATE_DIR/install.json"
MERGE="$REPO/scripts/merge-settings.mjs"

DRY=0 YES=0 CHECK=0 UNINSTALL=0 FORCE=0 WRAPPER=0 DEV=0 SMOKE=0 SCAN=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY=1 ;;
    --yes) YES=1 ;;
    --check) CHECK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --force-defaults) FORCE=1 ;;
    --wrapper) WRAPPER=1 ;;
    --dev) DEV=1 ;;
    --smoke) SMOKE=1 ;;
    --scan-history) SCAN=yes ;;
    --no-scan-history) SCAN=no ;;
    -h|--help) sed -n 2,14p "$0"; exit 0 ;;
    *) echo "unknown option: $arg (see --help)"; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
fail() { local code="$1"; shift; say "FAILED: $*"; exit "$code"; }
interactive() { [ "$YES" -eq 0 ] && [ -t 0 ]; }
ask() { # ask "question" default(y|n) -> 0 for yes
  local q="$1" def="$2" reply
  if ! interactive; then [ "$def" = y ]; return; fi
  read -r -p "$q [$( [ "$def" = y ] && echo Y/n || echo y/N )] " reply || reply=""
  reply="${reply:-$def}"
  [[ "$reply" =~ ^[Yy] ]]
}
version_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]; }

# ---- 1. preflight -------------------------------------------------------------------
command -v claude >/dev/null || fail 2 "claude is not on PATH. Install Claude Code first."
CV="$(claude --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' | head -n1)"
version_ge "${CV:-0.0.0}" "$MIN_VERSION" || fail 2 "Claude Code $CV is older than $MIN_VERSION. Run: claude update"
command -v git >/dev/null || fail 2 "git is not on PATH."
command -v node >/dev/null || fail 2 "Node 18 or newer is needed for the settings merge."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || fail 2 "Node $NODE_MAJOR is older than 18."
mkdir -p "$CLAUDE_DIR" 2>/dev/null && [ -w "$CLAUDE_DIR" ] || fail 2 "$CLAUDE_DIR is not writable."
case "$(uname -s)" in Darwin|Linux) ;; *) say "warning: only macOS and Linux are tested" ;; esac
if command -v python3 >/dev/null && grep -q '"claude-reflect@' "$SETTINGS" 2>/dev/null; then
  say "note: the Python claude-reflect plugin is configured; its saved rules stay in your CLAUDE.md files and the first-run scan skips rules already there."
fi

# ---- --check ------------------------------------------------------------------------
check() {
  local ok=0
  claude plugin validate "$REPO" >/dev/null 2>&1 && say "pass  claude plugin validate" || { say "FAIL  claude plugin validate"; ok=5; }
  if [ "$DEV" -eq 0 ]; then
    if claude plugin list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s||"[]");const list=Array.isArray(j)?j:(j.plugins??[]);process.exit(list.some(p=>(p.id??p.name)==="cap-nemo@cap-nemo"||p.name==="cap-nemo")?0:1)})'; then
      say "pass  plugin installed"
    else say "FAIL  plugin not listed by claude plugin list"; ok=5; fi
  fi
  if node "$MERGE" check "$SETTINGS"; then say "pass  settings"; else say "FAIL  settings (see problems above)"; ok=5; fi
  if [ "$SMOKE" -eq 1 ]; then
    if (cd "$(mktemp -d)" && claude -p "/nemo status" --plugin-dir "$REPO" </dev/null 2>&1 | grep -q 'Cap. Nemo'); then say "pass  smoke: /nemo status answered"; else say "FAIL  smoke"; ok=5; fi
  fi
  return $ok
}
if [ "$CHECK" -eq 1 ]; then check; exit $?; fi

# ---- backups ------------------------------------------------------------------------
backup() {
  [ -f "$SETTINGS" ] || return 0
  BACKUP="$SETTINGS.cap-nemo.bak.$(date +%Y%m%d%H%M%S)"
  cp -p "$SETTINGS" "$BACKUP"
  ls -1t "$SETTINGS".cap-nemo.bak.* 2>/dev/null | tail -n +6 | while read -r old; do rm -f "$old"; done
}

# ---- --uninstall --------------------------------------------------------------------
if [ "$UNINSTALL" -eq 1 ]; then
  [ -f "$RECORD" ] || say "note: no install record at $RECORD; removing the entries the installer adds"
  if [ "$DRY" -eq 1 ]; then node "$MERGE" uninstall "$SETTINGS" "$RECORD" --dry-run; say "(dry run: nothing changed)"; exit 0; fi
  backup
  node "$MERGE" uninstall "$SETTINGS" "$RECORD" || fail 3 "settings merge refused; restore with: cp '${BACKUP:-}' '$SETTINGS'"
  if [ "$DEV" -eq 0 ]; then
    claude plugin uninstall "$ID" --scope user --keep-data >/dev/null 2>&1 || say "note: plugin was not installed"
    claude plugin marketplace remove cap-nemo >/dev/null 2>&1 || true
  fi
  rm -f "$RECORD"
  say "Uninstalled. Backup: ${BACKUP:-none}. Start a new Claude Code session."
  exit 0
fi

# ---- 2. conflicts ---------------------------------------------------------------------
CONFLICTS="$(node "$MERGE" conflicts "$SETTINGS")"
DISABLE=""
if [ -n "$CONFLICTS" ]; then
  say "Cap. Nemo replaces these enabled plugins (running both doubles every hook): ${CONFLICTS//,/, }"
  if [ "$YES" -eq 1 ] || ask "Disable them (they stay installed)?" y; then DISABLE="$CONFLICTS"; fi
fi

# ---- 9. history scan offer (first install only) -------------------------------------
if [ -z "$SCAN" ] && ! grep -q '"scanAnswered"' "$RECORD" 2>/dev/null; then
  if interactive; then
    if ask "Scan your past Claude Code sessions for corrections and turn them into rules? Nothing is saved without your approval." n; then SCAN=yes; else SCAN=no; fi
  fi
fi

FLAGS=()
[ "$FORCE" -eq 1 ] && FLAGS+=(--force-defaults)
[ -n "$DISABLE" ] && FLAGS+=(--disable "$DISABLE")
[ -n "$SCAN" ] && FLAGS+=(--scan "$SCAN")

# ---- --dry-run --------------------------------------------------------------------------
if [ "$DRY" -eq 1 ]; then
  say "Planned changes to $SETTINGS:"
  node "$MERGE" install "$SETTINGS" "$RECORD" "${FLAGS[@]+"${FLAGS[@]}"}" --dry-run || exit 3
  if [ "$DEV" -eq 0 ]; then
    say "Planned commands:"
    say "  claude plugin marketplace add $REPO   (or update, if added before)"
    say "  claude plugin install $ID --scope user"
  fi
  [ "$WRAPPER" -eq 1 ] && say "  write $STATE_DIR/claude-wrapper.sh (alias printed, rc files untouched)"
  say "(dry run: nothing changed)"
  exit 0
fi

# ---- 3./4. backup and merge ---------------------------------------------------------------
backup
mkdir -p "$STATE_DIR"
say "Settings ($SETTINGS):"
node "$MERGE" install "$SETTINGS" "$RECORD" "${FLAGS[@]+"${FLAGS[@]}"}" || fail 3 "settings merge refused; the file is untouched"

# ---- 5. plugin -------------------------------------------------------------------------
if [ "$DEV" -eq 0 ]; then
  if claude plugin marketplace list --json 2>/dev/null | grep -q '"cap-nemo"'; then
    claude plugin marketplace update cap-nemo >/dev/null 2>&1 || fail 4 "marketplace update failed; retry: claude plugin marketplace update cap-nemo"
  else
    claude plugin marketplace add "$REPO" >/dev/null 2>&1 || fail 4 "marketplace add failed; retry: claude plugin marketplace add '$REPO'"
  fi
  claude plugin install "$ID" --scope user >/dev/null 2>&1 || fail 4 "plugin install failed; retry: claude plugin install $ID --scope user"
fi

# ---- 15.1 #5: optional launcher -------------------------------------------------------------
if [ "$WRAPPER" -eq 1 ]; then
  cat > "$STATE_DIR/claude-wrapper.sh" <<'EOF'
#!/usr/bin/env bash
# Cap. Nemo launcher: starts Claude Code in plan mode on opusplan unless you pass your own.
args=("$@")
case " $* " in *" --permission-mode "*) ;; *) args=(--permission-mode plan "${args[@]}") ;; esac
case " $* " in *" --model "*) ;; *) args=(--model opusplan "${args[@]}") ;; esac
exec claude "${args[@]}"
EOF
  chmod +x "$STATE_DIR/claude-wrapper.sh"
  say "Launcher written. To use it, add this line to your shell rc yourself:"
  say "  alias claude='$STATE_DIR/claude-wrapper.sh'"
fi

# ---- 6. verify ---------------------------------------------------------------------------
say "Checks:"
check || fail 5 "verification failed; undo with: ./scripts/install.sh --uninstall"

# ---- 7. summary --------------------------------------------------------------------------
say ""
say "Cap. Nemo installed. Backup: ${BACKUP:-none (no settings file before)}."
say "History scan at the next session start: ${SCAN:-not asked}."
say "Start a new Claude Code session: the band shows 🎣; /nemo status and /nemo doctor confirm it."

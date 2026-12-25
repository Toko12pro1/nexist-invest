# Shared by the CI scripts in this folder and by .github/workflows/db-tests.yml.
# Source it from bash:  . supabase/tests/ci/lib.sh
#
# annotate <title> <message> prints a GitHub "::error" workflow command. Each one
# becomes a check-run annotation, which anyone can read on a public repository
# without logging in. GitHub keeps at most 10 error annotations per step, so the
# first 9 are printed as they come and everything after is folded into one
# final annotation by annotate_flush (call it once at the end of the step).

ANNOTATIONS=0
ANNOTATION_OVERFLOW=""

# Escape a message for a workflow command (%, CR and LF).
gh_escape() {
  local s=$1 pct='%' pct_enc='%25' cr=$'\r' lf=$'\n' lf_enc='%0A'
  s=${s//$pct/$pct_enc}
  s=${s//$cr/}
  s=${s//$lf/$lf_enc}
  printf '%s' "$s"
}

# Escape a property value (title): also ':' and ','.
gh_escape_prop() {
  local s colon=':' colon_enc='%3A' comma=',' comma_enc='%2C'
  s=$(gh_escape "$1")
  s=${s//$colon/$colon_enc}
  s=${s//$comma/$comma_enc}
  printf '%s' "$s"
}

annotate() {
  local title=$1 message=$2
  ANNOTATIONS=$((ANNOTATIONS + 1))
  if [ "$ANNOTATIONS" -le 9 ]; then
    printf '::error title=%s::%s\n' "$(gh_escape_prop "$title")" "$(gh_escape "$message")"
  else
    ANNOTATION_OVERFLOW+="[$title] $message"$'\n'
  fi
}

annotate_flush() {
  if [ -n "$ANNOTATION_OVERFLOW" ]; then
    printf '::error title=%s::%s\n' \
      "$(gh_escape_prop "$((ANNOTATIONS - 9)) more failures")" \
      "$(gh_escape "${ANNOTATION_OVERFLOW:0:20000}")"
    ANNOTATION_OVERFLOW=""
  fi
}

# Remove terminal colour codes from a log line.
strip_ansi() {
  sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g'
}

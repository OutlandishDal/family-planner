#!/usr/bin/env bash
# Sets up Wyze Bridge on an always-on Linux computer, for the planner's home cams.
# It asks for the Wyze sign-in here, in this window, and keeps it in .env on this computer only.
# It starts one new container and changes nothing else. Run it again to change the sign-in.
#   ./setup.sh          set up (or change the sign-in) and start
#   ./setup.sh check    say whether each camera gives a picture
#   ./setup.sh remove   stop and remove the container (the .env file stays)
set -euo pipefail
cd "$(dirname "$0")"
umask 077
say(){ printf '%s\n' "$*"; }
die(){ printf '\nPROBLEM: %s\n' "$*" >&2; exit 1; }
BASE=http://127.0.0.1:5080

command -v curl >/dev/null || die "curl is missing. Install it with:  sudo apt install curl"
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  die "Docker with Compose is missing. On Ubuntu, install it with:
  sudo NEEDRESTART_MODE=l apt install docker.io docker-compose-v2
(NEEDRESTART_MODE=l keeps the install from restarting other programs.) Then run this again."
fi
D=(docker); docker info >/dev/null 2>&1 || D=(sudo docker)
"${D[@]}" info >/dev/null || die "Docker is not running, or this user may not use it."

token(){ sed -n "s/^BRIDGE_API_TOKEN='\(.*\)'$/\1/p" .env; }
check(){
  [ -f .env ] || die "Not set up yet. Run ./setup.sh first."
  local t list names n code; t=$(token)
  # the code goes to curl on standard input, so it does not show in the process list
  api(){ printf 'header = "Authorization: Bearer %s"\n' "$t" | curl -sS -K - "$@"; }
  list=$(api -f -m 20 "$BASE/api/cameras") || die "The bridge does not answer. See: ${D[*]} logs planner-wyze-bridge"
  names=$(printf '%s' "$list" | grep -oE '"name": ?"[^"]*"' | sed 's/.*: *"//; s/"$//' | sort -u || true)
  [ -n "$names" ] || die "No cameras found. Check the sign-in: ${D[*]} logs planner-wyze-bridge"
  while read -r n; do
    code=$(api -o /dev/null -m 40 -w '%{http_code}' "$BASE/api/snapshot/$n" || true)
    if [ "$code" = 200 ]; then say "  OK          $n"; else say "  no picture  $n (answer $code)"; fi
  done <<<"$names"
}
case "${1:-}" in
  check) check; exit;;
  remove) "${D[@]}" compose down; say "Removed. The sign-in is still in $PWD/.env; delete that file too if you are done with it."; exit;;
  '') ;;
  *) die "Unknown option: $1";;
esac

# Never take a port that something else here is using.
if ! "${D[@]}" ps --format '{{.Names}}' | grep -qx planner-wyze-bridge; then
  command -v ss >/dev/null || die "ss is missing. Install it with:  sudo apt install iproute2"
  for p in 5080 5081 1984 8554 8889; do
    if ss -Hltun "sport = :$p" | grep -q .; then die "Port $p is already used by another program here. Nothing was changed."; fi
  done
fi

ask(){ # name, question, hidden?
  local v=''; while [ -z "$v" ]; do if [ -n "${3:-}" ]; then read -rsp "$2: " v; echo; else read -rp "$2: " v; fi; done
  case $v in *"'"*|*'\'*) die "This can't contain ' or \\ here. Change it in Wyze, or ask for help.";; esac
  printf -v "$1" '%s' "$v"; }
if [ -f .env ]; then read -rp "Already set up. Type y to enter the Wyze sign-in again: " again; else again=y; fi
if [ "$again" = y ]; then
  say "Get a free API key first: https://developer-api-console.wyze.com/#/apikey/view"
  ask em "Wyze email"; ask pw "Wyze password (does not show)" h; ask id "Wyze key ID"; ask key "Wyze API key (does not show)" h
  tok=''; [ -f .env ] && tok=$(token)
  rnd(){ od -An -N12 -tx1 /dev/urandom | tr -d ' \n'; }
  [ -n "$tok" ] || tok=$(rnd)
  { printf "WYZE_EMAIL='%s'\nWYZE_PASSWORD='%s'\nWYZE_API_ID='%s'\nWYZE_API_KEY='%s'\n" "$em" "$pw" "$id" "$key"
    printf "BRIDGE_API_TOKEN='%s'\nBRIDGE_USERNAME='planner'\nBRIDGE_PASSWORD='%s'\nSTREAM_AUTH='planner:%s'\n" "$tok" "$tok" "$(rnd)"; } > .env.new
  mv .env.new .env
fi
mkdir -p config media
"${D[@]}" compose pull
"${D[@]}" compose up -d
say "Starting. Looking for the cameras can take a minute..."
for _ in $(seq 30); do curl -sf -m 3 "$BASE/api/health" >/dev/null && break; sleep 2; done
sleep 20
ip=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' || true)
( check ) || true
far=$(tailscale ip -4 2>/dev/null | head -1 || true)
if command -v ufw >/dev/null && sudo ufw status 2>/dev/null | grep -q '^Status: active'; then
  say "
The firewall (ufw) is on here. If a camera gives no picture, or a TV in this house can't connect, allow the home network:
  sudo ufw allow from ${ip%.*}.0/24 to any port 5080 proto tcp
  sudo ufw allow proto udp from CAMERA-ADDRESS        (one for each camera)"
fi
say "
In the planner, on a phone or computer: Settings > Webcams and idle > Home cams > Set up
  Addresses:  ${ip:-THIS-COMPUTER}:5080${far:+, $far:5080}
  View code:  $(token)
Treat the view code like a password. Don't open port 5080 to the internet on the router."
[ -n "$far" ] || say "
To see the cams from another house or on a phone away from home, put Tailscale on this computer (see Home cams in the
README), then run ./setup.sh again and press Enter at the first question."

#!/bin/bash
# =============================================================================
# PropertyZentra — three-portal workflow verification (real HTTP, real auth, real DB)
# Run: bash scripts/portal-e2e-test.sh
# =============================================================================
set -u
BASE="http://localhost:3000"
J=/tmp/rq-jars
rm -rf "$J"; mkdir -p "$J"

PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1   (got: $2, want: $3)"; }
check() { # check <label> <actual> <expected>
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "$2" "$3"; fi
}

# login <jar> <email> <password>  — next-auth credentials flow with CSRF
login() {
  local jar="$1" email="$2" pass="$3"
  local csrf
  csrf=$(curl -s -c "$jar" "$BASE/api/auth/csrf" | python3 -c "import sys,json;print(json.load(sys.stdin)['csrfToken'])")
  curl -s -b "$jar" -c "$jar" -o /dev/null \
    -H "Content-Type: application/x-www-form-urlencoded" \
    --data-urlencode "csrfToken=$csrf" \
    --data-urlencode "email=$email" \
    --data-urlencode "password=$pass" \
    --data-urlencode "json=true" \
    "$BASE/api/auth/callback/credentials"
  curl -s -b "$jar" "$BASE/api/auth/session" | python3 -c "import sys,json
try:
  d=json.load(sys.stdin); print(d.get('user',{}).get('role','NONE'))
except Exception: print('NONE')"
}

code() { # code <jar> <method> <url> [json-body]
  local jar="$1" m="$2" url="$3" body="${4:-}"
  if [ -n "$body" ]; then
    curl -s -b "$jar" -o /tmp/rq-out.json -w "%{http_code}" -X "$m" \
      -H "Content-Type: application/json" -d "$body" "$BASE$url"
  else
    curl -s -b "$jar" -o /tmp/rq-out.json -w "%{http_code}" -X "$m" "$BASE$url"
  fi
}
out() { cat /tmp/rq-out.json; }

echo "=============================="
echo "0. Login all test accounts"
echo "=============================="
# reset the demo applicant to PENDING so the test is repeatable across runs
bun -e '
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
await db.user.update({
  where: { email: "hafiz.rahman@propnasional.my" },
  data: { agentStatus: "PENDING", role: "USER", agentReviewNote: null },
});
await db.$disconnect();
' >/dev/null 2>&1
R=$(login "$J/admin.jar" "admin@propertyzentra.my" "Admin123!")
check "admin login -> ADMIN" "$R" "ADMIN"
R=$(login "$J/agent.jar" "sarah.lim@propertyzentra.my" "Agent123!")
check "agent login -> AGENT" "$R" "AGENT"
R=$(login "$J/user.jar" "user@propertyzentra.my" "User123!")
check "user login -> USER" "$R" "USER"
R=$(login "$J/pending.jar" "hafiz.rahman@propnasional.my" "Agent123!")
check "pending-agent login -> USER" "$R" "USER"

echo ""
echo "=============================="
echo "1. Unauthorized access blocked"
echo "=============================="
R=$(code "$J/anon.jar" GET "/api/agent/listings");              check "anon GET agent listings -> 401" "$R" "401"
R=$(code "$J/user.jar" GET "/api/agent/listings");              check "USER GET agent listings -> 403" "$R" "403"
R=$(code "$J/pending.jar" GET "/api/agent/listings");           check "PENDING applicant GET agent listings -> 403" "$R" "403"
R=$(code "$J/agent.jar" GET "/api/admin/users");                check "AGENT GET admin users -> 403" "$R" "403"
R=$(code "$J/user.jar" GET "/api/admin/users");                 check "USER GET admin users -> 403" "$R" "403"
R=$(code "$J/anon.jar" GET "/api/admin/enquiries");             check "anon GET admin enquiries -> 401" "$R" "401"
R=$(code "$J/agent.jar" PATCH "/api/admin/agents/x" '{"action":"approve"}'); check "AGENT approve agent -> 403" "$R" "403"

echo ""
echo "=============================="
echo "2. User journey: enquiry + viewing request"
echo "=============================="
# Pick an ACTIVE listing owned by agent#1 (sarah.lim) so the routing assertions match.
PROP=$(bun -e '
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const p = await db.property.findFirst({
  where: { status: "ACTIVE", agent: { email: "sarah.lim@propertyzentra.my" } },
  orderBy: { postedAt: "desc" },
  select: { id: true },
});
console.log(p?.id ?? "");
await db.$disconnect();
')
echo "  (test listing: $PROP)"

# unique message per run — the public API rate-limits identical email+message
# submissions within one minute
RUNID=$(date +%H%M%S)
R=$(code "$J/user.jar" POST "/api/inquiries" '{"type":"GENERAL","name":"Nurul Huda","email":"user@propertyzentra.my","phone":"+6017-601 2250","message":"Is this unit still available? I would like to know if the owner accepts offers below asking. [run:'$RUNID']","propertyId":"'$PROP'"}')
check "user submits enquiry -> 201" "$R" "201"
INQ=$(out | python3 -c "import sys,json;print(json.load(sys.stdin).get('id',''))")

FUTURE=$(python3 -c "from datetime import datetime,timedelta,timezone; print((datetime.now(timezone.utc)+timedelta(days=7)).strftime('%Y-%m-%dT09:00:00.000Z'))")
R=$(code "$J/user.jar" POST "/api/appointments" '{"propertyId":"'$PROP'","name":"Nurul Huda","email":"user@propertyzentra.my","phone":"+6017-601 2250","preferredAt":"'$FUTURE'","note":"Prefer weekdays after 6pm."}')
check "user requests viewing -> 201" "$R" "201"
APT=$(out | python3 -c "import sys,json;print(json.load(sys.stdin).get('id',''))")

R=$(code "$J/user.jar" POST "/api/appointments" '{"propertyId":"'$PROP'","name":"Nurul Huda","email":"user@propertyzentra.my","preferredAt":"2020-01-01T09:00:00Z"}')
check "past viewing slot rejected -> 400" "$R" "400"

# agent got the enquiry routed + notifications
R=$(code "$J/agent.jar" GET "/api/agent/enquiries")
ok "agent inbox fetch (HTTP $R)"
HAS=$(out | python3 -c "
import sys,json
d=json.load(sys.stdin)
ids=[e['id'] for e in d.get('enquiries',[])]
print('YES' if '$INQ' in ids else 'NO')")
check "enquiry routed to listing agent inbox" "$HAS" "YES"

R=$(code "$J/agent.jar" GET "/api/agent/appointments")
HAS=$(out | python3 -c "
import sys,json
d=json.load(sys.stdin)
ids=[a['id'] for a in d.get('appointments',[])]
print('YES' if '$APT' in ids else 'NO')")
check "viewing request in agent appointments" "$HAS" "YES"

echo ""
echo "=============================="
echo "3. Agent manages lead + viewing"
echo "=============================="
R=$(code "$J/agent.jar" PATCH "/api/agent/enquiries/$INQ" '{"status":"IN_PROGRESS"}')
check "agent starts lead progress -> 200" "$R" "200"
R=$(code "$J/agent.jar" POST "/api/agent/enquiries/$INQ/messages" '{"body":"Yes, still available. The owner is open to reasonable offers — when would you like to view?"}')
check "agent replies to lead -> 201" "$R" "201"
R=$(code "$J/agent.jar" PATCH "/api/agent/appointments/$APT" '{"status":"SCHEDULED","responseNote":"Confirmed for after 6pm on your chosen day."}')
check "agent confirms viewing -> 200" "$R" "200"
# user got notified
R=$(code "$J/user.jar" GET "/api/notifications")
HAS=$(out | python3 -c "
import sys,json
d=json.load(sys.stdin)
titles=[n['title'] for n in d.get('notifications',[])]
print('YES' if any('confirm' in t.lower() for t in titles) else 'NO')")
check "user notified of confirmation" "$HAS" "YES"
R=$(code "$J/agent.jar" PATCH "/api/agent/appointments/$APT" '{"status":"REQUESTED"}')
check "invalid appointment transition -> 400" "$R" "400"

echo ""
echo "=============================="
echo "4. Agent creates listing -> moderation"
echo "=============================="
R=$(code "$J/agent.jar" POST "/api/agent/listings" '{
  "title":"Test Submission — Solaris Mont Kiara 2 Bed High Floor",
  "description":"A well maintained 2 bedroom unit with balcony views, walking distance to Solaris Dutamas and Publika. Facilities include pool, gym and 24h security. Vendor is relocating and keen to move.",
  "listingType":"SALE","propertyType":"CONDOMINIUM","price":795000,
  "address":"Jalan Solaris Sofiz, Mont Kiara, 50480 Kuala Lumpur","city":"Kuala Lumpur","state":"Kuala Lumpur",
  "bedrooms":2,"bathrooms":2,"carParks":1,"builtUp":1020,"tenure":"FREEHOLD",
  "furnish":"PARTLY_FURNISHED","images":[],"facilities":["Swimming pool","Gym"]}')
check "agent creates listing -> 201" "$R" "201"
NEWPROP=$(out | python3 -c "import sys,json;print(json.load(sys.stdin).get('id',''))")
R=$(code "$J/agent.jar" GET "/api/agent/listings/$NEWPROP")
ST=$(out | python3 -c "import sys,json;print(json.load(sys.stdin)['listing']['status'])")
check "new listing status is PENDING" "$ST" "PENDING"
# agent cannot self-approve
R=$(code "$J/agent.jar" PATCH "/api/agent/listings/$NEWPROP" '{"status":"ACTIVE"}')
check "agent cannot self-activate -> 400" "$R" "400"

echo ""
echo "=============================="
echo "5. Admin moderation"
echo "=============================="
R=$(code "$J/admin.jar" PATCH "/api/admin/properties/$NEWPROP" '{"status":"ACTIVE"}')
check "admin approves listing -> 200" "$R" "200"
R=$(code "$J/agent.jar" GET "/api/agent/listings/$NEWPROP")
ST=$(out | python3 -c "import sys,json;print(json.load(sys.stdin)['listing']['status'])")
check "listing now ACTIVE" "$ST" "ACTIVE"
R=$(code "$J/agent.jar" GET "/api/notifications")
HAS=$(out | python3 -c "
import sys,json
d=json.load(sys.stdin)
titles=[n['title'] for n in d.get('notifications',[])]
print('YES' if any('approved' in t.lower() for t in titles) else 'NO')")
check "agent notified of approval" "$HAS" "YES"

R=$(code "$J/admin.jar" PATCH "/api/admin/properties/$NEWPROP" '{"status":"REJECTED"}')
check "reject without note -> 400" "$R" "400"
R=$(code "$J/admin.jar" PATCH "/api/admin/properties/$NEWPROP" '{"status":"REJECTED","reviewNote":"Photos too dark and price above market comparables."}')
check "reject with note -> 200" "$R" "200"
# agent edits -> back to PENDING
R=$(code "$J/agent.jar" PATCH "/api/agent/listings/$NEWPROP" '{"price":745000}')
check "agent edit on rejected -> 200" "$R" "200"
R=$(code "$J/agent.jar" GET "/api/agent/listings/$NEWPROP")
ST=$(out | python3 -c "import sys,json;print(json.load(sys.stdin)['listing']['status'])")
check "edited rejected listing resubmitted to PENDING" "$ST" "PENDING"

echo ""
echo "=============================="
echo "6. Agent application lifecycle"
echo "=============================="
PID=$(curl -s -b "$J/admin.jar" "$BASE/api/admin/agents?queue=pending" | python3 -c "
import sys,json
d=json.load(sys.stdin)
print(d['agents'][0]['id'] if d.get('agents') else '')")
R=$(code "$J/admin.jar" PATCH "/api/admin/agents/$PID" '{"action":"approve"}')
check "admin approves application -> 200" "$R" "200"
R=$(code "$J/pending.jar" GET "/api/agent/listings")
check "approved applicant now uses agent APIs -> 200" "$R" "200"
R=$(code "$J/pending.jar" POST "/api/agent/apply" '{"agency":"X","license":"REN 1","phone":"+6012-000 0000"}')
check "already approved cannot re-apply -> 400" "$R" "400"

echo ""
echo "=============================="
echo "7. Suspension & access control"
echo "=============================="
TARGET_USER=$(curl -s -b "$J/user.jar" "$BASE/api/auth/session" | python3 -c "
import sys,json
print(json.load(sys.stdin)['user']['id'])")
R=$(code "$J/admin.jar" PATCH "/api/admin/users/$TARGET_USER" '{"action":"suspend"}')
check "admin suspends user -> 200" "$R" "200"
R=$(code "$J/user.jar" GET "/api/saved-properties")
check "suspended user blocked from APIs -> 403" "$R" "403"
# fresh login should fail
R=$(login "$J/user2.jar" "user@propertyzentra.my" "User123!")
check "suspended user cannot sign in" "$R" "NONE"
R=$(code "$J/admin.jar" PATCH "/api/admin/users/$TARGET_USER" '{"action":"unsuspend"}')
check "admin reinstates user -> 200" "$R" "200"
R=$(login "$J/user.jar" "user@propertyzentra.my" "User123!")
check "reinstated user can sign in" "$R" "USER"

# self-protection: admin cannot suspend self
ME=$(curl -s -b "$J/admin.jar" "$BASE/api/auth/session" | python3 -c "
import sys,json
print(json.load(sys.stdin)['user']['id'])")
R=$(code "$J/admin.jar" PATCH "/api/admin/users/$ME" '{"action":"suspend"}')
check "admin cannot suspend self -> 400" "$R" "400"

echo ""
echo "=============================="
echo "8. Ownership boundaries"
echo "=============================="
R=$(code "$J/pending.jar" POST "/api/agent/listings" '{
  "title":"Ownership Boundary Test — Kajang 2 Storey Terrace",
  "description":"A spacious two storey terrace house near Kajang town with 4 bedrooms and 3 bathrooms. Extended kitchen and gated community with playground.",
  "listingType":"SALE","propertyType":"TERRACE","price":520000,
  "address":"Jalan Kajang Perdana 3, 43000 Kajang, Selangor","city":"Kajang","state":"Selangor",
  "bedrooms":4,"bathrooms":3,"carParks":2,"builtUp":1500,"landArea":1300,"tenure":"FREEHOLD","images":[],"facilities":[]}')
check "second agent creates listing -> 201" "$R" "201"
OTHER=$(out | python3 -c "import sys,json;print(json.load(sys.stdin).get('id',''))")
R=$(code "$J/agent.jar" GET "/api/agent/listings/$OTHER")
check "agent#1 cannot read agent#2 listing -> 403" "$R" "403"
R=$(code "$J/agent.jar" PATCH "/api/agent/listings/$OTHER" '{"price":1}')
check "agent#1 cannot edit agent#2 listing -> 403" "$R" "403"
R=$(code "$J/agent.jar" DELETE "/api/agent/listings/$OTHER")
check "agent#1 cannot delete agent#2 listing -> 403" "$R" "403"
# notification ownership: agent2 cannot mark agent1's notifications
R=$(code "$J/agent.jar" GET "/api/notifications")
NID=$(out | python3 -c "import sys,json
d=json.load(sys.stdin)
print(d['notifications'][0]['id'] if d.get('notifications') else '')")
R=$(code "$J/pending.jar" PATCH "/api/notifications/$NID" '{"read":true}')
check "agent#2 cannot mark agent#1 notification -> 403" "$R" "403"

echo ""
echo "=============================="
echo "9. User portal records"
echo "=============================="
R=$(code "$J/user.jar" GET "/api/account/enquiries")
HAS=$(out | python3 -c "
import sys,json
d=json.load(sys.stdin)
ids=[e['id'] for e in d.get('enquiries',[])]
print('YES' if '$INQ' in ids else 'NO')")
check "user sees own enquiry with thread" "$HAS" "YES"
R=$(code "$J/user.jar" POST "/api/account/enquiries/$INQ/messages" '{"body":"Great — can we do this Friday evening?"}')
check "user replies on own enquiry -> 201" "$R" "201"
R=$(code "$J/user.jar" GET "/api/account/appointments")
HAS=$(out | python3 -c "
import sys,json
d=json.load(sys.stdin)
ids=[a['id'] for a in d.get('appointments',[])]
print('YES' if '$APT' in ids else 'NO')")
check "user sees own viewing request" "$HAS" "YES"
R=$(code "$J/user.jar" PATCH "/api/account/appointments/$APT" '{"status":"CANCELLED"}')
check "user cancels own viewing -> 200" "$R" "200"

echo ""
echo "=============================="
echo "10. Admin enquiries oversight + audit trail"
echo "=============================="
R=$(code "$J/admin.jar" PATCH "/api/admin/enquiries/$INQ" '{"status":"RESOLVED"}')
check "admin resolves enquiry -> 200" "$R" "200"
AUD=$(curl -s -b "$J/admin.jar" "$BASE/api/admin/logs?level=AUDIT" | python3 -c "
import sys,json
try:
  d=json.load(sys.stdin)
  logs=d.get('logs') or d.get('items') or []
  actions=[str(l.get('action','')) for l in logs]
  print('YES' if any('user_suspend' in a or 'agent_approve' in a for a in actions) else 'NO')
except Exception:
  print('NO')")
check "audit log records admin actions" "$AUD" "YES"

echo ""
echo "=============================="
echo "RESULT: $PASS passed, $FAIL failed"
echo "=============================="
exit $FAIL

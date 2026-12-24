#!/usr/bin/env bash
# Runs on GitHub Actions only: pulls the published GHCR image and exercises real HTTP + CLI inside it.
set -euo pipefail

IMAGE="${1:?usage: docker-smoke.sh <image-ref>}"
NAME="skilldeck-ghcr-smoke"
PORT="${SMOKE_PORT:-18080}"
TOKEN="ghcr-smoke-secret"

cleanup() {
  docker logs "$NAME" 2>&1 | tail -80 || true
  docker rm -f "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Pulling published image: $IMAGE"
docker pull "$IMAGE"
docker rm -f "$NAME" >/dev/null 2>&1 || true

docker run -d --name "$NAME" \
  -p "${PORT}:8080" \
  -e SKILLDECK_HOME=/data \
  -e SKILLDECK_NO_SEED=1 \
  -e SKILLDECK_NO_AUTOSYNC=1 \
  -e SKILLDECK_AUTH_TOKEN="$TOKEN" \
  "$IMAGE"

BASE="http://127.0.0.1:${PORT}"
ready=0
for i in $(seq 1 60); do
  if curl -fsS "$BASE/api/health" >/tmp/skilldeck-health.json 2>/dev/null; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "Container /api/health never became ready" >&2
  exit 1
fi
cat /tmp/skilldeck-health.json; echo

# Health JSON sanity via python3 on runner
python3 - <<'PY'
import json
with open('/tmp/skilldeck-health.json', encoding='utf-8') as f:
    d = json.load(f)
assert d.get('ok') is True and d.get('mode') == 'docker', d
print('health JSON ok:', d['version'], d.get('build'))
PY

# Static UI & built-in admin route
curl -fsS "$BASE/" | grep -q "SkillDeck"
curl -fsS "$BASE/admin" | grep -q "SkillDeck"
curl -fsS "$BASE/styles.css" >/dev/null
curl -fsS "$BASE/app.js" | grep -q "api/bootstrap"

# Auth gate must be enforced (401 without token, 200 with token)
code_noauth=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/state")
[ "$code_noauth" = "401" ] || { echo "Expected 401 without token, got $code_noauth" >&2; exit 1; }
curl -fsS -H "X-SkillDeck-Token: $TOKEN" "$BASE/api/state" >/tmp/skilldeck-state0.json

# Version & CLI inside container
docker exec "$NAME" skills --version
docker exec "$NAME" skills --home /data doctor
docker exec "$NAME" skilldeck-server --version

# Build a real local git fixture INSIDE the container
docker exec "$NAME" sh -ceu '
  mkdir -p /tmp/fixture/skills/demo-pdf/references
  cat > /tmp/fixture/skills/demo-pdf/SKILL.md <<"SKILL_EOF"
---
name: demo-pdf
description: Extract text from PDF files (GHCR smoke fixture).
version: 1.0.0
tags: [pdf, docs]
group: 文档
---
# Demo PDF
Run extraction steps.
SKILL_EOF
  echo "ref content" > /tmp/fixture/skills/demo-pdf/references/note.md
  cd /tmp/fixture
  git init -b main
  git config user.name "GHCR Smoke"
  git config user.email "smoke@ghcr.local"
  git add .
  git commit -m "fixture"
'

# Cross-process: CLI writes state into shared /data, HTTP server reads and publishes atomically.
docker exec "$NAME" skills repo add file:///tmp/fixture --branch main --alias "Container Fixture"

python3 - "$BASE" "$TOKEN" <<'PY'
import json, sys, time, urllib.request, urllib.error
base, token = sys.argv[1], sys.argv[2]
def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {'X-SkillDeck-Token': token}
    if data is not None:
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.status, json.loads(r.read().decode())

_, snap = call('GET', '/api/state')
cands = snap['stats']['candidateCount']
assert cands >= 1, f'expected candidate skills from CLI repo add, got {cands}'
assert len(snap['published']['skills']) == 0, 'candidate must not auto-publish'

# Publishing works through HTTP and syncs to storage/metadata
st, _ = call('POST', '/api/publish', {'confirmRisks': False})
assert st == 202, st
deadline = time.time() + 90
while time.time() < deadline:
    _, s = call('GET', '/api/state')
    if not s['publishJob']['running']:
        break
    time.sleep(0.4)
assert not s['publishJob']['lastError'], s['publishJob']
assert len(s['published']['skills']) >= 1, s['published']

_, search = call('GET', '/api/skills?q=demo')
assert any(i['id'] == 'demo-pdf' for i in search['items']), search

# Risk gate inside container: removing repo must return 409 until confirmed
repo_id = s['repos'][0]['id']
call('DELETE', f'/api/repos/{repo_id}')
try:
    call('POST', '/api/publish', {'confirmRisks': False})
    raise AssertionError('expected 409 for unconfirmed removal')
except urllib.error.HTTPError as e:
    assert e.code == 409, e.code
    body = json.loads(e.read().decode())
    assert body.get('code') == 'risk_confirmation_required', body

call('POST', '/api/publish', {'confirmRisks': True})
deadline = time.time() + 90
while time.time() < deadline:
    _, s2 = call('GET', '/api/state')
    if not s2['publishJob']['running']:
        break
    time.sleep(0.4)
assert not s2['publishJob']['lastError']
assert len(s2['published']['skills']) == 0, s2['published']
print('GHCR IMAGE PULL + HTTP + CLI + ATOMIC PUBLISH SMOKE PASSED')
PY

echo "Docker container status:"
docker ps --filter "name=$NAME" --format "{{.Image}} {{.Status}}"
#!/usr/bin/env python3
"""End-to-end integration tests executed ONLY on GitHub Actions runners.

Covers real git clone/sync, local & MinIO S3 SigV4 storage, Local JSON & real
Meilisearch (staging + swap-indexes) metadata, risk confirmation gate, publish
snapshot isolation, vector test honesty, and failure atomicity.
"""
import hashlib
import hmac
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE = "http://127.0.0.1:18081"
TOKEN = "it-secret-token"
MINIO_URL = "http://127.0.0.1:9000"
MINIO_AK = "minioadmin"
MINIO_SK = "minioadmin"
MEILI_URL = "http://127.0.0.1:7700"
MEILI_KEY = "it-master-key-0123456789abcdef"
MEILI_HEADERS = {"Authorization": "Bearer " + MEILI_KEY}

BIN_DIR = Path(os.environ.get("TARGET_DIR", "target/release")).resolve()
EXT = ".exe" if os.name == "nt" else ""
SERVER_BIN = BIN_DIR / f"skilldeck-server{EXT}"
CLI_BIN = BIN_DIR / f"skills{EXT}"

embed_hits = {"count": 0}


class EmbedHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            payload = {}
        if "input" not in payload and "prompt" not in payload:
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b'{"error":"missing input"}')
            return
        embed_hits["count"] += 1
        vec = [0.05] * 64
        if self.path.endswith("/api/embed"):
            body = json.dumps({"embeddings": [vec]}).encode()
        else:
            body = json.dumps({"data": [{"embedding": vec}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


def http_call(method, url, body=None, token=None, headers=None, timeout=30):
    hdrs = dict(headers or {})
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    if token:
        hdrs["X-SkillDeck-Token"] = token
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            try:
                return resp.status, json.loads(raw.decode("utf-8")), raw
            except Exception:
                return resp.status, None, raw
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            obj = json.loads(raw.decode("utf-8"))
        except Exception:
            obj = {"raw": raw.decode("utf-8", "replace")}
        return e.code, obj, raw


def api(method, path, body=None, expected=None):
    st, obj, raw = http_call(method, BASE + path, body=body, token=TOKEN)
    if expected is not None and st != expected:
        raise AssertionError(f"{method} {path} expected {expected}, got {st}: {raw[:1000]!r}")
    return st, obj


def wait_state(predicate, timeout=90, desc="state"):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        _, snap = api("GET", "/api/state", expected=200)
        last = snap
        if predicate(snap):
            return snap
        time.sleep(0.25)
    raise AssertionError(f"timeout waiting for {desc}; last={json.dumps(last)[:1500]}")


def publish_and_wait(confirm=True, timeout=120):
    st, body = api("POST", "/api/publish", {"confirmRisks": confirm}, expected=202)
    snap = wait_state(lambda s: not s["publishJob"]["running"], timeout=timeout, desc="publish completion")
    return snap


def cli(home, *args, expect=0):
    cmd = [str(CLI_BIN), "--home", str(home)] + list(args)
    env = dict(os.environ, SKILLDECK_NO_SEED="1", SKILLDECK_NO_AUTOSYNC="1")
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=120)
    if p.returncode != expect:
        raise AssertionError(f"CLI {args} expected rc={expect}, got {p.returncode}\nstdout={p.stdout[-2000:]}\nstderr={p.stderr[-2000:]}")
    return p.stdout, p.stderr


def git(*args, cwd):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    p = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, env=env, timeout=60)
    if p.returncode != 0:
        raise AssertionError(f"git {args} failed: {p.stderr}")
    return p.stdout.strip()


def write_skill(repo_dir: Path, folder: str, sid: str, title: str, desc: str, tags, group: str):
    d = repo_dir / folder
    (d / "references").mkdir(parents=True, exist_ok=True)
    fm = "\n".join([
        "---",
        f"name: {sid}",
        f"title: {title}",
        f"description: {desc}",
        "version: 1.0.0",
        "tags: [" + ", ".join(tags) + "]",
        f"group: {group}",
        "---",
        "",
        f"# {title}",
        "",
        f"Instructions for {sid}.",
        "",
    ])
    (d / "SKILL.md").write_text(fm, encoding="utf-8")
    (d / "references" / "guide.md").write_text(f"# Reference for {sid}\n", encoding="utf-8")


def make_git_repo(path: Path, items):
    path.mkdir(parents=True, exist_ok=True)
    git("init", "-b", "main", cwd=path)
    git("config", "user.name", "SkillDeck IT", cwd=path)
    git("config", "user.email", "it@skilldeck.local", cwd=path)
    for it in items:
        write_skill(path, *it)
    git("add", ".", cwd=path)
    git("commit", "-m", "initial skills", cwd=path)


def file_url(p: Path) -> str:
    return p.resolve().as_uri()


def s3_get_signed(bucket: str, key: str) -> tuple[int, bytes]:
    method = "GET"
    payload_hash = hashlib.sha256(b"").hexdigest()
    now = time.gmtime()
    amz_date = time.strftime("%Y%m%dT%H%M%SZ", now)
    date_stamp = time.strftime("%Y%m%d", now)
    host = "127.0.0.1:9000"
    canonical_uri = urllib.parse.quote(f"/{bucket}/{key}", safe="/-_.~")
    canonical_headers = f"host:{host}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{amz_date}\n"
    signed_headers = "host;x-amz-content-sha256;x-amz-date"
    creq = f"{method}\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
    scope = f"{date_stamp}/us-east-1/s3/aws4_request"
    sts = f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{hashlib.sha256(creq.encode()).hexdigest()}"

    def hm(k, d):
        return hmac.new(k, d.encode(), hashlib.sha256).digest()

    k1 = hm(("AWS4" + MINIO_SK).encode(), date_stamp)
    k2 = hm(k1, "us-east-1")
    k3 = hm(k2, "s3")
    k4 = hm(k3, "aws4_request")
    sig = hmac.new(k4, sts.encode(), hashlib.sha256).hexdigest()
    auth = f"AWS4-HMAC-SHA256 Credential={MINIO_AK}/{scope}, SignedHeaders={signed_headers}, Signature={sig}"
    st, _, raw = http_call("GET", f"http://{host}{canonical_uri}", headers={"x-amz-content-sha256": payload_hash, "x-amz-date": amz_date, "Authorization": auth})
    return st, raw


def wait_external(url, name, timeout=90):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            st, _, _ = http_call("GET", url, timeout=5)
            if 200 <= st < 300:
                print(f"[it] {name} healthy at {url}")
                return
        except Exception:
            pass
        time.sleep(1.0)
    raise AssertionError(f"{name} did not become healthy at {url}")


def main():
    tmp = Path(tempfile.mkdtemp(prefix="skilldeck-it-", dir=os.environ.get("RUNNER_TEMP") or None))
    home = tmp / "home"
    logs = tmp / "server.log"
    print(f"[it] workspace temp: {tmp}")

    # 0. Local embedding server on host
    embed_srv = ThreadingHTTPServer(("0.0.0.0", 0), EmbedHandler)
    embed_port = embed_srv.server_address[1]
    t = threading.Thread(target=embed_srv.serve_forever, daemon=True)
    t.start()

    proc = None
    try:
        wait_external(MINIO_URL + "/minio/health/live", "MinIO")
        wait_external(MEILI_URL + "/health", "Meilisearch")

        repo1 = tmp / "repo-one"
        repo2 = tmp / "repo-two"
        make_git_repo(repo1, [
            ("skills/pdf-extract", "pdf-extract", "PDF 文档提取", "Extract tables and structured text from complex PDF files.", ["PDF", "解析"], "文档"),
            ("skills/git-commit-helper", "git-commit-helper", "Git 提交助手", "Generate Conventional Commits messages from staged diffs.", ["git", "commit"], "开发"),
            ("skills/sql-tuner", "sql-query-optimizer", "SQL 查询优化", "Analyze EXPLAIN plans and optimize indexes.", ["SQL", "性能"], "数据"),
        ])
        make_git_repo(repo2, [
            ("ops/docker-doctor", "docker-compose-doctor", "Compose 诊断", "Inspect compose healthchecks and port conflicts.", ["Docker", "诊断"], "运维"),
            ("skills/xlsx-analyst", "xlsx-analyst", "表格数据分析", "Analyze spreadsheets and pivot summaries.", ["Excel", "分析"], "数据"),
        ])

        env = dict(os.environ, SKILLDECK_HOME=str(home), SKILLDECK_NO_SEED="1", SKILLDECK_NO_AUTOSYNC="1", RUST_LOG="info")
        lf = open(logs, "wb")
        proc = subprocess.Popen(
            [str(SERVER_BIN), "--host", "127.0.0.1", "--port", "18081", "--auth-token", TOKEN, "--home", str(home)],
            env=env, stdout=lf, stderr=subprocess.STDOUT,
        )

        # Wait until server has bound its HTTP listener before running assertions.
        ready_deadline = time.time() + 30
        while True:
            if proc.poll() is not None:
                raise AssertionError(f"server process exited early with code {proc.returncode}: {logs.read_text(encoding='utf-8', errors='replace')[-2000:]}")
            try:
                st_h, obj_h, _ = http_call("GET", BASE + "/api/health", timeout=3)
                if st_h == 200 and obj_h and obj_h.get("ok"):
                    break
            except Exception:
                pass
            if time.time() > ready_deadline:
                raise AssertionError("server did not become ready within 30s")
            time.sleep(0.3)

        # Server auth & health
        st, _, _ = http_call("GET", BASE + "/api/state")
        assert st == 401, f"expected 401 without token, got {st}"
        api("GET", "/api/health", expected=200)
        st, _, html = http_call("GET", BASE + "/admin")
        assert st == 200 and b"SkillDeck" in html

        wait_state(lambda s: True, timeout=15, desc="server ready")

        # 1. CLI + localjson real flow
        cli(home, "repo", "add", file_url(repo1), "--branch", "main", "--alias", "RepoOne")
        cli(home, "repo", "add", file_url(repo1), "--branch", "main", expect=1)  # duplicate rejected
        cli(home, "repo", "add", file_url(repo2), "--branch", "main", "--alias", "RepoTwo")
        out, _ = cli(home, "doctor")
        assert "Git CLI" in out
        out, _ = cli(home, "publish")
        snap = api("GET", "/api/state", expected=200)[1]
        assert snap["published"]["versionNum"] == 1, snap["published"]
        assert len(snap["published"]["skills"]) == 5

        out, _ = cli(home, "list")
        assert "pdf-extract" in out
        out, _ = cli(home, "search", "pdf")
        assert "pdf-extract" in out
        out, _ = cli(home, "use", "pdf-extract", "--format", "json", "--no-copy")
        inv = json.loads(out[out.index("{"):])
        assert inv["skill_id"] == "pdf-extract"
        raw_md, _ = cli(home, "info", "pdf-extract", "--raw")
        assert "# PDF 文档提取" in raw_md

        # Read published SKILL.md from real local object storage via detail API
        s_pdf = [s for s in snap["published"]["skills"] if s["id"] == "pdf-extract"][0]
        det = api("GET", f"/api/skills/{s_pdf['uid']}", expected=200)[1]
        assert "# PDF 文档提取" in det["content"] and det["contentSource"], det.keys()
        disk_skill_md = Path(snap["published"]["storagePrefix"])  # relative
        cfg_now = api("GET", "/api/config", expected=200)[1]["savedConfig"]
        stored_file = Path(cfg_now["storage"]["local"]["path"]) / s_pdf["storageEntry"] / "SKILL.md"
        assert stored_file.is_file(), f"missing stored file {stored_file}"

        # Candidate vs published isolation on incremental sync
        write_skill(repo2, "skills/brand-new-skill", "brand-new-skill", "新增技能", "Brand new incremental skill for catalog gate testing.", ["增量"], "开发")
        git("add", ".", cwd=repo2)
        git("commit", "-m", "add brand-new-skill", cwd=repo2)
        cli(home, "repo", "sync", "RepoTwo")
        _, pub_search = api("GET", "/api/skills?scope=published&q=brand-new-skill", expected=200)
        assert pub_search["total"] == 0, "unpublished candidate leaked into consumer catalog!"
        _, cand_search = api("GET", "/api/skills?scope=candidate&q=brand-new-skill", expected=200)
        assert cand_search["total"] >= 1, "candidate index missing newly synced skill"
        cli(home, "publish", "--yes")
        _, pub_search2 = api("GET", "/api/skills?scope=published&q=brand-new-skill", expected=200)
        assert pub_search2["total"] >= 1

        # 2. Real MinIO + Meilisearch publish (with risk gate and independent verification)
        bucket = f"skilldeck-it-{uuid.uuid4().hex[:8]}"
        index = f"skills_it_{uuid.uuid4().hex[:6]}"
        _, bad_minio_test = api("POST", "/api/test/minio", {
            "endpoint": MINIO_URL, "bucket": bucket, "accessKey": MINIO_AK, "secretKey": MINIO_SK, "useSSL": False, "pathStyle": True
        }, expected=200)
        assert bad_minio_test["ok"] is False, "nonexistent bucket must not pass HeadBucket test!"

        cfg = api("GET", "/api/config", expected=200)[1]["savedConfig"]
        cfg["storage"]["backend"] = "minio"
        cfg["storage"]["minio"] = {
            "endpoint": MINIO_URL, "bucket": bucket, "accessKey": MINIO_AK, "secretKey": MINIO_SK, "useSSL": False, "pathStyle": True
        }
        cfg["metadata"]["backend"] = "meilisearch"
        cfg["metadata"]["meilisearch"]["host"] = MEILI_URL
        cfg["metadata"]["meilisearch"]["apiKey"] = MEILI_KEY
        cfg["metadata"]["meilisearch"]["index"] = index
        cfg["metadata"]["meilisearch"]["vector"]["enabled"] = False
        api("PUT", "/api/config", cfg, expected=200)

        _, meili_test = api("POST", "/api/test/meili", cfg["metadata"]["meilisearch"], expected=200)
        assert meili_test["ok"] is True, meili_test

        # Risk confirmation gate: switching both storage and metadata backends must be blocked without confirmRisks.
        st, risk = api("POST", "/api/publish", {"confirmRisks": False}, expected=409)
        assert risk.get("code") == "risk_confirmation_required" and len(risk.get("risks", [])) >= 2, risk

        # Publish (auto-creates bucket, uploads packages to MinIO, builds staging Meili index and atomically swaps)
        snap = publish_and_wait(confirm=True, timeout=180)
        assert snap["publishJob"]["lastError"] == "", snap["publishJob"]
        assert snap["published"]["storageBackend"] == "minio" and snap["published"]["metaBackend"] == "meilisearch"
        pub_ver = snap["published"]["versionLabel"]
        pub_count = len(snap["published"]["skills"])

        # Independent Python SigV4 S3 GET against MinIO (cross-implementation verification of our Rust signer)
        st_s3, manifest_bytes = s3_get_signed(bucket, f"releases/{pub_ver}/catalog.json")
        assert st_s3 == 200, f"S3 catalog.json GET failed: {st_s3}"
        manifest = json.loads(manifest_bytes.decode("utf-8"))
        assert manifest["commit"] == snap["published"]["commit"], manifest
        s_pdf_now = [s for s in snap["published"]["skills"] if s["id"] == "pdf-extract"][0]
        st_pkg, pkg_md = s3_get_signed(bucket, s_pdf_now["storageEntry"] + "/SKILL.md")
        assert st_pkg == 200 and "# PDF 文档提取" in pkg_md.decode("utf-8"), (st_pkg, pkg_md[:200])

        # Independent Meilisearch HTTP verification
        st_ms, stats, _ = http_call("GET", f"{MEILI_URL}/indexes/{urllib.parse.quote(index)}/stats", headers=MEILI_HEADERS)
        assert st_ms == 200 and stats["numberOfDocuments"] == pub_count, (st_ms, stats, pub_count)

        _, search_res = api("GET", "/api/skills?q=pdf", expected=200)
        assert search_res["engine"] == "meilisearch" and search_res["degraded"] is False, search_res
        assert any(s["id"] == "pdf-extract" for s in search_res["items"]), search_res

        # 3. Vector test honesty (real local HTTP server vs unreachable / dimension mismatch)
        vec_ok_cfg = {
            "enabled": True, "provider": "rest",
            "endpoint": f"http://127.0.0.1:{embed_port}/v1/embeddings",
            "model": "local-embed-fixture", "apiKey": "", "dimensions": 64, "semanticRatio": 0.5,
        }
        before_hits = embed_hits["count"]
        _, v_ok = api("POST", "/api/test/vector", vec_ok_cfg, expected=200)
        assert v_ok["ok"] is True and v_ok["dimensions"] == 64 and embed_hits["count"] > before_hits, v_ok

        vec_bad_dim = dict(vec_ok_cfg, dimensions=128)
        _, v_dim = api("POST", "/api/test/vector", vec_bad_dim, expected=200)
        assert v_dim["ok"] is False, v_dim

        vec_dead = {"enabled": True, "provider": "ollama", "endpoint": "http://127.0.0.1:59998", "model": "missing-model", "apiKey": "", "dimensions": 1024, "semanticRatio": 0.5}
        _, v_dead = api("POST", "/api/test/vector", vec_dead, expected=200)
        assert v_dead["ok"] is False, v_dead

        # 4. Failure atomicity + real Meilisearch task failure handling (fast and deterministic)
        # 4a. Verify a real Meilisearch indexing task failure is reported as status="failed" with error details.
        scratch_idx = "it_scratch_" + uuid.uuid4().hex[:6]
        st_sc, enq, _ = http_call("POST", f"{MEILI_URL}/indexes", body={"uid": scratch_idx, "primaryKey": "docId"}, headers=MEILI_HEADERS)
        assert st_sc in (200, 202), (st_sc, enq)
        st_doc, enq_doc, _ = http_call("PUT", f"{MEILI_URL}/indexes/{scratch_idx}/documents?primaryKey=docId", body=[{"docId": {"not": "a valid id"}}], headers=MEILI_HEADERS)
        assert st_doc in (200, 202), (st_doc, enq_doc)
        task_uid = enq_doc["taskUid"]
        task_status = None
        for _ in range(60):
            _, t_obj, _ = http_call("GET", f"{MEILI_URL}/tasks/{task_uid}", headers=MEILI_HEADERS)
            task_status = t_obj.get("status")
            if task_status in ("succeeded", "failed", "canceled"):
                break
            time.sleep(0.2)
        assert task_status == "failed", f"expected failed Meili task for invalid primary key, got {task_status}: {t_obj}"
        assert t_obj.get("error"), t_obj
        http_call("DELETE", f"{MEILI_URL}/indexes/{scratch_idx}", headers=MEILI_HEADERS)
        print(f"[it] real Meili failed-task status verified: code={t_obj['error'].get('code')}")

        # 4b. Publish with wrong Meili API key -> staging create_index gets 401 immediately -> no swap, versionNum unchanged.
        cfg_bad_key = api("GET", "/api/config", expected=200)[1]["savedConfig"]
        cfg_bad_key["metadata"]["meilisearch"]["vector"]["enabled"] = True
        cfg_bad_key["metadata"]["meilisearch"]["vector"] = {
            "enabled": True, "provider": "rest",
            "endpoint": f"http://127.0.0.1:{embed_port}/v1/embeddings",
            "model": "local-embed-fixture", "apiKey": "", "dimensions": 64, "semanticRatio": 0.5,
        }
        api("PUT", "/api/config", cfg_bad_key, expected=200)
        # Confirm failure atomicity with a fast staging failure by forcing invalid auth during preflight:
        # Instead of altering global auth mid-publish, set wrong host port (connection refused) in saved config.
        cfg_dead_host = dict(cfg_bad_key)
        cfg_dead_host["metadata"]["meilisearch"] = dict(cfg_bad_key["metadata"]["meilisearch"])
        cfg_dead_host["metadata"]["meilisearch"]["host"] = "http://127.0.0.1:59997"
        api("PUT", "/api/config", cfg_dead_host, expected=200)
        snap_before_fail = api("GET", "/api/state", expected=200)[1]
        ver_before_fail = snap_before_fail["published"]["versionNum"]
        snap_after_fail = publish_and_wait(confirm=True, timeout=60)
        assert snap_after_fail["publishJob"]["lastError"], "expected publish failure with unreachable Meili host"
        assert snap_after_fail["published"]["versionNum"] == ver_before_fail, "live catalog swapped despite failed Meili publish!"
        _, still_ok_search = api("GET", "/api/skills?q=pdf", expected=200)
        assert still_ok_search["degraded"] is True and len(still_ok_search["items"]) >= 1, still_ok_search
        print(f"[it] failure atomicity verified (version stayed {ver_before_fail}, consumer degraded honestly). Error: {snap_after_fail['publishJob']['lastError'][:180]}")

        # Restore vector disabled and remove one repo -> removal gate + post-publish cleanup
        cfg_restore = api("GET", "/api/config", expected=200)[1]["savedConfig"]
        cfg_restore["metadata"]["meilisearch"]["vector"]["enabled"] = False
        cfg_restore["metadata"]["meilisearch"]["host"] = MEILI_URL
        cfg_restore["metadata"]["meilisearch"]["apiKey"] = MEILI_KEY
        api("PUT", "/api/config", cfg_restore, expected=200)

        snap_now = api("GET", "/api/state", expected=200)[1]
        repo2_id = [r["id"] for r in snap_now["repos"] if r["name"] == "RepoTwo"][0]
        api("DELETE", f"/api/repos/{repo2_id}", expected=200)
        # Before publish consumer still has repo2 skills
        _, s_before_rem = api("GET", "/api/skills?scope=published&q=xlsx-analyst", expected=200)
        assert s_before_rem["total"] >= 1, "removing candidate repo prematurely changed consumer catalog"
        st_rem, rem_risk = api("POST", "/api/publish", {"confirmRisks": False}, expected=409)
        assert any(r["kind"] == "remove" for r in rem_risk["risks"])
        snap_after_rem = publish_and_wait(confirm=True, timeout=180)
        assert snap_after_rem["publishJob"]["lastError"] == ""
        _, s_after_rem = api("GET", "/api/skills?scope=published&q=xlsx-analyst", expected=200)
        assert s_after_rem["total"] == 0
        st_ms2, stats2, _ = http_call("GET", f"{MEILI_URL}/indexes/{urllib.parse.quote(index)}/stats", headers=MEILI_HEADERS)
        assert st_ms2 == 200 and stats2["numberOfDocuments"] == len(snap_after_rem["published"]["skills"]), (stats2, len(snap_after_rem["published"]["skills"]))

        print("ALL REAL-BACKEND INTEGRATION CHECKS PASSED!")
    except Exception as e:
        print(f"\n[IT FAILED] {e}", file=sys.stderr)
        if logs.exists():
            print("----- server log tail -----", file=sys.stderr)
            print(logs.read_text(encoding="utf-8", errors="replace")[-8000:], file=sys.stderr)
        raise
    finally:
        if proc is not None:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
        embed_srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
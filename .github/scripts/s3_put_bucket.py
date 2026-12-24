#!/usr/bin/env python3
"""Create an S3 bucket via SigV4 PUT using Python stdlib only (no external mc image required).

Intended to run on GitHub Actions runners against local test MinIO-compatible servers.
"""
import hashlib
import hmac
import os
import sys
import time
import urllib.request
import urllib.error


def main():
    if len(sys.argv) < 2:
        print("usage: s3_put_bucket.py <bucket> [endpoint]", file=sys.stderr)
        return 2
    bucket = sys.argv[1]
    endpoint = (sys.argv[2] if len(sys.argv) > 2 else os.environ.get("MINIO_ENDPOINT", "http://127.0.0.1:9000")).rstrip("/")
    ak = os.environ.get("MINIO_ACCESS_KEY", "minioadmin")
    sk = os.environ.get("MINIO_SECRET_KEY", "minioadmin")
    host = endpoint.split("://", 1)[-1].split("/", 1)[0]

    def hm(key, data):
        return hmac.new(key, data.encode(), hashlib.sha256).digest()

    body = b""
    payload_hash = hashlib.sha256(body).hexdigest()
    now = time.gmtime()
    amz_date = time.strftime("%Y%m%dT%H%M%SZ", now)
    date_stamp = time.strftime("%Y%m%d", now)
    path = f"/{bucket}"
    c_headers = f"host:{host}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{amz_date}\n"
    s_headers = "host;x-amz-content-sha256;x-amz-date"
    creq = f"PUT\n{path}\n\n{c_headers}\n{s_headers}\n{payload_hash}"
    scope = f"{date_stamp}/us-east-1/s3/aws4_request"
    sts = f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{hashlib.sha256(creq.encode()).hexdigest()}"
    k1 = hm(("AWS4" + sk).encode(), date_stamp)
    k2 = hm(k1, "us-east-1")
    k3 = hm(k2, "s3")
    k4 = hm(k3, "aws4_request")
    sig = hmac.new(k4, sts.encode(), hashlib.sha256).hexdigest()
    auth = f"AWS4-HMAC-SHA256 Credential={ak}/{scope}, SignedHeaders={s_headers}, Signature={sig}"

    req = urllib.request.Request(endpoint + path, data=body, method="PUT", headers={
        "Host": host,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
        "Authorization": auth,
    })
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            print(f"Bucket {bucket} ensured via S3 PUT (HTTP {resp.status})")
            return 0
    except urllib.error.HTTPError as e:
        body_txt = e.read().decode("utf-8", "replace")
        if e.code == 409 or "BucketAlreadyOwnedByYou" in body_txt or "BucketAlreadyExists" in body_txt:
            print(f"Bucket {bucket} already exists ({e.code}); continuing")
            return 0
        print(f"Failed to create bucket: HTTP {e.code} {body_txt}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
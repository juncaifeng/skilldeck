# syntax=docker/dockerfile:1
# All builds run in GitHub Actions (docker/build-push-action). Never built locally by policy.

FROM rust:1-bookworm AS builder

ARG GIT_COMMIT=unknown
ARG BUILD_DATE=unknown
ENV SKILLDECK_GIT_COMMIT=${GIT_COMMIT} \
    SKILLDECK_BUILD_DATE=${BUILD_DATE} \
    CARGO_TERM_COLOR=always

RUN apt-get update && apt-get install -y --no-install-recommends pkg-config ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY . .

# Cache mounts accelerate GitHub Actions builds (exported with cache-to type=gha,mode=max).
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,target=/build/target \
    set -eux; \
    cargo build --release --locked -p skilldeck-server -p skilldeck-cli; \
    mkdir -p /out; \
    cp target/release/skilldeck-server /out/skilldeck-server; \
    cp target/release/skills /out/skills

FROM debian:bookworm-slim AS runtime

ARG GIT_COMMIT=unknown
ARG BUILD_DATE=unknown

LABEL org.opencontainers.image.title="SkillDeck" \
      org.opencontainers.image.description="SkillDeck unified skills catalog — Rust core, CLI and built-in admin/consumer Web UI" \
      org.opencontainers.image.source="https://github.com/juncaifeng/skilldeck" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.created="${BUILD_DATE}"

RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates curl tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 skilldeck \
    && useradd -u 10001 -g 10001 -M -s /usr/sbin/nologin skilldeck

COPY --from=builder --chmod=0755 /out/skilldeck-server /usr/local/bin/skilldeck-server
COPY --from=builder --chmod=0755 /out/skills /usr/local/bin/skills

RUN mkdir -p /data/objects /data/metadata /data/repos \
    && chown -R skilldeck:skilldeck /data

ENV SKILLDECK_HOME=/data \
    SKILLDECK_MODE=docker \
    PATH=/usr/local/bin:${PATH}

WORKDIR /data
VOLUME ["/data"]
EXPOSE 8080

USER 10001:10001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1

ENTRYPOINT ["/usr/local/bin/skilldeck-server"]
CMD ["--host", "0.0.0.0", "--port", "8080"]
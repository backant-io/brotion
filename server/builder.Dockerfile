# The tools that build the server, the web files and the Mac app, and the base that it runs on. Both images go into the archive, so a later build needs no network.
ARG NODE=22-bookworm
FROM node:${NODE} AS tools
ARG RUST
RUN apt-get update && apt-get install -y --no-install-recommends clang lld cmake python3 python3-fonttools python3-brotli unzip && rm -rf /var/lib/apt/lists/*
ENV RUSTUP_HOME=/opt/rustup PATH=/opt/cargo/bin:$PATH
RUN curl -fsSL https://sh.rustup.rs | CARGO_HOME=/opt/cargo sh -s -- -y --profile minimal --default-toolchain "$RUST" --no-modify-path && chmod -R a+rwX /opt/rustup

FROM node:${NODE}-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl libjemalloc2 ca-certificates && rm -rf /var/lib/apt/lists/*

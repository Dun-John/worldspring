# Worldspring room server (roomd) with the built app. See docs/selfhost.md.
#   docker build -t worldspring .

# 1. The app: the generator as WASM, then the Vite build.
FROM node:22-bookworm AS web
ENV RUSTUP_HOME=/usr/local/rustup CARGO_HOME=/usr/local/cargo PATH=/usr/local/cargo/bin:$PATH
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable --target wasm32-unknown-unknown
# The wasm-bindgen CLI must match the wasm-bindgen crate in Cargo.lock.
RUN cargo install --locked wasm-bindgen-cli --version 0.2.129
WORKDIR /src
COPY app/package.json app/package-lock.json app/
RUN npm --prefix app ci
COPY Cargo.toml Cargo.lock ./
COPY .cargo .cargo
COPY crates crates
COPY scripts scripts
COPY package.json ./
COPY app app
ENV WS_BASE=/ VITE_SITE_ROOT=/
RUN npm run build

# 2. The server.
FROM rust:1-bookworm AS server
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY .cargo .cargo
COPY crates crates
RUN cargo build --release -p roomd

# 3. The image.
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --home-dir /data --shell /usr/sbin/nologin roomd \
    && mkdir /data && chown roomd /data
COPY --from=server /src/target/release/roomd /usr/local/bin/roomd
COPY --from=web /src/app/dist /app
USER roomd
VOLUME /data
EXPOSE 7782
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD curl -fsS http://127.0.0.1:7782/api/config >/dev/null || exit 1
ENTRYPOINT ["roomd", "serve", "--data", "/data", "--app", "/app", "--listen", "0.0.0.0:7782"]
# Behind a proxy or tunnel add --trust-proxy (compose.yaml does).

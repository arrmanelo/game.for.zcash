FROM rust:1-bookworm
RUN sed -i 's|http://deb.debian.org|http://mirror.yandex.ru|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update && apt-get install -y --no-install-recommends \
    build-essential pkg-config libssl-dev protobuf-compiler cmake clang libsqlite3-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY zingolib /src
RUN rustup toolchain install 1.99.0 --profile minimal
RUN cargo build --release -p zingolib-cli
RUN cp target/release/zingolib-cli /usr/local/bin/zingolib-cli
WORKDIR /data
ENTRYPOINT ["zingolib-cli"]

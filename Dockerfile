# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM golang:1.24-alpine AS build
WORKDIR /src
ENV GOTOOLCHAIN=auto
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
COPY web ./web
ARG VERSION=dev
ARG TARGETOS=linux
ARG TARGETARCH=amd64
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -trimpath \
    -ldflags="-s -w -X main.version=${VERSION}" \
    -o /out/alacranium-landing ./cmd/server

FROM alpine:3.21
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/kasec/alacranium.com" \
      org.opencontainers.image.description="Alacranium organization landing page — Go single binary with 4K 2.5D parallax and interactive studio showcase" \
      org.opencontainers.image.version="${VERSION}"
RUN apk add --no-cache ca-certificates wget su-exec \
    && addgroup -g 1000 alacranium \
    && adduser -D -u 1000 -G alacranium alacranium \
    && mkdir -p /data \
    && chown 1000:1000 /data
COPY --from=build /out/alacranium-landing /app/alacranium-landing
RUN printf '#!/bin/sh\nset -e\nif [ -d /data ]; then chown -R 1000:1000 /data 2>/dev/null || true; fi\nexec su-exec 1000:1000 /app/alacranium-landing "$@"\n' > /app/entrypoint.sh \
    && chmod +x /app/entrypoint.sh
WORKDIR /app
ENV PORT=8080
EXPOSE 8080
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
ENTRYPOINT ["/app/entrypoint.sh"]

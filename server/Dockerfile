# Our own server image. server/build.sh makes the folder "app"
ARG BASE
FROM ${BASE}
WORKDIR /app
COPY app /app
ENV LD_PRELOAD=libjemalloc.so.2 MIMALLOC_PURGE_DELAY=0
EXPOSE 3010
CMD ["sh", "-c", "node ./scripts/upgrade-config.js && exec node ./dist/main.js"]

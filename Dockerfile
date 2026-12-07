FROM node:22-slim

# Install ffmpeg/ffprobe for reel stitching, MP4 thumbnail extraction & visual placement guides
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json server.mjs ./
COPY public ./public

# Ensure generated assets directory exists
RUN mkdir -p /app/public/generated

ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.mjs"]

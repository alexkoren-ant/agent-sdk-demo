# Agent Container Dockerfile
#
# Builds the Docker image that runs inside each container in the pool.
# Each container is a self-contained environment with:
#   - Node.js 20 (for the agent server)
#   - Claude Code CLI (required by the Agent SDK)
#   - Python 3, git, and common Unix tools (so the agent can use Bash, write scripts, etc.)
#   - The agent server code (compiled TypeScript)
#
# The resulting image is tagged as "agent-container:latest" and managed by the
# orchestrator's container pool. See pool.ts for lifecycle management.

FROM node:20-slim

# Avoid interactive prompts during install
ENV DEBIAN_FRONTEND=noninteractive

# Install system utilities, build tools, and language runtimes.
# These are needed because the Claude agent can execute shell commands (via the
# Bash tool) and may need to compile code, fetch URLs, or run Python scripts.
RUN apt-get update && apt-get install -y \
    # Essentials
    curl \
    wget \
    ca-certificates \
    bzip2 \
    coreutils \
    diffutils \
    file \
    less \
    nano \
    vim \
    git \
    jq \
    unzip \
    # Shells & terminal
    bash \
    # Networking
    bind9-dnsutils \
    netcat-openbsd \
    # Build tools (for native npm packages, compiling C/C++, etc.)
    build-essential \
    binutils \
    # Python (available to the agent for scripting tasks)
    python3 \
    python3-pip \
    python3-venv \
    && rm -rf /var/lib/apt/lists/*

# Use public npm registry inside container
RUN npm config set registry https://registry.npmjs.org/

# Install Claude Code CLI globally — required by the Agent SDK.
# The SDK calls `claude` under the hood to run agent queries.
RUN npm install -g @anthropic-ai/claude-code

# Build the agent server
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

# /workspace is the agent's working directory. The orchestrator hydrates it
# with conversation state before each session. /workspace/output/ is where
# the agent saves generated files for the user to download.
RUN mkdir -p /workspace/output
WORKDIR /workspace

EXPOSE 8080
CMD ["node", "/app/dist/index.js"]

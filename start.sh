#!/bin/bash
# start.sh — One-command setup and launch for the Agent SDK Showcase.
#
# This script:
#   1. Checks prerequisites (Docker running, API key set)
#   2. Installs container dependencies and builds the Docker image
#   3. Builds the React frontend (Vite production build)
#   4. Builds and starts the orchestrator server
#
# After running, the app is available at http://localhost:3000
#
# Prerequisites:
#   - Node.js 20+
#   - Docker (running)
#   - ANTHROPIC_API_KEY environment variable
#
# Usage:
#   export ANTHROPIC_API_KEY=sk-ant-...
#   ./start.sh
set -e

echo "=== Agent SDK Showcase ==="
echo ""

# Check for ANTHROPIC_API_KEY
if [ -z "$ANTHROPIC_API_KEY" ]; then
  echo "WARNING: ANTHROPIC_API_KEY is not set. The agent will not be able to make API calls."
  echo "Set it with: export ANTHROPIC_API_KEY=your-key"
  echo ""
fi

# Check Docker is running
if ! docker info > /dev/null 2>&1; then
  echo "ERROR: Docker is not running. Please start Docker first."
  exit 1
fi

# Kill anything already on port 3000
if lsof -ti :3000 > /dev/null 2>&1; then
  echo "Killing existing process on port 3000..."
  lsof -ti :3000 | xargs kill -9 2>/dev/null
  sleep 1
fi

echo "1/4 Installing container dependencies..."
cd container
npm install --silent
echo "     Done."

echo "2/4 Building Docker image..."
docker build -t agent-container:latest . -q
echo "     Done."

echo "3/4 Building frontend..."
cd ../client
npm install --silent
npm run build
echo "     Done."

echo "4/4 Starting orchestrator..."
cd ../orchestrator
npm install --silent
npm run build

echo ""
echo "Starting server on http://localhost:3000"
echo "Press Ctrl+C to stop."
echo ""

node dist/index.js

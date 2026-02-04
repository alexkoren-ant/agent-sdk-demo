# container/

This package runs **inside each Docker container**. It provides an HTTP + WebSocket server that the orchestrator talks to.

## Key Files

- **`src/tools.ts`** — Custom tool definitions. **Start here to add new tools.** Defines the MCP server and the allowed tools list.
- **`src/hooks.ts`** — Hook builder that forwards SDK lifecycle events (tool calls, errors, etc.) over WebSocket to the frontend.
- **`src/agent.ts`** — Wires tools + hooks + config together and runs the Claude agent query with streaming.
- **`src/index.ts`** — Express server entry point with hydrate/dehydrate/health endpoints and the chat WebSocket.
- **`src/hydrate.ts`** — Receives files from the orchestrator and writes them to `/workspace`.
- **`src/dehydrate.ts`** — Reads session state from the container and returns it to the orchestrator.

## Adding a Custom Tool

1. Define your tool in `src/tools.ts` using `tool()` from the SDK
2. Add it to the `CUSTOM_TOOLS` array — it's automatically registered on the MCP server and added to the allowed tools list

See the `get_weather` tool for a working example.

## Docker

The `Dockerfile` builds this package into an image. The orchestrator manages container lifecycles — you don't need to run Docker commands manually.

# client/

React frontend built with Vite and Tailwind CSS.

## Key Files

- **`src/App.tsx`** — Main layout with sidebar (conversations) and main panel.
- **`src/api.ts`** — API client for all orchestrator REST endpoints.
- **`src/hooks/useWebSocket.ts`** — WebSocket connection to the chat proxy.
- **`src/hooks/useConversations.ts`** — Conversation list state management.
- **`src/hooks/useConfig.ts`** — Per-conversation config state.

## Components

- **`ChatPanel`** — Message display and input
- **`ConfigPanel`** — Tabbed settings (system prompt, tools, model, etc.)
- **`SettingsForm`** — Model and prompt configuration
- **`HooksConfig`** — Enable/disable SDK hooks
- **`SkillEditor`** — Create and edit skills
- **`FileManager`** — Upload context files
- **`ContainerFileTree`** — Browse files inside the container

## Development

```bash
npm install
npm run dev    # Vite dev server on :5173
```

The dev server proxies API requests to the orchestrator on `:3000`.

// WebSocket proxy — bridges the client and container WebSocket connections.
//
// The client connects to the orchestrator at ws://localhost:3000/ws, and the
// orchestrator opens a second WebSocket to the container at ws://container:8080/chat.
// Messages are forwarded bidirectionally without transformation:
//
//   Client ←→ Orchestrator (this proxy) ←→ Container agent
//
// This indirection lets the orchestrator manage container assignment and
// lifecycle without the client needing to know which container it's talking to.

import { WebSocket } from 'ws';
import { ContainerInfo } from '../types';

/**
 * Create a bidirectional WebSocket proxy between the client and a container.
 *
 * @param clientWs - The client's WebSocket connection (from the browser)
 * @param container - The assigned container to proxy to
 * @returns The container-side WebSocket (caller uses this to detect close)
 */
export function createContainerProxy(
  clientWs: WebSocket,
  container: ContainerInfo
): WebSocket {
  const url = `ws://${container.host}:${container.port}/chat`;
  const containerWs = new WebSocket(url);

  containerWs.on('open', () => {
    console.log(`Proxy connected to container ${container.name}`);
  });

  // Forward messages from container to client
  containerWs.on('message', (data: Buffer) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(data.toString());
    }
  });

  // Forward messages from client to container
  clientWs.on('message', (data: Buffer) => {
    if (containerWs.readyState === WebSocket.OPEN) {
      containerWs.send(data.toString());
    }
  });

  containerWs.on('error', (error) => {
    console.error(`Container WS error:`, error.message);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({
        type: 'result',
        subtype: 'error',
        content: `Container connection error: ${error.message}`,
      }));
    }
  });

  containerWs.on('close', () => {
    console.log(`Container WS closed for ${container.name}`);
  });

  return containerWs;
}

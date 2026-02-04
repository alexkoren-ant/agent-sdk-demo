// Container Pool — manages a pool of Docker containers running the Claude agent.
//
// Lifecycle: initialize → assign(conversationId) → park(conversationId) or release(conversationId)
//
// Containers have three runtime states:
//   idle   — empty, no conversation loaded
//   warm   — hydrated with a conversation, no active WebSocket
//   active — hydrated + WebSocket connected
//
// On assign(), the pool picks a container using this priority:
//   1. Warm match — already hydrated for this conversation → reuse
//   2. Idle — empty container → hydrate
//   3. Evict — warm container for a different conversation (LRU) → dehydrate then hydrate
//   4. Scale up — no containers available → create a new one
//
// On park(), the container moves to warm (keeps assignment, no dehydration).
// On release(), the container moves to idle (clears assignment, after dehydration).

import { execSync } from 'child_process';
import { ContainerInfo, PoolStatus } from './types';

/**
 * Result of assigning a container to a conversation.
 *
 * The caller must:
 *   1. If `evict` is set: dehydrate the evicted conversation first
 *   2. If `needsHydration` is true: hydrate the container with conversation state
 *   3. Proceed with the WebSocket proxy
 */
export interface AssignResult {
  /** The container assigned to this conversation */
  container: ContainerInfo;
  /** Whether the caller needs to hydrate the container before use */
  needsHydration: boolean;
  /** If set, this conversation was evicted and needs to be dehydrated first */
  evict?: { conversationId: string };
}

const IMAGE_NAME = 'agent-container:latest';
const CONTAINER_PREFIX = 'agent-pool-';
const INTERNAL_PORT = 8080;

function run(cmd: string): string {
  return execSync(cmd, { encoding: 'utf-8' }).trim();
}

export class ContainerPool {
  private containers: Map<string, ContainerInfo> = new Map();
  private assignments: Map<string, string> = new Map(); // conversationId → containerId
  // Port numbers increase monotonically to avoid collisions with recently-freed ports.
  private nextPort = 9100;
  private poolSize: number;

  constructor(poolSize: number = 3) {
    this.poolSize = poolSize;
  }

  /** Start the pool by cleaning up stale containers and creating fresh ones. */
  async initialize(): Promise<void> {
    console.log(`Initializing container pool with ${this.poolSize} containers...`);

    // Check if image exists
    try {
      run(`docker image inspect ${IMAGE_NAME}`);
      console.log(`Image ${IMAGE_NAME} found`);
    } catch {
      throw new Error(`Docker image ${IMAGE_NAME} not found. Run: cd container && docker build -t ${IMAGE_NAME} .`);
    }

    // Clean up any existing pool containers
    await this.cleanup();

    // Start pool containers
    for (let i = 0; i < this.poolSize; i++) {
      await this.addContainer();
    }

    console.log(`Pool initialized with ${this.containers.size} containers`);
  }

  /** Create a new Docker container with a unique port, wait for it to be healthy. */
  private async addContainer(): Promise<ContainerInfo> {
    const port = this.nextPort++;
    const name = `${CONTAINER_PREFIX}${port}`;

    // Build env flags
    let envFlags = '';
    if (process.env.ANTHROPIC_API_KEY) {
      envFlags += ` -e ANTHROPIC_API_KEY=${process.env.ANTHROPIC_API_KEY}`;
    }

    const containerId = run(
      `docker run -d --name ${name} -p ${port}:${INTERNAL_PORT}${envFlags} ${IMAGE_NAME}`
    );

    const info: ContainerInfo = {
      id: containerId.slice(0, 12),
      name,
      host: 'localhost',
      port,
      status: 'starting',
    };

    this.containers.set(info.id, info);

    // Wait for container to be healthy
    await this.waitForHealth(info);
    info.status = 'idle';
    console.log(`Container ${name} ready on port ${port}`);

    return info;
  }

  /** Poll the container's /health endpoint until it responds OK (up to 30s). */
  private async waitForHealth(info: ContainerInfo, retries = 30): Promise<void> {
    for (let i = 0; i < retries; i++) {
      try {
        const res = await fetch(`http://${info.host}:${info.port}/health`);
        if (res.ok) return;
      } catch {
        // Container not ready yet
      }
      await new Promise(r => setTimeout(r, 1000));
    }
    throw new Error(`Container ${info.name} failed health check`);
  }

  // assign() finds or creates a container for a conversation.
  // Returns an AssignResult indicating whether hydration/eviction is needed.
  async assign(conversationId: string): Promise<AssignResult> {
    // 1. Warm/active match — container already assigned to this conversation
    const existingId = this.assignments.get(conversationId);
    if (existingId) {
      const existing = this.containers.get(existingId);
      if (existing) {
        existing.status = 'active';
        existing.parkedAt = undefined;
        console.log(`Reusing container ${existing.name} for conversation ${conversationId}`);
        return { container: existing, needsHydration: true };
      }
    }

    // 2. Idle container
    for (const [id, info] of this.containers) {
      if (info.status === 'idle') {
        info.status = 'active';
        info.conversationId = conversationId;
        this.assignments.set(conversationId, id);
        console.log(`Assigned idle container ${info.name} to conversation ${conversationId}`);
        return { container: info, needsHydration: true };
      }
    }

    // 3. Evict — pick the warm container with the oldest parkedAt (LRU)
    let evictCandidate: ContainerInfo | undefined;
    for (const info of this.containers.values()) {
      if (info.status === 'warm') {
        if (!evictCandidate || (info.parkedAt ?? Infinity) < (evictCandidate.parkedAt ?? Infinity)) {
          evictCandidate = info;
        }
      }
    }

    if (evictCandidate) {
      const evictConversationId = evictCandidate.conversationId!;
      // Remove old assignment
      this.assignments.delete(evictConversationId);
      // Reassign to new conversation
      evictCandidate.status = 'active';
      evictCandidate.conversationId = conversationId;
      evictCandidate.parkedAt = undefined;
      this.assignments.set(conversationId, evictCandidate.id);
      console.log(`Evicting conversation ${evictConversationId} from container ${evictCandidate.name} for conversation ${conversationId}`);
      return {
        container: evictCandidate,
        needsHydration: true,
        evict: { conversationId: evictConversationId },
      };
    }

    // 4. Scale up — no containers available
    console.log('No idle or warm containers, scaling up...');
    const newContainer = await this.addContainer();
    newContainer.status = 'active';
    newContainer.conversationId = conversationId;
    this.assignments.set(conversationId, newContainer.id);
    return { container: newContainer, needsHydration: true };
  }

  // park() — called on WS disconnect. Keeps the container hydrated (warm).
  park(conversationId: string): void {
    const containerId = this.assignments.get(conversationId);
    if (!containerId) return;

    const info = this.containers.get(containerId);
    if (info) {
      info.status = 'warm';
      info.parkedAt = Date.now();
      console.log(`Parked container ${info.name} (warm) for conversation ${conversationId}`);
    }
  }

  // release() — called after explicit dehydration. Clears assignment, sets idle.
  async release(conversationId: string): Promise<void> {
    const containerId = this.assignments.get(conversationId);
    if (!containerId) return;

    const info = this.containers.get(containerId);
    if (info) {
      info.status = 'idle';
      info.conversationId = undefined;
      info.parkedAt = undefined;
    }
    this.assignments.delete(conversationId);
    console.log(`Released container for conversation ${conversationId}`);
  }

  /** Look up which container (if any) is assigned to a conversation. */
  getAssignment(conversationId: string): ContainerInfo | undefined {
    const containerId = this.assignments.get(conversationId);
    if (!containerId) return undefined;
    return this.containers.get(containerId);
  }

  /** Return all containers that have a conversation loaded (active or warm). */
  getAssignedContainers(): { container: ContainerInfo; conversationId: string }[] {
    const result: { container: ContainerInfo; conversationId: string }[] = [];
    for (const [conversationId, containerId] of this.assignments) {
      const container = this.containers.get(containerId);
      if (container && (container.status === 'active' || container.status === 'warm')) {
        result.push({ container, conversationId });
      }
    }
    return result;
  }

  /** Return a snapshot of all containers and their states. */
  getStatus(): PoolStatus {
    const containers = Array.from(this.containers.values());
    return {
      total: containers.length,
      idle: containers.filter(c => c.status === 'idle').length,
      warm: containers.filter(c => c.status === 'warm').length,
      active: containers.filter(c => c.status === 'active').length,
      containers,
    };
  }

  /** Stop and remove all pool containers (idempotent). */
  async cleanup(): Promise<void> {
    try {
      // List existing pool containers
      const output = run(
        `docker ps -a --filter "name=${CONTAINER_PREFIX}" --format "{{.ID}}" 2>/dev/null || true`
      );
      if (output) {
        const ids = output.split('\n').filter(Boolean);
        for (const id of ids) {
          try { run(`docker stop ${id}`); } catch { /* already stopped */ }
          try { run(`docker rm ${id}`); } catch { /* already removed */ }
        }
      }
    } catch {
      // No containers to clean
    }
    this.containers.clear();
    this.assignments.clear();
  }

  async shutdown(): Promise<void> {
    console.log('Shutting down container pool...');
    await this.cleanup();
    console.log('Container pool shut down');
  }
}

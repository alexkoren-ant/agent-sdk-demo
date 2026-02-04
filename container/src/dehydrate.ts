// Dehydration — extracts ALL state from the container so it can be persisted.
//
// Called by the orchestrator when a chat session ends (or before evicting a
// container). Both the session transcript files AND the full workspace state
// are returned so the orchestrator can persist everything. This ensures that
// agents, skills, resources, config files, and output files all survive
// container reassignment.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DehydrateResponse } from './types';

/** Where the SDK stores session transcripts inside the container. */
const SESSION_DIR = path.join(os.homedir(), '.claude', 'projects', '-workspace');
const WORKSPACE = '/workspace';

/**
 * Workspace paths to capture during dehydration. These cover all user-visible
 * state that must survive a container eviction/reassignment cycle.
 */
const WORKSPACE_PATHS = [
  '.claude/agents',
  '.claude/skills',
  'resources',
  'output',
];

/** Top-level config files to capture individually. */
const CONFIG_FILES = [
  'CLAUDE.md',
  '.system-prompt',
  '.chat-config.json',
];

/**
 * Read all session files and workspace state, returning them to the orchestrator.
 *
 * Returns:
 *   - `sessionId`: derived from the JSONL filename (e.g. "abc123" from "abc123.jsonl")
 *   - `sessionFiles`: all files under ~/.claude/projects/-workspace/
 *   - `workspaceFiles`: all workspace files (agents, skills, resources, config, output)
 */
export async function dehydrate(): Promise<DehydrateResponse> {
  let sessionId = '';
  const sessionFiles: { name: string; content: string }[] = [];

  // Collect session transcript files
  if (fs.existsSync(SESSION_DIR)) {
    const entries = fs.readdirSync(SESSION_DIR, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(SESSION_DIR, entry.name);
      if (entry.isFile()) {
        const content = fs.readFileSync(fullPath, 'utf-8');
        sessionFiles.push({ name: entry.name, content });

        // The JSONL filename is the session ID (used by the SDK for resume)
        if (entry.name.endsWith('.jsonl') && !sessionId) {
          sessionId = entry.name.replace('.jsonl', '');
        }
      } else if (entry.isDirectory()) {
        // Recursively collect subdirectories (e.g. session-memory/)
        walkDir(fullPath, entry.name, sessionFiles);
      }
    }
  }

  // Collect workspace files
  const workspaceFiles: { path: string; content: string }[] = [];

  // Capture config files at the workspace root
  for (const configFile of CONFIG_FILES) {
    const fullPath = path.join(WORKSPACE, configFile);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      workspaceFiles.push({
        path: configFile,
        content: fs.readFileSync(fullPath).toString('base64'),
      });
    }
  }

  // Capture directory trees (agents, skills, resources, output)
  for (const dir of WORKSPACE_PATHS) {
    const fullDir = path.join(WORKSPACE, dir);
    if (fs.existsSync(fullDir) && fs.statSync(fullDir).isDirectory()) {
      walkWorkspaceDir(fullDir, dir, workspaceFiles);
    }
  }

  return { sessionId, sessionFiles, workspaceFiles };
}

/** Recursively collect all files in a session directory, preserving relative paths. */
function walkDir(dir: string, prefix: string, out: { name: string; content: string }[]): void {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = `${prefix}/${entry.name}`;
    if (entry.isFile()) {
      out.push({ name: relativePath, content: fs.readFileSync(fullPath, 'utf-8') });
    } else if (entry.isDirectory()) {
      walkDir(fullPath, relativePath, out);
    }
  }
}

/** Recursively collect workspace files as base64-encoded entries. */
function walkWorkspaceDir(dir: string, prefix: string, out: { path: string; content: string }[]): void {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = `${prefix}/${entry.name}`;
    if (entry.isFile()) {
      out.push({
        path: relativePath,
        content: fs.readFileSync(fullPath).toString('base64'),
      });
    } else if (entry.isDirectory()) {
      walkWorkspaceDir(fullPath, relativePath, out);
    }
  }
}

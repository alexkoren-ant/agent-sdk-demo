// Custom Tools — define your own tools here and they'll be available to the agent.
//
// Each tool needs a name, description, Zod schema for inputs, and an async handler.
// Add new tools to the `CUSTOM_TOOLS` array and they'll automatically be registered
// and included in the allowed tools list.
//
// See the `get_weather` tool below for a working example you can use as a template.

import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod/v4';

// --- Custom Tool Definitions ---

const getWeatherTool = tool(
  'get_weather',
  'Get current temperature for a location using coordinates',
  {
    latitude: z.number().describe('Latitude coordinate'),
    longitude: z.number().describe('Longitude coordinate'),
  },
  async (args) => {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${args.latitude}&longitude=${args.longitude}&current=temperature_2m&temperature_unit=fahrenheit`,
    );
    const data = (await response.json()) as { current: { temperature_2m: number } };
    return {
      content: [{ type: 'text' as const, text: `Temperature: ${data.current.temperature_2m}°F` }],
    };
  },
);

// Add your tools to this array. They'll be registered on the `custom-tools` MCP server.
const CUSTOM_TOOLS = [getWeatherTool];

// MCP server that exposes all custom tools to the agent.
export const customToolServer = createSdkMcpServer({
  name: 'custom-tools',
  tools: CUSTOM_TOOLS,
});

// Built-in SDK tools + custom tool names.
// Remove entries to restrict capabilities; add MCP tool names to expose new ones.
export const STANDARD_TOOLS = [
  'Bash', 'FileEdit', 'FileMultiEdit', 'FileRead', 'FileWrite',
  'Glob', 'Grep', 'WebFetch', 'WebSearch', 'TodoWrite',
  'NotebookEdit', 'Agent', 'Mcp', 'Skill',
  // Custom tools are exposed as mcp__<server-name>__<tool-name>
  ...CUSTOM_TOOLS.map(t => `mcp__custom-tools__${t.name}`),
];

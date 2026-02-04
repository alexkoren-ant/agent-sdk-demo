// Shared constants used across client components.

export const SLUG_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export const MODELS = [
  { value: 'claude-sonnet-4-5-20250929', label: 'Sonnet 4.5' },
  { value: 'claude-opus-4-5-20251101', label: 'Opus 4.5' },
  { value: 'claude-haiku-4-5-20251001', label: 'Haiku 4.5' },
];

export const AGENT_MODELS = [
  { value: 'sonnet', label: 'Sonnet 4.5', color: 'bg-blue-500/20 text-blue-300' },
  { value: 'opus', label: 'Opus 4.5', color: 'bg-purple-500/20 text-purple-300' },
  { value: 'haiku', label: 'Haiku 4.5', color: 'bg-green-500/20 text-green-300' },
];

export const AVAILABLE_TOOLS: { name: string; label?: string; description: string; custom?: boolean }[] = [
  { name: 'Bash', description: 'Run shell commands' },
  { name: 'FileRead', description: 'Read files' },
  { name: 'FileEdit', description: 'Edit files' },
  { name: 'FileMultiEdit', description: 'Edit multiple locations in a file' },
  { name: 'FileWrite', description: 'Write new files' },
  { name: 'Glob', description: 'Find files by pattern' },
  { name: 'Grep', description: 'Search file contents' },
  { name: 'WebFetch', description: 'Fetch web pages' },
  { name: 'WebSearch', description: 'Search the web' },
  { name: 'Agent', description: 'Spawn sub-agents' },
  { name: 'NotebookEdit', description: 'Edit Jupyter notebooks' },
  { name: 'TodoWrite', description: 'Manage todo lists' },
  { name: 'Skill', description: 'Invoke custom skills' },
  { name: 'mcp__custom-tools__get_weather', label: 'Get Weather', description: 'Get current temperature for a location', custom: true },
];

/**
 * Variables that mark "this process runs inside a Claude Code session". When the
 * app itself is started from such a session they would leak into the CLIs it
 * launches and make them behave as nested sessions. User configuration
 * (CLAUDE_CODE_USE_BEDROCK, ANTHROPIC_API_KEY, CLAUDE_CONFIG_DIR…) is kept.
 */
const SESSION_MARKERS = [
  'CLAUDECODE',
  'CLAUDE_PID',
  'CLAUDE_EFFORT',
  'CLAUDE_AGENT_SDK_VERSION',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_HOST_SESSION_ID',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_SDK_HAS_HOST_AUTH_REFRESH',
];

export function childEnv(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && !SESSION_MARKERS.includes(key.toUpperCase())) env[key] = value;
  }
  return env;
}

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const electronPath = require.resolve("electron");
const previousElectron = require.cache[electronPath];
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: { dialog: {}, shell: {} },
};
const { buildExternalAgentSystemContext } = require("./aiBridge.cjs");
if (previousElectron) {
  require.cache[electronPath] = previousElectron;
} else {
  delete require.cache[electronPath];
}

test("buildExternalAgentSystemContext (MCP mode) includes vault host vs notes guidance", () => {
  const context = buildExternalAgentSystemContext({
    mode: "mcp",
    chatSessionId: "chat-1",
  });
  assert.match(context, /vault_hosts_create/i);
  assert.match(context, /NOT vault_notes_create/i);
  assert.match(context, /do not silently create a Vault note/i);
});

test("buildExternalAgentSystemContext (skills mode) routes attachments through QuollDesk CLI", () => {
  const context = buildExternalAgentSystemContext({
    mode: "skills",
    chatSessionId: "chat-1",
  });

  assert.match(context, /attachment list --json/i);
  assert.match(context, /attachment read --filename <filename> --json/i);
  assert.match(context, /already bound in this process via the host environment/i);
  assert.doesNotMatch(context, /--chat-session/);
  assert.match(context, /Use the local shell only to invoke QuollDesk CLI commands/i);
  assert.match(context, /notes list\|get\|create\|update\|delete\|import --json/);
  assert.match(context, /notes create or notes update ONLY when the user explicitly wants/i);
  assert.match(context, /notes import --attachment-index from attachment list for attached Markdown/i);
  assert.match(context, /Never interpolate note text into a shell command/i);
  assert.match(context, /do not silently create a Vault note/i);
  assert.match(context, /if approval is denied, stop/i);
});

test("buildExternalAgentSystemContext (MCP mode) includes the panel's bound database connection hint", () => {
  const context = buildExternalAgentSystemContext({
    mode: "mcp",
    chatSessionId: "chat-1",
    databaseScope: { connectionId: "conn-abc-123", label: "PostgreSQL · 127.0.0.1 · satms" },
  });

  assert.match(context, /conn-abc-123/);
  assert.match(context, /PostgreSQL . 127\.0\.0\.1 . satms/);
  assert.match(context, /database_connections_list/);
  // The hint must tell the agent not to trust connectionIds from earlier turns.
  assert.match(context, /earlier turns/i);
});

test("buildExternalAgentSystemContext (skills mode) includes the bound database connection hint", () => {
  const context = buildExternalAgentSystemContext({
    mode: "skills",
    chatSessionId: "chat-1",
    databaseScope: { connectionId: "conn-xyz-789" },
  });

  assert.match(context, /conn-xyz-789/);
});

test("buildExternalAgentSystemContext without databaseScope has no database binding hint", () => {
  const context = buildExternalAgentSystemContext({
    mode: "mcp",
    chatSessionId: "chat-1",
  });

  assert.doesNotMatch(context, /Database scope:/);
});

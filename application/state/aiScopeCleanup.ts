import type {
  AIDraft,
  AIPanelView,
  AISession,
} from "../../infrastructure/ai/types";

type DraftsByScope = Partial<Record<string, AIDraft>>;
type PanelViewByScope = Partial<Record<string, AIPanelView>>;

function isInactiveScopedTarget(
  scopeKey: string,
  activeTargetIds: Set<string>,
): boolean {
  const separatorIndex = scopeKey.indexOf(":");
  if (separatorIndex === -1) return false;

  const scopeType = scopeKey.slice(0, separatorIndex);
  if (scopeType !== "terminal" && scopeType !== "workspace") return false;

  const targetId = scopeKey.slice(separatorIndex + 1);
  if (!targetId) return false;

  return !activeTargetIds.has(targetId);
}

export function pruneInactiveScopedState(
  draftsByScope: DraftsByScope,
  panelViewByScope: PanelViewByScope,
  activeTargetIds: Set<string>,
): {
  draftsByScope: DraftsByScope;
  panelViewByScope: PanelViewByScope;
} {
  const nextDraftsByScope = { ...draftsByScope };
  const nextPanelViewByScope = { ...panelViewByScope };
  let draftsChanged = false;
  let panelViewsChanged = false;

  for (const scopeKey of Object.keys(nextDraftsByScope)) {
    if (!isInactiveScopedTarget(scopeKey, activeTargetIds)) continue;
    delete nextDraftsByScope[scopeKey];
    draftsChanged = true;
  }

  for (const scopeKey of Object.keys(nextPanelViewByScope)) {
    if (!isInactiveScopedTarget(scopeKey, activeTargetIds)) continue;
    delete nextPanelViewByScope[scopeKey];
    panelViewsChanged = true;
  }

  return {
    draftsByScope: draftsChanged ? nextDraftsByScope : draftsByScope,
    panelViewByScope: panelViewsChanged ? nextPanelViewByScope : panelViewByScope,
  };
}

/**
 * Drop active-session pointers under `database:` keys whose connection id is
 * empty. A registered workbench connection always carries a real id, so an
 * empty target can only come from a transient unbound panel; keeping the
 * pointer would make every unbound database panel share one chat.
 */
export function dropEmptyDatabaseScopePointers(
  activeSessionIdMap: Readonly<Record<string, string | null>>,
): Record<string, string | null> {
  let changed = false;
  const next: Record<string, string | null> = {};
  for (const [scopeKey, sessionId] of Object.entries(activeSessionIdMap)) {
    if (scopeKey.startsWith("database:") && scopeKey.slice("database:".length) === "") {
      changed = true;
      continue;
    }
    next[scopeKey] = sessionId;
  }
  return changed ? next : (activeSessionIdMap as Record<string, string | null>);
}

export function pruneInactiveScopedSessions(
  sessions: AISession[],
  activeTargetIds: Set<string>,
  /**
   * Session ids currently displayed by any live scope. A session whose
   * `scope.targetId` is inactive but whose id is still in use somewhere
   * (e.g. resumed from history into a different terminal) must not be
   * treated as orphaned — deleting it outright would break the chat the
   * user is actively continuing.
   */
  activeSessionIds: Set<string> = new Set(),
): {
  sessions: AISession[];
  orphanedSessionIds: string[];
} {
  const orphanedSessionIds = sessions
    // Database chats bind to open workbench connections, not terminal
    // lifecycle — terminal orphan cleanup must not dangle them.
    .filter((session) => session.scope.type !== "database")
    .filter((session) => session.scope.targetId && !activeTargetIds.has(session.scope.targetId))
    .filter((session) => !activeSessionIds.has(session.id))
    .map((session) => session.id);

  if (orphanedSessionIds.length === 0) {
    return {
      sessions,
      orphanedSessionIds,
    };
  }

  return {
    sessions,
    orphanedSessionIds,
  };
}

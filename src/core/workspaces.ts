import type { MobileRemoteActivity, MobileRemoteHello, MobileRemoteVault } from './shared';

/*
 * Groups vaults into workspaces as the desktop shows them. On desktops that
 * report `hello.workspaces` and `hello.iroriAgent`, workspace-scoped irori
 * agent conversations are supported directly; on older desktops, virtual
 * workspaces are derived from each vault's `workspaces` name list.
 */

export interface WorkspaceView {
  id: string;
  name: string;
  vaults: MobileRemoteVault[];
  /** True when derived from vault.workspaces on an older desktop (< 0.3.89). */
  virtual: boolean;
  /** True when the desktop exposes `hello.iroriAgent` and real workspace IDs. */
  iroriAgentSupported: boolean;
  iroriAgentReady: boolean;
}

export interface WorkspaceList {
  workspaces: WorkspaceView[];
  unassignedVaults: MobileRemoteVault[];
}

/** Storage key for conversation lists, keeping each workspace's irori agent separate. */
export function rowKey(scopeId: string, workspaceId?: string): string {
  return workspaceId ? `${scopeId}:${workspaceId}` : scopeId;
}

/** Prefix used to identify virtual workspace IDs derived from older desktops. */
const virtualPrefix = 'name:';

export function workspacesOf(hello: MobileRemoteHello): WorkspaceList {
  const vaultById = new Map(hello.vaults.map((vault) => [vault.scopeId, vault]));

  if (hello.workspaces) {
    const assigned = new Set<string>();
    const workspaces: WorkspaceView[] = hello.workspaces.map((ws) => {
      const vaults = ws.scopeIds
        .map((scopeId) => vaultById.get(scopeId))
        .filter((vault): vault is MobileRemoteVault => !!vault);
      for (const vault of vaults) assigned.add(vault.scopeId);
      return {
        id: ws.id,
        name: ws.name,
        vaults,
        virtual: false,
        iroriAgentSupported: !!hello.iroriAgent,
        iroriAgentReady: !!hello.iroriAgent?.ready && ws.iroriAgentReady,
      };
    });
    const unassignedVaults = hello.vaults.filter((vault) => !assigned.has(vault.scopeId));
    return { workspaces, unassignedVaults };
  }

  // Fallback for older desktops that do not send `hello.workspaces`.
  const groups = new Map<string, MobileRemoteVault[]>();
  const unassignedVaults: MobileRemoteVault[] = [];
  for (const vault of hello.vaults) {
    if (!vault.workspaces.length) {
      unassignedVaults.push(vault);
      continue;
    }
    for (const name of vault.workspaces) {
      const list = groups.get(name);
      if (list) list.push(vault);
      else groups.set(name, [vault]);
    }
  }
  const workspaces: WorkspaceView[] = [...groups.entries()].map(([name, vaults]) => ({
    id: `${virtualPrefix}${name}`,
    name,
    vaults,
    virtual: true,
    iroriAgentSupported: false,
    iroriAgentReady: false,
  }));
  return { workspaces, unassignedVaults };
}

/** Counts active runs belonging to a workspace (its irori agent runs or its vaults' runs). */
export function workspaceRunCount(
  workspace: WorkspaceView,
  activity: MobileRemoteActivity,
  iroriAgentScopeId?: string,
): number {
  const vaultIds = new Set(workspace.vaults.map((vault) => vault.scopeId));
  return activity.runs.filter(
    (run) =>
      (iroriAgentScopeId && run.scopeId === iroriAgentScopeId && run.workspaceId === workspace.id) ||
      vaultIds.has(run.scopeId),
  ).length;
}

/** Counts waiting requests belonging to a workspace. */
export function workspaceRequestCount(
  workspace: WorkspaceView,
  activity: MobileRemoteActivity,
  iroriAgentScopeId?: string,
): number {
  const vaultIds = new Set(workspace.vaults.map((vault) => vault.scopeId));
  return activity.requests.filter(
    (request) =>
      (iroriAgentScopeId &&
        request.scopeId === iroriAgentScopeId &&
        request.workspaceId === workspace.id) ||
      vaultIds.has(request.scopeId),
  ).length;
}

/** Human-readable place label for a run or request card. */
export function activityLocation(
  item: { scopeId: string; workspaceId?: string },
  hello?: MobileRemoteHello,
): string {
  if (!hello) return '';
  if (hello.iroriAgent && item.scopeId === hello.iroriAgent.scopeId) {
    const wsName = hello.workspaces?.find((ws) => ws.id === item.workspaceId)?.name;
    return wsName ? `${wsName} · irori agent` : 'irori agent';
  }
  return hello.vaults.find((vault) => vault.scopeId === item.scopeId)?.name ?? '';
}

/** What a vault's row says under its name: the SSH host it is on. */
export function vaultHostLabel(vault: MobileRemoteVault): string | undefined {
  return vault.host ? `SSH: ${vault.host}` : undefined;
}

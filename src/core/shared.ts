/*
 * Everything the app takes from the desktop's source: the remote control
 * protocol (ADR 092, ADR 096) and the event handling the desktop's own views use.
 * The app speaks the protocol the desktop answers, from the sibling irori checkout.
 * Only these modules cross into irori's `src/`; none of them imports Node or the DOM.
 */
export {
  readPairingFragment,
  relayDeviceUrl,
  remoteProtocol,
  type PairingCode,
} from '../../../irori/src/domain/remote-envelope';
export {
  pairDevice,
  RemoteCallError,
  RemoteClient,
  type RemoteCredential,
  type SocketFactory,
} from '../../../irori/src/remote-control/protocol';
export { appendConversationEvents, mergeHeldEvents } from '../../../irori/src/domain/event-merge';
export { eventTarget } from '../../../irori/src/domain/event-target';
export { fileView, hiddenPath, type FileView } from '../../../irori/src/domain/file-views';
export {
  sendFile,
  viewedLink,
  type FileAsked,
  type FromFileView,
  type ToFileView,
} from '../../../irori/src/remote-control/file-view';
export type {
  RemoteActivity,
  RemoteConversation,
  RemoteEvent,
  RemoteFile,
  RemoteFilePiece,
  RemoteHello,
  RemoteInput,
  RemoteVault,
} from '../../../irori/src/domain/remote-control';
export type { ConversationSummary } from '../../../irori/src/domain/conversation';
export type { AgentAnswers, AgentEvent, AgentId, Question } from '../../../irori/src/domain/types';

import type { RemoteActivity, RemoteHello, RemoteVault } from '../../../irori/src/domain/remote-control';
import type { AgentEvent } from '../../../irori/src/domain/types';

/*
 * Additive workspace and irori-agent wire types for desktop >= 0.3.89.
 * Declared here so irori-mobile compiles and tests against both older pinned
 * desktop checkouts (0.3.88) and newer desktops that include these fields.
 */

export interface RemoteWorkspace {
  id: string;
  name: string;
  scopeIds: string[];
  iroriAgentReady: boolean;
}

export interface RemoteIroriAgent {
  scopeId: string;
  ready: boolean;
}

export type MobileRemoteRun = RemoteActivity['runs'][number] & { workspaceId?: string };
export type MobileRemoteRequest = RemoteActivity['requests'][number] & { workspaceId?: string };

export interface MobileRemoteActivity {
  runs: MobileRemoteRun[];
  requests: MobileRemoteRequest[];
}

/** A vault; `host` names the SSH host it is on, as desktop >= 0.3.101 reports it. */
export type MobileRemoteVault = RemoteVault & { host?: string };

export interface MobileRemoteHello extends Omit<RemoteHello, 'activity' | 'vaults'> {
  vaults: MobileRemoteVault[];
  workspaces?: RemoteWorkspace[];
  iroriAgent?: RemoteIroriAgent;
  activity: MobileRemoteActivity;
}

export type MobileRemoteEvent =
  | { type: 'ready'; activity: MobileRemoteActivity }
  | { type: 'agent'; event: AgentEvent; workspaceId?: string }
  | { type: 'ping' }
  | { type: 'closed'; reason: 'revoked' | 'off' };

/** An image a reply shows, as desktop >= 0.3.92 answers the `image` operation. */
export interface MobileRemoteImage {
  /** Its MIME type. */
  type: string;
  /** Its bytes in base64. */
  data: string;
}

/** Validates that a link target is an ordinary http(s) URL (matching desktop links.ts). */
export function safeWebUrl(value: string): string | undefined {
  if (!value || value.length > 2048) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
  if (!parsed.hostname) return undefined;
  return parsed.href;
}

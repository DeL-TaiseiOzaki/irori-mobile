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
export type {
  RemoteActivity,
  RemoteConversation,
  RemoteEvent,
  RemoteHello,
  RemoteVault,
} from '../../../irori/src/domain/remote-control';
export type { ConversationSummary } from '../../../irori/src/domain/conversation';
export type { AgentAnswers, AgentEvent, AgentId, Question } from '../../../irori/src/domain/types';

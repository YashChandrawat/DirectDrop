import type { ConnectionMachineState } from '../../types';

const ALLOWED_TRANSITIONS: Record<ConnectionMachineState, readonly ConnectionMachineState[]> = {
  idle: ['initializing', 'pairing', 'waiting_for_peer', 'negotiating', 'connecting', 'failed', 'disconnected'],
  initializing: ['pairing', 'waiting_for_peer', 'negotiating', 'connecting', 'failed', 'cancelled', 'idle'],
  pairing: ['waiting_for_peer', 'negotiating', 'connecting', 'failed', 'cancelled', 'disconnected', 'idle'],
  waiting_for_peer: ['pairing', 'negotiating', 'connecting', 'failed', 'cancelled', 'disconnected', 'idle'],
  negotiating: ['connecting', 'connected', 'reconnecting', 'failed', 'cancelled', 'disconnected', 'idle'],
  connecting: ['connected', 'reconnecting', 'failed', 'cancelled', 'disconnected', 'idle'],
  connected: ['reconnecting', 'transferring', 'disconnected', 'failed', 'cancelled', 'idle'],
  reconnecting: ['negotiating', 'connecting', 'connected', 'transferring', 'paused', 'disconnected', 'failed', 'cancelled', 'idle'],
  transferring: ['paused', 'verifying', 'completed', 'reconnecting', 'failed', 'cancelled', 'disconnected'],
  paused: ['transferring', 'reconnecting', 'cancelled', 'failed', 'disconnected'],
  verifying: ['completed', 'transferring', 'reconnecting', 'failed', 'cancelled', 'disconnected'],
  completed: ['connected', 'reconnecting', 'transferring', 'disconnected', 'idle', 'pairing'],
  failed: ['idle', 'initializing', 'pairing', 'waiting_for_peer', 'reconnecting', 'negotiating', 'connecting', 'disconnected'],
  disconnected: ['idle', 'initializing', 'pairing', 'waiting_for_peer', 'reconnecting', 'negotiating', 'connecting'],
  cancelled: ['idle', 'connected', 'reconnecting', 'pairing', 'waiting_for_peer', 'disconnected'],
};

export type StateChangeListener = (next: ConnectionMachineState, prev: ConnectionMachineState) => void;

export class ConnectionStateMachine {
  private state: ConnectionMachineState = 'idle';
  private listeners = new Set<StateChangeListener>();

  getState(): ConnectionMachineState {
    return this.state;
  }

  canTransition(next: ConnectionMachineState): boolean {
    if (this.state === next) return true;
    return ALLOWED_TRANSITIONS[this.state].includes(next);
  }

  transition(next: ConnectionMachineState): ConnectionMachineState {
    if (this.state === next) return this.state;
    const prev = this.state;
    if (!this.canTransition(next)) {
      // Allow forced recovery transitions to idle/failed/disconnected if needed
      if (next !== 'idle' && next !== 'failed' && next !== 'disconnected') {
        return prev;
      }
    }
    this.state = next;
    for (const listener of this.listeners) {
      listener(next, prev);
    }
    return next;
  }

  reset(): void {
    this.transition('idle');
  }

  subscribe(listener: StateChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

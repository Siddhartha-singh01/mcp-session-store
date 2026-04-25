import type { SessionStoreBackend, SessionState } from '@siddharthasingh/mcp-session-store';
import { EventEmitter } from 'node:events';

export class MemorySessionBackend implements SessionStoreBackend {
  private store = new Map<string, SessionState>();
  private timeouts = new Map<string, NodeJS.Timeout>();
  private locks = new Set<string>();
  private emitter = new EventEmitter();

  constructor() {}

  async get(id: string): Promise<SessionState | null> {
    const state = this.store.get(id);
    if (!state) return null;
    
    if (state.expiresAt && state.expiresAt < Date.now() / 1000) {
      await this.delete(id);
      return null;
    }
    
    return state;
  }

  async set(id: string, state: SessionState, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      state.expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
      this.scheduleExpiry(id, ttlSeconds);
    }
    this.store.set(id, state);
  }

  async delete(id: string): Promise<void> {
    this.store.delete(id);
    const timer = this.timeouts.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timeouts.delete(id);
    }
  }

  async expire(id: string, ttlSeconds: number): Promise<void> {
    const state = this.store.get(id);
    if (state) {
      state.expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
      this.scheduleExpiry(id, ttlSeconds);
    }
  }

  private scheduleExpiry(id: string, ttlSeconds: number) {
    const existing = this.timeouts.get(id);
    if (existing) clearTimeout(existing);
    
    const timer = setTimeout(() => {
      this.delete(id);
    }, ttlSeconds * 1000);
    
    // Don't keep process alive just for these timers
    if (timer.unref) timer.unref();
    this.timeouts.set(id, timer);
  }

  async subscribe(id: string, handler: (event: any) => void): Promise<() => void> {
    this.emitter.on(`session:${id}`, handler);
    return () => {
      this.emitter.off(`session:${id}`, handler);
    };
  }

  async publish(id: string, event: any): Promise<void> {
    this.emitter.emit(`session:${id}`, event);
  }

  async acquireLock(id: string, lockKey: string, ttlSeconds: number): Promise<boolean> {
    const fullKey = `${id}:${lockKey}`;
    if (this.locks.has(fullKey)) return false;
    
    this.locks.add(fullKey);
    setTimeout(() => {
      this.locks.delete(fullKey);
    }, ttlSeconds * 1000).unref();
    
    return true;
  }

  async releaseLock(id: string, lockKey: string): Promise<void> {
    const fullKey = `${id}:${lockKey}`;
    this.locks.delete(fullKey);
  }
}

export function memory(): SessionStoreBackend {
  return new MemorySessionBackend();
}

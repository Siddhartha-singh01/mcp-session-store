import { describe, it, expect, beforeAll } from 'vitest';
import { RedisSessionBackend } from '../src/index.js';

// Simple in-memory mock that mimics the ioredis API surface we use
class SimpleRedisMock {
  private store = new Map<string, { value: string; expiry?: number }>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiry && Date.now() > entry.expiry) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ...args: any[]): Promise<string | null> {
    let expiry: number | undefined;
    
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'EX') {
        expiry = Date.now() + (args[i + 1] as number) * 1000;
        i++;
      } else if (args[i] === 'PX') {
        expiry = Date.now() + (args[i + 1] as number);
        i++;
      } else if (args[i] === 'NX') {
        if (this.store.has(key)) {
          const existing = this.store.get(key)!;
          if (!existing.expiry || Date.now() < existing.expiry) {
            return null;
          }
        }
      }
    }

    this.store.set(key, { value, expiry });
    return 'OK';
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return 0;
    entry.expiry = Date.now() + seconds * 1000;
    return 1;
  }

  async publish(_channel: string, _message: string): Promise<number> {
    return 0;
  }

  duplicate() {
    return new SimpleRedisMock();
  }

  on(_event: string, _handler: (...args: any[]) => void) {}

  async subscribe(_channel: string) {}
  async unsubscribe(_channel: string) {}
  async quit() {}
}

describe('Redis Backend Conformance', () => {
  let backend: RedisSessionBackend;
  let client: SimpleRedisMock;

  beforeAll(() => {
    client = new SimpleRedisMock();
    backend = new RedisSessionBackend({ client: client as any, prefix: 'test:' });
  });

  it('creates backend instance', () => {
    expect(backend).toBeDefined();
    expect(backend).toBeInstanceOf(RedisSessionBackend);
  });

  it('sets and gets a session', async () => {
    await backend.set('s1', { id: 's1', data: { name: 'alice' } });
    const state = await backend.get('s1');
    expect(state).toBeDefined();
    expect(state?.id).toBe('s1');
    expect(state?.data.name).toBe('alice');
  });

  it('returns null for nonexistent sessions', async () => {
    const state = await backend.get('nonexistent');
    expect(state).toBeNull();
  });

  it('deletes a session', async () => {
    await backend.set('s2', { id: 's2', data: { v: 1 } });
    await backend.delete('s2');
    const state = await backend.get('s2');
    expect(state).toBeNull();
  });

  it('sets TTL on session', async () => {
    await backend.set('s3', { id: 's3', data: {} }, 3600);
    const state = await backend.get('s3');
    expect(state).toBeDefined();
  });

  it('handles distributed locks via SET NX PX', async () => {
    const locked1 = await backend.acquireLock('s4', 'op1', 10);
    expect(locked1).toBe(true);

    const locked2 = await backend.acquireLock('s4', 'op1', 10);
    expect(locked2).toBe(false);

    await backend.releaseLock('s4', 'op1');

    const locked3 = await backend.acquireLock('s4', 'op1', 10);
    expect(locked3).toBe(true);
    await backend.releaseLock('s4', 'op1');
  });
});

import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { createSessionStore, EncryptedBackendWrapper } from '../src/index.js';
import type { SessionStoreBackend, SessionState } from '../src/index.js';

// Inline minimal memory backend for testing (avoids cross-package dep)
function createMemoryBackend(): SessionStoreBackend {
  const store = new Map<string, SessionState>();
  return {
    async get(id: string) {
      return store.get(id) ?? null;
    },
    async set(id: string, state: SessionState) {
      store.set(id, state);
    },
    async delete(id: string) {
      store.delete(id);
    },
    async expire() {},
    async subscribe(_id: string, _handler: (event: any) => void) {
      return () => {};
    },
    async publish() {},
    async acquireLock() { return true; },
    async releaseLock() {},
  };
}

describe('Encryption Layer', () => {
  const key = crypto.randomBytes(32).toString('hex');

  it('encrypts session data at rest', async () => {
    const rawBackend = createMemoryBackend();
    const store = createSessionStore({
      backend: rawBackend,
      encryption: { key },
    });

    await store.backend.set('enc-1', { id: 'enc-1', data: { secret: 'hunter2' } });

    // Read raw from underlying backend — should be encrypted
    const raw = await rawBackend.get('enc-1');
    expect(raw).toBeDefined();
    expect(raw?.data._encrypted).toBeDefined();
    expect(raw?.data.secret).toBeUndefined();

    // Read through encrypted wrapper — should decrypt
    const decrypted = await store.backend.get('enc-1');
    expect(decrypted?.data.secret).toBe('hunter2');
  });

  it('rejects invalid keys', () => {
    expect(() => {
      new EncryptedBackendWrapper(createMemoryBackend(), 'too-short');
    }).toThrow('Encryption key must be 32 bytes');
  });

  it('rejects tampered data', async () => {
    const rawBackend = createMemoryBackend();
    const store = createSessionStore({
      backend: rawBackend,
      encryption: { key },
    });

    await store.backend.set('tamper-1', { id: 'tamper-1', data: { val: 1 } });

    // Tamper with the encrypted data
    const raw = await rawBackend.get('tamper-1');
    raw!.data._encrypted = 'garbage:data:here';
    await rawBackend.set('tamper-1', raw!);

    await expect(store.backend.get('tamper-1')).rejects.toThrow('Failed to decrypt');
  });
});

describe('SessionStore constructor', () => {
  it('throws when pubsub requested but not supported', () => {
    const backend: SessionStoreBackend = {
      async get() { return null; },
      async set() {},
      async delete() {},
      async expire() {},
    };
    expect(() => {
      createSessionStore({ backend, pubsub: true });
    }).toThrow('pubsub');
  });

  it('throws when locks requested but not supported', () => {
    const backend: SessionStoreBackend = {
      async get() { return null; },
      async set() {},
      async delete() {},
      async expire() {},
    };
    expect(() => {
      createSessionStore({ backend, locks: true });
    }).toThrow('locks');
  });
});

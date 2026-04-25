import { describe, it, expect } from 'vitest';
import type { SessionStoreBackend } from './types.js';

export function runBackendTestSuite(name: string, createBackend: () => Promise<SessionStoreBackend> | SessionStoreBackend) {
  describe(`Backend Conformance: ${name}`, () => {
    let backend: SessionStoreBackend;

    it('creates backend', async () => {
      backend = await createBackend();
      expect(backend).toBeDefined();
    });

    it('sets and gets a session', async () => {
      await backend.set('test-1', { id: 'test-1', data: { foo: 'bar' } });
      const state = await backend.get('test-1');
      expect(state).toBeDefined();
      expect(state?.id).toBe('test-1');
      expect(state?.data.foo).toBe('bar');
    });

    it('deletes a session', async () => {
      await backend.set('test-2', { id: 'test-2', data: { val: 42 } });
      await backend.delete('test-2');
      const state = await backend.get('test-2');
      expect(state).toBeNull();
    });

    it('handles pub/sub if supported', async () => {
      if (!backend.publish || !backend.subscribe) return;
      
      let received: any = null;
      const unsubscribe = await backend.subscribe!('test-sub', (ev) => {
        received = ev;
      });

      await backend.publish!('test-sub', { msg: 'hello' });
      
      // Wait a tiny bit for async dispatch
      await new Promise(r => setTimeout(r, 50));
      expect(received?.msg).toBe('hello');
      
      await unsubscribe();
    });

    it('handles locks if supported', async () => {
      if (!backend.acquireLock || !backend.releaseLock) return;

      const locked1 = await backend.acquireLock!('test-lock', 'my-lock', 10);
      expect(locked1).toBe(true);

      const locked2 = await backend.acquireLock!('test-lock', 'my-lock', 10);
      expect(locked2).toBe(false);

      await backend.releaseLock!('test-lock', 'my-lock');

      const locked3 = await backend.acquireLock!('test-lock', 'my-lock', 10);
      expect(locked3).toBe(true);
      await backend.releaseLock!('test-lock', 'my-lock');
    });
  });
}

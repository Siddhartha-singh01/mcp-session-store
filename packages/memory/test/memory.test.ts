import { describe, it, expect, beforeAll } from 'vitest';
import { memory, MemorySessionBackend } from '../src/index.js';

describe('Memory Backend Conformance', () => {
  let backend: MemorySessionBackend;

  beforeAll(() => {
    backend = memory() as MemorySessionBackend;
  });

  it('creates backend instance', () => {
    expect(backend).toBeDefined();
    expect(backend).toBeInstanceOf(MemorySessionBackend);
  });

  it('sets and gets a session', async () => {
    await backend.set('test-1', { id: 'test-1', data: { foo: 'bar' } });
    const state = await backend.get('test-1');
    expect(state).toBeDefined();
    expect(state?.id).toBe('test-1');
    expect(state?.data.foo).toBe('bar');
  });

  it('returns null for nonexistent sessions', async () => {
    const state = await backend.get('nonexistent');
    expect(state).toBeNull();
  });

  it('deletes a session', async () => {
    await backend.set('test-2', { id: 'test-2', data: { val: 42 } });
    await backend.delete('test-2');
    const state = await backend.get('test-2');
    expect(state).toBeNull();
  });

  it('expires sessions via TTL', async () => {
    await backend.set('test-ttl', { id: 'test-ttl', data: { x: 1 } }, 1);
    const before = await backend.get('test-ttl');
    expect(before).toBeDefined();

    // Wait for expiry
    await new Promise(r => setTimeout(r, 1200));
    const after = await backend.get('test-ttl');
    expect(after).toBeNull();
  });

  it('updates expiry via expire()', async () => {
    await backend.set('test-exp', { id: 'test-exp', data: { y: 2 } });
    await backend.expire('test-exp', 1);
    
    await new Promise(r => setTimeout(r, 1200));
    const state = await backend.get('test-exp');
    expect(state).toBeNull();
  });

  it('handles pub/sub', async () => {
    let received: any = null;
    const unsubscribe = await backend.subscribe('test-pubsub', (ev) => {
      received = ev;
    });

    await backend.publish('test-pubsub', { msg: 'hello' });
    await new Promise(r => setTimeout(r, 50));
    expect(received?.msg).toBe('hello');

    await unsubscribe();
  });

  it('handles distributed locks', async () => {
    const locked1 = await backend.acquireLock('sess-1', 'tool-call', 10);
    expect(locked1).toBe(true);

    // Second attempt on same key should fail
    const locked2 = await backend.acquireLock('sess-1', 'tool-call', 10);
    expect(locked2).toBe(false);

    // Release and re-acquire should succeed
    await backend.releaseLock('sess-1', 'tool-call');
    const locked3 = await backend.acquireLock('sess-1', 'tool-call', 10);
    expect(locked3).toBe(true);
    await backend.releaseLock('sess-1', 'tool-call');
  });
});

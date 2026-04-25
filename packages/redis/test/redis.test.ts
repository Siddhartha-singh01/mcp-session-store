import { runBackendTestSuite } from '@siddharthasingh/mcp-session-store';
import { redis } from '../src/index.js';
import RedisMock from 'ioredis-mock';
import { afterAll, vi } from 'vitest';

vi.mock('ioredis', () => {
  return { default: RedisMock };
});

const client = new RedisMock();

runBackendTestSuite('Redis', () => redis({ client: client as any }));

afterAll(() => {
  client.quit();
});

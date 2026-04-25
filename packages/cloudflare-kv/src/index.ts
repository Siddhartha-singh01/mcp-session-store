/// <reference types="@cloudflare/workers-types" />
import type { SessionStoreBackend, SessionState } from '@siddharthasingh/mcp-session-store';

export interface CloudflareKVBackendOptions {
  kv: KVNamespace;
  prefix?: string;
}

export class CloudflareKVSessionBackend implements SessionStoreBackend {
  private kv: KVNamespace;
  private prefix: string;

  constructor(options: CloudflareKVBackendOptions) {
    this.kv = options.kv;
    this.prefix = options.prefix || 'mcp:session:';
  }

  private key(id: string) {
    return `${this.prefix}${id}`;
  }

  async get(id: string): Promise<SessionState | null> {
    const data = await this.kv.get(this.key(id), 'json');
    if (!data) return null;
    return data as SessionState;
  }

  async set(id: string, state: SessionState, ttlSeconds?: number): Promise<void> {
    const data = JSON.stringify(state);
    if (ttlSeconds) {
      await this.kv.put(this.key(id), data, { expirationTtl: ttlSeconds });
    } else {
      await this.kv.put(this.key(id), data);
    }
  }

  async delete(id: string): Promise<void> {
    await this.kv.delete(this.key(id));
  }

  async expire(id: string, ttlSeconds: number): Promise<void> {
    // Cloudflare KV does not have a pure 'expire' command without data payload.
    // So we fetch, and then put with new TTL.
    const data = await this.kv.get(this.key(id));
    if (data) {
      await this.kv.put(this.key(id), data, { expirationTtl: ttlSeconds });
    }
  }
}

export function cloudflareKV(options: CloudflareKVBackendOptions): SessionStoreBackend {
  return new CloudflareKVSessionBackend(options);
}

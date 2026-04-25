import type { SessionStoreBackend, SessionState } from '@siddharthasingh/mcp-session-store';
import type { Redis as RedisType } from 'ioredis';
import Redis from 'ioredis';

export interface RedisBackendOptions {
  client: RedisType;
  prefix?: string;
}

export class RedisSessionBackend implements SessionStoreBackend {
  private client: RedisType;
  private subClient?: RedisType;
  private prefix: string;
  private subscriptions = new Map<string, Set<(event: any) => void>>();

  constructor(options: RedisBackendOptions) {
    this.client = options.client;
    this.prefix = options.prefix || 'mcp:session:';
  }

  private key(id: string) {
    return `${this.prefix}${id}`;
  }

  async get(id: string): Promise<SessionState | null> {
    const data = await this.client.get(this.key(id));
    if (!data) return null;
    return JSON.parse(data) as SessionState;
  }

  async set(id: string, state: SessionState, ttlSeconds?: number): Promise<void> {
    const data = JSON.stringify(state);
    if (ttlSeconds) {
      await this.client.set(this.key(id), data, 'EX', ttlSeconds);
    } else {
      await this.client.set(this.key(id), data);
    }
  }

  async delete(id: string): Promise<void> {
    await this.client.del(this.key(id));
  }

  async expire(id: string, ttlSeconds: number): Promise<void> {
    await this.client.expire(this.key(id), ttlSeconds);
  }

  private async setupSubClient() {
    if (this.subClient) return;
    this.subClient = this.client.duplicate();
    this.subClient.on('message', (channel: string, message: string) => {
      const id = channel.replace(`${this.prefix}channel:`, '');
      const handlers = this.subscriptions.get(id);
      if (handlers) {
        const event = JSON.parse(message);
        handlers.forEach(h => h(event));
      }
    });
  }

  async subscribe(id: string, handler: (event: any) => void): Promise<() => void> {
    await this.setupSubClient();
    
    const channel = `${this.prefix}channel:${id}`;
    if (!this.subscriptions.has(id)) {
      this.subscriptions.set(id, new Set());
      await this.subClient!.subscribe(channel);
    }
    
    this.subscriptions.get(id)!.add(handler);
    
    return async () => {
      const handlers = this.subscriptions.get(id);
      if (handlers) {
        handlers.delete(handler);
        if (handlers.size === 0) {
          this.subscriptions.delete(id);
          await this.subClient!.unsubscribe(channel);
        }
      }
    };
  }

  async publish(id: string, event: any): Promise<void> {
    const channel = `${this.prefix}channel:${id}`;
    await this.client.publish(channel, JSON.stringify(event));
  }

  async acquireLock(id: string, lockKey: string, ttlSeconds: number): Promise<boolean> {
    const key = `${this.prefix}lock:${id}:${lockKey}`;
    // SET NX PX
    const result = await this.client.set(key, 'locked', 'PX', ttlSeconds * 1000, 'NX');
    return result === 'OK';
  }

  async releaseLock(id: string, lockKey: string): Promise<void> {
    const key = `${this.prefix}lock:${id}:${lockKey}`;
    await this.client.del(key);
  }
}

export function redis(options: RedisBackendOptions): SessionStoreBackend {
  return new RedisSessionBackend(options);
}

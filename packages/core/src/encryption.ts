import crypto from 'node:crypto';
import type { SessionStoreBackend, SessionState } from './types.js';

const ALGORITHM = 'aes-256-gcm';

export class EncryptedBackendWrapper implements SessionStoreBackend {
  private key: Buffer;

  constructor(private readonly underlying: SessionStoreBackend, keyString: string) {
    let buf = Buffer.from(keyString, 'base64');
    if (buf.length !== 32) {
      buf = Buffer.from(keyString, 'hex');
    }
    if (buf.length !== 32) {
      throw new Error('Encryption key must be 32 bytes (base64 or hex encoded)');
    }
    this.key = buf;
  }

  private encrypt(data: Record<string, any>): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, this.key, iv);
    const jsonStr = JSON.stringify(data);
    
    let encrypted = cipher.update(jsonStr, 'utf8', 'base64');
    encrypted += cipher.final('base64');
    
    const authTag = cipher.getAuthTag().toString('base64');
    return `${iv.toString('base64')}:${authTag}:${encrypted}`;
  }

  private decrypt(payload: string): Record<string, any> {
    try {
      const parts = payload.split(':');
      if (parts.length !== 3) throw new Error('Invalid encrypted payload format');
      
      const [ivStr, authTagStr, encryptedStr] = parts;
      const iv = Buffer.from(ivStr, 'base64');
      const authTag = Buffer.from(authTagStr, 'base64');
      
      const decipher = crypto.createDecipheriv(ALGORITHM, this.key, iv);
      decipher.setAuthTag(authTag);
      
      let decrypted = decipher.update(encryptedStr, 'base64', 'utf8');
      decrypted += decipher.final('utf8');
      
      return JSON.parse(decrypted);
    } catch (err) {
      throw new Error('Failed to decrypt session state. Invalid key or corrupted data.');
    }
  }

  async get(id: string): Promise<SessionState | null> {
    const state = await this.underlying.get(id);
    if (!state || !state.data) return state;

    if (state.data._encrypted) {
      state.data = this.decrypt(state.data._encrypted);
    }
    return state;
  }

  async set(id: string, state: SessionState, ttlSeconds?: number): Promise<void> {
    const encryptedData = { _encrypted: this.encrypt(state.data) };
    const encryptedState: SessionState = {
      ...state,
      data: encryptedData
    };
    return this.underlying.set(id, encryptedState, ttlSeconds);
  }

  async delete(id: string): Promise<void> {
    return this.underlying.delete(id);
  }

  async expire(id: string, ttlSeconds: number): Promise<void> {
    return this.underlying.expire(id, ttlSeconds);
  }

  async subscribe(id: string, handler: (event: any) => void): Promise<() => void> {
    if (!this.underlying.subscribe) {
      throw new Error('Underlying backend does not support pubsub');
    }
    return this.underlying.subscribe(id, (event) => {
      // Not encrypting events in MVP, but could if needed
      handler(event);
    });
  }

  async publish(id: string, event: any): Promise<void> {
    if (!this.underlying.publish) {
      throw new Error('Underlying backend does not support pubsub');
    }
    return this.underlying.publish(id, event);
  }

  async acquireLock(id: string, lockKey: string, ttlSeconds: number): Promise<boolean> {
    if (!this.underlying.acquireLock) {
      throw new Error('Underlying backend does not support distributed locks');
    }
    return this.underlying.acquireLock(id, lockKey, ttlSeconds);
  }

  async releaseLock(id: string, lockKey: string): Promise<void> {
    if (!this.underlying.releaseLock) {
      throw new Error('Underlying backend does not support distributed locks');
    }
    return this.underlying.releaseLock(id, lockKey);
  }
}

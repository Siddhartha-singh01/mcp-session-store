import type { SessionStoreBackend, SessionState } from '@siddharthasingh/mcp-session-store';
import { DynamoDBClient, GetItemCommand, PutItemCommand, DeleteItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';

export interface DynamoDBBackendOptions {
  client: DynamoDBClient;
  tableName?: string;
}

export class DynamoDBSessionBackend implements SessionStoreBackend {
  private client: DynamoDBClient;
  private tableName: string;

  constructor(options: DynamoDBBackendOptions) {
    this.client = options.client;
    this.tableName = options.tableName || 'mcp-sessions';
  }

  async get(id: string): Promise<SessionState | null> {
    const cmd = new GetItemCommand({
      TableName: this.tableName,
      Key: marshall({ id })
    });
    const res = await this.client.send(cmd);
    if (!res.Item) return null;
    
    const state = unmarshall(res.Item);
    if (state.expiresAt && state.expiresAt < Date.now() / 1000) {
      return null;
    }
    return state as SessionState;
  }

  async set(id: string, state: SessionState, ttlSeconds?: number): Promise<void> {
    const item = { ...state, id };
    if (ttlSeconds) {
      item.expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    }
    
    const cmd = new PutItemCommand({
      TableName: this.tableName,
      Item: marshall(item)
    });
    await this.client.send(cmd);
  }

  async delete(id: string): Promise<void> {
    const cmd = new DeleteItemCommand({
      TableName: this.tableName,
      Key: marshall({ id })
    });
    await this.client.send(cmd);
  }

  async expire(id: string, ttlSeconds: number): Promise<void> {
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const cmd = new UpdateItemCommand({
      TableName: this.tableName,
      Key: marshall({ id }),
      UpdateExpression: 'SET expiresAt = :ttl',
      ExpressionAttributeValues: marshall({ ':ttl': expiresAt })
    });
    await this.client.send(cmd);
  }
}

export function dynamodb(options: DynamoDBBackendOptions): SessionStoreBackend {
  return new DynamoDBSessionBackend(options);
}

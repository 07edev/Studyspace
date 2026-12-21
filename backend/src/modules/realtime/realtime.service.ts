import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { IncomingMessage, Server } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { Role } from '../../common/enums';
import { AccessTokenService } from '../identity/access-token.service';
import { IdentityService } from '../identity/identity.service';
import { PUBLIC_TOPICS, type RealtimeTopic } from './realtime.topics';

export const REALTIME_PATH = '/api/v1/realtime';
const BATCH_MS = 200; // several changes in a row become one message
const HEARTBEAT_MS = 25_000;
const MAX_MESSAGES_PER_HEARTBEAT = 10;
const MAX_CLIENTS = 5000;

type Client = {
  userId?: string;
  sessionId?: string;
  isAdmin: boolean;
  alive: boolean;
  messages: number;
  pending: Set<RealtimeTopic>;
};

/**
 * Tells connected Apps and Web Admins which kind of data changed (topic names only, no content).
 * Connections live in this process: running several API instances needs a shared bus (e.g. Redis) in `publish`.
 */
@Injectable()
export class RealtimeService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Realtime');
  private readonly clients = new Map<WebSocket, Client>();
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  private server?: Server;
  private flushTimer?: NodeJS.Timeout;
  private heartbeat?: NodeJS.Timeout;

  constructor(
    private readonly host: HttpAdapterHost,
    private readonly tokens: AccessTokenService,
    private readonly identity: IdentityService,
  ) {}

  onApplicationBootstrap() {
    this.server = this.host.httpAdapter.getHttpServer() as Server;
    this.server.on('upgrade', this.onUpgrade);
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  onModuleDestroy() {
    this.server?.off('upgrade', this.onUpgrade);
    clearInterval(this.heartbeat);
    clearTimeout(this.flushTimer);
    // Open sockets would keep the HTTP server from closing.
    this.clients.forEach((_, socket) => socket.terminate());
    this.clients.clear();
    this.wss.close();
  }

  /**
   * Public topics go to everyone. Private ones go to admins and to `userIds` only.
   * Call it after the change is committed.
   */
  publish(topics: readonly RealtimeTopic[], userIds: readonly (string | undefined)[] = []) {
    for (const client of this.clients.values()) {
      const concerned = client.isAdmin || (!!client.userId && userIds.includes(client.userId));
      for (const topic of topics) {
        if (concerned || PUBLIC_TOPICS.has(topic)) {
          client.pending.add(topic);
        }
      }
    }
    this.flushTimer ??= setTimeout(() => this.flush(), BATCH_MS);
  }

  private flush() {
    this.flushTimer = undefined;
    for (const [socket, client] of this.clients) {
      if (client.pending.size === 0) continue;
      const topics = [...client.pending];
      client.pending.clear();
      this.send(socket, { type: 'changed', topics });
      // The account itself changed (suspended, admin removed...): check it may still hear private topics.
      if (client.userId && (topics.includes('users') || topics.includes('admins'))) {
        void this.identify(client, client.userId, client.sessionId);
      }
    }
  }

  private readonly onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (req.url?.split('?')[0] !== REALTIME_PATH || this.clients.size >= MAX_CLIENTS) {
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, ws => this.onConnection(ws));
  };

  private onConnection(socket: WebSocket) {
    const client: Client = { isAdmin: false, alive: true, messages: 0, pending: new Set() };
    this.clients.set(socket, client);
    socket.on('pong', () => {
      client.alive = true;
    });
    socket.on('close', () => this.clients.delete(socket));
    socket.on('error', error => this.logger.debug(error.message));
    socket.on('message', raw => {
      client.messages += 1;
      if (client.messages > MAX_MESSAGES_PER_HEARTBEAT) {
        socket.close(1008);
        return;
      }
      void this.onMessage(socket, client, String(raw));
    });
    this.send(socket, { type: 'ready', authenticated: false });
  }

  // The token travels in a message, not in the URL, so it never ends up in access logs.
  private async onMessage(socket: WebSocket, client: Client, raw: string) {
    let token: unknown;
    try {
      const message = JSON.parse(raw) as { type?: unknown; token?: unknown } | null;
      if (message?.type !== 'auth') return;
      token = message.token;
    } catch {
      return;
    }
    const payload = typeof token === 'string' ? this.tokens.verify(token) : null;
    const ok = !!payload && (await this.identify(client, payload.sub, payload.sid));
    this.send(socket, ok ? { type: 'ready', authenticated: true } : { type: 'auth_failed' });
  }

  /** Same rules as an API request. On refusal the connection goes back to hearing public topics only. */
  private async identify(client: Client, userId: string, sessionId?: string): Promise<boolean> {
    try {
      const who = await this.identity.load(userId, sessionId);
      Object.assign(client, { userId, sessionId, isAdmin: who.role !== Role.USER });
      return true;
    } catch {
      Object.assign(client, { userId: undefined, sessionId: undefined, isAdmin: false });
      return false;
    }
  }

  private beat() {
    for (const [socket, client] of this.clients) {
      if (!client.alive) {
        socket.terminate();
        continue;
      }
      client.alive = false;
      client.messages = 0;
      socket.ping();
      // Browsers and React Native cannot see protocol pings, so also send one they can watch for.
      this.send(socket, { type: 'ping' });
    }
  }

  private send(socket: WebSocket, message: object) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }
}

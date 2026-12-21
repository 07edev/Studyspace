import type { RealtimeServerMessage, RealtimeTopic } from '../contracts/realtime';

// Shared by the App and the Web Admin: no React and no platform imports here.

export type RealtimeSocket = {
  readyState: number;
  onopen: ((event: any) => void) | null;
  onmessage: ((event: any) => void) | null;
  onclose: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  send(data: string): void;
  close(): void;
};

type Options = {
  createSocket: () => RealtimeSocket;
  /** Access token, or undefined for a guest. `renew` = the server refused the last one. */
  getToken: (renew: boolean) => Promise<string | undefined>;
  /** Some data changed. 'all' after a dropped connection: anything may have been missed. */
  onChange: (topics: RealtimeTopic[] | 'all') => void;
};

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 30_000;
// The server sends something at least every 25s; silence for this long means a dead connection.
const SILENCE_MS = 60_000;
// Reload at once, then at most this often while changes keep coming (e.g. many likes).
const SPACING_MS = 3000;

export function createRealtimeClient({ createSocket, getToken, onChange }: Options) {
  let socket: RealtimeSocket | undefined;
  let running = false;
  let connectedBefore = false;
  let renewed = false;
  let attempts = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let changeTimer: ReturnType<typeof setTimeout> | undefined;
  let pending: Set<RealtimeTopic> | 'all' = new Set();
  let lastChange = 0;

  const flush = () => {
    changeTimer = undefined;
    const topics = pending === 'all' ? 'all' : [...pending];
    pending = new Set();
    lastChange = Date.now();
    onChange(topics);
  };
  const changed = (topics: RealtimeTopic[] | 'all') => {
    if (topics === 'all' || pending === 'all') {
      pending = 'all';
    } else {
      for (const topic of topics) {
        pending.add(topic);
      }
    }
    changeTimer ??= setTimeout(flush, Math.max(0, lastChange + SPACING_MS - Date.now()));
  };

  const drop = () => {
    clearTimeout(silenceTimer);
    const old = socket;
    socket = undefined;
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      old.onerror = () => {}; // closing while still connecting may report an error
      old.close();
    }
  };
  const retry = () => {
    drop();
    if (!running) {
      return;
    }
    clearTimeout(retryTimer);
    const delay = Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** attempts);
    attempts += 1;
    // Spread out reconnections so a server restart is not hit by everyone at the same moment.
    retryTimer = setTimeout(connect, delay * (0.75 + Math.random() * 0.5));
  };
  const watch = () => {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(retry, SILENCE_MS);
  };
  const authenticate = async (current: RealtimeSocket, renew: boolean) => {
    const token = await getToken(renew).catch(() => undefined);
    if (token && socket === current && current.readyState === 1) {
      current.send(JSON.stringify({ type: 'auth', token }));
    }
  };

  function connect() {
    clearTimeout(retryTimer);
    drop();
    let current: RealtimeSocket;
    try {
      current = createSocket();
    } catch {
      retry();
      return;
    }
    socket = current;
    watch();
    current.onopen = () => {
      attempts = 0;
      renewed = false;
      watch();
      authenticate(current, false);
      if (connectedBefore) {
        changed('all');
      }
      connectedBefore = true;
    };
    current.onmessage = event => {
      watch();
      let message: RealtimeServerMessage;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.type === 'changed') {
        changed(message.topics);
      } else if (message.type === 'auth_failed' && !renewed) {
        renewed = true; // once per connection: a second refusal stays a guest connection
        authenticate(current, true);
      }
    };
    current.onclose = retry;
    current.onerror = retry;
  }

  return {
    start() {
      if (!running) {
        running = true;
        connect();
      }
    },
    /** Call when the app comes back to the foreground: reconnects now instead of waiting. */
    wake() {
      if (running && socket?.readyState !== 1) {
        attempts = 0;
        connect();
      }
    },
    stop() {
      running = false;
      clearTimeout(retryTimer);
      clearTimeout(changeTimer);
      changeTimer = undefined;
      drop();
    },
  };
}

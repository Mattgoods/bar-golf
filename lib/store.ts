import { Redis } from "@upstash/redis";
import { pairsToRecord } from "./redis-reply.ts";

/** Minimal key/value + hash store. Upstash Redis in production, in-memory locally. */
export interface Store {
  get(key: string): Promise<string | null>;
  setNx(key: string, value: string): Promise<boolean>;
  set(key: string, value: string): Promise<void>;
  incr(key: string): Promise<number>;
  hgetall(key: string): Promise<Record<string, string>>;
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, field: string, value: string): Promise<void>;
  hdel(key: string, field: string): Promise<void>;
}

class MemoryStore implements Store {
  kv = new Map<string, string>();
  h = new Map<string, Map<string, string>>();
  async get(k: string) {
    return this.kv.get(k) ?? null;
  }
  async setNx(k: string, v: string) {
    if (this.kv.has(k)) return false;
    this.kv.set(k, v);
    return true;
  }
  async set(k: string, v: string) {
    this.kv.set(k, v);
  }
  async incr(k: string) {
    const n = Number(this.kv.get(k) ?? "0") + 1;
    this.kv.set(k, String(n));
    return n;
  }
  async hgetall(k: string) {
    return Object.fromEntries(this.h.get(k) ?? []);
  }
  async hget(k: string, f: string) {
    return this.h.get(k)?.get(f) ?? null;
  }
  async hset(k: string, f: string, v: string) {
    if (!this.h.has(k)) this.h.set(k, new Map());
    this.h.get(k)!.set(f, v);
  }
  async hdel(k: string, f: string) {
    this.h.get(k)?.delete(f);
  }
}

class RedisStore implements Store {
  constructor(private r: Redis) {}
  async get(k: string) {
    return (await this.r.get<string>(k)) ?? null;
  }
  async setNx(k: string, v: string) {
    return (await this.r.set(k, v, { nx: true })) === "OK";
  }
  async set(k: string, v: string) {
    await this.r.set(k, v);
  }
  async incr(k: string) {
    return this.r.incr(k);
  }
  async hgetall(k: string) {
    // With automaticDeserialization off, Upstash returns HGETALL as a flat [field, value, ...] array.
    return pairsToRecord(await this.r.hgetall(k));
  }
  async hget(k: string, f: string) {
    return (await this.r.hget<string>(k, f)) ?? null;
  }
  async hset(k: string, f: string, v: string) {
    await this.r.hset(k, { [f]: v });
  }
  async hdel(k: string, f: string) {
    await this.r.hdel(k, f);
  }
}

const g = globalThis as unknown as { __barGolfStore?: Store };

export function getStore(): Store {
  if (g.__barGolfStore) return g.__barGolfStore;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    g.__barGolfStore = new RedisStore(new Redis({ url, token, automaticDeserialization: false }));
  } else {
    if (process.env.VERCEL) {
      throw new Error("No database configured. Connect Upstash Redis to this Vercel project.");
    }
    g.__barGolfStore = new MemoryStore();
  }
  return g.__barGolfStore;
}

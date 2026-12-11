// Polite HTTP for NCBI: minimum spacing between requests, retries with backoff on 429/5xx/network errors.

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type Sleep = (ms: number) => Promise<void>;

export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export interface PoliteHttpOptions {
  /** Requests per second ceiling. */
  maxPerSecond: number;
  maxAttempts?: number;
  baseDelayMs?: number;
  fetchImpl?: FetchLike;
  sleep?: Sleep;
  now?: () => number;
  log?: (msg: string) => void;
}

export class RetryableHttpError extends Error {}

export class PoliteHttp {
  private nextSlot = 0;
  private readonly intervalMs: number;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: Sleep;
  private readonly now: () => number;
  private readonly log: (msg: string) => void;

  constructor(opts: PoliteHttpOptions) {
    // 10% headroom under the stated ceiling.
    this.intervalMs = Math.ceil((1000 / opts.maxPerSecond) * 1.1);
    this.maxAttempts = opts.maxAttempts ?? 6;
    this.baseDelayMs = opts.baseDelayMs ?? 1000;
    this.fetchImpl = opts.fetchImpl ?? ((url, init) => fetch(url, init));
    this.sleep = opts.sleep ?? realSleep;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => {});
  }

  private async waitForSlot(): Promise<void> {
    const t = this.now();
    const wait = this.nextSlot - t;
    this.nextSlot = Math.max(t, this.nextSlot) + this.intervalMs;
    if (wait > 0) await this.sleep(wait);
  }

  /**
   * POST a form body and return the response text. `check` may throw RetryableHttpError
   * for a 200 response whose body shows a transient failure (NCBI sometimes does this).
   */
  async postForm(url: string, form: Record<string, string>, check?: (body: string) => void): Promise<string> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      await this.waitForSlot();
      let retryAfterMs: number | undefined;
      try {
        const res = await this.fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(form).toString(),
        });
        const body = await res.text();
        if (res.ok) {
          check?.(body);
          return body;
        }
        if (res.status === 429 || res.status >= 500) {
          const ra = Number(res.headers.get("retry-after"));
          if (Number.isFinite(ra) && ra > 0) retryAfterMs = ra * 1000;
          lastError = new RetryableHttpError(`HTTP ${res.status} from ${url}: ${body.slice(0, 200)}`);
        } else {
          throw new Error(`HTTP ${res.status} from ${url}: ${body.slice(0, 500)}`);
        }
      } catch (err) {
        // Network failures surface as TypeError from fetch.
        if (!(err instanceof RetryableHttpError) && !(err instanceof TypeError)) throw err;
        lastError = err;
      }
      if (attempt < this.maxAttempts) {
        const backoff = retryAfterMs ?? this.baseDelayMs * 2 ** (attempt - 1) * (0.75 + Math.random() * 0.5);
        this.log(`retry ${attempt}/${this.maxAttempts - 1} in ${Math.round(backoff)} ms: ${String(lastError)}`);
        await this.sleep(backoff);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }
}

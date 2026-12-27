interface BucketRecord {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, BucketRecord>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string): { allowed: boolean; retryAfterMs: number; remaining: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const record = this.buckets.get(key) ?? { timestamps: [] };
    record.timestamps = record.timestamps.filter((ts) => ts > cutoff);

    if (record.timestamps.length >= this.maxRequests) {
      const oldest = record.timestamps[0] ?? now;
      const retryAfterMs = Math.max(200, this.windowMs - (now - oldest));
      this.buckets.set(key, record);
      return { allowed: false, retryAfterMs, remaining: 0 };
    }

    record.timestamps.push(now);
    this.buckets.set(key, record);
    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: Math.max(0, this.maxRequests - record.timestamps.length),
    };
  }
}

export const chatRateLimiter = new SlidingWindowRateLimiter(5, 10_000); // PDF 2 mandatory: 5 msgs / 10s
export const authRateLimiter = new SlidingWindowRateLimiter(20, 60_000);
export const askRateLimiter = new SlidingWindowRateLimiter(15, 60_000);
export const predictionRateLimiter = new SlidingWindowRateLimiter(25, 60_000);

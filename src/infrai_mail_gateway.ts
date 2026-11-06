export type Envelope<T> = {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
  metadata?: Record<string, unknown>;
};

export class InfraiApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
  ) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Zone = { zone_id: string };
type Verification = { verification: { status: string } };

export class InfraiMailGateway {
  readonly baseUrl = "https://api.infrai.cc";
  private readonly apiKey: string;
  private readonly request: typeof fetch;

  constructor(apiKey: string, request: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.request = request;
  }

  async findOrAddZone(domain: string): Promise<string> {
    try {
      const existing = await this.call<Zone>("GET", "/v1/dns/domain/get", undefined, { domain });
      return existing.zone_id;
    } catch (error) {
      if (!(error instanceof InfraiApiError) || error.status !== 404) throw error;
      const created = await this.call<Zone>("POST", "/v1/dns/domain/add", { domain });
      return created.zone_id;
    }
  }

  async publishMailRecords(zoneId: string, domain: string): Promise<void> {
    const records = [
      { record_type: "TXT", name: "@", content: "v=spf1 include:mailgun.org ~all", ttl: 300 },
      { record_type: "CNAME", name: "mail._domainkey", content: `dkim.${domain}`, ttl: 300 },
      { record_type: "TXT", name: "_dmarc", content: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`, ttl: 300 },
    ] as const;

    for (const record of records) {
      await this.call("PUT", "/v1/dns/record/upsert", { zone_id: zoneId, ...record });
    }
  }

  verifySendingDomain(domain: string): Promise<Verification> {
    return this.call("POST", "/v1/email/domain/verify", { domain });
  }

  rotateDkim(domain: string): Promise<Verification> {
    return this.call("POST", `/v1/email/domain/rotate_dkim/${encodeURIComponent(domain)}`);
  }

  private async call<T>(method: "GET" | "POST" | "PUT", path: string, body?: object, query?: Record<string, string>): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await this.request(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const envelope = await response.json() as Envelope<T>;

      if (!envelope.ok) {
        if (response.status === 429 && attempt < 2) {
          await pause(retryDelay(response.headers.get("retry-after"), attempt));
          continue;
        }
        throw new InfraiApiError(envelope.error?.message ?? "Infrai request was rejected", response.status, envelope.error?.code);
      }
      if (response.status >= 500) throw new InfraiApiError("Infrai transport response was not accepted", response.status);
      if (envelope.data === undefined) throw new InfraiApiError("Infrai response had no data", response.status);
      return envelope.data;
    }
    throw new InfraiApiError("Infrai request retry limit reached", 429);
  }
}

function retryDelay(retryAfter: string | null, attempt: number): number {
  const seconds = Number(retryAfter);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 250 * 2 ** attempt;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

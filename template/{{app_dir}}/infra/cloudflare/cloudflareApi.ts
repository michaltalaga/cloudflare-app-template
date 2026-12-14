export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH";

/** The Cloudflare REST API, as the git deploy setup uses it. */
export interface CloudflareApi {
  /** Sends a JSON body (if any) and returns the envelope's `result`. */
  json<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
  /** Sends a multipart form and returns the envelope's `result`. */
  form<T>(method: HttpMethod, path: string, form: FormData): Promise<T>;
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** One reason Cloudflare gives for refusing a call. */
export interface CloudflareApiReason {
  readonly code: number;
  readonly message: string;
}

/** Cloudflare refused a call. `reasons` holds Cloudflare's own codes and messages. */
export class CloudflareApiError extends Error {
  readonly reasons: readonly CloudflareApiReason[];

  constructor(method: HttpMethod, path: string, reasons: readonly CloudflareApiReason[]) {
    const described = reasons.map((reason) => `${reason.code} ${reason.message}`).join("; ");
    super(`${method} ${path} failed: ${described}`);
    this.reasons = reasons;
  }
}

/** A request whose headers are a plain object, so they can be merged with the authorization header. */
type ApiRequest = Omit<RequestInit, "headers"> & { readonly headers?: Record<string, string> };

export const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4";

interface Envelope<T> {
  readonly success: boolean;
  readonly errors: readonly CloudflareApiReason[];
  readonly result: T;
}

/** A CloudflareApi provider over fetch, authorized with an API token. */
export function createFetchCloudflareApi(fetch: Fetch, token: string, baseUrl = CLOUDFLARE_API_BASE): CloudflareApi {
  async function send<T>(method: HttpMethod, path: string, init: ApiRequest): Promise<T> {
    const headers = { Authorization: `Bearer ${token}`, ...init.headers };
    const response = await fetch(`${baseUrl}${path}`, { ...init, method, headers });
    const envelope = (await response.json()) as Envelope<T>;
    if (!envelope.success) throw new CloudflareApiError(method, path, envelope.errors);
    return envelope.result;
  }

  return {
    json: (method, path, body) =>
      send(method, path, {
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    form: (method, path, form) => send(method, path, { body: form }),
  };
}

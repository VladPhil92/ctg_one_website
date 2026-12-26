// ctgone.com is served behind Cloudflare, which overwrites `cf-connecting-ip`.
// The first `x-forwarded-for` entry is whatever the caller sent, so it must never
// identify a client: only the last entry, appended by the nearest proxy, is used
// when there is no Cloudflare header. Returns '' when the address is unknown.
export function clientIp(request: Request): string {
  const cloudflare = request.headers.get('cf-connecting-ip')?.trim();
  if (cloudflare) return cloudflare.slice(0, 64);
  return (request.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ?? '').slice(0, 64);
}

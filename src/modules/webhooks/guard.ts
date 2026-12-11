/**
 * Plans are written by schools, so an outgoing webhook must not reach the server's own network
 * (metadata endpoints, the database, other containers). Every address the host resolves to is checked.
 */
import { BlockList, isIP } from "node:net";
import { WebhookError } from "./render";

const blocked = new BlockList();
for (const [net, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) blocked.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) blocked.addSubnet(net, prefix, "ipv6");

export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPrivateAddress(mapped[1]);
  const family = isIP(address);
  if (!family) return true;
  return blocked.check(address, family === 4 ? "ipv4" : "ipv6");
}

export type Resolve = (host: string) => Promise<string[]>;

export async function assertPublicDestination(url: string, resolve: Resolve): Promise<void> {
  const { hostname } = new URL(url);
  const host = hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.(localhost|local|internal|home\.arpa))$/i.test(host)) throw new WebhookError("blocked", "Adres webhooka wskazuje na sieć wewnętrzną.");
  let addresses: string[];
  try { addresses = isIP(host) ? [host] : await resolve(host); } catch { throw new WebhookError("network", `Nie znaleziono serwera ${host}.`); }
  if (!addresses.length) throw new WebhookError("network", `Nie znaleziono serwera ${host}.`);
  if (addresses.some(isPrivateAddress)) throw new WebhookError("blocked", "Adres webhooka wskazuje na sieć wewnętrzną.");
}

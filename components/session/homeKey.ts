// Shared by Home (server) and HomePoller (client): a fingerprint of what Home
// shows live. When it changes, Home re-renders.
export function homeKey(
  s: { id: string; state: string; me: { joined: boolean } } | null,
  partnerOnline: boolean,
): string {
  return `${s?.id ?? "-"}:${s?.state ?? "-"}:${s?.me.joined ?? "-"}:${partnerOnline}`;
}

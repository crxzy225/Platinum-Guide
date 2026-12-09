// GET /api/ping -> tells the page that live search is available on this host.
export function GET() {
  return new Response(JSON.stringify({ live: true }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

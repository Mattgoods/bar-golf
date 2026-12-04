export const dynamic = "force-dynamic";

/**
 * Home Screen app manifest. `start` is the round page the phone was on, so the
 * icon opens straight into that round as the same player.
 */
export async function GET(req: Request) {
  const start = new URL(req.url).searchParams.get("start") ?? "/";
  const safeStart = /^\/g\/[A-Za-z0-9]{4,8}(\?[\w=&:%.-]*)?$/.test(start) ? start : "/";
  const manifest = {
    name: "Bar Golf",
    short_name: "Bar Golf",
    description: "Live scorecard for a night of bar golf",
    start_url: safeStart,
    id: safeStart.split("?")[0],
    scope: "/",
    display: "standalone",
    background_color: "#0f2a1d",
    theme_color: "#0f2a1d",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json", "cache-control": "no-store" },
  });
}

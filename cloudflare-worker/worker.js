// Free Cloudflare Worker Reverse Proxy for Nirbhaya -> Supabase
// Solves Indian ISP DNS & SNI blocks on *.supabase.co so all users on
// Jio, Airtel, Vi, ACT, and Wi-Fi connect seamlessly without VPN or DNS tweaks.
//
// Deploy in 1 minute:
//   cd /Users/shannu/.gemini/antigravity/scratch/Nirbhaya/cloudflare-worker
//   npx wrangler login
//   npx wrangler deploy

const SUPABASE_ORIGIN = "https://wvzauautiztgiskjrtfj.supabase.co";

export default {
  async fetch(request) {
    const incomingUrl = new URL(request.url);
    const targetUrl = new URL(
      incomingUrl.pathname + incomingUrl.search,
      SUPABASE_ORIGIN
    );

    // Handle CORS preflight for web preview
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "*",
        },
      });
    }

    const headers = new Headers(request.headers);
    headers.set("Host", new URL(SUPABASE_ORIGIN).host);
    headers.delete("cf-connecting-ip");
    headers.delete("cf-ipcountry");
    headers.delete("cf-ray");
    headers.delete("cf-visitor");

    const init = {
      method: request.method,
      headers,
      redirect: "manual",
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }

    // Passes through HTTP requests AND WebSocket upgrades (Supabase Realtime)
    const upstreamResponse = await fetch(targetUrl.toString(), init);

    if (upstreamResponse.webSocket) {
      return upstreamResponse;
    }

    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.set("Access-Control-Allow-Origin", "*");

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  },
};

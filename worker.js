// worker.js — API bypass link đơn giản trên Cloudflare Workers
// Cách gọi: https://<ten-worker>.workers.dev/?url=https://bit.ly/xxxx
// Trả về JSON: { final: "<link đích>", chain: [các bước chuyển hướng] }

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const MAX_HOPS = 10; // gói Free cho tối đa 50 subrequest mỗi request

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    const target = new URL(request.url).searchParams.get("url");
    if (!target || !/^https?:\/\//i.test(target)) {
      return json({ error: "Thiếu hoặc sai tham số url" }, 400);
    }

    let current = target;
    const chain = [current];

    try {
      for (let i = 0; i < MAX_HOPS; i++) {
        const res = await fetch(current, {
          redirect: "manual", // tự xử lý từng bước để ghi lại chuỗi redirect
          headers: { "User-Agent": "Mozilla/5.0" },
        });

        // 1) Redirect HTTP (301, 302, 303, 307, 308)
        const loc = res.headers.get("Location");
        if (res.status >= 300 && res.status < 400 && loc) {
          current = new URL(loc, current).href;
          chain.push(current);
          continue;
        }

        // 2) Redirect nằm trong HTML: <meta http-equiv="refresh"> hoặc window.location
        const html = await res.text();
        const meta = html.match(/<meta[^>]*refresh[^>]*>/i);
        const m =
          (meta && meta[0].match(/url=['"]?([^"'\s>]+)/i)) ||
          html.match(/location(?:\.href)?\s*=\s*["']([^"']+)["']/i);

        if (m) {
          const next = new URL(m[1].replace(/&amp;/g, "&"), current).href;
          if (next !== current && !chain.includes(next)) {
            current = next;
            chain.push(current);
            continue;
          }
        }
        break; // không còn chuyển hướng nào nữa
      }

      return json({ final: current, chain });
    } catch (e) {
      return json({ error: e.message, final: current, chain }, 502);
    }
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS });
}

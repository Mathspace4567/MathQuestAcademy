export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "*"
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // Clean prefix routing: /go/<targetKey>/<optionalSubPath>
    const match = url.pathname.match(/^\/go\/([a-zA-Z0-9_-]+)(\/.*)?$/);
    if (!match) {
      return new Response("MathQuest Edge Reverse Proxy Ready. Route via /go/<target>/...", {
        status: 200,
        headers: corsHeaders
      });
    }

    const targetKey = match[1].toLowerCase();
    const subPath = match[2] || "/";

    // Dynamic target registry (configurable via PROXY_TARGETS_JSON env/KV or defaults)
    let targets = {
      coolmath: { origin: "https://www.coolmathgames.com", allowedHosts: ["coolmathgames.com", "www.coolmathgames.com"] },
      desmos:   { origin: "https://www.desmos.com", allowedHosts: ["desmos.com", "www.desmos.com"] },
      geogebra: { origin: "https://www.geogebra.org", allowedHosts: ["geogebra.org", "www.geogebra.org"] }
    };
    if (env && env.PROXY_TARGETS_JSON) {
      try { targets = { ...targets, ...JSON.parse(env.PROXY_TARGETS_JSON) }; } catch (_) {}
    }

    const targetCfg = targets[targetKey];
    if (!targetCfg) {
      return new Response(`Unknown proxy target: ${targetKey}`, { status: 404, headers: corsHeaders });
    }

    const upstreamBase = new URL(targetCfg.origin);
    const upstreamUrl = new URL(subPath + url.search, upstreamBase.origin);
    const allowed = (targetCfg.allowedHosts || [upstreamBase.hostname]).map(h => h.toLowerCase());

    if (!allowed.includes(upstreamUrl.hostname.toLowerCase())) {
      return new Response("Host blocked by allowedHosts policy", { status: 403, headers: corsHeaders });
    }

    const proxyPrefix = `/go/${targetKey}`;
    const init = {
      method: request.method,
      headers: new Headers(request.headers),
      redirect: "manual"
    };
    init.headers.set("Host", upstreamUrl.host);
    init.headers.set("Origin", upstreamBase.origin);
    init.headers.set("Referer", `${upstreamBase.origin}/`);
    if (!["GET", "HEAD"].includes(request.method)) {
      init.body = request.body;
    }

    const upstreamRes = await fetch(upstreamUrl.toString(), init);
    const outHeaders = new Headers(upstreamRes.headers);

    // Strip frame-blocking and restrictive CSP headers
    [
      "x-frame-options",
      "frame-options",
      "content-security-policy",
      "content-security-policy-report-only",
      "cross-origin-opener-policy",
      "cross-origin-embedder-policy"
    ].forEach(h => outHeaders.delete(h));
    Object.entries(corsHeaders).forEach(([k, v]) => outHeaders.set(k, v));

    if (outHeaders.has("location")) {
      try {
        const loc = new URL(outHeaders.get("location"), upstreamUrl);
        if (allowed.includes(loc.hostname.toLowerCase())) {
          outHeaders.set("location", `${proxyPrefix}${loc.pathname}${loc.search}`);
        }
      } catch (_) {}
    }

    const contentType = outHeaders.get("content-type") || "";
    if (!contentType.includes("text/html")) {
      return new Response(upstreamRes.body, { status: upstreamRes.status, headers: outHeaders });
    }

    // Client-side helper to rewrite fetch, XHR, history, and dynamic element attributes
    const clientHelperScript = `<script>
      (function() {
        const PREFIX = ${JSON.stringify(proxyPrefix)};
        const ORIGIN = ${JSON.stringify(upstreamBase.origin)};
        const ALLOWED = ${JSON.stringify(allowed)};
        function rewriteUrl(raw) {
          if (!raw || typeof raw !== "string") return raw;
          if (raw.startsWith(PREFIX) || raw.startsWith("data:") || raw.startsWith("blob:") || raw.startsWith("javascript:") || raw.startsWith("#")) return raw;
          try {
            const parsed = new URL(raw, ORIGIN);
            if (ALLOWED.includes(parsed.hostname.toLowerCase())) {
              return PREFIX + parsed.pathname + parsed.search + parsed.hash;
            }
          } catch (_) {}
          return raw;
        }
        const origFetch = window.fetch;
        window.fetch = function(input, init) {
          if (typeof input === "string") return origFetch.call(this, rewriteUrl(input), init);
          if (input && input.url) return origFetch.call(this, new Request(rewriteUrl(input.url), input), init);
          return origFetch.apply(this, arguments);
        };
        const origOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function(method, url) {
          arguments[1] = rewriteUrl(url);
          return origOpen.apply(this, arguments);
        };
        const origPush = history.pushState;
        history.pushState = function(s, t, u) { return origPush.call(this, s, t, u ? rewriteUrl(String(u)) : u); };
        const origReplace = history.replaceState;
        history.replaceState = function(s, t, u) { return origReplace.call(this, s, t, u ? rewriteUrl(String(u)) : u); };
        const origSetAttr = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function(name, val) {
          if (["src", "href", "action"].includes(String(name).toLowerCase())) val = rewriteUrl(String(val));
          return origSetAttr.call(this, name, val);
        };
      })();
    </script>`;

    const rewriteAttr = (el, attr) => {
      const val = el.getAttribute(attr);
      if (!val || val.startsWith(proxyPrefix) || val.startsWith("data:") || val.startsWith("javascript:") || val.startsWith("#")) return;
      try {
        const parsed = new URL(val, upstreamUrl);
        if (allowed.includes(parsed.hostname.toLowerCase())) {
          el.setAttribute(attr, `${proxyPrefix}${parsed.pathname}${parsed.search}${parsed.hash}`);
        }
      } catch (_) {}
    };

    return new HTMLRewriter()
      .on("head", { element(el) { el.prepend(clientHelperScript, { html: true }); } })
      .on("a, link, area, base", { element(el) { rewriteAttr(el, "href"); } })
      .on("script, img, iframe, source, video, audio, embed", { element(el) { rewriteAttr(el, "src"); } })
      .on("form", { element(el) { rewriteAttr(el, "action"); } })
      .transform(new Response(upstreamRes.body, { status: upstreamRes.status, headers: outHeaders }));
  }
};

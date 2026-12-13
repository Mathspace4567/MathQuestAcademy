/**
 * MathQuest Academy Edge Reverse Proxy & Root App Server (Cloudflare Worker)
 * - Root ("/") serves MathQuest Academy HTML (from env.MATHQUEST_HTML, proxied from env.APP_ORIGIN,
 *   or an embedded fallback HTML page) instead of plain text.
 * - Prefix ("/go/<target>/<subpath>") reverse-proxies configured targets, strips frame/CSP headers,
 *   rewrites HTML attributes via HTMLRewriter, and injects client-side fetch/XHR/history/attribute rewriters.
 */

const DEFAULT_TARGETS = {
  // 1. KickMX
  kickmx: {
    origin: "https://www.kickmx.com",
    allowedHosts: ["kickmx.com", "www.kickmx.com"]
  },
  // 2. LarpGPT
  larpgpt: {
    origin: "https://larpgpt.com",
    allowedHosts: ["larpgpt.com", "www.larpgpt.com"]
  },
  // 3. Cork7
  cork7: {
    origin: "https://cork7.com",
    allowedHosts: ["cork7.com", "www.cork7.com"]
  },
  // 4. Coolmath Games
  coolmath: {
    origin: "https://www.coolmathgames.com",
    allowedHosts: ["coolmathgames.com", "www.coolmathgames.com"]
  },
  // 5. Jackson Hagen
  jacksonhagen: {
    origin: "https://jacksonhagen.vercel.app",
    allowedHosts: ["jacksonhagen.vercel.app"]
  },
  // 6. Classroom Games
  classroomgames: {
    origin: "https://classroomgame.github.io",
    allowedHosts: ["classroomgame.github.io"]
  },
  // 7. BFCM Skate
  bfcmskate: {
    origin: "https://bfcm.shopify.com/skate",
    allowedHosts: ["bfcm.shopify.com"]
  },
  // 8. Ragdoll Drop
  ragdolldrop: {
    origin: "https://ragdolldrop.io/",
    allowedHosts: ["ragdolldrop.io", "www.ragdolldrop.io"]
  },
  // 9. Free Web Games
  freewebgames: {
    origin: "https://freewebgames.io/",
    allowedHosts: ["freewebgames.io", "www.freewebgames.io"]
  },
  // 10. Funny School
  funnyschool: {
    origin: "https://funny-school.github.io/",
    allowedHosts: ["funny-school.github.io"]
  },
  // 11. VC FivePlay (GTA V or GTA IV will most likely not load)
  vcfiveplay: {
    origin: "https://vc.fiveplay.lol/",
    allowedHosts: ["vc.fiveplay.lol"],
    warningNote: "GTA V or GTA IV will most likely not load in this web/proxy environment."
  }
};

const FALLBACK_APP_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MathQuest Academy</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
    .card { max-width: 34rem; background: #1e293b; border: 1px solid #334155; border-radius: 1.25rem; padding: 1.75rem; box-shadow: 0 20px 50px rgba(0,0,0,.4); }
    h1 { margin: 0 0 0.5rem; font-size: 1.5rem; }
    p { margin: 0.5rem 0; color: #cbd5e1; line-height: 1.55; font-size: 0.95rem; }
    code { background: #0f172a; padding: 0.15rem 0.4rem; border-radius: 0.35rem; color: #93c5fd; }
  </style>
</head>
<body>
  <div class="card">
    <h1>🦉 MathQuest Academy Edge Worker Active</h1>
    <p>Set <code>APP_ORIGIN</code> (your hosted <code>index.html</code> URL) or <code>MATHQUEST_HTML</code> in your Cloudflare Worker environment variables to serve the full MathQuest Academy app at <code>/</code>.</p>
    <p>Reverse proxy routes are active under <code>/go/&lt;target&gt;/...</code>.</p>
  </div>
</body>
</html>`;

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const corsHeaders = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "*"
      };

      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      // 1. Handle Reverse Proxy Routes: /go/<targetKey>/<optionalSubPath>
      const proxyMatch = url.pathname.match(/^\/go\/([a-zA-Z0-9_-]+)(\/.*)?$/);
      if (proxyMatch) {
        return await handleReverseProxyRequest(request, env, url, proxyMatch[1].toLowerCase(), proxyMatch[2] || "/", corsHeaders);
      }

      // 2. Handle Root ("/") and Non-Proxy App Requests
      if (url.pathname === "/" || url.pathname === "/index.html") {
        // Option A: Embedded HTML string provided via Worker binding/var
        if (env && typeof env.MATHQUEST_HTML === "string" && env.MATHQUEST_HTML.trim().length > 0) {
          return new Response(env.MATHQUEST_HTML, {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=UTF-8",
              "Cache-Control": "no-cache",
              ...corsHeaders
            }
          });
        }

        // Option B: Fetch & serve hosted app origin (e.g. Vercel / GitHub Pages / Pages URL) at "/"
        if (env && typeof env.APP_ORIGIN === "string" && env.APP_ORIGIN.trim().length > 0) {
          const appOriginUrl = new URL(url.pathname + url.search, env.APP_ORIGIN.trim());
          const upstreamAppRes = await fetch(appOriginUrl.toString(), {
            method: request.method,
            headers: request.headers
          });
          const appHeaders = new Headers(upstreamAppRes.headers);
          appHeaders.delete("x-frame-options");
          appHeaders.delete("content-security-policy");
          Object.entries(corsHeaders).forEach(([k, v]) => appHeaders.set(k, v));
          return new Response(upstreamAppRes.body, {
            status: upstreamAppRes.status,
            headers: appHeaders
          });
        }

        // Option C: Clean HTML status & setup fallback when neither APP_ORIGIN nor MATHQUEST_HTML is set
        return new Response(FALLBACK_APP_HTML, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=UTF-8",
            ...corsHeaders
          }
        });
      }

      return new Response("Not Found", { status: 404, headers: corsHeaders });
    } catch (err) {
      return new Response(`Edge Proxy Error: ${err && err.message ? err.message : String(err)}`, {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=UTF-8" }
      });
    }
  }
};

/**
 * Proxies /go/<targetKey>/<subPath> to the configured origin, strips frame/CSP restrictions,
 * and rewrites HTML links/assets + client-side fetch/XHR/history/attribute calls.
 */
async function handleReverseProxyRequest(request, env, requestUrl, targetKey, subPath, corsHeaders) {
  const targets = resolveProxyTargets(env);
  const targetCfg = targets[targetKey];

  if (!targetCfg || !targetCfg.origin) {
    return new Response(`Unknown or unconfigured proxy target: ${targetKey}`, {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=UTF-8", ...corsHeaders }
    });
  }

  const upstreamBase = new URL(targetCfg.origin);
  const upstreamUrl = new URL(subPath + requestUrl.search, upstreamBase.origin);
  const allowedHosts = Array.isArray(targetCfg.allowedHosts) && targetCfg.allowedHosts.length > 0
    ? targetCfg.allowedHosts.map(h => String(h).toLowerCase())
    : [upstreamBase.hostname.toLowerCase()];

  if (!allowedHosts.includes(upstreamUrl.hostname.toLowerCase())) {
    return new Response(`Blocked host "${upstreamUrl.hostname}" outside allowedHosts for "${targetKey}"`, {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=UTF-8", ...corsHeaders }
    });
  }

  const proxyPrefix = `/go/${targetKey}`;
  const proxyOrigin = requestUrl.origin;

  const forwardHeaders = new Headers(request.headers);
  forwardHeaders.delete("host");
  forwardHeaders.set("Origin", upstreamBase.origin);
  forwardHeaders.set("Referer", `${upstreamBase.origin}/`);

  const fetchInit = {
    method: request.method,
    headers: forwardHeaders,
    redirect: "manual"
  };
  if (!["GET", "HEAD"].includes(request.method.toUpperCase())) {
    fetchInit.body = request.body;
  }

  const upstreamRes = await fetch(upstreamUrl.toString(), fetchInit);
  const outHeaders = new Headers(upstreamRes.headers);

  // Strip frame-blocking and restrictive CSP/COOP/COEP headers
  [
    "x-frame-options",
    "frame-options",
    "content-security-policy",
    "content-security-policy-report-only",
    "cross-origin-opener-policy",
    "cross-origin-embedder-policy"
  ].forEach(headerName => outHeaders.delete(headerName));

  Object.entries(corsHeaders).forEach(([k, v]) => outHeaders.set(k, v));

  // Rewrite redirect Location headers so redirects stay under /go/<targetKey>/...
  if (outHeaders.has("location")) {
    try {
      const locUrl = new URL(outHeaders.get("location"), upstreamUrl);
      if (allowedHosts.includes(locUrl.hostname.toLowerCase())) {
        outHeaders.set("location", `${proxyOrigin}${proxyPrefix}${locUrl.pathname}${locUrl.search}`);
      }
    } catch (_) {}
  }

  const contentType = outHeaders.get("content-type") || "";
  if (!contentType.toLowerCase().includes("text/html")) {
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: outHeaders
    });
  }

  const clientRewriterScript = `<script data-mq-proxy="1">
    (function() {
      const PREFIX = ${JSON.stringify(proxyPrefix)};
      const PROXY_ORIGIN = ${JSON.stringify(proxyOrigin)};
      const UPSTREAM_ORIGIN = ${JSON.stringify(upstreamBase.origin)};
      const ALLOWED_HOSTS = ${JSON.stringify(allowedHosts)};

      function rewriteTargetUrl(raw) {
        if (!raw || typeof raw !== "string") return raw;
        const trimmed = raw.trim();
        if (
          !trimmed ||
          trimmed.startsWith(PREFIX + "/") ||
          trimmed === PREFIX ||
          trimmed.startsWith(PROXY_ORIGIN + PREFIX) ||
          trimmed.startsWith("data:") ||
          trimmed.startsWith("blob:") ||
          trimmed.startsWith("javascript:") ||
          trimmed.startsWith("mailto:") ||
          trimmed.startsWith("#")
        ) {
          return raw;
        }
        try {
          const baseForParse = trimmed.startsWith("/") ? UPSTREAM_ORIGIN : window.location.href;
          const resolved = new URL(trimmed, baseForParse);
          if (ALLOWED_HOSTS.includes(resolved.hostname.toLowerCase())) {
            return PREFIX + resolved.pathname + resolved.search + resolved.hash;
          }
        } catch (_) {}
        return raw;
      }

      // Intercept window.fetch
      const nativeFetch = window.fetch;
      if (typeof nativeFetch === "function") {
        window.fetch = function(input, init) {
          try {
            if (typeof input === "string") {
              return nativeFetch.call(this, rewriteTargetUrl(input), init);
            }
            if (input && typeof input.url === "string") {
              const rewrittenReq = new Request(rewriteTargetUrl(input.url), input);
              return nativeFetch.call(this, rewrittenReq, init);
            }
          } catch (_) {}
          return nativeFetch.apply(this, arguments);
        };
      }

      // Intercept XMLHttpRequest.open
      const nativeXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method, url) {
        const args = Array.prototype.slice.call(arguments);
        if (typeof args[1] === "string") {
          args[1] = rewriteTargetUrl(args[1]);
        }
        return nativeXhrOpen.apply(this, args);
      };

      // Intercept history.pushState & history.replaceState
      const nativePushState = history.pushState;
      history.pushState = function(stateObj, title, urlArg) {
        const nextUrl = typeof urlArg === "string" ? rewriteTargetUrl(urlArg) : urlArg;
        return nativePushState.call(this, stateObj, title, nextUrl);
      };

      const nativeReplaceState = history.replaceState;
      history.replaceState = function(stateObj, title, urlArg) {
        const nextUrl = typeof urlArg === "string" ? rewriteTargetUrl(urlArg) : urlArg;
        return nativeReplaceState.call(this, stateObj, title, nextUrl);
      };

      // Intercept Element.prototype.setAttribute for src, href, action, poster
      const nativeSetAttribute = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function(attrName, attrVal) {
        const lower = String(attrName || "").toLowerCase();
        if (["src", "href", "action", "poster"].includes(lower) && typeof attrVal === "string") {
          return nativeSetAttribute.call(this, attrName, rewriteTargetUrl(attrVal));
        }
        return nativeSetAttribute.apply(this, arguments);
      };
    })();
  </script>`;

  const rewriteElementAttribute = (el, attrName) => {
    const val = el.getAttribute(attrName);
    if (
      !val ||
      val.startsWith(proxyPrefix + "/") ||
      val === proxyPrefix ||
      val.startsWith("data:") ||
      val.startsWith("blob:") ||
      val.startsWith("javascript:") ||
      val.startsWith("mailto:") ||
      val.startsWith("#")
    ) {
      return;
    }
    try {
      const resolved = new URL(val.trim(), upstreamUrl);
      if (allowedHosts.includes(resolved.hostname.toLowerCase())) {
        el.setAttribute(attrName, `${proxyPrefix}${resolved.pathname}${resolved.search}${resolved.hash}`);
      }
    } catch (_) {}
  };

  const rewriter = new HTMLRewriter()
    .on("head", {
      element(el) {
        el.prepend(clientRewriterScript, { html: true });
      }
    })
    .on("a[href], link[href], area[href], base[href]", {
      element(el) {
        rewriteElementAttribute(el, "href");
      }
    })
    .on("script[src], img[src], iframe[src], source[src], video[src], audio[src], embed[src]", {
      element(el) {
        rewriteElementAttribute(el, "src");
      }
    })
    .on("form[action]", {
      element(el) {
        rewriteElementAttribute(el, "action");
      }
    });

  return rewriter.transform(
    new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: outHeaders
    })
  );
}

function resolveProxyTargets(env) {
  const merged = { ...DEFAULT_TARGETS };
  if (env && typeof env.PROXY_TARGETS_JSON === "string" && env.PROXY_TARGETS_JSON.trim().length > 0) {
    try {
      const custom = JSON.parse(env.PROXY_TARGETS_JSON);
      if (custom && typeof custom === "object") {
        Object.assign(merged, custom);
      }
    } catch (_) {}
  }
  return merged;
}

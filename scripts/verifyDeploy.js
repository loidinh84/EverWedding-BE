import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

function parseArg(flag) {
  const prefix = `--${flag}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : "";
}

function hasFlag(flag) {
  return process.argv.includes(`--${flag}`);
}

const rawBaseUrl =
  parseArg("url") ||
  process.env.PUBLIC_API_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://127.0.0.1:${process.env.PORT || 5000}`;

const baseUrl = rawBaseUrl.replace(/\/+$/, "");
const requireHttps = hasFlag("require-https") || baseUrl.startsWith("https://");
const corsOrigin =
  parseArg("origin") ||
  String(process.env.FRONTEND_URL || "http://localhost:5173")
    .trim()
    .replace(/\/+$/, "");

const results = [];

function record(name, passed, detail) {
  results.push({ name, passed, detail });
  const badge = passed ? "PASS" : "FAIL";
  console.log(`[${badge}] ${name} — ${detail}`);
}

async function fetchTimed(url, options = {}) {
  const startedAt = Date.now();
  const res = await fetch(url, options);
  const elapsedMs = Date.now() - startedAt;
  return { res, elapsedMs };
}

async function runVerification() {
  console.log(`Verifying EverWedding-BE deployment at: ${baseUrl}`);

  if (requireHttps) {
    record(
      "HTTPS Scheme",
      baseUrl.startsWith("https://"),
      baseUrl.startsWith("https://")
        ? "Public endpoint uses HTTPS"
        : `Expected https:// but got ${baseUrl}`
    );
  }

  const root = await fetchTimed(`${baseUrl}/`);
  const rootJson = await root.res.json().catch(() => null);
  record(
    "GET / Service Root",
    root.res.status === 200 && rootJson?.status === "success",
    `HTTP ${root.res.status} (${root.elapsedMs}ms), version=${rootJson?.version || "n/a"}`
  );

  const health = await fetchTimed(`${baseUrl}/api/health`);
  const healthJson = await health.res.json().catch(() => null);
  const dbOk = healthJson?.data?.database?.status === "connected";
  const sslOk = healthJson?.data?.database?.ssl === true;
  record(
    "GET /api/health & Neon DB",
    health.res.status === 200 && healthJson?.status === "success" && dbOk,
    `HTTP ${health.res.status} (${health.elapsedMs}ms), db=${
      healthJson?.data?.database?.status || "unknown"
    }, ssl=${sslOk}, dbLatency=${healthJson?.data?.database?.latencyMs ?? "n/a"}ms`
  );

  const nosniff = health.res.headers.get("x-content-type-options") === "nosniff";
  const frameDeny = health.res.headers.get("x-frame-options") === "DENY";
  const noPoweredBy = !health.res.headers.get("x-powered-by");
  const hstsPresent = Boolean(health.res.headers.get("strict-transport-security"));
  const headersOk =
    nosniff && frameDeny && noPoweredBy && (!requireHttps || hstsPresent);
  record(
    "Security & HTTPS Headers",
    headersOk,
    `nosniff=${nosniff}, xfo=${frameDeny}, noXPoweredBy=${noPoweredBy}, hsts=${hstsPresent}`
  );

  const docsJsonRes = await fetchTimed(`${baseUrl}/api/docs.json`);
  const docsJson = await docsJsonRes.res.json().catch(() => null);
  const pathCount = docsJson?.paths ? Object.keys(docsJson.paths).length : 0;
  record(
    "GET /api/docs.json OpenAPI Spec",
    docsJsonRes.res.status === 200 &&
      docsJson?.openapi === "3.0.3" &&
      pathCount >= 100,
    `HTTP ${docsJsonRes.res.status} (${docsJsonRes.elapsedMs}ms), openapi=${
      docsJson?.openapi || "n/a"
    }, paths=${pathCount}`
  );

  const docsUiRes = await fetchTimed(`${baseUrl}/api/docs/`);
  const docsUiHtml = await docsUiRes.res.text().catch(() => "");
  record(
    "GET /api/docs/ Swagger UI",
    docsUiRes.res.status === 200 && /swagger-ui/i.test(docsUiHtml),
    `HTTP ${docsUiRes.res.status} (${docsUiRes.elapsedMs}ms)`
  );

  const preflight = await fetchTimed(`${baseUrl}/api/health`, {
    method: "OPTIONS",
    headers: {
      Origin: corsOrigin,
      "Access-Control-Request-Method": "GET",
    },
  });
  const acao = preflight.res.headers.get("access-control-allow-origin") || "";
  record(
    "CORS Preflight",
    (preflight.res.status === 204 || preflight.res.status === 200) &&
      Boolean(acao),
    `HTTP ${preflight.res.status}, Origin=${corsOrigin}, ACAO=${acao || "missing"}`
  );

  const failed = results.filter((r) => !r.passed);
  console.log(
    `\nSummary: ${results.length - failed.length}/${results.length} checks passed.`
  );
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

runVerification().catch((err) => {
  console.error("Deployment verification failed:", err.message);
  process.exitCode = 1;
});

import { readFileSync } from "node:fs";
const mode = process.argv[2];
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const pr = event.pull_request.number;
const head = event.pull_request.head.sha;
const root = `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/pulls/${pr}/artifacts`;
const headers = {
  Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Type": "application/json",
};
async function call(method, path = "", payload) {
  const t = Date.now();
  const r = await fetch(root + path, { method, headers, body: payload && JSON.stringify(payload) });
  const text = await r.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = text.slice(0, 200); }
  return { status: r.status, ms: Date.now() - t, json, retry: r.headers.get("retry-after"), perms: r.headers.get("x-accepted-github-permissions") };
}
const put = (name, body, extra = { type: "embedded_html" }) =>
  call("PUT", `/${encodeURIComponent(name)}`, { ...extra, body, commit_oid: head });
const show = (label, r) =>
  console.log("SPIKE", label, r.status, `${r.ms}ms`, "number=" + r.json?.number, "creator=" + r.json?.creator?.login,
    "perms=" + r.perms, "retry=" + r.retry, r.status >= 400 ? JSON.stringify(r.json).slice(0, 300) : "");
const html = readFileSync("spike/render.html", "utf8");
console.log("SPIKE head", head, "GITHUB_SHA", process.env.GITHUB_SHA);
if (mode === "read") {
  show("put with pull-requests:read", await put("FlowDelta readonly.html", html));
} else {
  show("create", await put("FlowDelta bot render.html", html));
  show("update", await put("FlowDelta bot render.html", html));
  show("update without type", await put("FlowDelta bot render.html", html, {}));
  const pad = (n) => html.replace("</body>", `<!--${"x".repeat(n - html.length - 7)}--></body>`);
  for (const mb of [10, 20, 40]) {
    const r = await put("FlowDelta bot size.html", pad(mb * 1024 * 1024));
    show(`size ${mb}MB`, r);
    if (r.status >= 400) break;
  }
  const t = Date.now();
  for (let i = 1; i <= 40; i++) {
    const r = await put(`FlowDelta bot burst ${i}.html`, html);
    if (r.status >= 400) { show(`burst ${i}`, r); break; }
    if (i === 40) show("burst 40 ok", r);
  }
  console.log("SPIKE burst total ms", Date.now() - t);
  const all = await call("GET", "?per_page=100&commit_oid=all");
  console.log("SPIKE listed", all.status, all.json.length);
  let deleted = 0;
  for (const a of all.json) if (/^FlowDelta bot (size|burst)/.test(a.name)) {
    const r = await call("DELETE", `/${a.number}`);
    if (r.status === 204) deleted++; else show(`delete ${a.number}`, r);
  }
  console.log("SPIKE deleted", deleted);
}

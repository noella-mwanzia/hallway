// src/action.ts
import { readFileSync } from "fs";
import { appendFileSync } from "fs";

// ../cli/dist/chunk-EJHGUNJR.js
var ApiError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
  status;
};
var HallwayApi = class {
  constructor(baseUrl, key) {
    this.baseUrl = baseUrl;
    this.key = key;
  }
  baseUrl;
  key;
  async call(method, path, body) {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.key}`,
        ...body ? { "content-type": "application/json" } : {}
      },
      ...body ? { body: JSON.stringify(body) } : {}
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error ?? `HTTP ${res.status}`);
    return data;
  }
  startScenario(name, vars = {}) {
    return this.call(
      "POST",
      `/scenarios/${encodeURIComponent(name)}/runs`,
      { vars }
    );
  }
  getRun(id) {
    return this.call("GET", `/runs/${encodeURIComponent(id)}`);
  }
  getComparison(id) {
    return this.call("GET", `/runs/${encodeURIComponent(id)}/comparison`);
  }
};
var SEVERITIES = ["nit", "minor", "major", "blocker"];
function failsThreshold(cmp, failOn) {
  if (failOn === "none") return false;
  const min = SEVERITIES.indexOf(failOn);
  if (min < 0) throw new Error(`--fail-on must be one of none, ${SEVERITIES.join(", ")}.`);
  return cmp.entries.some((e) => e.status === "new" && SEVERITIES.indexOf(e.severity) >= min);
}
var useColor = () => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
var paint = (code) => (s) => useColor() ? `\x1B[${code}m${s}\x1B[0m` : s;
var c = {
  dim: paint("2"),
  bold: paint("1"),
  red: paint("31"),
  yellow: paint("33"),
  green: paint("32"),
  cyan: paint("36"),
  magenta: paint("35")
};
var SEVERITY_COLOR = {
  blocker: c.red,
  major: c.red,
  minor: c.yellow,
  nit: c.dim
};
async function scenarioCommand(opts, write = (s) => process.stdout.write(`${s}
`)) {
  const api = new HallwayApi(opts.apiUrl, opts.apiKey);
  const { runId, links } = await api.startScenario(opts.scenario, opts.vars);
  write(`${c.bold("Hallway")} \xB7 scenario ${opts.scenario} \xB7 run ${runId}`);
  write(c.dim(`  ${links.run}`));
  const seen = /* @__PURE__ */ new Map();
  const deadline = Date.now() + (opts.timeoutMs ?? 30 * 6e4);
  let run;
  for (; ; ) {
    run = await api.getRun(runId);
    for (const p of run.personas) {
      const line = `${p.status}${p.outcome ? ` (${p.outcome.status})` : ""} \xB7 ${p.steps} steps \xB7 ${p.issues} issues`;
      if (seen.get(p.id) !== line) write(`  ${p.id.padEnd(22)} ${line}`);
      seen.set(p.id, line);
    }
    if (["succeeded", "failed", "cancelled"].includes(run.status)) break;
    if (Date.now() > deadline) throw new Error(`Run ${runId} did not finish in time.`);
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 2e3));
  }
  write(`Run ${runId}: ${run.status}`);
  if (run.status !== "succeeded")
    return {
      run,
      comparison: {
        runId,
        scenario: opts.scenario,
        baselineRunId: null,
        counts: { new: 0, still_present: 0, fixed: 0, dismissed: 0 },
        entries: [],
        links
      },
      failed: true
    };
  const comparison = await api.getComparison(runId);
  write(
    comparison.baselineRunId ? `Compared with ${comparison.baselineRunId}: ${comparison.counts.new} new, ${comparison.counts.still_present} still present, ${comparison.counts.fixed} fixed, ${comparison.counts.dismissed} dismissed` : "No baseline yet: every issue counts as new."
  );
  for (const e of comparison.entries.filter((x) => x.status === "new"))
    write(`  ${c.red("NEW")} [${e.severity}] ${e.title} (${e.route})`);
  const failed = opts.failOn ? failsThreshold(comparison, opts.failOn) : false;
  if (failed) write(c.red(`New issues at or above "${opts.failOn}".`));
  return { run, comparison, failed };
}

// src/action.ts
var MARKER = (scenario) => `<!-- hallway:scenario=${scenario} -->`;
var input = (env, name) => env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`]?.trim() || void 0;
function previewUrlFrom(env, event) {
  const explicit = input(env, "preview-url");
  if (explicit) return explicit;
  const ds = event.deployment_status;
  if (ds && ds.state === "success") return ds.environment_url || ds.target_url;
  return void 0;
}
async function prNumberFrom(event, gh) {
  const pr = event.pull_request?.number;
  if (pr) return pr;
  const sha = event.deployment?.sha;
  if (!sha) return void 0;
  const prs = await gh.request("GET", `/commits/${sha}/pulls`);
  return prs.find((p) => p.state === "open")?.number;
}
var GitHub = class {
  constructor(apiUrl, repo, token) {
    this.apiUrl = apiUrl;
    this.repo = repo;
    this.token = token;
  }
  apiUrl;
  repo;
  token;
  async request(method, path, body) {
    const res = await fetch(`${this.apiUrl}/repos/${this.repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...body ? { "content-type": "application/json" } : {}
      },
      ...body ? { body: JSON.stringify(body) } : {}
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${res.status}`);
    return res.status === 204 ? void 0 : res.json();
  }
};
function commentBody(scenario, run, cmp, failOn) {
  const fresh = cmp.entries.filter((e) => e.status === "new");
  const lines = [
    MARKER(scenario),
    `### Hallway \xB7 \`${scenario}\``,
    "",
    run.status !== "succeeded" ? `The run ended **${run.status}**. [Open it](${run.links.run}).` : fresh.length === 0 ? `No new usability issues${cmp.baselineRunId ? " compared with the baseline" : ""}. ${cmp.counts.still_present} still present, ${cmp.counts.fixed} fixed.` : `**${fresh.length} new issue${fresh.length === 1 ? "" : "s"}**${cmp.baselineRunId ? " compared with the baseline" : " (no baseline yet, so everything counts as new)"} \xB7 ${cmp.counts.still_present} still present \xB7 ${cmp.counts.fixed} fixed`,
    ""
  ];
  for (const e of fresh) {
    lines.push(
      `<details><summary><b>${e.severity}</b> \xB7 ${e.title} <code>${e.route}</code></summary>`,
      "",
      e.detail,
      ""
    );
    if (e.screenshotUrl)
      lines.push(`<img src="${e.screenshotUrl}" width="480" alt="Screenshot">`, "");
    if (e.replayUrl) lines.push(`[Replay the moment](${e.replayUrl})`, "");
    lines.push("</details>", "");
  }
  lines.push(
    `[Full report](${run.links.report}) \xB7 personas: ${run.personas.map((p) => `${p.id} (${p.outcome?.status ?? p.status})`).join(", ")}${failOn !== "none" ? ` \xB7 fails on new **${failOn}** or worse` : ""}`
  );
  return lines.join("\n");
}
async function upsertComment(gh, pr, scenario, body) {
  const comments = await gh.request("GET", `/issues/${pr}/comments?per_page=100`);
  const mine = comments.find((c2) => c2.body.includes(MARKER(scenario)));
  if (mine) {
    await gh.request("PATCH", `/issues/comments/${mine.id}`, { body });
    return "updated";
  }
  await gh.request("POST", `/issues/${pr}/comments`, { body });
  return "created";
}
async function runAction(env, log = console.log) {
  const scenario = input(env, "scenario");
  const apiUrl = input(env, "api-url");
  const apiKey = input(env, "api-key");
  const failOn = input(env, "fail-on") ?? "none";
  if (!scenario || !apiUrl || !apiKey)
    throw new Error("Inputs scenario, api-url and api-key are required.");
  const event = env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")) : {};
  const preview = previewUrlFrom(env, event);
  if (!preview)
    throw new Error(
      "No preview URL: set the preview-url input, or run on a successful deployment_status event (Vercel)."
    );
  const { run, comparison, failed } = await scenarioCommand(
    { scenario, vars: { preview_url: preview.replace(/\/$/, "") }, apiUrl, apiKey, failOn },
    log
  );
  let comment = "skipped";
  const token = input(env, "github-token");
  if (token && env.GITHUB_REPOSITORY) {
    const gh = new GitHub(
      env.GITHUB_API_URL ?? "https://api.github.com",
      env.GITHUB_REPOSITORY,
      token
    );
    const pr = await prNumberFrom(event, gh);
    if (pr)
      comment = await upsertComment(
        gh,
        pr,
        scenario,
        commentBody(scenario, run, comparison, failOn)
      );
    else log("Not a pull request (and no open PR for this deployment): skipping the comment.");
  }
  const newIssues = comparison.entries.filter((e) => e.status === "new").length;
  if (env.GITHUB_OUTPUT)
    appendFileSync(env.GITHUB_OUTPUT, `run-id=${run.id}
new-issues=${newIssues}
`);
  return { runId: run.id, newIssues, comment, failed };
}

// src/index.ts
if (process.env.GITHUB_ACTIONS === "true" && process.env.HALLWAY_ACTION_ENTRY !== "off") {
  runAction(process.env).then((r) => {
    if (r.failed) {
      console.log(`::error::Hallway found new issues at or above the fail-on threshold.`);
      process.exitCode = 1;
    }
  }).catch((e) => {
    console.log(`::error::${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  });
}
export {
  GitHub,
  MARKER,
  commentBody,
  prNumberFrom,
  previewUrlFrom,
  runAction,
  upsertComment
};

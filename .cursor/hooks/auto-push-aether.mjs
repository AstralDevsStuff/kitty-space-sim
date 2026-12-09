#!/usr/bin/env node
/**
 * Cursor stop / subagentStop hook: commit Kitty Space (aether) changes and
 * push to GitHub so Vercel can deploy https://kittyspacesim.vercel.app
 *
 * Never: git config, --no-verify, --force, --amend, audio binaries, secrets.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const DEBOUNCE_MS = 60_000;
const LOCK_STALE_MS = 120_000;
const LOCK_WAIT_MS = 90_000;
const GIT_TIMEOUT_MS = 45_000;
const PUSH_TIMEOUT_MS = 45_000;
const SITE = "https://kittyspacesim.vercel.app";
const AUTO_MSG = "chore: auto-deploy aether";

const LOCK_PATH = path.join(REPO_ROOT, ".git", "auto-push-aether.lock");
const PING_PATH = path.join(REPO_ROOT, ".git", "auto-push-aether.ping");
const STAMP_PATH = path.join(REPO_ROOT, ".git", "auto-push-aether.stamp");

const DRY_RUN =
  process.argv.includes("--dry-run") || process.env.AUTO_PUSH_DRY_RUN === "1";

let lockFd = null;

function log(msg) {
  process.stderr.write(`[auto-push-aether] ${msg}\n`);
}

function reply(obj) {
  if (lockFd != null) {
    releaseLock(lockFd);
    lockFd = null;
  }
  process.stdout.write(`${JSON.stringify(obj)}\n`);
  process.exit(0);
}

function sleep(ms) {
  const buf = new Int32Array(new SharedArrayBuffer(4));
  let left = ms;
  while (left > 0) {
    const chunk = Math.min(left, 1000);
    Atomics.wait(buf, 0, 0, chunk);
    left -= chunk;
  }
}

function posix(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\.\/+/, "");
}

function basename(p) {
  const n = posix(p);
  const i = n.lastIndexOf("/");
  return i >= 0 ? n.slice(i + 1) : n;
}

/** Root electron/ is ClipForge — not Kitty Space. aether/ covers a future shell. */
export function isDenied(file) {
  const n = posix(file);
  const base = basename(n);
  const lower = n.toLowerCase();

  if (!n || n === ".git" || n.startsWith(".git/")) return true;
  if (/(^|\/)node_modules(\/|$)/.test(n)) return true;
  if (/(^|\/)(\.vercel|dist|dist-electron|release)(\/|$)/.test(n)) return true;
  if (/(^|\/)\.env($|\.|\/)/.test(n) || base === ".env") return true;
  if (base.startsWith(".env") && base !== ".env.example") return true;
  if (base === "local.properties") return true;
  if (/\.(mp3|ogg|m4a|wav)$/i.test(base)) return true;
  if (/(^|\/)aether\/public\/audio\//.test(n) && /\.(mp3|ogg|m4a|wav)$/i.test(base)) {
    return true;
  }
  if (/(^|\/)kitty-space-unreal(\/|$)/.test(n)) return true;
  if (/(^|\/)(Binaries|Intermediate|Saved|DerivedDataCache)(\/|$)/.test(n)) return true;
  if (/\.(apk|aab|ap_|dex|keystore|jks|p12|pem)$/i.test(base)) return true;
  if (/\.key$/i.test(base) && base !== ".env.example") return true;
  if (/^(id_rsa|id_ed25519|id_dsa)$/i.test(base)) return true;
  if (/credential/i.test(base) || /(^|\/)secrets?(\/|$)/i.test(n)) return true;
  if (/secret/i.test(base) && !/\.(ts|js|tsx|jsx|css|html|md)$/i.test(base)) return true;
  if (base === "google-services.json" || base === "credentials.json") return true;
  if (/(^|\/)\.gradle(\/|$)/.test(n)) return true;
  if (n.includes("android/app/build/") || n.includes("android/.gradle/")) return true;
  if (lower.endsWith(".lock") && n.startsWith(".cursor/hooks/")) return true;
  if (/\.(stamp|log)$/i.test(base) && n.startsWith(".cursor/hooks/")) return true;
  return false;
}

export function isAllowed(file) {
  if (isDenied(file)) return false;
  const n = posix(file);
  if (n === "aether" || n.startsWith("aether/")) return true;
  if (n === ".cursor/hooks.json") return true;
  if (n.startsWith(".cursor/hooks/")) return true;
  if (n === ".gitignore") return true;
  return false;
}

function selfTest() {
  const cases = [
    ["aether/src/main.ts", true],
    ["aether/public/sw.js", true],
    ["aether/public/audio/.gitkeep", true],
    ["aether/public/audio/shop.mp3", false],
    ["aether/public/audio/title.ogg", false],
    ["aether/.env.local", false],
    [".env", false],
    ["aether/android/local.properties", false],
    ["aether/node_modules/foo.js", false],
    ["aether/dist/index.html", false],
    ["kitty-space-unreal/Binaries/Win64/x.exe", false],
    ["electron/main.ts", false],
    [".cursor/hooks/auto-push-aether.mjs", true],
    [".cursor/hooks.json", true],
    [".gitignore", true],
    ["package.json", false],
    ["aether/android/app/build/outputs/apk/debug/app-debug.apk", false],
  ];
  let failed = 0;
  for (const [file, want] of cases) {
    const got = isAllowed(file);
    if (got !== want) {
      failed += 1;
      log(`SELFTEST FAIL ${file} expected ${want} got ${got}`);
    }
  }
  if (failed) {
    reply({ followup_message: `auto-push self-test failed (${failed} cases)` });
  }
  log("SELFTEST ok");
  reply({});
}

function git(args, opts = {}) {
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: process.platform === "win32" ? "" : "true",
    GCM_INTERACTIVE: "Never",
    GIT_PAGER: "cat",
    ...(opts.env || {}),
  };
  const r = spawnSync("git", ["-c", "core.quotepath=false", ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    windowsHide: true,
    timeout: opts.timeout ?? GIT_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
    env,
  });
  return r;
}

function readStdin() {
  try {
    const raw = fs.readFileSync(0, "utf8");
    const text = raw.replace(/^\uFEFF/, "").trim();
    if (!text) return {};
    return JSON.parse(text);
  } catch (err) {
    log(`stdin JSON ignored: ${err.message || err}`);
    return {};
  }
}

function acquireLock() {
  const start = Date.now();
  while (Date.now() - start < LOCK_WAIT_MS) {
    try {
      const fd = fs.openSync(LOCK_PATH, "wx");
      fs.writeFileSync(fd, `${process.pid}\n${Date.now()}\n`);
      return fd;
    } catch (err) {
      if (err.code !== "EEXIST") {
        log(`lock open failed: ${err.message}`);
        return null;
      }
      try {
        const st = fs.statSync(LOCK_PATH);
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) {
          try {
            fs.unlinkSync(LOCK_PATH);
          } catch {
            /* retry */
          }
          continue;
        }
      } catch {
        /* missing; retry */
      }
      sleep(250);
    }
  }
  log("lock timeout — another hook is pushing");
  return null;
}

function releaseLock(fd) {
  try {
    if (fd != null) fs.closeSync(fd);
  } catch {
    /* ignore */
  }
  try {
    fs.unlinkSync(LOCK_PATH);
  } catch {
    /* ignore */
  }
}

function writePing() {
  const token = `${Date.now()}-${process.pid}-${Math.random()}`;
  fs.mkdirSync(path.dirname(PING_PATH), { recursive: true });
  fs.writeFileSync(PING_PATH, token, "utf8");
  return token;
}

function pingIsSuperseded(token) {
  try {
    const latest = fs.readFileSync(PING_PATH, "utf8").trim();
    return Boolean(latest) && latest !== token;
  } catch {
    return false;
  }
}

function parsePorcelain(buf) {
  const out = [];
  if (!buf) return out;
  const parts = buf.split("\0").filter((s) => s.length > 0);
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const file = posix(entry.slice(3));
    const rename = xy.includes("R") || xy.includes("C");
    if (rename) {
      const next = parts[i + 1] ? posix(parts[i + 1]) : "";
      if (next) {
        out.push(next);
        i += 1;
      }
      out.push(file);
    } else if (file) {
      out.push(file);
    }
  }
  return out;
}

function listDirty() {
  const r = git(["status", "--porcelain", "-z", "-uall"], { timeout: 30_000 });
  if (r.status !== 0) {
    log(`git status failed: ${(r.stderr || r.stdout || "").trim()}`);
    return [];
  }
  const files = parsePorcelain(r.stdout || "");
  const unique = [...new Set(files)];
  return unique.filter(isAllowed);
}

function listStagedAllowed() {
  const r = git(["diff", "--cached", "--name-only", "-z"], { timeout: 30_000 });
  if (r.status !== 0) return [];
  const names = (r.stdout || "").split("\0").filter(Boolean).map(posix);
  return [...new Set(names)].filter(isAllowed);
}

function unstageDenied() {
  const r = git(["diff", "--cached", "--name-only", "-z"], { timeout: 30_000 });
  if (r.status !== 0) return;
  const names = (r.stdout || "").split("\0").filter(Boolean).map(posix);
  const bad = names.filter((f) => !isAllowed(f));
  if (bad.length === 0) return;
  log(`unstaging ${bad.length} denied path(s)`);
  const spec = writePathspec(bad);
  gitPathspec(
    { cmd: ["restore", "--staged"], spec },
    { timeout: 30_000 },
  );
}

function writePathspec(files) {
  const spec = path.join(REPO_ROOT, ".git", "auto-push-aether.pathspec");
  fs.writeFileSync(spec, `${files.join("\0")}\0`, "utf8");
  return spec;
}

function gitPathspec(args, opts = {}) {
  const spec = args.spec;
  const gitArgs = [
    ...args.cmd,
    "--pathspec-from-file",
    spec,
    "--pathspec-file-nul",
  ];
  return git(gitArgs, opts);
}

function shortMessage(files) {
  const names = files
    .map((f) => basename(f))
    .filter((n) => n && n !== ".gitkeep");
  const uniq = [...new Set(names)].slice(0, 4);
  if (uniq.length === 0) return AUTO_MSG;
  if (files.length > 8) return AUTO_MSG;
  return `${AUTO_MSG} (${uniq.join(", ")})`;
}

function authorEnv() {
  const env = {};
  const ident = git(["var", "GIT_AUTHOR_IDENT"]);
  if (ident.status === 0 && (ident.stdout || "").trim()) return env;
  const name = (git(["log", "-1", "--format=%an"]).stdout || "").trim();
  const email = (git(["log", "-1", "--format=%ae"]).stdout || "").trim();
  if (!name || !email) return null;
  log(`using last-commit author via env (not git config): ${name}`);
  env.GIT_AUTHOR_NAME = name;
  env.GIT_AUTHOR_EMAIL = email;
  env.GIT_COMMITTER_NAME = name;
  env.GIT_COMMITTER_EMAIL = email;
  return env;
}

function currentBranch() {
  const r = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  const b = (r.stdout || "").trim();
  return b || "master";
}

function headSha() {
  return (git(["rev-parse", "--short=7", "HEAD"]).stdout || "").trim();
}

function isAuthFailure(text) {
  const t = String(text || "").toLowerCase();
  return (
    t.includes("authentication failed") ||
    t.includes("could not read username") ||
    t.includes("terminal prompts disabled") ||
    t.includes("could not prompt") ||
    t.includes("permission denied (publickey)") ||
    t.includes("authentication required") ||
    t.includes("http 401") ||
    t.includes("http 403") ||
    t.includes("403 forbidden") ||
    (t.includes("credentials") && t.includes("fail"))
  );
}

function followupForStop(event, payload) {
  if (event === "subagentStop") return {};
  if (!payload) return {};
  return { followup_message: payload };
}

function main() {
  if (process.argv.includes("--self-test")) {
    selfTest();
    return;
  }

  process.chdir(REPO_ROOT);

  if (!fs.existsSync(path.join(REPO_ROOT, ".git"))) {
    log("not a git repo");
    reply({});
  }

  const input = readStdin();
  const event =
    input.hook_event_name || (input.subagent_type ? "subagentStop" : "stop");
  const status = input.status || "completed";
  const loopCount = Number(input.loop_count || 0);

  log(`event=${event} status=${status} loop=${loopCount} dry=${DRY_RUN}`);

  if (status !== "completed") {
    reply({});
  }

  const dirtyBefore = listDirty();
  if (dirtyBefore.length === 0) {
    log("no allowed changes");
    reply({});
  }

  if (event === "subagentStop" && !DRY_RUN) {
    const token = writePing();
    log(`subagent debounce ${DEBOUNCE_MS}ms (${dirtyBefore.length} files)`);
    sleep(DEBOUNCE_MS);
    if (pingIsSuperseded(token)) {
      log("superseded by a later worker — skip");
      reply({});
    }
  } else if (event !== "subagentStop" && !DRY_RUN) {
    writePing();
    try {
      const stamp = fs.statSync(STAMP_PATH);
      const age = Date.now() - stamp.mtimeMs;
      if (age >= 0 && age < DEBOUNCE_MS) {
        const wait = DEBOUNCE_MS - age;
        log(`stop debounce remaining ${wait}ms`);
        sleep(wait);
      }
    } catch {
      /* no stamp */
    }
  }

  lockFd = acquireLock();
  if (lockFd == null) {
    reply({});
  }

  try {
    const files = listDirty();
    if (files.length === 0) {
      log("tree clean after wait");
      reply({});
    }

    if (DRY_RUN) {
      log(`DRY RUN would stage ${files.length} file(s):\n${files.join("\n")}`);
      reply({});
    }

    const spec = writePathspec(files);
    const add = gitPathspec({ cmd: ["add"], spec }, { timeout: 60_000 });
    if (add.status !== 0) {
      log(`git add failed: ${(add.stderr || add.stdout || "").trim()}`);
      reply({});
    }
    unstageDenied();

    const staged = listStagedAllowed();
    if (staged.length === 0) {
      log("nothing staged after filter");
      reply({});
    }

    const extra = authorEnv();
    if (extra == null) {
      const msg =
        "Auto-push skipped: git user.name/email is not set. Set it yourself (this hook never runs git config), then allow a git push once.";
      log(msg);
      reply(followupForStop(event, msg));
    }

    const msg = shortMessage(staged);
    const commitSpec = writePathspec(staged);
    const commit = gitPathspec(
      { cmd: ["commit", "-m", msg], spec: commitSpec },
      { env: extra, timeout: 60_000 },
    );
    const commitErr = `${commit.stderr || ""}\n${commit.stdout || ""}`;
    if (commit.status !== 0) {
      if (/nothing to commit/i.test(commitErr)) {
        log("nothing to commit");
        reply({});
      }
      log(`git commit failed: ${commitErr.trim()}`);
      reply(
        followupForStop(
          event,
          `Auto-push commit failed (hooks still run; never --no-verify). ${commitErr.trim().slice(0, 400)}`,
        ),
      );
    }

    const branch = currentBranch();
    const sha = headSha();
    log(`committed ${sha} on ${branch}: ${msg}`);

    const push = git(["push", "origin", branch], { timeout: PUSH_TIMEOUT_MS });
    const pushText = `${push.stderr || ""}\n${push.stdout || ""}`;
    if (push.error && push.error.code === "ETIMEDOUT") {
      const msgTimeout =
        "Auto-push timed out waiting for git push. Sign in with Git Credential Manager or `gh auth login`, then push origin once so Vercel can deploy.";
      log(msgTimeout);
      reply(followupForStop(event, msgTimeout));
    }
    if (push.status !== 0) {
      log(`git push failed: ${pushText.trim()}`);
      if (isAuthFailure(pushText)) {
        reply(
          followupForStop(
            event,
            "Auto-push needs GitHub credentials. Run `gh auth login` (or Git Credential Manager), allow git push origin master once, then Kitty Space will deploy on https://kittyspacesim.vercel.app.",
          ),
        );
      }
      reply(
        followupForStop(
          event,
          `Pushed commit missing: git push origin ${branch} failed. ${pushText.trim().slice(0, 400)}`,
        ),
      );
    }

    try {
      fs.writeFileSync(STAMP_PATH, `${sha} ${branch} ${Date.now()}\n`, "utf8");
    } catch {
      /* ignore */
    }

    const note =
      branch === "master" || branch === "main"
        ? `Pushed ${sha} to ${branch} — Vercel deploying ${SITE}`
        : `Pushed ${sha} to ${branch} (production is master; Vercel production may not update)`;
    log(note);
    reply(followupForStop(event, note));
  } finally {
    if (lockFd != null) {
      releaseLock(lockFd);
      lockFd = null;
    }
  }
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return (
      path.normalize(fileURLToPath(import.meta.url)) ===
      path.normalize(path.resolve(entry))
    );
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  try {
    main();
  } catch (err) {
    log(`fatal: ${err && err.stack ? err.stack : err}`);
    try {
      process.stdout.write("{}\n");
    } catch {
      /* ignore */
    }
    process.exit(0);
  }
}

// 문법 검사: index.html 안의 스크립트, worker.js, 송출도우미 server.js
// 사용: node scripts/check.mjs          → 전체 검사
//       node scripts/check.mjs --hook   → Claude Code 훅(편집 직후). stdin JSON의 파일만 검사, 실패 시 exit 2
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve, basename } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), "bbcheck-"));
const TARGETS = {
  html: join(ROOT, "site", "public", "index.html"),
  worker: join(ROOT, "site", "src", "worker.js"),
  helper: join(ROOT, "송출도우미", "server.js"),
};

function nodeCheck(file) {
  const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  return r.status === 0 ? null : (r.stderr || r.stdout || "").trim();
}

function checkHtml() {
  const html = readFileSync(TARGETS.html, "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (!scripts.length) return "index.html에서 <script>를 찾지 못했습니다";
  const errs = [];
  scripts.forEach((code, i) => {
    const f = join(TMP, `index-script-${i}.js`);
    writeFileSync(f, code);
    const e = nodeCheck(f);
    if (e) {
      // 오류 줄 번호를 index.html 기준으로 변환
      const offset = html.slice(0, html.indexOf(code)).split("\n").length - 1;
      errs.push(e.replace(/index-script-\d+\.js:(\d+)/g, (_, n) => `index.html:${+n + offset}`));
    }
  });
  // 자주 생기는 실수: 모드 분기 안에서 아래쪽 const를 쓰는 경우를 막기 위한 최소 검사
  if (!/const SUBT=/.test(html)) errs.push("SUBT 상수가 사라졌습니다 (휴대폰·스튜디오 교체 기능에 필요)");
  return errs.join("\n") || null;
}

function checkModule(file) {
  const f = join(TMP, basename(file).replace(/\.js$/, ".mjs"));
  writeFileSync(f, readFileSync(file, "utf8"));
  return nodeCheck(f);
}

const CHECKS = {
  html: checkHtml,
  worker: () => checkModule(TARGETS.worker),
  helper: () => nodeCheck(TARGETS.helper),
};

function run(keys) {
  let failed = 0;
  for (const k of keys) {
    const err = CHECKS[k]();
    if (err) { failed++; console.error(`❌ ${k}: ${err}`); }
    else console.log(`✅ ${k} 문법 정상`);
  }
  return failed;
}

if (process.argv.includes("--hook")) {
  let input = "";
  process.stdin.on("data", (d) => (input += d));
  process.stdin.on("end", () => {
    let path = "";
    try { path = JSON.parse(input).tool_input?.file_path || ""; } catch {}
    const p = path.replace(/\\/g, "/");
    const keys = p.endsWith("site/public/index.html") ? ["html"] : p.endsWith("site/src/worker.js") ? ["worker"] : p.endsWith("server.js") && p.includes("송출도우미") ? ["helper"] : [];
    if (!keys.length) process.exit(0);
    const failed = run(keys);
    if (failed) { console.error("문법 오류를 고친 뒤 계속하세요."); process.exit(2); }
    process.exit(0);
  });
} else {
  process.exit(run(Object.keys(CHECKS)) ? 1 : 0);
}

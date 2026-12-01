// 송출 도우미를 테스트 모드로 실행: 유튜브 대신 임시 폴더의 FLV 파일로 저장한다.
// 사용: npm run helper:test   (출력 파일 경로가 화면에 표시됨)
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const out = process.env.BBCAST_TEST_OUT || join(tmpdir(), "bbcast-test.flv");
console.log(`🧪 송출 도우미 테스트 모드 — 출력 파일: ${out}`);
const p = spawn(process.execPath, ["server.js"], {
  cwd: join(ROOT, "송출도우미"),
  env: { ...process.env, BBCAST_TEST_OUT: out },
  stdio: "inherit",
});
p.on("exit", (c) => process.exit(c ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => p.kill(s));

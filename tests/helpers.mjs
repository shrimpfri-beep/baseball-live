// 테스트 공용 도우미
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const req = createRequire(join(ROOT, "송출도우미", "package.json"));
export const FFMPEG = (() => { try { return req("ffmpeg-static"); } catch { return "ffmpeg"; } })();

/** 테스트 서버의 임시 사이트 암호 (playwright.config.mjs와 같아야 함) */
export const SITE_PW = "test-pass-1234";

/** 사이트 암호 로그인 (같은 브라우저 컨텍스트의 모든 페이지가 공유) */
export async function login(page) {
  const r = await page.context().request.post("/__auth/login", { data: SITE_PW, headers: { "Content-Type": "text/plain" } });
  if (!r.ok()) throw new Error("로그인 실패: " + r.status());
}

/** 해시 모드 페이지 열기 (해시만 바뀌면 다시 로드되지 않으므로 reload) */
export async function openMode(page, hash = "") {
  await login(page);
  await page.goto("/" + (hash ? "#" + hash : ""));
  if (hash) await page.reload();
  await page.waitForTimeout(800);
}

/** 대화상자(confirm/prompt) 자동 수락 */
export function autoAccept(page, promptText) {
  page.on("dialog", (d) => d.accept(promptText).catch(() => {}));
}

/** 페이지 오류 수집 */
export function collectErrors(page, tag, bag) {
  page.on("pageerror", (e) => bag.push(`${tag}: ${e.message}`));
}

/** 저장된 경기 상태 읽기 */
export const readState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("bbcast-v2")));

/** 기록 컨트롤에서 경기방 만들기 → {room, pin} */
export async function createRoom(page) {
  await page.click('[data-act="room"]');
  await page.click("#rmNew");
  await page.waitForFunction(() => /🟢/.test(document.getElementById("net")?.textContent || ""), null, { timeout: 15000 });
  const room = await page.evaluate(() => localStorage.getItem("bbcast-room"));
  const pin = await page.evaluate((r) => localStorage.getItem("bbcast-pin-" + r), room);
  await page.click("#rmClose");
  return { room, pin };
}

/** 테스트용 영상 파일 생성 (6초, 1280x720, 소리 포함) */
export function makeTestClip() {
  const out = join(tmpdir(), "bbcast-test-clip.mp4");
  if (!existsSync(out)) {
    spawnSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-f", "lavfi", "-i", "sine=frequency=440",
      "-t", "6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", out]);
  }
  return out;
}

/** 송출 결과 파일 분석: 해상도·fps·코덱·키프레임 시각 */
export function probeStream(file) {
  const info = spawnSync(FFMPEG, ["-hide_banner", "-i", file], { encoding: "utf8" }).stderr || "";
  const v = info.match(/Video: (\w+).*?(\d{3,4})x(\d{3,4}).*?([\d.]+) fps/);
  const a = info.match(/Audio: (\w+)/);
  const kf = spawnSync(FFMPEG, ["-hide_banner", "-i", file, "-vf", "select='eq(pict_type,I)',showinfo", "-an", "-f", "null", "-"], { encoding: "utf8" }).stderr || "";
  const keyTimes = [...kf.matchAll(/pts_time:([\d.]+)/g)].map((m) => +m[1]);
  return { vcodec: v?.[1], width: +v?.[2], height: +v?.[3], fps: +v?.[4], acodec: a?.[1], keyTimes };
}

// 실수 방지 버튼(data-hold)은 길게 눌러야 동작
export async function hold(page, sel, ms = 1100) {
  await page.locator(sel).hover();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
// 방송 스튜디오 탭: "air"(방송) / "prep"(준비)
export const stab = (page, t) => page.click(`[data-stab="${t}"]`);

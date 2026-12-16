// 송출: 스튜디오 → 송출 도우미(테스트 모드: 파일 저장) → 유튜브 규격 확인
import { test, expect } from "@playwright/test";
import { existsSync, rmSync } from "node:fs";
import { openMode, autoAccept, collectErrors, probeStream, hold, stab } from "./helpers.mjs";
import { STREAM_OUT } from "../playwright.config.mjs";

test("송출 결과가 유튜브 권장 규격(1080p·30fps·H.264·AAC·키프레임 2초)이다", async ({ page }) => {
  const errs = [];
  collectErrors(page, "studio", errs); autoAccept(page);
  if (existsSync(STREAM_OUT)) rmSync(STREAM_OUT);

  await openMode(page, "studio");
  await expect(page.locator("#hlp")).toContainText("🟢", { timeout: 15000 });
  await stab(page, "prep");
  await page.selectOption('[data-cc="0:dev"]', "test:bars");
  await page.waitForTimeout(800);
  await page.keyboard.press("1");
  await page.fill("#key", "e2e-test-key");
  await page.dispatchEvent("#key", "input");
  await stab(page, "air");

  await page.click("#goBtn");
  await expect(page.locator("#stats")).toContainText("송출 중", { timeout: 15000 });
  await page.waitForTimeout(9000);
  await hold(page, "#goBtn", 2300); // 방송 종료는 2초 길게
  await page.waitForTimeout(3000);

  expect(existsSync(STREAM_OUT)).toBe(true);
  const r = probeStream(STREAM_OUT);
  expect(r.vcodec).toBe("h264");
  expect([r.width, r.height]).toEqual([1920, 1080]);
  expect(r.fps).toBe(30);
  expect(r.acodec).toBe("aac");
  const kt = r.keyTimes.filter((t) => t >= 1); // 시작 직후 초기 키프레임 제외
  const gaps = kt.slice(1).map((t, i) => +(t - kt[i]).toFixed(2));
  expect(gaps.length).toBeGreaterThanOrEqual(3);
  for (const g of gaps) expect(g).toBeCloseTo(2, 1);
  expect(errs).toEqual([]);
});

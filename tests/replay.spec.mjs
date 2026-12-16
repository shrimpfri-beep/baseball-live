// 리플레이: 롤링 녹화 → 기록 입력 시각 기준 느린 재생 → 자동 복귀, 휴대폰·컨트롤 원격 버튼
import { test, expect, devices } from "@playwright/test";
import { openMode, autoAccept, collectErrors, createRoom, stab } from "./helpers.mjs";

// 송출 화면(pgm) 특정 지점 색 읽기 (1920×1080 기준 좌표)
const px = (page, x, y) => page.evaluate(([x, y]) => [...document.getElementById("pgm").getContext("2d").getImageData(x, y, 1, 1).data], [x, y]);
const repState = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem("bbcast-v2")).view.studio || {}).rep);

test("리플레이 녹화·재생·복귀·원격", async ({ browser }) => {
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const ctl = await ctx.newPage();
  collectErrors(ctl, "control", errs); autoAccept(ctl);
  await openMode(ctl);
  const { room, pin } = await createRoom(ctl);

  const st = await ctx.newPage();
  collectErrors(st, "studio", errs); autoAccept(st);
  await openMode(st, "studio");
  await st.waitForTimeout(2000);
  await stab(st, "prep");
  await st.selectOption('[data-cc="0:dev"]', "test:bars");
  await st.waitForTimeout(1000);

  // 녹화가 꺼져 있으면 버튼 비활성
  await expect(st.locator("#repBtn")).toBeDisabled();

  // 녹화 켜기 → 2초 조각이 쌓임
  await st.check("#repOn");
  await expect(st.locator("#repInfo")).toContainText(/녹화 중 · [3-9]조각/, { timeout: 12000 });
  expect(await repState(ctl)).toBe(1);
  await stab(st, "air");

  // 컨트롤에서 1루타 입력 → 스튜디오가 받은 시각이 마킹됨
  await ctl.click('[data-tab="live"]');
  await ctl.keyboard.press("1");
  await st.waitForTimeout(2500);
  const live = await px(st, 960, 300);

  // B 키 → 리플레이 시작: 버튼·배지·원격 상태 (입력칸에 커서가 있으면 단축키가 무시되므로 해제)
  await st.evaluate(() => document.activeElement && document.activeElement.blur());
  await st.keyboard.press("b");
  await expect(st.locator("#repBtn")).toContainText("리플레이 중지", { timeout: 3000 });
  await expect.poll(() => repState(ctl), { timeout: 5000 }).toBe(2);
  await st.waitForTimeout(800);
  const badge = await px(st, 1520, 72); // REPLAY 배지 배경(반투명 검정)
  expect(badge[0] + badge[1] + badge[2]).toBeLessThan(200);
  await st.locator("#pgm").screenshot({ path: test.info().outputPath("replay.png") });

  // 재생 중에는 녹화를 멈춤(리플레이가 다시 녹화되지 않게)
  const segsDuring = await st.locator("#repInfo").textContent();
  await st.waitForTimeout(2500);
  expect(await st.locator("#repInfo").textContent()).toBe(segsDuring);

  // 끝나면 자동 복귀 (10초 전~1초 후 ≈ 최대 7조각 × 2초 ÷ 0.5배 + 여유)
  await expect(st.locator("#repBtn")).toContainText("⏪ 리플레이", { timeout: 45000 });
  await expect.poll(() => repState(ctl), { timeout: 5000 }).toBe(1);
  expect(live.length).toBe(4);

  // 휴대폰 원격: 시작 → 중지
  const phCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const ph = await phCtx.newPage();
  collectErrors(ph, "phone", errs);
  await openMode(ph, `m?room=${room}&pin=${pin}`);
  await expect(ph.locator("#mNet")).toContainText("🟢", { timeout: 15000 });
  await ph.click('[data-m="cams"]');
  await ph.click('[data-m="sreq:replay:go"]');
  await expect(st.locator("#repBtn")).toContainText("리플레이 중지", { timeout: 8000 });
  await st.waitForTimeout(1500);
  await ph.click('[data-m="cams"]'); // 누르면 창이 닫히므로 다시 열기
  await expect(ph.locator('[data-m="sreq:replay:go"]')).toContainText("리플레이 중지", { timeout: 5000 });
  await ph.click('[data-m="sreq:replay:go"]');
  await expect(st.locator("#repBtn")).toContainText("⏪ 리플레이", { timeout: 8000 });

  // 데스크톱 컨트롤의 스튜디오 버튼
  await ctl.click('[data-act="sreq:replay:go"]');
  await expect(st.locator("#repBtn")).toContainText("리플레이 중지", { timeout: 8000 });
  await st.keyboard.press("b");
  await expect(st.locator("#repBtn")).toContainText("⏪ 리플레이", { timeout: 5000 });

  // 녹화 끄기 → 메모리 비움, 원격 버튼 사라짐
  await stab(st, "prep");
  await st.uncheck("#repOn");
  await expect.poll(() => repState(ctl), { timeout: 5000 }).toBe(0);

  expect(errs).toEqual([]);
  await phCtx.close(); await ctx.close();
});

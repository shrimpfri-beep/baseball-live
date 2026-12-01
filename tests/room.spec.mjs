// 경기방: 기록 컨트롤 ↔ 휴대폰 ↔ OBS 오버레이 실시간 동기화, PIN 차단
import { test, expect, devices } from "@playwright/test";
import { openMode, autoAccept, collectErrors, readState, createRoom } from "./helpers.mjs";

test("휴대폰 입력이 경기방을 거쳐 컨트롤·오버레이에 반영되고, 틀린 PIN은 막힌다", async ({ browser }) => {
  const errs = [];
  const lapCtx = await browser.newContext();
  const lap = await lapCtx.newPage();
  collectErrors(lap, "control", errs); autoAccept(lap);
  await openMode(lap);
  const { room, pin } = await createRoom(lap);

  // OBS 오버레이(다른 브라우저 = 경기방으로만 연결)
  const obsCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const obs = await obsCtx.newPage();
  collectErrors(obs, "overlay", errs);
  await openMode(obs, `overlay?room=${room}`);

  // 휴대폰
  const phCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const ph = await phCtx.newPage();
  collectErrors(ph, "phone", errs); autoAccept(ph);
  await openMode(ph, `m?room=${room}&pin=${pin}`);
  await expect(ph.locator("#mNet")).toContainText("🟢", { timeout: 15000 });

  await ph.click('[data-m="act:ball"]');
  await ph.click('[data-m="res"]');
  await ph.click('[data-m="pa:2B"]');
  await lap.waitForTimeout(1500);

  const s = await readState(lap);
  expect(s.game.bases[1]).toBeTruthy();         // 2루 주자
  expect(s.game.bi.away).toBe(1);               // 다음 타자 2번
  await expect(lap.locator("#plog")).toContainText("2루타");
  await expect(obs.locator(".batter")).toContainText("2번 타자");

  // 틀린 PIN
  const badCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const bad = await badCtx.newPage();
  await openMode(bad, `m?room=${room}&pin=0000`);
  await expect(bad.locator("#mNet")).toContainText("PIN", { timeout: 15000 });
  await bad.click('[data-m="act:strike"]');
  await lap.waitForTimeout(1000);
  expect((await readState(lap)).game.strikes).toBe(0);

  expect(errs).toEqual([]);
  for (const c of [lapCtx, obsCtx, phCtx, badCtx]) await c.close();
});

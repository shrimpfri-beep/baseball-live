// 카운트 자동 처리·3아웃 대기·낫아웃·번트파울·주자 키(7·8·9)
import { test, expect, devices } from "@playwright/test";
import { openMode, autoAccept, collectErrors, readState } from "./helpers.mjs";

const G = async (page) => (await readState(page)).game;
const keys = async (page, ...ks) => { for (const k of ks) { await page.keyboard.press(k); await page.waitForTimeout(60); } };

test("카운트 자동 전환과 1인 기록 단축키", async ({ page }) => {
  const errs = [];
  collectErrors(page, "control", errs); autoAccept(page);
  await openMode(page);

  // 3스트라이크 = 삼진(아웃 +1·다음 타자), 4볼 = 볼넷, 2스트라이크 파울 유지
  await keys(page, "s", "s", "f", "f");
  expect((await G(page)).strikes).toBe(2);
  await keys(page, "s");
  let g = await G(page);
  expect([g.outs, g.strikes, g.bi.away]).toEqual([1, 0, 1]);
  await keys(page, "b", "b", "b", "b");
  g = await G(page);
  expect(g.bases[0]).toBeTruthy();
  expect(g.balls).toBe(0);

  // 2스트라이크 번트 파울 = 삼진
  await keys(page, "s", "s", "Shift+F");
  expect((await G(page)).outs).toBe(2);

  // 주자 키: 9 = 1루 주자 진루 → 2루, Alt+8 = 2루 주자 아웃
  await keys(page, "9");
  g = await G(page);
  expect([!!g.bases[0], !!g.bases[1]]).toEqual([false, true]);
  await keys(page, "Alt+8");
  g = await G(page);
  // 3아웃 → 바로 넘어가지 않고 3초 대기, 화면에 3 OUT
  expect([g.outs, !!g.bases[1], g.half]).toEqual([3, false, "top"]);
  await expect(page.locator(".chgbar")).toContainText("3 OUT");
  // Z = 취소
  await keys(page, "z");
  g = await G(page);
  expect([g.outs, !!g.bases[1], g.chg]).toEqual([2, true, 0]);

  // 다시 3아웃 → 3초 뒤 자동 공수교대
  await keys(page, "Alt+8");
  await page.waitForTimeout(1500);
  expect((await G(page)).half).toBe("top");
  await expect.poll(async () => (await G(page)).half, { timeout: 5000 }).toBe("bottom");
  g = await G(page);
  expect([g.outs, g.chg]).toEqual([0, 0]);

  // 3아웃 대기 중 다음 입력 = 바로 공수교대 후 적용
  await keys(page, "k", "k", "k", "b");
  g = await G(page);
  expect([g.inning, g.half, g.balls, g.outs]).toEqual([2, "top", 1, 0]);

  // 낫아웃: 1루가 비었을 때 3번째 스트라이크 → O = 출루(삼진 기록은 유지)
  await keys(page, "s", "s", "s", "o");
  g = await G(page);
  expect([g.outs, !!g.bases[0]]).toEqual([0, true]);
  const s = await readState(page);
  expect(s.plays.at(-1).text).toContain("낫아웃 출루");
  // 1루 주자 있고 2아웃 전이면 낫아웃 불가(규칙)
  await keys(page, "s", "s", "s", "o");
  expect((await G(page)).outs).toBe(1);

  // X(주자 아웃): 주자가 1명이면 그 주자를 지움
  await keys(page, "x");
  g = await G(page);
  expect([g.outs, g.bases.filter(Boolean).length]).toEqual([2, 0]);

  expect(errs).toEqual([]);
});

test("휴대폰 엄지 패드: 버튼 안 카운트·화면 안에 고정", async ({ browser }) => {
  const errs = [];
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const ph = await ctx.newPage();
  collectErrors(ph, "phone", errs);
  await openMode(ph, "m");
  const close = ph.locator('#sheet.on [data-m="close"]');
  if (await close.count()) await close.first().click({ position: { x: 5, y: 5 } });
  await ph.click('.m-pad [data-m="act:ball"]');
  await ph.click('.m-pad [data-m="act:strike"]');
  await expect(ph.locator('.m-pad [data-m="act:ball"] i.f')).toHaveCount(1);
  await expect(ph.locator('.m-pad [data-m="act:strike"] i.f')).toHaveCount(1);
  const vh = ph.viewportSize().height;
  const bb = await ph.locator('.m-pad [data-m="act:ball"]').boundingBox();
  expect(bb.y).toBeGreaterThan(vh * 0.55); // 엄지가 닿는 아래쪽
  expect(bb.height).toBeGreaterThanOrEqual(72);
  // 기록 화면이 스크롤 없이 들어감
  expect(await ph.evaluate(() => { const m = document.querySelector(".m-main"); return m.scrollHeight - m.clientHeight; })).toBeLessThanOrEqual(2);
  expect(errs).toEqual([]);
  await ctx.close();
});

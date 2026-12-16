// 방송 스튜디오: CAM 1~5, 테스트 소스, 장면 전환, 자동 연출, 휴대폰 원격 전환
import { test, expect, devices } from "@playwright/test";
import { openMode, autoAccept, collectErrors, createRoom, makeTestClip, stab, hold } from "./helpers.mjs";

test("스튜디오 카메라·장면 전환·자동 연출·원격 전환", async ({ browser }) => {
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const ctl = await ctx.newPage();
  collectErrors(ctl, "control", errs); autoAccept(ctl);
  await openMode(ctl);
  const { room, pin } = await createRoom(ctl);

  const st = await ctx.newPage();
  collectErrors(st, "studio", errs); autoAccept(st);
  await openMode(st, "studio");
  await st.waitForTimeout(3000);

  // CAM 1~5 표기
  await expect(st.locator(".tile .tl")).toHaveText(["1 CAM 1", "2 CAM 2", "3 CAM 3", "4 CAM 4", "5 CAM 5"]);

  // CAM 1 = 테스트 화면, CAM 2 = 테스트 영상 파일, CAM 3 = 가상 카메라
  await stab(st, "prep");
  await st.selectOption('[data-cc="0:dev"]', "test:bars");
  await st.selectOption('[data-cc="1:dev"]', "test:file");
  await st.setInputFiles("#testFile", makeTestClip());
  await st.selectOption('[data-cc="2:dev"]', { index: 3 });
  await st.waitForTimeout(2500);
  await stab(st, "air");
  const tiles = await st.locator(".ts").allTextContents();
  for (const i of [0, 1, 2]) expect(tiles[i]).toMatch(/\d+×\d+/);

  // 단축키: 장면 F4(PIP), 카메라 5
  await st.keyboard.press("F4");
  await expect(st.locator("#pgmName")).toContainText("CAM 1 + CAM 2 작은 화면");
  await st.keyboard.press("5");
  await expect(st.locator("#pgmName")).toContainText("CAM 5");

  // 미리 고르고 전환
  await st.click('[data-mode="pvw"]');
  await st.keyboard.press("2");
  await expect(st.locator("#pgmName")).toContainText("CAM 5");
  await st.keyboard.press(" ");
  await expect(st.locator("#pgmName")).toContainText("CAM 2");
  await st.click('[data-mode="direct"]');
  await st.keyboard.press("F2");

  // 자동 연출: 3아웃 → 공수교대 장면, 첫 투구 → 기본 장면
  for (const k of ["k", "g", "a"]) await ctl.keyboard.press(k);
  await expect(st.locator("#pgmName")).toContainText("공수교대", { timeout: 5000 });
  await ctl.keyboard.press("b");
  await expect(st.locator("#pgmName")).toContainText("CAM 1 (기본)", { timeout: 5000 });

  // 휴대폰 원격 전환
  const phCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const ph = await phCtx.newPage();
  collectErrors(ph, "phone", errs);
  await openMode(ph, `m?room=${room}&pin=${pin}`);
  await expect(ph.locator("#mNet")).toContainText("🟢", { timeout: 15000 });
  await ph.click('[data-m="cams"]');
  await ph.click('[data-m="sreq:scene:s6"]');
  await expect(st.locator("#pgmName")).toContainText("CAM 3", { timeout: 8000 });

  // 1인 중계: 기록 컨트롤 창에서 F키 = 스튜디오 장면, Shift+숫자 = 카메라
  await ctl.bringToFront();
  await ctl.keyboard.press("F4");
  await expect(st.locator("#pgmName")).toContainText("CAM 1 + CAM 2 작은 화면", { timeout: 8000 });
  await ctl.keyboard.press("Shift+Digit2");
  await expect(st.locator("#pgmName")).toContainText("CAM 2", { timeout: 8000 });

  // 화면 검게(FTB): 짧게 누르면 무시, 1초 길게 누르면 동작
  await st.bringToFront();
  await st.click("#ftbBtn");
  await expect(st.locator("#ftbTag")).not.toHaveClass(/on/);
  await hold(st, "#ftbBtn");
  await expect(st.locator("#ftbTag")).toHaveClass(/on/);
  await st.waitForTimeout(900);
  const dark = await st.evaluate(() => [...document.getElementById("pgm").getContext("2d").getImageData(960, 300, 1, 1).data]);
  expect(dark[0] + dark[1] + dark[2]).toBeLessThan(30);
  await hold(st, "#ftbBtn", 500);
  await expect(st.locator("#ftbTag")).not.toHaveClass(/on/);

  expect(errs).toEqual([]);
  await phCtx.close(); await ctx.close();
});

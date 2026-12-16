// 자막 창: ` 키로 열기 · 숫자 1~9는 자막 창에서만 송출 · 기록 키와 겹치지 않음 · 슬롯 지정
import { test, expect } from "@playwright/test";
import { openMode, autoAccept, collectErrors, readState } from "./helpers.mjs";

test("자막 창: 숫자 키는 자막 창에서만 송출, 기록 창 키는 그대로", async ({ page, context }) => {
  const errs = [];
  collectErrors(page, "control", errs);
  autoAccept(page);
  // 테스트 브라우저에서는 '항상 위' 창을 잡을 수 없으므로 일반 새 창 방식으로 확인
  await page.addInitScript(() => { try { delete window.documentPictureInPicture; } catch (e) {} });
  await openMode(page);

  // 기록 창에서 숫자 1 = 안타 (자막 아님)
  await page.keyboard.press("1");
  let s = await readState(page);
  expect(s.view.cap && s.view.cap.on).toBeFalsy();
  expect(s.plays.length).toBeGreaterThan(0);

  // ` = 자막 창 열기
  const [deck] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Backquote")]);
  await expect(deck.locator(".dk-slot")).toHaveCount(9);
  await expect(deck.locator(".dk-slot kbd").first()).toHaveText("1");

  const plays0 = (await readState(page)).plays.length;
  const balls0 = (await readState(page)).game.balls;
  // 자막 창에서 숫자 3 = 3번 슬롯 송출, 기록은 늘지 않음
  await deck.keyboard.press("3");
  await page.waitForTimeout(200);
  s = await readState(page);
  expect(s.view.cap.on).toBe(true);
  expect(s.view.cap.item.id).toBe(s.captions[2].id);
  expect(s.plays.length).toBe(plays0);
  // 자막 창에서 B = 기록 안 됨(안내만)
  await deck.keyboard.press("b");
  await page.waitForTimeout(200);
  expect((await readState(page)).game.balls).toBe(balls0);
  await expect(deck.locator("#dkToast")).toContainText("기록 창을 클릭");
  // Esc = 내리기
  await deck.keyboard.press("Escape");
  await page.waitForTimeout(200);
  expect((await readState(page)).view.cap.on).toBe(false);
  // ↓ ↓ Enter = 목록 3번째 송출, Tab = 분류 바꾸기
  await deck.keyboard.press("ArrowDown");
  await deck.keyboard.press("ArrowDown");
  await deck.keyboard.press("Enter");
  await page.waitForTimeout(200);
  s = await readState(page);
  expect(s.view.cap.item.id).toBe(s.captions[2].id);
  await deck.keyboard.press("Tab");
  await expect(deck.locator(".dk-cats button.on")).not.toHaveText("전체");
  // Alt+Q~O = 분류 바로가기(고정), ←→ = 이전·다음 분류, Alt를 놓쳐도 송출되지 않음
  await deck.keyboard.press("Alt+R");
  await expect(deck.locator(".dk-cats button.on")).toContainText("타자");
  await expect(deck.locator(".dk-row")).toHaveCount(4);
  await deck.keyboard.press("ArrowRight");
  await expect(deck.locator(".dk-cats button.on")).toContainText("투수");
  await deck.keyboard.press("ArrowLeft");
  await expect(deck.locator(".dk-cats button.on")).toContainText("타자");
  const capTs = (await readState(page)).view.cap.ts;
  await deck.keyboard.press("r"); // Alt 없이 → 안내만
  await page.waitForTimeout(200);
  expect((await readState(page)).view.cap.ts).toBe(capTs);
  await deck.keyboard.press("Alt+Q");
  await expect(deck.locator(".dk-cats button.on")).toContainText("전체");
  // / = 검색
  await deck.keyboard.press("/");
  await deck.keyboard.type("쓰리런");
  await expect(deck.locator(".dk-row")).toHaveCount(1);

  // 기록 창은 계속 기록 키로 동작 (B = 볼)
  await page.bringToFront();
  await page.keyboard.press("b");
  await page.waitForTimeout(200);
  expect((await readState(page)).game.balls).toBe(balls0 + 1);
  // I · Q = 타자 정보 · 하단 자막 켜고 끄기
  const v0 = (await readState(page)).view;
  await page.keyboard.press("i");
  await page.keyboard.press("q");
  await page.waitForTimeout(200);
  const v1 = (await readState(page)).view;
  expect(v1.showBatter).toBe(!v0.showBatter);
  expect(v1.showTicker).toBe(!v0.showTicker);
  // ? = 단축키 도움말
  await page.keyboard.press("Shift+Slash");
  await expect(page.locator("#keyDlg")).toBeVisible();
  await page.keyboard.press("Escape");

  // 슬롯 지정: 자막 탭에서 BAT-04를 1번 키로 → 자막 창 1번이 바뀜
  await page.click('[data-tab="cap"]');
  await page.click('#capMountC [data-c="pick"][data-id="BAT-04"]');
  await page.selectOption('#capMountC [data-c="f:hk"]', "1");
  await page.click('#capMountC [data-c="save"]');
  s = await readState(page);
  expect(s.captions.find((x) => x.id === "BAT-04").hk).toBe(1);
  expect(s.captions.filter((x) => +x.hk === 1).length).toBe(1);
  // BAT-04는 원래 앞 9개(기본 슬롯) 안에 있었음 → 1번으로 옮기고, 원래 1번·BAT-04 자리 외 7개는 그대로
  expect(s.captions.filter((x) => +x.hk >= 1).length).toBe(8);
  await expect(deck.locator('.dk-slot[data-d="slot|0"] span')).toContainText("쓰리런");
  await deck.keyboard.press("Escape"); // 검색칸에서 나오기
  await deck.keyboard.press("1");
  await page.waitForTimeout(200);
  expect((await readState(page)).view.cap.item.id).toBe("BAT-04");
  await expect(page.locator('#capMountC .capcard[data-id="BAT-04"] .slotk')).toHaveText("1");

  expect(errs).toEqual([]);
});

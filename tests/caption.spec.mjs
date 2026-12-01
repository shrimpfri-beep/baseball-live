// 예능 자막: 방송 레퍼런스 5종 스타일 · 프리셋 24종 · 수정·저장 · 송출(오버레이 캔버스) · 자동 내림 · 스튜디오/휴대폰 패널
import { test, expect } from "@playwright/test";
import { openMode, autoAccept, collectErrors, readState } from "./helpers.mjs";

// #capb 캔버스에 실제로 그려진 픽셀 수
const capPixels = (page) => page.evaluate(() => {
  const cv = document.querySelector("#capb canvas");
  if (!cv) return 0;
  const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++;
  return n;
});

test("자막 패널: 프리셋 송출·수정 저장·자동 내림이 오버레이와 동기화된다", async ({ page, context }) => {
  const errs = [];
  collectErrors(page, "control", errs);
  autoAccept(page);
  await openMode(page);

  await page.click('[data-tab="cap"]');
  await expect(page.locator("#capMountC .capcard")).toHaveCount(24);
  // 방송 미리보기가 자막 탭으로 옮겨옴
  await expect(page.locator("#capPrev .preview #capb")).toHaveCount(1);

  // 오버레이 창 (같은 브라우저 → BroadcastChannel 동기화)
  const ov = await context.newPage();
  collectErrors(ov, "overlay", errs);
  await openMode(ov, "overlay");

  // 카테고리 필터 + 검색
  await page.click('#capMountC [data-c="cat"][data-k="BAT"]');
  await expect(page.locator("#capMountC .capcard")).toHaveCount(4);
  await page.fill('#capMountC [data-c="q"]', "쓰리런");
  await expect(page.locator("#capMountC .capcard")).toHaveCount(1);

  // 카드 ▶ = 바로 송출
  await page.click('#capMountC [data-c="go"][data-id="BAT-04"]');
  let s = await readState(page);
  expect(s.view.cap.on).toBe(true);
  expect(s.view.cap.item.id).toBe("BAT-04");
  expect(s.view.cap.dur).toBe(5);
  await expect(page.locator("#capMountC [data-c='stat']")).toContainText("송출 중");
  await expect(ov.locator("#capb canvas")).toHaveCount(1);
  expect(await capPixels(ov)).toBeGreaterThan(500);
  expect(await capPixels(page)).toBeGreaterThan(500);

  // Esc = 내리기
  await page.keyboard.press("Escape");
  s = await readState(page);
  expect(s.view.cap.on).toBe(false);
  await expect(ov.locator("#capb canvas")).toHaveCount(0, { timeout: 2000 });

  // 수정 → 저장 → 송출
  await page.fill('#capMountC [data-c="q"]', "");
  await page.click('#capMountC [data-c="cat"][data-k="ALL"]');
  await page.click('#capMountC .capcard[data-id="PSY-01"]');
  await page.fill('#capMountC [data-c="f:part1"]', "이번엔 꼭");
  await page.fill('#capMountC [data-c="f:part2"]', "친다!");
  await page.click('#capMountC [data-c="st"][data-k="fireTwoTone"]');
  await page.click('#capMountC [data-c="save"]');
  s = await readState(page);
  const saved = s.captions.find((c) => c.id === "PSY-01");
  expect(saved.part1).toBe("이번엔 꼭");
  expect(saved.part2).toBe("친다!");
  expect(saved.style).toBe("fireTwoTone");

  // 표시 시간 3초 → 자동으로 내려감
  await page.selectOption('#capMountC [data-c="dur"]', "3");
  await page.click('#capMountC [data-c="send"]');
  s = await readState(page);
  expect(s.view.cap.item.part2).toBe("친다!");
  expect(s.view.cap.item.style).toBe("fireTwoTone");
  await expect(ov.locator("#capb canvas")).toHaveCount(1);
  await page.waitForTimeout(4200);
  s = await readState(page);
  expect(s.view.cap.on).toBe(false);
  await expect(ov.locator("#capb canvas")).toHaveCount(0);

  // 새 자막 만들기 → 25개, 기본 복원 → 24개
  await page.click('#capMountC [data-c="new"]');
  await expect(page.locator("#capMountC .capcard")).toHaveCount(25);
  await page.click('#capMountC [data-c="reset"]');
  await page.click('#capMountC [data-c="reset"]');
  await expect(page.locator("#capMountC .capcard")).toHaveCount(24);
  s = await readState(page);
  expect(s.captions.find((c) => c.id === "PSY-01").part1).toBe("제발 스트라이크만");

  // 중계 탭으로 돌아가면 미리보기도 제자리로
  await page.click('[data-tab="live"]');
  await expect(page.locator("#p-live .preview #capb")).toHaveCount(1);
  expect(errs).toEqual([]);
});

test("스튜디오와 휴대폰에서도 자막을 보내고 내릴 수 있다", async ({ page, context }) => {
  const errs = [];
  collectErrors(page, "studio", errs);
  autoAccept(page);
  await openMode(page, "studio");
  await expect(page.locator("#capMount .capcard")).toHaveCount(24);
  await page.click('#capMount [data-c="go"][data-id="DUG-01"]');
  let s = await readState(page);
  expect(s.view.cap.on).toBe(true);
  expect(s.view.cap.item.id).toBe("DUG-01");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Escape");
  s = await readState(page);
  expect(s.view.cap.on).toBe(false);

  const m = await context.newPage();
  collectErrors(m, "mobile", errs);
  await m.setViewportSize({ width: 390, height: 844 });
  await openMode(m, "m");
  await m.click('[data-m="close"]').catch(() => {}); // 경기방 입장 안내 닫기
  await m.click('.m-top [data-m="caps"]');
  await m.click('[data-m="caps:SIT"]');
  await expect(m.locator(".mcap")).toHaveCount(4);
  await m.click('[data-m="capgo:SIT-03"]');
  await page.waitForTimeout(400);
  s = await readState(page);
  expect(s.view.cap.on).toBe(true);
  expect(s.view.cap.item.id).toBe("SIT-03");
  // 스튜디오 패널 상태 표시도 갱신
  await expect(page.locator("#capMount [data-c='stat']")).toContainText("승리까지 남은 아웃카운트 1개");

  // 고쳐서 보내기
  await m.click('.m-top [data-m="caps"]');
  await m.click('[data-m="capsel:SIT-04"]');
  await m.fill("#cP2", "끝까지 간다!");
  await m.click('[data-m="capsend"]');
  await page.waitForTimeout(400);
  s = await readState(page);
  expect(s.view.cap.item.part2).toBe("끝까지 간다!");
  expect(s.captions.find((c) => c.id === "SIT-04").part2).toBe("외나무다리!");
  expect(errs).toEqual([]);
});

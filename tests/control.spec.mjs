// 기록 컨트롤: 라인업 일괄 입력 → 타석 기록 → 통계·기록지
import { test, expect } from "@playwright/test";
import { openMode, autoAccept, collectErrors, readState, hold } from "./helpers.mjs";

test("라인업 입력과 타석 기록이 통계·기록지에 반영된다", async ({ page }) => {
  const errs = [];
  collectErrors(page, "control", errs);
  autoAccept(page);
  await openMode(page);

  // 라인업 일괄 입력
  await page.click('[data-tab="lineup"]');
  await page.click("#p-lineup details summary >> nth=0");
  await page.fill("#bulk-away", ["1 김하늘 중", "2 이수진 SS", "3 박지은 2루", "4 최민지 1B", "5 정다은 3B", "6 강유나 LF", "7 조은비 RF", "8 윤서아 C", "9 한지민 지명", "11 오세라 P", "15 서예린"].join("\n"));
  await page.click('[data-act="bulk:away"]');
  await page.click('[data-tab="live"]');

  // 볼, 스트, 1루타, 2루타, 삼진, 땅볼, 홈런
  for (const k of ["b", "s", "1", "2", "k", "g", "4"]) await page.keyboard.press(k);
  await page.waitForTimeout(300);

  const s = await readState(page);
  expect(s.game.line.away[0]).toBe(3);
  expect(s.game.outs).toBe(2);
  expect(s.game.hits.away).toBe(3);
  const hr = Object.values(s.stats).find((x) => x.hr === 1);
  expect(hr.rbi).toBe(3);
  const T = s.teams.away;
  expect(T.roster.find((p) => p.id === T.lineup[0].pid).name).toBe("김하늘");

  // 경기 종료 → 기록지
  await hold(page, '[data-act="end"]');
  await expect(page.locator("#repArea")).toContainText("홈런(3타점)");
  await expect(page.locator("#repArea")).toContainText("김하늘");
  expect(errs).toEqual([]);
});

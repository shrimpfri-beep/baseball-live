// 사이트 암호 잠금 · 열쇠 링크 · 설정 저장(서버·파일)
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openMode, autoAccept, collectErrors, readState, SITE_PW } from "./helpers.mjs";

test("암호 없이는 잠기고, 맞는 암호·열쇠 링크로만 열린다", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  // 잠긴 화면
  await page.goto("/#studio");
  await expect(page.locator("h1")).toContainText("야구 라이브 중계");
  await expect(page.locator("#pw")).toBeVisible();
  expect((await ctx.request.get("/qrcode.js")).status()).toBe(401);
  expect((await ctx.request.get("/__settings")).status()).toBe(401);
  // 틀린 암호
  await page.fill("#pw", "0000");
  await page.click("button");
  await expect(page.locator("#m")).toContainText("맞지 않습니다");
  // 맞는 암호 → 원래 보던 #studio 화면으로
  await page.fill("#pw", SITE_PW);
  await page.click("button");
  await expect(page.locator("#capMount")).toBeVisible({ timeout: 10000 });
  const st = await (await ctx.request.get("/__auth/status")).json();
  expect(st.enabled).toBe(true);
  expect(st.key).toMatch(/^[0-9a-f]{64}$/);

  // 열쇠 링크: 새 기기(로그인 안 됨)에서 바로 열리고 주소에서 열쇠가 지워짐
  const phCtx = await browser.newContext();
  const ph = await phCtx.newPage();
  await ph.goto(`/?key=${st.key}#overlay`);
  await expect(ph.locator("#capb")).toHaveCount(1);
  expect(ph.url()).not.toContain("key=");
  expect(ph.url()).toContain("#overlay");
  // 틀린 열쇠는 잠김
  const badCtx = await browser.newContext();
  const bad = await badCtx.newPage();
  await bad.goto("/?key=deadbeef#overlay");
  await expect(bad.locator("#pw")).toBeVisible();

  // 로그아웃
  await ctx.request.post("/__auth/logout");
  expect((await ctx.request.get("/")).status()).toBe(401);
  await Promise.all([ctx.close(), phCtx.close(), badCtx.close()]);
});

test("설정을 서버에 저장하고 다른 기기에서 불러온다 (스트림 키 제외)", async ({ browser }) => {
  const errs = [];
  const aCtx = await browser.newContext();
  const a = await aCtx.newPage();
  collectErrors(a, "A", errs);
  autoAccept(a);
  await openMode(a);
  await a.evaluate(() => localStorage.setItem("bbcast-studio2", JSON.stringify({ key: "SECRET-KEY", preset: "720p30", cams: [{ id: "c1", name: "1루 쪽" }] })));
  // 대회명 바꾸고 서버 저장
  await a.click('[data-tab="settings"]');
  await a.fill('[data-set="title"]', "노원구청장배 결승");
  await a.click('#setMountC [data-s="up"]');
  await expect(a.locator('#setMountC [data-s="msg"]')).toContainText("서버에 저장했습니다");
  // 휴대폰 QR·OBS 주소에 열쇠가 붙음
  await expect(a.locator("#p-settings code").first()).toContainText("?key=");

  // 다른 노트북: 서버에서 불러오기
  const bCtx = await browser.newContext();
  const b = await bCtx.newPage();
  collectErrors(b, "B", errs);
  autoAccept(b);
  await openMode(b);
  await b.evaluate(() => localStorage.setItem("bbcast-studio2", JSON.stringify({ key: "B-OWN-KEY" })));
  await b.click('[data-tab="settings"]');
  await expect(b.locator('#setMountC [data-s="msg"]')).toContainText("마지막으로 저장");
  await b.click('#setMountC [data-s="down"]');
  await expect(b.locator('#setMountC [data-s="msg"]')).toContainText("서버에서 불러왔습니다");
  const s = await readState(b);
  expect(s.settings.title).toBe("노원구청장배 결승");
  const studio = await b.evaluate(() => JSON.parse(localStorage.getItem("bbcast-studio2")));
  expect(studio.preset).toBe("720p30");
  expect(studio.cams[0].name).toBe("1루 쪽");
  expect(studio.key).toBe("B-OWN-KEY"); // 이 기기의 키 유지, A의 키는 안 넘어옴
  const raw = await (await b.context().request.get("/__settings")).text();
  expect(raw).not.toContain("SECRET-KEY");

  // 파일로 저장
  const [dl] = await Promise.all([b.waitForEvent("download"), b.click('#setMountC [data-s="file"]')]);
  const file = JSON.parse(readFileSync(await dl.path(), "utf8"));
  expect(file.app).toBe("bbcast");
  expect(file.settings.title).toBe("노원구청장배 결승");
  expect(file.studio.key).toBeUndefined();
  expect(errs).toEqual([]);
  await Promise.all([aCtx.close(), bCtx.close()]);
});

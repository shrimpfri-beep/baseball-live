// 휴대폰 무선 카메라: 휴대폰 브라우저 → (경기방 신호) → 방송 스튜디오 CAM 슬롯, ON AIR 표시, 끊김·PIN 차단
import { test, expect, devices } from "@playwright/test";
import { openMode, autoAccept, collectErrors, createRoom, stab } from "./helpers.mjs";

const camCfg = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("bbcast-studio2") || "{}").cams || []);

test("휴대폰 카메라가 무선으로 스튜디오 CAM 4에 들어오고 ON AIR가 표시된다", async ({ browser }) => {
  const errs = [];
  const lapCtx = await browser.newContext();
  const lap = await lapCtx.newPage();
  collectErrors(lap, "control", errs); autoAccept(lap);
  await openMode(lap);
  const { room, pin } = await createRoom(lap);

  const studio = await lapCtx.newPage();
  collectErrors(studio, "studio", errs); autoAccept(studio);
  await openMode(studio, "studio");
  await stab(studio, "prep");
  await expect(studio.locator("#phoneBox")).toContainText("QR로 연결");
  await expect(studio.locator("#ts-c4")).toContainText("사용 안 함");
  // QR 창
  await studio.click("#phQR");
  await expect(studio.locator("#phQRBox svg")).toHaveCount(1);
  await studio.click('[data-ph="close"]');

  const phCtx = await browser.newContext({ ...devices["Pixel 7"], permissions: ["camera"] });
  const ph = await phCtx.newPage();
  collectErrors(ph, "phone", errs);
  await openMode(ph, `cam?room=${room}&pin=${pin}&slot=c4`);
  await expect(ph.locator("#cst")).toContainText("경기방 연결됨", { timeout: 15000 });
  await ph.fill("#cname", "1루 쪽");
  await ph.locator("#cname").blur();
  await ph.click("#cgo");

  // 스튜디오: 비어 있던 CAM 4에 자동으로 휴대폰 영상
  await expect(studio.locator("#ts-c4")).toContainText("×", { timeout: 20000 });
  await expect(studio.locator("#phoneBox")).toContainText("1루 쪽");
  expect((await camCfg(studio)).find((c) => c.id === "c4").dev).toBe("phone");
  const vw = await studio.evaluate(() => document.querySelector('.tile[data-cam="c4"] video').videoWidth);
  expect(vw).toBeGreaterThan(0);
  await expect(ph.locator("#cst")).toContainText("스튜디오 연결됨", { timeout: 10000 });
  // 연결 품질이 휴대폰과 스튜디오 양쪽에 표시
  await expect(ph.locator("#cstat")).toContainText("Mbps", { timeout: 8000 });
  await expect(studio.locator("#phoneBox")).toContainText("fps", { timeout: 8000 });
  // 휴대폰에 CAM 칸 상태: CAM 4 = 이 휴대폰, CAM 2 = 다른 카메라(가짜 장치), 경고 없음
  await expect(ph.locator('[data-slot="c4"] small')).toHaveText("이 휴대폰", { timeout: 5000 });
  await expect(ph.locator('[data-slot="c2"] small')).toHaveText("다른 카메라");
  await expect(ph.locator("#cwarn")).not.toContainText("다른 카메라가 쓰는 중");

  // CAM 4로 전환 → 휴대폰에 ON AIR
  await studio.locator("body").click({ position: { x: 5, y: 5 } });
  await studio.keyboard.press("4");
  await expect(ph.locator("#ctally")).toContainText("ON AIR", { timeout: 5000 });
  await expect(ph.locator("#camp")).toHaveClass(/onair/);
  await studio.keyboard.press("1");
  await expect(ph.locator("#ctally")).not.toContainText("ON AIR", { timeout: 5000 });

  // 스튜디오 새로고침 → 휴대폰이 자동으로 다시 연결
  await studio.reload();
  await expect(studio.locator("#ts-c4")).toContainText("×", { timeout: 25000 });

  // 휴대폰에서 중지 → 스튜디오는 대기 상태
  await ph.click("#cgo");
  await expect(studio.locator("#ts-c4")).toContainText("휴대폰 연결 대기", { timeout: 10000 });

  // 다른 카메라가 쓰는 칸(CAM 3)을 고르면 휴대폰에 안내 → 노트북에서 장치를 휴대폰으로 바꾸면 들어옴
  await ph.click('[data-slot="c3"]');
  await ph.click("#cgo");
  await expect(ph.locator("#cwarn")).toContainText("다른 카메라가 쓰는 중", { timeout: 15000 });
  await expect(studio.locator("#phoneBox")).toContainText("다른 장치 사용 중");
  await stab(studio, "prep");
  await studio.selectOption('[data-cc="2:dev"]', "phone");
  await expect(studio.locator("#ts-c3")).toContainText("×", { timeout: 10000 });
  await expect(ph.locator("#cwarn")).not.toContainText("다른 카메라가 쓰는 중", { timeout: 8000 });
  await ph.click("#cgo");

  // 기록 컨트롤 📡 창: 카메라용 QR과 링크
  await lap.click('[data-act="room"]');
  await lap.click('[data-rq="c5"]');
  await expect(lap.locator("#roomDlg code").first()).toContainText("#cam?room=");
  await expect(lap.locator("#roomDlg code").first()).toContainText("slot=c5");
  await expect(lap.locator("#roomDlg #qr svg")).toHaveCount(1);

  // 짧은 주소 /cam → 카메라 화면
  const sc = await phCtx.newPage();
  await sc.goto("/cam");
  await expect(sc).toHaveURL(/#cam$/);
  await expect(sc.locator("#cgo")).toBeVisible();

  // 틀린 PIN
  const badCtx = await browser.newContext({ ...devices["Pixel 7"], permissions: ["camera"] });
  const bad = await badCtx.newPage();
  await openMode(bad, `cam?room=${room}&pin=0000&slot=c4`);
  await expect(bad.locator("#cst")).toContainText("PIN", { timeout: 10000 });

  expect(errs).toEqual([]);
  await Promise.all([lapCtx.close(), phCtx.close(), badCtx.close()]);
});

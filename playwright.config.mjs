// Playwright 종단 테스트 설정
// - wrangler dev(8787, Durable Object 포함)와 송출 도우미 테스트 모드(8890)를 자동으로 띄운다.
// - 크롬 가상 카메라 3대 + 가짜 권한 허용으로 카메라 없이 검증한다.
import { defineConfig } from "@playwright/test";
import { join } from "node:path";
import { tmpdir } from "node:os";

export const STREAM_OUT = join(tmpdir(), "bbcast-e2e.flv");

export default defineConfig({
  testDir: "tests",
  timeout: 150_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:8787",
    viewport: { width: 1500, height: 950 },
    permissions: ["camera", "microphone"],
    launchOptions: {
      executablePath: process.env.PW_CHROMIUM_PATH || undefined,
      args: [
        "--use-fake-device-for-media-stream=device-count=3",
        "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
        // 같은 컴퓨터 안의 WebRTC 연결(휴대폰 카메라 테스트)이 mDNS 주소 없이 바로 이어지게
        "--disable-features=WebRtcHideLocalIpsWithMdns",
      ],
    },
  },
  webServer: [
    {
      // 테스트 전용 임시 암호 (실제 사이트 암호는 Cloudflare 비밀값으로만 설정)
      command: "npx wrangler dev --port 8787 --ip 127.0.0.1 --var SITE_PASSWORD:test-pass-1234",
      cwd: "site",
      url: "http://127.0.0.1:8787",
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "node 송출도우미/server.js",
      url: "http://127.0.0.1:8890",
      reuseExistingServer: false,
      env: { BBCAST_TEST_OUT: STREAM_OUT },
      timeout: 30_000,
    },
  ],
});

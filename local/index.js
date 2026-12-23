import { createServer } from "node:http";
import { platform } from "node:process";
import { createServerAdapter } from "@whatwg-node/server";
import { AutoRouter, json } from "itty-router";
import { analyze, getRedirection } from "vuetracker-analyzer";

const router = AutoRouter();

const config = {
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (Debian GNU/Linux 12; arm64; +vuetracker.pages.dev)",
  ...platform === "linux" && { executablePath: "/usr/bin/chromium" },
  headers: {
    "Accept-Language": "en-US,en;q=0.9",
    "X-Forwarded-For": "8.8.8.8"
  }
};

router.get("/analyze?", async (req) => {
  const { url } = req.query;
  if (!url) return json({ success: false, error: "URL is required" }, { status: 400 });
  return analyze(url, config).catch(async () => {
    const retryConfig = { ...config };
    delete retryConfig.userAgent;
    delete retryConfig.headers;
    return analyze(url, retryConfig).catch((e) => {
      return json({ success: false, error: { message: e.message, cause: e.cause } }, { status: 500 });
    });
  });
});

router.get("/redirection?", async (req) => {
  const { url } = req.query;
  if (!url) return json({ success: false, error: "URL is required" }, { status: 400 });
  const redirectedURL = await getRedirection(url, config).catch(() => null);
  if (!redirectedURL) return json({ success: false, error: "Redirection failed" }, { status: 500 });
  return json({ success: true, url: redirectedURL });
});

router.all("*", () => json({ success: false, error: "Route not found" }, { status: 404 }));

const ittyServer = createServerAdapter(router.fetch);
const httpServer = createServer(ittyServer);
httpServer.listen(2082);
console.info("Server running on http://localhost:2082");

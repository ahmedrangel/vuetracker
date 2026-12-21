import { createServer } from "node:http";
import { platform } from "node:process";
import { createServerAdapter } from "@whatwg-node/server";
import { AutoRouter, json } from "itty-router";
import { analyze, getRedirection } from "vuetracker-analyzer";

const router = AutoRouter();

const config = {
  userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (Debian GNU/Linux 12; arm64; +vuetracker.pages.dev)`,
  ...platform === "linux" && { executablePath: "/usr/bin/chromium" }
};

router.get("/analyze?", async (req) => {
  const { url } = req.query;
  return analyze(url, config).catch(() => {
    delete config.userAgent;
    return analyze(url, config).catch((e) => {
      return json({ success: false, error: { message: e.message, cause: e.cause } }, { status: 500 });
    });
  });
});

router.get("/redirection?", async (req) => {
  const { url } = req.query;
  if (!url) {
    return json({ success: false, error: "URL is required" }, { status: 400 });
  }
  const redirectedURL = await getRedirection(url, config).catch((e) => {
    return json({ success: false, error: { message: e.message, cause: e.cause } }, { status: 500 });
  });
  return json({ success: true, url: redirectedURL });
});

router.all("*", () => json({ success: false, error: "Route not found" }, { status: 404 }));

const ittyServer = createServerAdapter(router.fetch);
const httpServer = createServer(ittyServer);
httpServer.listen(2082);
console.info("Server running on http://localhost:2082");

require("dotenv").config();
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const VIDEO_PROVIDER = (process.env.VIDEO_PROVIDER || "mock").toLowerCase();
const AGNES_API_KEY = process.env.AGNES_API_KEY;
const AGNES_BASE_URL = "https://apihub.agnes-ai.com";
const AGNES_MODEL = "agnes-video-2.5-flash";

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    app: "SceneForge AI",
    videoProvider: VIDEO_PROVIDER,
    providerConfigured: VIDEO_PROVIDER === "agnes" ? Boolean(AGNES_API_KEY) : VIDEO_PROVIDER === "mock"
  });
});

function providerErrorMessage(data, fallback) {
  return data?.error?.message || data?.message || data?.error || fallback;
}

app.post("/api/video-jobs", async (req, res) => {
  const { prompt, duration, aspectRatio } = req.body || {};
  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
    return res.status(400).json({ error: "Please enter a more detailed scene prompt." });
  }

  const seconds = Math.max(4, Math.min(12, Number(duration) || 5));
  const ratio = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"].includes(aspectRatio) ? aspectRatio : "16:9";

  if (VIDEO_PROVIDER === "mock") {
    return res.status(202).json({
      id: `demo_${Date.now()}`,
      status: "demo",
      provider: "mock",
      note: "Demo request received. Add an approved provider key in Render to generate real footage."
    });
  }

  if (VIDEO_PROVIDER !== "agnes") {
    return res.status(503).json({ error: "The selected video provider is not supported." });
  }
  if (!AGNES_API_KEY) {
    return res.status(503).json({ error: "Agnes is selected, but AGNES_API_KEY is missing from Render Environment settings." });
  }

  try {
    const upstream = await fetch(`${AGNES_BASE_URL}/v1/videos`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${AGNES_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: AGNES_MODEL,
        prompt: prompt.trim(),
        mode: "text",
        seconds: String(seconds),
        size: "720P",
        aspect_ratio: ratio,
        n: 1
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: providerErrorMessage(data, `Video provider returned HTTP ${upstream.status}.`)
      });
    }

    const videoId = data.video_id || data.id;
    if (!videoId) {
      return res.status(502).json({ error: "The provider accepted a response but did not return a video ID." });
    }

    res.status(202).json({
      id: String(videoId),
      videoId: String(videoId),
      status: data.status || "processing",
      provider: "agnes",
      model: AGNES_MODEL,
      note: "Your video request was submitted. SceneForge is checking its progress."
    });
  } catch (error) {
    console.error("Agnes create request failed:", error.message);
    res.status(502).json({ error: "Could not reach the video provider. Please try again later." });
  }
});

app.get("/api/video-jobs/:videoId", async (req, res) => {
  if (VIDEO_PROVIDER !== "agnes" || !AGNES_API_KEY) {
    return res.status(503).json({ error: "Video status checking is not configured." });
  }

  const videoId = String(req.params.videoId || "").trim();
  if (!videoId || !/^[a-zA-Z0-9_-]{4,200}$/.test(videoId)) {
    return res.status(400).json({ error: "Invalid video ID." });
  }

  try {
    const url = new URL(`${AGNES_BASE_URL}/agnesapi`);
    url.searchParams.set("video_id", videoId);
    url.searchParams.set("model_name", AGNES_MODEL);

    const upstream = await fetch(url, {
      headers: { "Authorization": `Bearer ${AGNES_API_KEY}` }
    });
    const data = await upstream.json().catch(() => ({}));

    if (!upstream.ok) {
      return res.status(502).json({
        error: providerErrorMessage(data, `Status check failed with HTTP ${upstream.status}.`)
      });
    }

    const status = String(data.status || "processing").toLowerCase();
    res.json({
      id: videoId,
      status,
      url: data.url || data.video_url || null,
      error: data.error || null
    });
  } catch (error) {
    console.error("Agnes status request failed:", error.message);
    res.status(502).json({ error: "Could not check video progress right now." });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SceneForge AI running on port ${PORT}`);
});

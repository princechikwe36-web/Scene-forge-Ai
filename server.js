require("dotenv").config();
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const FAL_KEY = process.env.FAL_KEY;
const VIDEO_PROVIDER = (process.env.VIDEO_PROVIDER || "fal").toLowerCase();
const FAL_MODEL = "fal-ai/vidu/q3/text-to-video";
const FAL_QUEUE_URL = `https://queue.fal.run/${FAL_MODEL}`;

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

function getErrorMessage(data, fallback) {
  const detail = data?.detail;
  if (Array.isArray(detail)) {
    return detail.map(item => item.msg || JSON.stringify(item)).join("; ");
  }
  return data?.error?.message || data?.error || detail || data?.message || fallback;
}

async function falRequest(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      Authorization: `Key ${FAL_KEY}`,
      ...(options.headers || {})
    }
  });
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    app: "SceneForge AI",
    videoProvider: VIDEO_PROVIDER,
    model: FAL_MODEL,
    providerConfigured: VIDEO_PROVIDER === "fal" && Boolean(FAL_KEY)
  });
});

app.post("/api/video-jobs", async (req, res) => {
  const { prompt, duration, aspectRatio } = req.body || {};

  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
    return res.status(400).json({ error: "Please enter a more detailed scene prompt." });
  }
  if (prompt.trim().length > 2000) {
    return res.status(400).json({ error: "Your scene description must be 2,000 characters or fewer." });
  }
  if (VIDEO_PROVIDER !== "fal") {
    return res.status(503).json({ error: "Fal.ai is not selected. Set VIDEO_PROVIDER= fal in Render." });
  }
  if (!FAL_KEY) {
    return res.status(503).json({ error: "FAL_KEY is missing from Render Environment settings." });
  }

  const seconds = [5, 10].includes(Number(duration)) ? Number(duration) : 5;
  const allowedRatios = ["16:9", "9:16", "1:1", "4:3", "3:4"];
  const ratio = allowedRatios.includes(aspectRatio) ? aspectRatio : "16:9";

  try {
    const upstream = await falRequest(FAL_QUEUE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: prompt.trim(),
        duration: seconds,
        aspect_ratio: ratio,
        resolution: "540p",
        audio: true,
        enable_safety_checker: true
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Fal submit failed:", upstream.status, data);
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: getErrorMessage(data, `Fal.ai returned HTTP ${upstream.status}.`)
      });
    }

    if (!data.request_id) {
      console.error("Fal response missing request_id:", data);
      return res.status(502).json({ error: "Fal.ai did not return a request ID." });
    }

    return res.status(202).json({
      id: data.request_id,
      status: data.status || "IN_QUEUE",
      provider: "fal",
      model: FAL_MODEL,
      note: "Your video request was submitted. SceneForge is checking its progress."
    });
  } catch (error) {
    console.error("Fal submit request failed:", error.message);
    return res.status(502).json({ error: "Could not reach Fal.ai. Please try again later." });
  }
});

app.get("/api/video-jobs/:requestId", async (req, res) => {
  if (VIDEO_PROVIDER !== "fal" || !FAL_KEY) {
    return res.status(503).json({ error: "Fal.ai status checking is not configured." });
  }

  const requestId = String(req.params.requestId || "").trim();
  if (!/^[a-fA-F0-9-]{20,80}$/.test(requestId)) {
    return res.status(400).json({ error: "Invalid video request ID." });
  }

  const base = `${FAL_QUEUE_URL}/requests/${encodeURIComponent(requestId)}`;

  try {
    const statusResponse = await falRequest(`${base}/status`);
    const statusData = await statusResponse.json().catch(() => ({}));

    if (!statusResponse.ok) {
      return res.status(502).json({
        error: getErrorMessage(statusData, `Fal.ai status check returned HTTP ${statusResponse.status}.`)
      });
    }

    const status = String(statusData.status || "IN_QUEUE").toUpperCase();
    if (status !== "COMPLETED") {
      return res.json({
        id: requestId,
        status,
        queuePosition: statusData.queue_position ?? null
      });
    }

    if (statusData.error || statusData.error_type) {
      return res.status(502).json({
        id: requestId,
        status: "FAILED",
        error: statusData.error || statusData.error_type || "Video generation failed."
      });
    }

    const resultResponse = await falRequest(base);
    const resultData = await resultResponse.json().catch(() => ({}));

    if (!resultResponse.ok) {
      return res.status(502).json({
        error: getErrorMessage(resultData, `Fal.ai result retrieval returned HTTP ${resultResponse.status}.`)
      });
    }

    const videoUrl = resultData?.video?.url;
    if (!videoUrl) {
      console.error("Fal completed without a video URL:", resultData);
      return res.status(502).json({ error: "Fal.ai completed the request but did not return a video URL." });
    }

    return res.json({
      id: requestId,
      status: "COMPLETED",
      videoUrl
    });
  } catch (error) {
    console.error("Fal status request failed:", error.message);
    return res.status(502).json({ error: "Could not check video progress right now." });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SceneForge AI running on port ${PORT}`);
});

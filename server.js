
require("dotenv").config();
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const AGNES_KEY = process.env.AGNES_API_KEY;
const VIDEO_PROVIDER = (process.env.VIDEO_PROVIDER || "agnes").toLowerCase();

const AGNES_MODEL = "agnes-video-2.5-flash";
const AGNES_BASE = "https://apihub.agnes-ai.com";

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

function getErrorMessage(data, fallback) {
  const detail = data?.detail;

  if (Array.isArray(detail)) {
    return detail.map(item => item.msg || JSON.stringify(item)).join("; ");
  }

  return data?.error?.message ||
    data?.error ||
    detail ||
    data?.message ||
    fallback;
}

async function agnesRequest(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${AGNES_KEY}`,
      ...(options.headers || {})
    }
  });
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    app: "SceneForge AI",
    videoProvider: VIDEO_PROVIDER,
    model: AGNES_MODEL,
    providerConfigured: VIDEO_PROVIDER === "agnes" && Boolean(AGNES_KEY)
  });
});

app.post("/api/video-jobs", async (req, res) => {
  const { prompt, duration, aspectRatio } = req.body || {};

  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
    return res.status(400).json({
      error: "Please enter a more detailed scene prompt."
    });
  }

  if (prompt.trim().length > 2000) {
    return res.status(400).json({
      error: "Your scene description must be 2,000 characters or fewer."
    });
  }

  if (VIDEO_PROVIDER !== "agnes") {
    return res.status(503).json({
      error: "Agnes is not selected. Set VIDEO_PROVIDER=agnes in Render."
    });
  }

  if (!AGNES_KEY) {
    return res.status(503).json({
      error: "AGNES_API_KEY is missing from Render Environment settings."
    });
  }

  const seconds = [5, 10].includes(Number(duration))
    ? Number(duration)
    : 5;

  const allowedRatios = [
    "16:9", "9:16", "1:1", "4:3", "3:4"
  ];

  const ratio = allowedRatios.includes(aspectRatio)
    ? aspectRatio
    : "16:9";

  try {
    const upstream = await agnesRequest(
      `${AGNES_BASE}/v1/videos`,
      {
        method: "POST",
        headers: {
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
      }
    );

    const data = await upstream.json().catch(() => ({}));

    if (!upstream.ok) {
      console.error("Agnes submit failed:", upstream.status, data);

      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: getErrorMessage(
          data,
          `Agnes returned HTTP ${upstream.status}.`
        )
      });
    }

    const requestId = data.video_id || data.id || data.task_id;

    if (!requestId) {
      console.error("Agnes missing video ID:", data);

      return res.status(502).json({
        error: "Agnes did not return a video ID."
      });
    }

    return res.status(202).json({
      id: requestId,
      status: data.status || "queued",
      provider: "agnes",
      model: AGNES_MODEL,
      note: "Your video request was submitted successfully."
    });

  } catch (error) {
    console.error("Agnes submit error:", error.message);

    return res.status(502).json({
      error: "Could not reach Agnes. Please try again later."
    });
  }
});

app.get("/api/video-jobs/:requestId", async (req, res) => {
  if (VIDEO_PROVIDER !== "agnes" || !AGNES_KEY) {
    return res.status(503).json({
      error: "Agnes video checking is not configured."
    });
  }

  const requestId = String(req.params.requestId || "").trim();

  if (!/^[a-zA-Z0-9_-]{1,160}$/.test(requestId)) {
    return res.status(400).json({
      error: "Invalid video request ID."
    });
  }

  const params = new URLSearchParams({
    video_id: requestId,
    model_name: AGNES_MODEL
  });

  try {
    const statusResponse = await agnesRequest(
      `${AGNES_BASE}/agnesapi?${params.toString()}`
    );

    const statusData = await statusResponse.json().catch(() => ({}));

    if (!statusResponse.ok) {
      return res.status(502).json({
        error: getErrorMessage(
          statusData,
          `Agnes status check returned HTTP ${statusResponse.status}.`
        )
      });
    }

    const status = String(statusData.status || "queued").toLowerCase();

    if (status === "failed") {
      return res.json({
        id: requestId,
        status: "FAILED",
        error: statusData.error || "Video generation failed."
      });
    }

    if (status !== "completed") {
      return res.json({
        id: requestId,
        status: status.toUpperCase(),
        progress: statusData.progress ?? null
      });
    }

    const videoUrl = statusData.url || statusData.video_url;

    if (!videoUrl) {
      console.error("Agnes completed without video URL:", statusData);

      return res.status(502).json({
        error: "Agnes completed but did not return a video URL."
      });
    }

    return res.json({
      id: requestId,
      status: "COMPLETED",
      videoUrl
    });

  } catch (error) {
    console.error("Agnes status error:", error.message);

    return res.status(502).json({
      error: "Could not check video progress right now."
    });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SceneForge AI running on port ${PORT}`);
});
      

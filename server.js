

require("dotenv").config();
const express = require("express");
const path = require("path");
const { randomUUID } = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

const MAGIC_HOUR_KEY = process.env.MAGIC_HOUR_API_KEY;
const MAGIC_HOUR_BASE = "https://api.magichour.ai";
const VIDEO_MODEL = "ltx-2.5";

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

function getErrorMessage(data, fallback) {
  return (
    data?.message ||
    data?.error?.message ||
    data?.error ||
    data?.detail ||
    fallback
  );
}

async function readResponse(response) {
  const text = await response.text();

  try {
    return JSON.parse(text);
  } catch {
    return { message: text || "Empty response from Magic Hour." };
  }
}

async function magicHourRequest(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${MAGIC_HOUR_KEY}`,
      Accept: "application/json",
      ...(options.headers || {})
    }
  });
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    app: "SceneForge AI",
    videoProvider: "magic_hour",
    model: VIDEO_MODEL,
    providerConfigured: Boolean(MAGIC_HOUR_KEY)
  });
});

// Submit video generation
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

  if (!MAGIC_HOUR_KEY) {
    return res.status(503).json({
      error: "MAGIC_HOUR_API_KEY is missing from Render Environment settings."
    });
  }

  const seconds = [5, 10].includes(Number(duration))
    ? Number(duration)
    : 5;

  const allowedRatios = ["16:9", "9:16", "1:1"];

  const ratio = allowedRatios.includes(aspectRatio)
    ? aspectRatio
    : "16:9";

  try {
    const upstream = await magicHourRequest(
      `${MAGIC_HOUR_BASE}/v1/text-to-video`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID()
        },
        body: JSON.stringify({
          end_seconds: seconds,
          aspect_ratio: ratio,
          model: VIDEO_MODEL,
          resolution: "480p",
          audio: false,
          name: "SceneForge AI Video",
          style: {
            prompt: prompt.trim()
          }
        })
      }
    );

    const data = await readResponse(upstream);

    if (!upstream.ok) {
      console.error(
        "Magic Hour submit failed:",
        upstream.status,
        data
      );

      return res.status(upstream.status).json({
        error: getErrorMessage(
          data,
          `Magic Hour returned HTTP ${upstream.status}.`
        )
      });
    }

    const requestId = data.id;

    if (!requestId) {
      console.error("Magic Hour missing project ID:", data);

      return res.status(502).json({
        error: "Magic Hour did not return a video project ID."
      });
    }

    return res.status(202).json({
      id: requestId,
      status: "queued",
      provider: "magic_hour",
      model: VIDEO_MODEL,
      creditsCharged: data.credits_charged ?? null,
      note: "Your video request was accepted."
    });

  } catch (error) {
    console.error("Magic Hour submit error:", error.message);

    return res.status(502).json({
      error: "Could not connect to Magic Hour. Please try again."
    });
  }
});

// Check video generation progress
app.get("/api/video-jobs/:requestId", async (req, res) => {
  if (!MAGIC_HOUR_KEY) {
    return res.status(503).json({
      error: "MAGIC_HOUR_API_KEY is missing."
    });
  }

  const requestId = String(req.params.requestId || "").trim();

  if (!/^[a-zA-Z0-9_-]{1,160}$/.test(requestId)) {
    return res.status(400).json({
      error: "Invalid video project ID."
    });
  }

  try {
    const upstream = await magicHourRequest(
      `${MAGIC_HOUR_BASE}/v1/video-projects/${encodeURIComponent(requestId)}`
    );

    const data = await readResponse(upstream);

    if (!upstream.ok) {
      console.error(
        "Magic Hour status failed:",
        upstream.status,
        data
      );

      return res.status(upstream.status).json({
        error: getErrorMessage(
          data,
          `Magic Hour status check returned HTTP ${upstream.status}.`
        )
      });
    }

    const status = String(data.status || "queued").toLowerCase();

    if (status === "error" || status === "canceled") {
      return res.json({
        id: requestId,
        status: "FAILED",
        error: getErrorMessage(
          data.error,
          "Video generation failed."
        )
      });
    }

    if (status !== "complete") {
      return res.json({
        id: requestId,
        status: status.toUpperCase()
      });
    }

    const videoUrl = data.downloads?.[0]?.url;

    if (!videoUrl) {
      return res.status(502).json({
        error: "Video completed but no download URL was returned."
      });
    }

    return res.json({
      id: requestId,
      status: "COMPLETED",
      videoUrl
    });

  } catch (error) {
    console.error("Magic Hour status error:", error.message);

    return res.status(502).json({
      error: "Could not check video progress right now."
    });
  }
});

// Serve SceneForge home page
app.get("*", (_req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

app.listen(PORT, () => {
  console.log(`SceneForge AI running on port ${PORT}`);
  console.log("Video provider: Magic Hour");
  console.log(`API key configured: ${Boolean(MAGIC_HOUR_KEY)}`);
});
            

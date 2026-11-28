require("dotenv").config();
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    app: "SceneForge AI",
    videoProvider: process.env.VIDEO_PROVIDER || "mock",
    message: "SceneForge server is running"
  });
});

// First milestone: safe mock job endpoint.
// A real video provider will be connected server-side in a later milestone.
app.post("/api/video-jobs", (req, res) => {
  const { prompt, duration, aspectRatio } = req.body || {};
  if (!prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
    return res.status(400).json({ error: "Please enter a more detailed scene prompt." });
  }

  const provider = process.env.VIDEO_PROVIDER || "mock";
  if (provider === "mock") {
    return res.status(202).json({
      id: `demo_${Date.now()}`,
      status: "demo",
      provider: "mock",
      prompt: prompt.trim(),
      duration: Number(duration) || 5,
      aspectRatio: aspectRatio || "16:9",
      note: "Demo request received. Connect a video model provider to generate real footage."
    });
  }

  // Provider adapters will be implemented after the provider and hosting choice is confirmed.
  return res.status(501).json({
    error: `The ${provider} adapter is not connected yet. No generation credits have been used.`
  });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SceneForge AI running on port ${PORT}`);
});

# SceneForge AI

A mobile-friendly cinematic AI film-studio starter project.

## What is included
- Dark cinematic responsive dashboard
- New project dialog and project list (session-only in this first milestone)
- AI video prompt screen
- Node.js/Express backend
- Demo video-job endpoint that does not call a paid provider or consume credits
- Server-side provider configuration placeholder

## Requirements
- Node.js 18+
- npm

## Run locally
```bash
npm install
cp .env.example .env
npm start
```
Open `http://localhost:3000`.

## Deploy
Deploy as a Node.js web service. Build command: `npm install`. Start command: `npm start`.
Set `PORT` only if your host requires it. Do not commit `.env` or put API keys in `public/`.

## Important generation note
The current generator is a workflow demo. It does not generate real video yet. Real generation requires a model endpoint and compute. A free-to-use app can still have provider, GPU, bandwidth, and storage costs; unlimited free generation cannot be promised.

## Planned architecture
1. Frontend: responsive web app / future installable PWA.
2. Backend: Express API, authentication and project persistence to be added.
3. Video adapter: provider-neutral server module (hosted API or self-hosted open model).
4. Voice adapter: separate speech-generation module.
5. Storage: object storage for uploaded character references and generated clips.

## Next milestones
- Persist projects and characters in a database.
- Add image upload and character reference library.
- Choose a video model/provider and implement its server-side adapter.
- Add job status polling, output storage, and video playback.
- Add voice generation and scene/storyboard continuity.

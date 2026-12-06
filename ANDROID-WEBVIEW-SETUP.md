# Pranali Jewellers – Android WebView (Option A)

This configuration makes the Android app load the existing deployed website in a Capacitor WebView. The React/Vite frontend remains hosted on Cloudflare Workers and the existing Node/Express API and database remain unchanged.

## Requirements
- Node.js LTS and npm
- Android Studio with Android SDK
- A computer capable of building Android apps

## First-time setup
From the project root:

```bash
npm install
npm install @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```

In Android Studio, wait for Gradle sync, select an emulator or connected Android phone, then Run.

## Build an APK
In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

## How updates work
The app loads the live Cloudflare website URL configured in `capacitor.config.json`. Frontend deployments to Cloudflare appear in the app without rebuilding the APK. Backend changes remain on the existing Render service.

## Important production notes
- The phone needs internet access to load the website and use the API.
- Keep HTTPS enabled; do not enable cleartext traffic.
- Test Gmail OTP, PDF generation/download/share, file uploads, browser links, WhatsApp actions, and Android Back navigation on a physical phone before distributing the APK.
- External payment, WhatsApp, mail, and other third-party links may need explicit Android intent handling rather than loading inside the WebView.
- This is a remote website wrapper: if Cloudflare or the website is unavailable, the app cannot load its main interface.
- The `server.url` is intentionally the deployed site, not the local Vite dev server. Change it only if the production website URL changes.

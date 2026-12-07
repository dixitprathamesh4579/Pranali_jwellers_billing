# Pranali Jewellers – Hardened Android App

This Android project bundles the compiled React/Vite frontend inside the APK (`webDir: "dist"`) and serves it locally from `https://localhost` via Capacitor's `WebViewAssetLoader`. The backend API remains hosted on Render (`https://pranali-jwellers-billing.onrender.com`).

## Requirements
- Node.js LTS and npm
- Java JDK 21
- Android Studio / Android SDK (API 37)

## Step-by-Step Execution

### 1. Backend Setup (Render / Node server)
1. Navigate to `backend/` and run `npm install`.
2. Copy `backend/.env.example` to `backend/.env` and set all production environment variables (`JWT_SECRET`, `DELETE_CAPTCHA_SECRET`, `DB_*`, `WHATSAPP_*`, `GOOGLE_SCRIPT_*`, etc.). **Rotate all secrets if `backend/.env` was previously shared.**
3. Ensure `CORS_ALLOWED_ORIGINS` includes `https://localhost` (for the Android app) and your Cloudflare Workers domain.

### 2. Frontend Build & Capacitor Sync
From the project root:
```bash
npm install
npm run build
npx cap sync android
```

### 3. Build Android APK
From `android/`:
- Debug APK:
  ```bash
  ./gradlew assembleDebug
  ```
- Signed Release APK / AAB (configure a release keystore in Android Studio):
  **Build → Generate Signed App Bundle / APK** in Android Studio (`npx cap open android`).

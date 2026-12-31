# Password login update
1. Back up MySQL and run backend/migrations/001_password_login.sql once before deploying.
2. Retain existing database, JWT and Google Apps Script email environment variables. Update the Apps Script email wording to describe password reset if necessary.
3. Install dependencies using npm ci in the root and backend. Start backend with npm start in backend; run npm run dev in root, or npm run build for deployment.
4. Deploy backend and frontend together. Existing authorized users select Forgot password / First-time setup, receive OTP, and set a password. No default password or registration.
5. For Android run npm run build and npm run android:sync, then rebuild APK in Android Studio (check existing Capacitor configuration).

OTP is in-memory, expires in five minutes, and is single-use. Use a single backend instance; restarting it invalidates pending codes. Existing JWTs remain valid until expiry (24 hours); rotate JWT_SECRET at deployment if all existing sessions must be invalidated. Live database, email delivery, frontend build and Android build have not been tested here. Backend syntax and password helper smoke tests passed.

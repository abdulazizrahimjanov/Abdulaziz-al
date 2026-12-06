# Firebase Sozlash Qo'llanmasi (1–9 qadamlar)

1. **Firebase loyihasi yaratish**:
   - [Firebase Console](https://console.firebase.google.com/) ga kiring va yangi loyiha yarating (yoki mavjud loyihani tanlang).
2. **Authentication (Email/Password va Google) yoqish**:
   - **Authentication → Sign-in method** bo'limiga kiring.
   - **Google** provayderini yoqing.
   - **Email/Password** provayderini yoqing (ro'yxatdan o'tish va parolni tiklash ishlashi uchun shart).
3. **Cloud Firestore yaratish**:
   - **Firestore Database → Create database** tugmasini bosing.
   - Ishlab chiqarish (Production) rejimida hududni tanlang.
4. **Cloud Storage sozlash**:
   - **Storage → Get started** orqali saqlash chelakchasini faollashtiring.
5. **Xavfsizlik qoidalarini joylash**:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
6. **Firebase App Check sozlash**:
   - **App Check → Apps** bo'limida reCAPTCHA v3 / Enterprise sayt kalitini yarating.
   - `.env` faylida `VITE_FIREBASE_APP_CHECK_SITE_KEY` ga qo'ying.
7. **Firebase CLI o'rnatish**:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use <YOUR_PROJECT_ID>
   ```
8. **Cloud Functions deploy qilish**:
   ```bash
   cd functions && npm install && npm run build && cd ..
   firebase deploy --only functions
   ```
9. **Google Cloud Secret Manager sozlash**:
   ```bash
   firebase functions:secrets:set ENCRYPTION_MASTER_KEY
   ```
   (64 ta hex belgidan iborat 32 baytlik tasodifiy kalit kiriting, masalan: `openssl rand -hex 32`).

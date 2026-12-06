# ABDULAZIZ AI

O'zbek tilidagi ko'p provayderli shaxsiy sun'iy intellekt platformasi (Web PWA, Firebase Cloud Functions 2nd Gen, Android Agent, Windows Python Agent).

## Asosiy imkoniyatlar
- **Ko'p provayderli boshqaruv (`AI ulash`)**: OpenAI, Google Gemini, Anthropic Claude, DeepSeek, Mistral va OpenRouter uchun foydalanuvchining shaxsiy API tokenlarini AES-256-GCM bilan shifrlangan holda ulash.
- **AUTO AI Router**: Har bir so'rov turi (umumiy suhbat, dasturlash, mantiq, tasvir, hujjat, tarjima, ovoz) uchun faqat ulangan va mos modellarni avtomatik tanlash + zaxira (fallback) tizimi.
- **Firebase infratuzilmasi**: Authentication (Google + Email/Parol + Tiklash), Cloud Firestore, Cloud Storage, App Check, Cloud Functions 2nd Gen.
- **Shaxsiy xotira (`Xotira`)**: Foydalanuvchi tasdiqlagan ma'lumotlar, embedding/kalit so'z qidiruvi, maxfiy kalitlar filtratsiyasi.
- **Ovozli yordamchi (`Ovoz`)**: Web Speech API (`uz-UZ`) + Gemini/OpenAI STT va TTS integratsiyasi.
- **Fayl va tasvir tahlili (`Fayllar`)**: PDF, TXT, CSV, kod va rasmlarni Cloud Storage ga yuklash va AI tahlili.
- **Ekran boshqaruvi (`Ekran boshqaruvi`)**: Skrinshotni AI vision orqali tahlil qilish, tasdiqlash talab qiluvchi JSON harakat rejasi, favqulodda to'xtatish, hamda alohida `android-agent/` va `windows-agent/` ilovalari.

## Hujjatlar
- `docs/FIREBASE_SETUP.md` — Firebase loyihasi, Auth, Firestore, Storage va App Check sozlash
- `docs/FIRESTORE_SCHEMA.md` — Firestore kolleksiyalari va indekslar
- `docs/AI_PROVIDER_SETUP.md` — 6 ta AI provayderini ulash va AUTO rejimdan foydalanish
- `docs/SECURITY.md` — AES-256-GCM shifrlash, Secret Manager va qoidalar
- `docs/ANDROID_SETUP.md` — Kotlin Android Accessibility & MediaProjection agenti
- `docs/WINDOWS_SETUP.md` — Python Windows desktop agenti
- `docs/DEPLOYMENT.md` — Cloud Functions va Web PWA deploy buyruqlari
- `docs/ARCHITECTURE.md` — Tizim arxitekturasi

## Ishga tushirish
```bash
npm install
npm run dev
```
Testlarni ishga tushirish:
```bash
npm test
npm run lint
npm run build
```

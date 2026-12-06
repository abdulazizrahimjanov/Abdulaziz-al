# Firestore Ma'lumotlar Bazasining Tuzilmasi

Barcha ma'lumotlar foydalanuvchi `uid` si bo'yicha qat'iy ajratilgan:

- `users/{uid}` — Asosiy foydalanuvchi sozlamalari (`role: "user"`, `defaultMode`, `theme`, `language`, `memoryEnabled`, `voiceAutoSpeak`).
- `users/{uid}/profile/{profileId}` — Shaxsiy profil ma'lumotlari.
- `users/{uid}/conversations/{conversationId}` — Suhbat sarlavhalari, rejim, xabarlar soni va oxirgi yangilanish vaqti (sahifalash bilan).
- `users/{uid}/conversations/{conversationId}/messages/{messageId}` — Suhbat xabarlari, ishlatilgan model, tokenlar va xarajat.
- `users/{uid}/memories/{memoryId}` — Foydalanuvchi tasdiqlagan shaxsiy xotiralar.
- `users/{uid}/preferences/{preferenceId}` — Tuzilgan foydalanuvchi afzalliklari.
- `users/{uid}/aiConnections/{connectionId}` — Ochiq xavfsiz metadata (`provider`, `defaultModel`, `selectedModels`, `maskedKeyHint`, `status`).
- `users/{uid}/aiCredentials/{connectionId}` — **Faqat server (Cloud Functions)** uchun AES-256-GCM shifrlangan tokenlar. Mijoz SDK so'rovlari `firestore.rules` da to'liq bloklangan (`allow read, write: if false;`).
- `users/{uid}/usage/{usageId}` — O'zgarmas token va xarajat jurnali (`provider_reported` va `estimated` farqi bilan).
- `users/{uid}/files/{fileId}` — Cloud Storage dagi fayllar metama'lumoti va AI xulosasi.
- `users/{uid}/devices/{deviceId}` — Ro'yxatga olingan Android va Windows agent qurilmalari.
- `users/{uid}/actionLogs/{actionId}` — Qurilma boshqaruvi amallari va foydalanuvchi tasdiqlari auditi.

To'liq JSON Schema `firebase-blueprint.json` faylida joylashgan.

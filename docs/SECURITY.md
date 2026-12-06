# Xavfsizlik Arxitekturasi

1. **API kalitlarni shifrlash**:
   - Barcha foydalanuvchi API kalitlari server tomonida **AES-256-GCM** bilan shifrlanadi.
   - Har bir shifrlash uchun noyob 12 baytli tasodifiy `iv` (nonce) ishlatiladi va `uid:connectionId:provider` AAD bog'lanadi.
   - Shifrlash bosh kaliti (`ENCRYPTION_MASTER_KEY` / `CREDENTIAL_ENCRYPTION_KEY`) hech qachon frontend kodiga chiqarilmaydi.
2. **Firestore va Storage Qoidalari**:
   - `users/{uid}/aiCredentials/*` mijoz so'rovlaridan 100% yopiq (`allow read, write: if false`).
   - Foydalanuvchi o'zining `role` maydonini o'zgartira olmaydi.
   - Storage fayl turlari (rasm, PDF, matn, kod, audio) va hajmi (<= 20 MB) qat'iy cheklangan.
3. **Qurilma Boshqaruvi Himoyasi**:
   - Har bir ekran harakati `requires_confirmation: true` bilan rejalashtiriladi.
   - AI chiqishidan to'g'ridan-to'g'ri shell buyruqlarini ishga tushirish qat'iyan taqiqlangan (faqat ruxsat etilgan amallar ro'yxati).
   - Istalgan vaqtda **Favqulodda to'xtatish** tugmasi barcha agent amallarini bloklaydi.

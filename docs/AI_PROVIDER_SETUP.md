# AI Provayderlarini Ulash va AUTO Rejim (10–12 qadamlar)

## 10. AI API Tokenlarini Ulash
Ilovaning **AI ulash** bo'limiga kiring va quyidagi provayderlardan istalgan birini ulang:
1. **OpenAI** (`platform.openai.com/api-keys`)
2. **Google Gemini** (`aistudio.google.com/apikey`)
3. **Anthropic Claude** (`console.anthropic.com/settings/keys`)
4. **DeepSeek** (`platform.deepseek.com/api_keys`)
5. **Mistral AI** (`console.mistral.ai/api-keys`)
6. **OpenRouter** (`openrouter.ai/keys`)

## 11. Provayderni Sinash
- **Ulash** tugmasi bosilganda backend real provayder API ga ulanib tokenni tekshiradi, mavjud modellarni oladi va kalitni **AES-256-GCM** bilan shifrlab saqlaydi.
- Har bir ulangan provayder uchun **Sinash**, **Yoqish/O'chirish**, **Asosiy model tanlash**, **Qo'lda model ID qo'shish** va **O'chirish** mavjud.

## 12. AUTO Rejimdan Foydalanish
- **Chat** sahifasida sukut bo'yicha **AUTO** rejim yoqilgan.
- AUTO router so'rov matni va biriktirmalarga qarab vazifani tasniflaydi (kod, mantiq, rasm, hujjat, tarjima, umumiy suhbat) va **faqat siz ulagan hamda ushbu imkoniyatni qo'llaydigan** eng mos modelni tanlaydi.
- Agar asosiy model xato bersa, tizim zaxira (fallback) ulangan modelga o'tadi.

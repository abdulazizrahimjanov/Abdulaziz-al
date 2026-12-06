# Production Deployment Qo'llanmasi (15-qadam)

## 1. Web ilovani qurish
```bash
npm run build
```

## 2. Firebase Hosting va Cloud Functions ga joylash
```bash
# Cloud Functions uchun maxfiy kalit o'rnatish
firebase functions:secrets:set ENCRYPTION_MASTER_KEY

# Qoidalar, indekslar, Cloud Functions va Web Hosting ni joylash
firebase deploy --only firestore,storage,functions,hosting
```

## 3. Vercel ga joylash (ixtiyoriy muqobil)
- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variables: `.env.example` dagi barcha o'zgaruvchilarni kiriting.

> Eslatma: Cloud Functions 2nd Generation va Cloud Secret Manager ishlatish uchun Firebase loyihangiz **Blaze (Pay-as-you-go)** tarifida bo'lishi talab etiladi.

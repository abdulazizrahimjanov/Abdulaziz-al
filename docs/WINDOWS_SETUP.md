# Windows Desktop Agentini O'rnatish (14-qadam)

`windows-agent/` Python asosidagi ish stoli yordamchisidir.

## O'rnatish
```powershell
cd windows-agent
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Ishga tushirish
1. Muhit o'zgaruvchilarini o'rnating:
   ```powershell
   set ABDULAZIZ_BACKEND_URL=https://sizning-domeningiz
   set ABDULAZIZ_FIREBASE_TOKEN=<foydalanuvchi_id_token>
   set ABDULAZIZ_DEVICE_ID=<firestore_device_id>
   ```
2. Agentni ishga tushiring:
   ```powershell
   python main.py
   ```
3. Dastur ishga tushganda sizdan aniq ruxsat so'raydi (`ha/yoq`).
4. `pyautogui.FAILSAFE = True` yoqilgan (sichqonchani ekran burchagiga olib borish avtomatik to'xtatadi) va `stop` buyrug'i favqulodda to'xtatishni ishga tushiradi.

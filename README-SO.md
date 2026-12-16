# Golis Store — Mashruuc la deploy-gareyn karo

## Render + GitHub
1. Samee GitHub repository cusub oo la yiraahdo `golis-store`.
2. Soo geli dhammaan faylasha ZIP-kan (ha soo gelin `.env` ama sirahaaga).
3. Render: New + > Web Service > GitHub > dooro `golis-store`.
4. Render wuxuu akhrin karaa `render.yaml`; dooro deploy.
5. Render Environment ku dar:
   - `BASE_URL` = URL-ka Render ee adeeggaaga, tusaale `https://golis-general-trading.onrender.com`
   - `GOOGLE_CALLBACK_URL` = isla domain-ka + `/auth/google/callback`
   - `GOOGLE_CLIENT_ID` iyo `GOOGLE_CLIENT_SECRET` (Google Cloud Console ayaa laga helaa)
6. Google Cloud Console: daar Gmail API; samee OAuth Web Client; Authorized redirect URI ku dar `GOOGLE_CALLBACK_URL`.
7. Fur `https://YOUR-SERVICE.onrender.com/auth/google`, ku gal `golisstore9@gmail.com`, oggolow Gmail send.

## Muhiim: kaydinta joogtada ah
Starter-kan wuxuu SQLite ku kaydiyaa disk-ka adeegga. Render Free filesystem-ku waa ephemeral, sidaas darteed dalabaadka/alaabta way lumi karaan marka adeeggu dib u deploy-gareeyo ama seexdo. Ha ku shaqaysiin dalabaad ganacsi oo dhab ah ilaa aad ku darto persistent disk (qorshe taageera) ama aad database dibadeed oo joogto ah ku xirto.

## Amniga iyo Google
- Ha gelin Google Client Secret ama SESSION_SECRET GitHub.
- OAuth callback waa inuu HTTPS ku shaqeeyaa production.
- Kaliya email-ka `golisstore9@gmail.com` ayaa admin noqon kara.
- Google Gmail send scope wuxuu u baahan karaa consent-screen setup iyo verification haddii dadweynaha loo furo.
- Tani waa starter implementation; ka hor ganacsi dhab ah ku dar rate limiting, CSRF protection, backups, database joogto ah iyo tijaabo amni.

## Local test
Nuqul `.env.example` u samee `.env`, buuxi xogta Google, kadib `npm install` iyo `npm start`.

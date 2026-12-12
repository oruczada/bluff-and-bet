# Bluff & Bet — Online Multiplayer Party Game (Android `.aab` Ready)

A 2–4 player Liar's Dice party game built as a zero-dependency web app wrapped with **Capacitor** and **GitHub Actions** to automatically generate a Google Play Store `.aab` on every push.

## 1. Upload to GitHub (Zero Coding)
1. Create a new repository on GitHub (e.g., `bluff-and-bet`).
2. Upload all files from this ZIP into the root of your repository (make sure `.github/workflows/build-android.yml` is included).
3. Go to your repo's **Actions** tab — GitHub will immediately start building your Android `.aab` file!

## 2. Enable Live Online Multiplayer (3 Minutes)
Out of the box, the game works immediately with instant AI bots so players never wait in empty lobbies. To turn on live real-person matchmaking + private room codes:
1. Go to [Firebase Console](https://console.firebase.google.com/) and click **Add project**.
2. Open **Build → Authentication → Sign-in method** and enable **Anonymous**.
3. Open **Build → Realtime Database → Create Database** (start in **Test mode**).
4. Open **Project Settings → General → Your apps → Web (`</>`)**, copy `firebaseConfig`, and paste it into `www/firebase-config.js`.

## 3. Sign Your `.aab` for Google Play Console
Google Play signs your app via **Play App Signing** after your first upload, or you can attach an upload keystore in GitHub:
1. Generate a keystore once (or use an existing `.jks`/`.keystore` file) and encode it to base64: `base64 -w 0 release.keystore`
2. In your GitHub repo, go to **Settings → Secrets and variables → Actions** and add:
   - `KEYSTORE_BASE64`
   - `KEYSTORE_PASSWORD`
   - `KEY_ALIAS`
   - `KEY_PASSWORD`
3. Re-run the GitHub Action and download **`bluff-and-bet-release-aab`** from **Actions → Artifacts**.

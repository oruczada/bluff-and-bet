// ============================================================================
// FIREBASE CONFIGURATION (Replace placeholders with your Firebase Web App keys)
// 1. Go to https://console.firebase.google.com -> Create Project
// 2. Build -> Authentication -> Get Started -> Enable "Anonymous" sign-in
// 3. Build -> Realtime Database -> Create Database -> Start in Test Mode
// 4. Project Settings -> Your Apps -> Add Web App (</>) -> Copy firebaseConfig
// ============================================================================
export const FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// Automatically falls back to instant local/bot mode if Firebase keys aren't set yet
export const IS_FIREBASE_CONFIGURED =
  FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith("YOUR_");

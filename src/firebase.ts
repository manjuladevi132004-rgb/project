console.log('🔥 Firebase initialized');
// Import Firebase core
import { initializeApp } from "firebase/app";

// Import Firestore
import { getFirestore } from "firebase/firestore";
import { getMessaging, isSupported, Messaging } from "firebase/messaging";

// Firebase configuration (YOUR REAL CONFIG ✅)
const firebaseConfig = {
  apiKey: "AIzaSyC9SLHz1pz3sR_CSubW7MuFBZPRc8sIZVI",
  authDomain: "safedose-884ba.firebaseapp.com",
  projectId: "safedose-884ba",
  storageBucket: "safedose-884ba.appspot.com",
  messagingSenderId: "40821409212",
  appId: "1:40821409212:web:bea59c4280f1d2d59f57b9"
};

// Initialize Firebase
export const app = initializeApp(firebaseConfig);

// Initialize Firestore
export const db = getFirestore(app);

// ADDED FOR FCM TOKEN
export async function getFirebaseMessaging(): Promise<Messaging | null> {
  try {
    const supported = await isSupported();
    if (!supported) return null;
    return getMessaging(app);
  } catch (err) {
    console.error("Firebase messaging init failed", err);
    return null;
  }
}

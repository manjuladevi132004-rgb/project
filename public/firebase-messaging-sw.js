importScripts("https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyC9SLHz1pz3sR_CSubW7MuFBZPRc8sIZVI",
  authDomain: "safedose-884ba.firebaseapp.com",
  projectId: "safedose-884ba",
  messagingSenderId: "40821409212",
  appId: "1:40821409212:web:bea59c4280f1d2d59f57b9"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(function(payload) {
  self.registration.showNotification("🚨 Emergency Alert", {
    body: payload?.data?.message || "Emergency help needed",
    icon: "/icon.png"
  });
});

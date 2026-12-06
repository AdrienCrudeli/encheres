// Firebase setup, shared by every page
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
  getDatabase, ref, onValue, onChildAdded, set, update, push, remove, get,
  runTransaction, onDisconnect
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBXZDjYZMob5u6Znc7mKAJzJYdo6zTOU0I",
  authDomain: "encheres-cc239.firebaseapp.com",
  databaseURL: "https://encheres-cc239-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "encheres-cc239",
  storageBucket: "encheres-cc239.firebasestorage.app",
  messagingSenderId: "551336027260",
  appId: "1:551336027260:web:bc79bb33f5f6a56e1415f9"
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);

// Difference between this device clock and the Firebase server clock.
// We use it so every phone sees the same countdown.
let clockOffset = 0;
onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
  clockOffset = snap.val() || 0;
});

export function serverNow() {
  return Date.now() + clockOffset;
}

export { ref, onValue, onChildAdded, set, update, push, remove, get, runTransaction, onDisconnect };

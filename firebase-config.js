// Paste your Firebase web app config here (Project settings > General > Your apps > Config).
// databaseURL is the important one. It looks like https://YOUR-PROJECT-default-rtdb.firebaseio.com
window.FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR-PROJECT.firebaseapp.com",
  databaseURL: "https://YOUR-PROJECT-default-rtdb.firebaseio.com",
  projectId: "YOUR-PROJECT",
  appId: "YOUR_APP_ID"
};

// Party code for the ticket ledger. Every game room pays into parties/<PARTY_ID> unless the host
// changes the code in Game settings. Leave it empty to keep tickets inside each room.
window.PARTY_ID = "BING2027";

/* Site-wide admin passcode, stored only as a salted hash. Set or change it with: node tools/admin-hash.js
   null = no passcode set yet, so Setup and Delete an old room stay hidden for everyone. */
window.HOB_ADMIN = null;

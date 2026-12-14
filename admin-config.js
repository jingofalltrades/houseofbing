/* Optional site-wide admin passcode hash. Usually the passcode is set from the start page's Admin link and kept in
   the database (site/admin); a hash set here (node tools/admin-hash.js) wins over that.
   null = use the database one. */
window.HOB_ADMIN = null;

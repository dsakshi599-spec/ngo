# Temple / NGO Donation Receipts
1. Create a Supabase project. Run schema.sql once in the SQL Editor.
2. Authentication: turn OFF public sign-ups. Add your user.
3. SQL Editor: insert into staff select id,'Admin','admin' from auth.users where email='you@example.com';
4. Put the URL and anon key in config.js.
5. Upload all files to GitHub and import into Vercel (no build step).
Not included: online payments, donor portal, 80G certificates, donor editing, staff management screen, logo upload, automatic backups.

# Face ID / Windows Hello sign-in: one-time setup

The app uses Supabase's own passkey sign-in. There is **no SQL to run** and nothing to deploy besides the app itself.
Until you do the step below, the app works exactly as before (it just never offers Face ID).

## 1. Turn on passkeys in Supabase (2 minutes)

1. Open the Supabase dashboard for the YL project, then **Authentication → Passkeys** (sometimes under Sign In / Providers).
2. Turn **Passkey authentication** on.
3. Fill in:
   - **Relying Party Display Name:** `YL Chauffeur Service`
   - **Relying Party ID:** `ylchauffeurservice.netlify.app` (no `https://`, no `/` at the end)
   - **Relying Party Origins:** `https://ylchauffeurservice.netlify.app`

   (If the team opens the app at a different address, use that one instead. Netlify preview links like
   `deploy-preview-3--ylchauffeurservice.netlify.app` won't do Face ID; only the main address does.)
4. Save.

Pick the address carefully: if you later move the app to a different address, Face ID has to be turned on again on every phone.

## 2. Use it

- **Signed in already?** Open **Settings → Face ID Sign-in → Turn On**. Face ID asks once to save it.
- **Signing in with your password?** Right after, the app asks once: "Sign in with Face ID next time?" Tap **Use Face ID** or **Not Now**. It never asks again on that phone (Settings can still turn it on).
- From then on, when the app opens on the sign-in screen it asks for Face ID by itself, once. If you cancel, the
  **Sign in with Face ID** button and the password are right there.
- On a Windows computer it says Windows Hello; on Android, Fingerprint; on a Mac, Touch ID.

## How "never twice" is made sure

- Only one Face ID request can be open at a time; extra taps are ignored while one is open.
- The automatic request happens only when the app starts on the sign-in screen, once. Not after Sign Out, not when you switch apps and come back, not after a cancel.
- While you are signed in nothing asks for Face ID, so the "Download new version" restart does not ask either.
- The yes/no offer is shown once per phone.

Tested in `tests/faceid.mjs` (37 checks with a simulated face/fingerprint sensor).

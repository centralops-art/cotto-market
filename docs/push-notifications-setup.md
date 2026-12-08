# Push notifications: one-time setup (founder)

About 20 minutes. Android push goes through Google's Firebase; iPhone push
goes through Apple, and EAS can set that up for you. You never need to send
these files to Claude: you upload them to EAS yourself in steps 7-9.

## Part A: Firebase (Android)

1. Open <https://console.firebase.google.com> and sign in with the Google
   account that owns Cotto's Google Cloud projects (the one used for the
   Play Console and the Maps key).
2. Click **Create a project** (or **Add project**).
   - Name it **Cotto**. If it offers to add Firebase to an existing Google
     Cloud project, you can pick the cottomarket.com one; a new project is
     fine too.
   - Turn **Google Analytics off** (not needed), then **Create project**.
3. On the project's home page, click the **Android** icon ("Add app").
   - **Android package name:** `market.cotto.app` (exactly this).
   - **App nickname:** Cotto Android.
   - Leave **SHA-1** blank. Click **Register app**.
4. Click **Download google-services.json**. Then click **Next**, **Next**,
   **Continue to console** (skip the SDK steps; the app already has them).
5. Click the gear icon > **Project settings** > **Cloud Messaging** tab.
   "Firebase Cloud Messaging API (V1)" should say **Enabled**. If it says
   Disabled: click the ⋮ menu next to it > **Manage API in Google Cloud
   Console** > **Enable**.
6. Still in Project settings, open the **Service accounts** tab > **Generate
   new private key** > **Generate key**. A second JSON file downloads.
   **This one is a secret** (it can send pushes as Cotto): don't email it,
   don't put it in the repo.

## Part B: give both files to EAS

Run these in PowerShell, in the app folder:

```powershell
cd "C:\Users\Central Ops\cotto\apps\mobile"
```

7. Upload `google-services.json` (change the path to where it downloaded):

   ```powershell
   eas env:set --name GOOGLE_SERVICES_JSON --type file --visibility sensitive --environment production --environment preview --environment development --value "$HOME\Downloads\google-services.json"
   ```

8. Upload the secret key from step 6:

   ```powershell
   eas credentials --platform android
   ```

   Pick **production** > **Google Service Account** > **Manage your Google
   Service Account Key for Push Notifications (FCM V1)** > **Set up a Google
   Service Account Key for Push Notifications (FCM V1)** > **Upload a new
   service account key**, and choose the file from step 6.

## Part C: Apple (iPhone)

9. Run:

   ```powershell
   eas credentials --platform ios
   ```

   Pick **production** > **Push Notifications: Manage your Apple Push
   Notifications Key** > **Set up your project to use Push Notifications** >
   let EAS **generate a new key**. It signs in to your Apple Developer
   account (same as for builds).

## Afterwards

- Move the step-6 key file out of Downloads (a password manager is a good
  home) or delete it; EAS keeps its own copy.
- Tell Claude "Firebase is done". Push only starts working in the next
  store build (it needs a new native module).

# Google auth frontend

Google buttons stay on copy pages first. Email/password signup and login stay on the current Memberstack forms.
The Google-first flow starts Google immediately. NSD fields are collected later when Memberstack `account-type` is empty.

| Task ID | Task | Description | Status |
|---------|------|-------------|--------|
| GAF-01 | Google signup script | On `.google-auth-signup-btn`, require NSD fields, omit blank names, send `sign-up-source=google`, and call `signupWithProvider` | Completed |
| GAF-02 | Google login script | On `.google-login-btn`, call `loginWithProvider` without creating a new account | Completed |
| GAF-03 | Keep email/password forms unchanged | Do not intercept Submit, and restore required name/email/password if Google signup fails | Completed |
| GAF-04 | Document the new script | Add `staging/google-auth.js` to the frontend README | Completed |
| GAF-05 | Test Google paths and current forms | Cover login vs signup button classes, missing NSD fields, blank names, and pages with no Google button | Completed |
| GAF-06 | Deploy and attach on copy pages | Deploy `nsd`, load `staging/google-auth.js` on the copy pages only, then retest email/password | To-Do |
| GAF-07 | Enable Google and test | Turn Google on in Memberstack and test with a throwaway Gmail before publishing the live pages | To-Do |
| GAF-08 | Keep Google script on the staging path | Put the copy-page script at `staging/google-auth.js`, same pattern as `staging/add_family.js` | Completed |
| GAF-09 | Google-first signup script | Start Google on signup click with no NSD field check. Send `sign-up-source=google`. Existing Google members log in | Completed |
| GAF-10 | Login Google existing members only | Keep `allowSignup: false`. If the Google account has no NSD member, show `Please sign up first.` | Completed |
| GAF-11 | Leave email/password required flags alone | Google-first signup must not relax or restore the current form required fields | Completed |
| GAF-12 | Test the Google-first script | Cover signup without NSD fields, login existing-only, missing-account message, and pages with no Google button | Completed |
| GAF-13 | Account-type popup gate | Show a non-closeable popup on any loaded page when the signed-in member has an empty Memberstack `account-type` | Completed |
| GAF-14 | Popup script on staging path | Put the complete-profile popup at `staging/google-profile-modal.js` and keep it off the live site until copy-page tests pass | Completed |
| GAF-15 | Attach popup script for testing | Load `staging/google-profile-modal.js` after `nsd-auth.js` on the pages used to test Google, including the page Google lands on | To-Do |

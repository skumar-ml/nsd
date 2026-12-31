# Google auth frontend

Google buttons stay on copy pages first. Successful email/password signup and login stay on the current Memberstack forms.
The Google-first flow starts Google immediately. NSD fields are collected later when Memberstack `account-type` is empty.
Signup and login share one `data-auth="google-btn"` button. That button creates a new Google member or logs in an existing Google member.
Existing-account collisions stay on the page and show a login message. A Google account does not open Google after a password login. A password account that tries Google is told to log in with password, then connect Google from My Account.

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
| GAF-15 | Attach popup script for testing | Load `staging/google-profile-modal.js` after `nsd-auth.js` in the site-wide Head code so the popup can open on any page | Completed |
| GAF-16 | Use the Webflow popup | Open `.google-signup-model` from the navbar instead of creating a plain script popup | Completed |
| GAF-17 | Signup existing-account message | If password signup uses an email that already has an account, show `This account already exists. Please try to login.` | Completed |
| GAF-18 | Block Google after Google-account password login | If a Google account tries email and password login, do not open Google and show `This account is linked with Google. Please login using Google.` | Completed |
| GAF-19 | Test collision messages | Cover existing-account signup, Google-account password login, successful password login, wrong password, and Google button clicks | Completed |
| GAF-20 | Show Google login message once | Keep one Google-account password-login message, and do not repeat it under the Google button | Completed |
| GAF-21 | Place collision messages below Google | Show the signup and login collision warnings under Continue with Google | Completed |
| GAF-22 | Password-account Google message | If Google is used on an email that already has a password account, show `This account is linked with email and password. Please login using email and password.` | Completed |
| GAF-23 | Close popup on Submit click | Hide the complete-profile popup as soon as a valid Submit is clicked, then save. Reopen it only if the save fails | Completed |
| GAF-24 | Keep popup open until Memberstack is saved | Treat `Profile is already complete` as success only when Memberstack `account-type` is filled. Retry while Mongo or Google names are not ready | Completed |
| GAF-25 | Wait longer for auth, Memberstack, and the navbar popup | Give `nsd-auth.js`, Memberstack wrapping, and `.google-signup-model` more time to appear before skipping the Google UI | Completed |
| GAF-26 | Accept live Webflow grade and account-type values | Lowercase `Student`/`Parent` and `Past-highschool` so the current popup options save | Completed |
| GAF-27 | Redeploy staging Google scripts | Deploy `nsd` so `cdn.nsdebatecamp.com/staging/google-auth.js` and `google-profile-modal.js` pick up the popup and collision fixes | To-Do |
| GAF-28 | One Google button on signup and login | Bind `data-auth="google-btn"` on both pages and use `signupWithProvider` so login can also create a new Google member | Completed |
| GAF-29 | Deploy unified Google button script | Deploy `nsd` so copy pages load the shared `google-auth.js` button flow | To-Do |
| GAF-30 | Read popup fields from data-field | Read account type, grade, phone, and acquisition from the Webflow `data-field` markers, and hide a leftover popup when the member should not see it | Completed |
| GAF-31 | Deploy popup data-field script | Deploy `nsd` so pages load the updated `google-profile-modal.js` | To-Do |
| GAF-32 | Password-account Google connect reminder | If Google is used on a password account, tell the visitor to log in with password, then connect Google, and remember that for My Account | Completed |
| GAF-33 | Connect Google dashboard script | Add `google-connect.js` so a logged-in password member can call `connectProvider` and later use password or Google | Completed |
| GAF-34 | Add Connect Google My Account markup | Put `data-auth="google-connect-prompt"`, `google-connect-btn`, `google-connect-status`, and `google-connect-error` in the navbar My Account dropdown | To-Do |
| GAF-35 | Deploy Connect Google scripts | Deploy `nsd` so pages load the updated `google-auth.js`, `google-profile-modal.js`, and `google-connect.js` | To-Do |
| GAF-36 | Keep Connect Google UI in Webflow | Stop `google-connect.js` from creating dashboard elements and only bind the Webflow markers | Completed |
| GAF-37 | Select Connect Google UI by data-auth | Bind the Connect Google elements with `data-auth` so Webflow class changes do not break the script | Completed |
| GAF-38 | Show Connect Google in My Account | Keep Connect Google on any logged-in page, and restore Webflow display so a My Account dropdown link stays `display:block` | Completed |

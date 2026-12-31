# Signup password show/hide

The eye toggle is for `/sign-up-copy` first. The Memberstack password field keeps `id="signup-password"` and `data-ms-member="password"`. Live `/sign-up`, login, and Google signup stay unchanged until the copy page is confirmed.

| Task ID | Task | Description | Status |
|---------|------|-------------|--------|
| SPT-01 | Copy-page password toggle script | On `/sign-up-copy`, add an eye control to `#signup-password` that starts hidden and swaps between show and hide icons | Completed |
| SPT-02 | Keep Memberstack signup unchanged | Leave the password id, name, required flag, and `data-ms-member="password"` on the same input, and do not intercept Submit | Completed |
| SPT-03 | Leave other pages unchanged | Do nothing on live `/sign-up`, login, and pages with no signup password field | Completed |
| SPT-04 | Reuse Webflow icons when present | If the copy page already has `.password-field-wrap` and the eye icons, bind those instead of adding a second pair | Completed |
| SPT-05 | Test the toggle paths | Local test file removed. Copy-page show/hide is checked on the published `/sign-up-copy` page | Completed |
| SPT-06 | Document the new script | Add `signup-password-toggle.js` to the frontend README | Completed |
| SPT-07 | Deploy and attach on sign-up-copy | Deploy `nsd`, load `signup-password-toggle.js` on `/sign-up-copy` only, then retest email/password signup | To-Do |

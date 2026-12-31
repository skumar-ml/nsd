/*
Purpose: Keep signed-in members off the login page.

Brief Logic: On load, reads the current Memberstack session through NSDAuth.
A logged-in member is sent to /portal/dashboard. A logged-out visitor stays
on the login form.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/login.js" type="text/javascript"></script>
```

Load nsd-auth.js in the site-wide Header before this file. login.js starts
itself, so the page embed does not need inline member code.

Are there any dependent JS files: nsd-auth.js (current member)
*/
;(function (global) {
    // A second copy of this file must not start another redirect.
    if (global.__nsdLoginLoaded) return
    global.__nsdLoginLoaded = true

    /** Destination used by the old login-page embed after a successful session check. */
    var DASHBOARD_URL = "/portal/dashboard"

    /** Prevent a second login boot if start() is called twice. */
    var loginStarted = false

    /**
     * Send an already signed-in member to the portal dashboard.
     * Logged-out visitors remain on the login form.
     * @returns {Promise<void>}
     */
    async function redirectLoggedInMember() {
        if (!global.NSDAuth || typeof global.NSDAuth.getMember !== "function") {
            console.error("Login redirect skipped: NSDAuth.getMember is missing")
            return
        }

        var member = await global.NSDAuth.getMember()
        if (member && member.id) {
            global.location.replace(DASHBOARD_URL)
        }
    }

    /**
     * Resolve the session, then redirect once.
     * @returns {Promise<void>}
     */
    async function startLoginRedirect() {
        if (loginStarted) return
        loginStarted = true

        try {
            await redirectLoggedInMember()
        } catch (error) {
            loginStarted = false
            console.error("Login redirect failed:", error)
        }
    }

    /**
     * Boot after the document is ready, including scripts loaded at the end of body.
     */
    function bootWhenReady() {
        if (!global.document) {
            startLoginRedirect()
            return
        }
        if (global.document.readyState === "loading") {
            global.document.addEventListener("DOMContentLoaded", function () {
                startLoginRedirect()
            })
            return
        }
        startLoginRedirect()
    }

    bootWhenReady()
})(typeof window !== "undefined" ? window : this)

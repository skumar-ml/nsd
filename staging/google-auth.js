/*
Purpose: Staging copy of Google signup and login for the signup and login copy pages.

Brief Logic: Binds the Webflow Google buttons and leaves the existing
Memberstack email/password forms alone. A button with google-login-btn
starts Google login for an existing member only. A button with only
google-auth-signup-btn starts Google signup, or logs in when that Google
account already exists. Name and email come from Google. NSD fields are
collected later when account-type is still empty. On success the member is
sent to /portal/dashboard.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/staging/google-auth.js" type="text/javascript"></script>
```

Load this file only on the signup copy page and login copy page. The live
/sign-up and /log-in pages must not load it until Google is ready.

Are there any dependent JS files: Memberstack 2.0 ($memberstackDom).
nsd-auth.js is not required, and login.js can stay on the login page.
*/
;(function (global) {
    // A second copy of this file must not bind the buttons again.
    if (global.__nsdGoogleAuthLoaded) return
    global.__nsdGoogleAuthLoaded = true

    /** Portal destination used after a successful Google signup or login. */
    var DASHBOARD_URL = "/portal/dashboard"

    /** Signup button class. Login buttons also carry this class. */
    var SIGNUP_BUTTON_SELECTOR = ".google-auth-signup-btn"

    /** Login button class. Checked first because login also has the signup class. */
    var LOGIN_BUTTON_SELECTOR = ".google-login-btn"

    /** Shown when Google login is used before an NSD account exists. */
    var SIGNUP_FIRST_MESSAGE = "Please sign up first."

    /** True while a Google popup is open, so a second click cannot start another popup. */
    var googleBusy = false

    /** Button that started the current Google popup. */
    var activeButton = null

    /**
     * Return the Memberstack 2.0 client when the page has already loaded it.
     * @returns {object|null}
     */
    function memberstackClient() {
        return global.$memberstackDom || null
    }

    /**
     * Read a form control value by its Memberstack field key.
     * Missing controls become "".
     * @param {Element|null} form
     * @param {string} key
     * @returns {string}
     */
    function fieldValue(form, key) {
        if (!form || typeof form.querySelector !== "function") return ""
        var input = form.querySelector('[data-ms-member="' + key + '"]')
        if (!input || input.value == null) return ""
        return String(input.value).trim()
    }

    /**
     * Find the Memberstack signup form when the copy page still has one.
     * Google signup does not require this form.
     * @returns {Element|null}
     */
    function signupForm() {
        if (!global.document) return null
        return global.document.querySelector('[data-ms-form="signup"]')
    }

    /**
     * Build the Memberstack custom fields for a new Google signup.
     * Name and email are left to Memberstack so Google can fill first-name
     * and last-name. Account type and the other NSD fields stay blank until
     * the dashboard popup is saved.
     * @returns {Object<string, string>}
     */
    function googleSignupFields() {
        var form = signupForm()
        var fields = {
            "sign-up-source": "google",
            "sign-up-ref": fieldValue(form, "sign-up-ref") || "sign-up",
        }
        var utmSource = fieldValue(form, "utm-source")

        // Keep a campaign source when the page already stored one.
        if (utmSource) fields["utm-source"] = utmSource
        return fields
    }

    /**
     * Show or clear the error text under the Google button.
     * The error node is created only when a message is needed.
     * @param {Element|null} button
     * @param {string} message
     */
    function showButtonError(button, message) {
        if (!button || !button.parentNode || !global.document) return
        var error = button.parentNode.querySelector(".google-auth-error")
        if (!message) {
            if (error) error.style.display = "none"
            return
        }
        if (!error) {
            error = global.document.createElement("div")
            error.className = "google-auth-error"
            error.setAttribute("role", "alert")
            error.style.color = "#b42318"
            error.style.fontSize = "14px"
            error.style.marginTop = "8px"
            error.style.textAlign = "center"
            button.parentNode.insertBefore(error, button.nextSibling)
        }
        error.textContent = message
        error.style.display = "block"
    }

    /**
     * Mark the Google button busy, or restore it after a failed attempt.
     * @param {Element|null} button
     * @param {boolean} busy
     */
    function setButtonBusy(button, busy) {
        if (!button) return
        button.setAttribute("aria-busy", busy ? "true" : "false")
        button.style.pointerEvents = busy ? "none" : ""
        button.style.opacity = busy ? "0.7" : ""
    }

    /**
     * End a failed or cancelled Google attempt and leave the email form usable.
     * @param {string} message
     */
    function finishGoogleAttempt(message) {
        googleBusy = false
        setButtonBusy(activeButton, false)
        if (message) showButtonError(activeButton, message)
        activeButton = null
    }

    /**
     * Send a signed-in Google member to the portal dashboard.
     */
    function goToDashboard() {
        global.location.assign(DASHBOARD_URL)
    }

    /**
     * Read a Memberstack error message, with a fallback for popup failures.
     * @param {*} error
     * @param {string} fallback
     * @returns {string}
     */
    function errorMessage(error, fallback) {
        if (error && error.message) return String(error.message)
        return fallback
    }

    /**
     * True when Google login failed because this Google account has no NSD member.
     * Password-account messages stay unchanged so the visitor can use email login.
     * @param {*} error
     * @returns {boolean}
     */
    function isMissingAccountError(error) {
        var message = errorMessage(error, "").toLowerCase()
        if (!message) return false
        if (message.indexOf("please login with your email") !== -1) return false
        return (
            message.indexOf("not found") !== -1 ||
            message.indexOf("no member") !== -1 ||
            message.indexOf("does not exist") !== -1 ||
            message.indexOf("doesn't exist") !== -1 ||
            message.indexOf("no account") !== -1 ||
            message.indexOf("please sign up") !== -1 ||
            message.indexOf("please signup") !== -1
        )
    }

    /**
     * Turn a login failure into the copy-page message.
     * A missing NSD account becomes "Please sign up first."
     * @param {*} error
     * @returns {string}
     */
    function loginErrorMessage(error) {
        if (isMissingAccountError(error)) return SIGNUP_FIRST_MESSAGE
        return errorMessage(error, "Google login failed. Use email and password.")
    }

    /**
     * Start Google login for an existing member.
     * New Google accounts are not created from the login button.
     * @param {Element} button
     */
    function startGoogleLogin(button) {
        var client = memberstackClient()
        showButtonError(button, "")
        if (!client || typeof client.loginWithProvider !== "function") {
            showButtonError(
                button,
                "Google login is not available. Use email and password.",
            )
            return
        }

        // Call the provider in the click turn so the browser does not block the popup.
        googleBusy = true
        activeButton = button
        setButtonBusy(button, true)
        var loginPromise
        try {
            loginPromise = client.loginWithProvider({
                provider: "google",
                allowSignup: false,
            })
        } catch (error) {
            finishGoogleAttempt(loginErrorMessage(error))
            return
        }

        Promise.resolve(loginPromise)
            .then(function () {
                googleBusy = false
                goToDashboard()
            })
            .catch(function (error) {
                finishGoogleAttempt(loginErrorMessage(error))
            })
    }

    /**
     * Start Google signup immediately. Existing Google members are logged in.
     * NSD fields are not required on this click.
     * @param {Element} button
     */
    function startGoogleSignup(button) {
        var client = memberstackClient()
        var customFields
        var signupPromise

        showButtonError(button, "")
        if (!client || typeof client.signupWithProvider !== "function") {
            showButtonError(
                button,
                "Google signup is not available. Use email and password.",
            )
            return
        }

        customFields = googleSignupFields()
        googleBusy = true
        activeButton = button
        setButtonBusy(button, true)

        // Call the provider in the click turn so the browser does not block the popup.
        try {
            signupPromise = client.signupWithProvider({
                provider: "google",
                customFields: customFields,
            })
        } catch (error) {
            finishGoogleAttempt(
                errorMessage(
                    error,
                    "Google signup failed. Use email and password.",
                ),
            )
            return
        }

        Promise.resolve(signupPromise)
            .then(function () {
                googleBusy = false
                goToDashboard()
            })
            .catch(function (error) {
                finishGoogleAttempt(
                    errorMessage(
                        error,
                        "Google signup failed. Use email and password.",
                    ),
                )
            })
    }

    /**
     * Handle a Google button click without submitting the email/password form.
     * @param {Event} event
     * @param {boolean} isLogin
     */
    function onGoogleButtonClick(event, isLogin) {
        var button = event.currentTarget
        if (event && typeof event.preventDefault === "function") {
            event.preventDefault()
        }
        if (event && typeof event.stopPropagation === "function") {
            event.stopPropagation()
        }
        if (googleBusy) return
        if (isLogin) startGoogleLogin(button)
        else startGoogleSignup(button)
    }

    /**
     * Bind one button once. Login is decided by the google-login-btn class.
     * @param {Element} button
     * @param {boolean} isLogin
     */
    function bindButton(button, isLogin) {
        if (!button || button.getAttribute("data-nsd-google-bound") === "true") {
            return
        }
        button.setAttribute("data-nsd-google-bound", "true")
        button.addEventListener("click", function (event) {
            onGoogleButtonClick(event, isLogin)
        })
    }

    /**
     * Bind login buttons first, then signup buttons that are not login buttons.
     */
    function bindGoogleButtons() {
        var loginButtons = global.document.querySelectorAll(LOGIN_BUTTON_SELECTOR)
        var signupButtons = global.document.querySelectorAll(
            SIGNUP_BUTTON_SELECTOR,
        )
        var index

        // Login buttons also have google-auth-signup-btn, so bind them as login.
        for (index = 0; index < loginButtons.length; index++) {
            bindButton(loginButtons[index], true)
        }
        for (index = 0; index < signupButtons.length; index++) {
            if (
                signupButtons[index].classList &&
                signupButtons[index].classList.contains("google-login-btn")
            ) {
                continue
            }
            bindButton(signupButtons[index], false)
        }
    }

    /**
     * Re-enable the button when the Google popup is blocked or closed.
     * A blocked or closed popup does not reject the Memberstack promise.
     * Login still uses the same closed/blocked handling as signup.
     * @param {Event} event
     */
    function onMemberstackPopup(event) {
        var detail = (event && event.detail) || {}
        if (!googleBusy) return
        if (detail.status === "blocked") {
            finishGoogleAttempt(
                "Your browser blocked the Google window. Use email and password.",
            )
            return
        }
        if (detail.status === "closed") {
            finishGoogleAttempt("")
        }
    }

    /**
     * Start Google auth only on pages that contain a Google button.
     */
    function startGoogleAuth() {
        if (!global.document) return
        if (
            !global.document.querySelector(LOGIN_BUTTON_SELECTOR) &&
            !global.document.querySelector(SIGNUP_BUTTON_SELECTOR)
        ) {
            return
        }
        bindGoogleButtons()
        global.addEventListener("memberstack:popup", onMemberstackPopup)
    }

    /**
     * Boot after the document is ready, including scripts loaded at the end of body.
     */
    function bootWhenReady() {
        try {
            if (!global.document) {
                startGoogleAuth()
                return
            }
            if (global.document.readyState === "loading") {
                global.document.addEventListener("DOMContentLoaded", function () {
                    try {
                        startGoogleAuth()
                    } catch (error) {
                        console.error("Google auth failed to start:", error)
                    }
                })
                return
            }
            startGoogleAuth()
        } catch (error) {
            // A Google boot error must not break the existing email/password form.
            console.error("Google auth failed to start:", error)
        }
    }

    bootWhenReady()
})(typeof window !== "undefined" ? window : this)

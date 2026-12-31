/*
Purpose: Google signup and login for the signup and login pages.

Brief Logic: Binds the Webflow Google button marked data-auth="google-btn".
The same button is used on signup and login. It starts Google, creates a
new member when needed, or logs in an existing Google member. The existing
Memberstack email/password forms still submit through Memberstack. If
password signup uses an email that already has an account, the page says
to log in. If login uses email and password on a Google account, Google
does not open and the page says to login with Google. If Google is used
on an email that already has a password account, the page says to login
with email and password, then connect Google from My Account.
Name and email come from Google. NSD fields are collected later when
account-type is still empty. On success the member is sent to
/portal/dashboard.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/google-auth.js" type="text/javascript"></script>
```

Load this file on the signup and login pages. The Google button must have
data-auth="google-btn".

Are there any dependent JS files: Memberstack 2.0 ($memberstackDom).
nsd-auth.js is not required, and login.js can stay on the login page.
*/
;(function (global) {
    // A second copy of this file must not bind the buttons again.
    if (global.__nsdGoogleAuthLoaded) return
    global.__nsdGoogleAuthLoaded = true

    /** Portal destination used after a successful Google signup or login. */
    var DASHBOARD_URL = "/portal/dashboard"

    /** Shared Google button on both the signup and login pages. */
    var GOOGLE_BUTTON_SELECTOR = '[data-auth="google-btn"]'

    /** Older class kept so a page that has not been republished still binds. */
    var LEGACY_GOOGLE_BUTTON_SELECTOR = ".google-auth-signup-btn, .google-login-btn"

    /** Shown when password signup uses an email that already has an account. */
    var SIGNUP_EXISTS_MESSAGE =
        "This account already exists. Please try to login."

    /** Shown when email/password login is used on a Google-created account. */
    var GOOGLE_ACCOUNT_LOGIN_MESSAGE =
        "This account is linked with Google. Please login using Google."

    /** Shown when Google is used on an account that already has email and password. */
    var PASSWORD_ACCOUNT_GOOGLE_MESSAGE =
        "This email already has a password account. Log in with email and password, then connect Google."

    /** sessionStorage key read by google-connect.js after the password login. */
    var CONNECT_GOOGLE_FLAG = "nsdConnectGoogle"

    /** How long to wait for Memberstack before wrapping the auth forms. */
    var MEMBERSTACK_READY_TIMEOUT_MS = 8000

    /** True while a Google popup is open, so a second click cannot start another popup. */
    var googleBusy = false

    /** Button that started the current Google popup. */
    var activeButton = null

    /**
     * True after a password login fails because the account is Google-only.
     * Memberstack then tries to open Google; this flag blocks that popup.
     */
    var blockGoogleAfterPasswordLogin = false

    /** Original Memberstack methods, kept so Google button clicks still work. */
    var originalLoginWithProvider = null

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
        if (typeof error === "string" && error) return error
        if (error && error.message) return String(error.message)
        return fallback
    }

    /**
     * Read a Memberstack error code when the SDK included one.
     * @param {*} error
     * @returns {string}
     */
    function errorCode(error) {
        if (!error || typeof error !== "object" || !error.code) return ""
        return String(error.code).toLowerCase()
    }

    /**
     * True when password signup failed because this email already has an account.
     * @param {*} error
     * @returns {boolean}
     */
    function isExistingAccountError(error) {
        var code = errorCode(error)
        var message = errorMessage(error, "").toLowerCase()
        if (code === "email-already-in-use" || code === "use-email-login") {
            return true
        }
        return (
            message.indexOf("already exists") !== -1 ||
            message.indexOf("already in use") !== -1 ||
            message.indexOf("already registered") !== -1 ||
            message.indexOf("already have an account") !== -1 ||
            message.indexOf("email is taken") !== -1
        )
    }

    /**
     * True when email/password login failed because the account uses Google.
     * @param {*} error
     * @returns {boolean}
     */
    function isGoogleAccountLoginError(error) {
        var code = errorCode(error)
        var message = errorMessage(error, "").toLowerCase()
        if (
            code === "use-social-login" ||
            code === "no-password-set" ||
            code === "use-google-login"
        ) {
            return true
        }
        return (
            message.indexOf("login with google") !== -1 ||
            message.indexOf("log in with google") !== -1 ||
            message.indexOf("sign in with google") !== -1 ||
            message.indexOf("linked with google") !== -1
        )
    }

    /**
     * Copy a Memberstack error and replace its message.
     * The form toast reads error.message, so the new text is what the visitor sees.
     * @param {*} error
     * @param {string} message
     * @returns {*}
     */
    function withMessage(error, message) {
        if (error && typeof error === "object") {
            error.message = message
            return error
        }
        return { message: message }
    }

    /**
     * Find the Memberstack login or signup form on the current page.
     * @param {string} formType
     * @returns {Element|null}
     */
    function authForm(formType) {
        if (!global.document) return null
        return global.document.querySelector('[data-ms-form="' + formType + '"]')
    }

    /**
     * Find the Google button on the current login or signup page.
     * @param {Element|null} form
     * @returns {Element|null}
     */
    function googleButtonForForm(form) {
        if (!global.document) return null
        return (
            global.document.querySelector(GOOGLE_BUTTON_SELECTOR) ||
            global.document.querySelector(LEGACY_GOOGLE_BUTTON_SELECTOR)
        )
    }

    /**
     * Place collision messages after the Google button when that button is on the page.
     * The signup Google button sits outside the form wrapper, so inserting after the
     * form would leave the warning between Submit and Continue with Google.
     * @param {Element} form
     * @returns {{parent: Element, before: Element|null}}
     */
    function formMessagePlacement(form) {
        var button = googleButtonForForm(form)
        if (button && button.parentNode) {
            return { parent: button.parentNode, before: button.nextSibling }
        }
        return { parent: form.parentNode, before: form.nextSibling }
    }

    /**
     * Show or clear a collision message below the Google button.
     * @param {Element|null} form
     * @param {string} message
     */
    function showFormMessage(form, message) {
        var error
        var place
        if (!form || !form.parentNode || !global.document) return
        error = global.document.querySelector(".nsd-auth-form-error")
        if (!message) {
            if (error) error.style.display = "none"
            return
        }
        place = formMessagePlacement(form)
        if (!error) {
            error = global.document.createElement("div")
            error.className = "nsd-auth-form-error"
            error.setAttribute("role", "alert")
            error.style.color = "#b42318"
            error.style.fontSize = "14px"
            error.style.marginTop = "8px"
            error.style.textAlign = "center"
            place.parent.insertBefore(error, place.before)
        } else if (error.parentNode !== place.parent) {
            // Keep an existing message under the Google button if the page layout differs.
            place.parent.insertBefore(error, place.before)
        }
        error.textContent = message
        error.style.display = "block"
    }

    /**
     * Show the Google-account login message once, below the Google button.
     */
    function showGoogleAccountLoginMessage() {
        showFormMessage(authForm("login"), GOOGLE_ACCOUNT_LOGIN_MESSAGE)
    }

    /**
     * Wrap one Memberstack method bag. The public client and the form helper
     * both expose these methods, and the login form uses the form helper.
     * @param {object|null} target
     */
    function wrapAuthTarget(target) {
        if (!target || target.__nsdGoogleAuthWrapped) return

        // Keep the original provider method so Continue with Google still opens Google.
        if (typeof target.loginWithProvider === "function") {
            var originalProvider = target.loginWithProvider.bind(target)
            if (!originalLoginWithProvider) originalLoginWithProvider = originalProvider
            target.loginWithProvider = function (options) {
                // Memberstack opens Google after a Google-only password login.
                // Block that popup and tell the visitor to use the Google button.
                if (blockGoogleAfterPasswordLogin) {
                    blockGoogleAfterPasswordLogin = false
                    showGoogleAccountLoginMessage()
                    return new Promise(function () {})
                }
                return originalProvider(options)
            }
        }

        if (typeof target.loginMemberEmailPassword === "function") {
            var originalPasswordLogin = target.loginMemberEmailPassword.bind(target)
            target.loginMemberEmailPassword = function (payload) {
                showFormMessage(authForm("login"), "")
                return Promise.resolve(originalPasswordLogin(payload)).then(
                    function (result) {
                        blockGoogleAfterPasswordLogin = false
                        return result
                    },
                    function (error) {
                        if (isGoogleAccountLoginError(error)) {
                            blockGoogleAfterPasswordLogin = true
                            showGoogleAccountLoginMessage()
                            return Promise.reject(
                                withMessage(error, GOOGLE_ACCOUNT_LOGIN_MESSAGE),
                            )
                        }
                        blockGoogleAfterPasswordLogin = false
                        return Promise.reject(error)
                    },
                )
            }
        }

        if (typeof target.signupMemberEmailPassword === "function") {
            var originalPasswordSignup =
                target.signupMemberEmailPassword.bind(target)
            target.signupMemberEmailPassword = function (payload) {
                showFormMessage(authForm("signup"), "")
                return Promise.resolve(originalPasswordSignup(payload)).then(
                    function (result) {
                        return result
                    },
                    function (error) {
                        if (isExistingAccountError(error)) {
                            showFormMessage(
                                authForm("signup"),
                                SIGNUP_EXISTS_MESSAGE,
                            )
                            return Promise.reject(
                                withMessage(error, SIGNUP_EXISTS_MESSAGE),
                            )
                        }
                        return Promise.reject(error)
                    },
                )
            }
        }

        target.__nsdGoogleAuthWrapped = true
    }

    /**
     * Replace Memberstack auth methods once, without changing successful logins.
     * Password signup still goes through Memberstack. Only the existing-account
     * message changes. Password login still goes through Memberstack, except a
     * Google-only account no longer opens the Google window.
     * @returns {boolean}
     */
    function wrapMemberstackAuth() {
        var client = memberstackClient()
        if (!client) return false
        wrapAuthTarget(client)
        // Memberstack forms call client.methods, not only the public client.
        if (client.methods) wrapAuthTarget(client.methods)
        return true
    }

    /**
     * Wrap Memberstack when the client is already on the page, or wait briefly.
     */
    function wrapMemberstackWhenReady() {
        if (wrapMemberstackAuth()) return
        var started = Date.now()
        var timer = setInterval(function () {
            if (wrapMemberstackAuth() || Date.now() - started > MEMBERSTACK_READY_TIMEOUT_MS) {
                clearInterval(timer)
            }
        }, 50)
    }

    /**
     * True when Google was used on an email that already has a password account.
     * Memberstack does not link Google to that account, and the popup error
     * often has no code, so the message text is checked as well.
     * @param {*} error
     * @returns {boolean}
     */
    function isPasswordAccountGoogleError(error) {
        var code = errorCode(error)
        var message = errorMessage(error, "").toLowerCase()
        if (code === "use-email-login" || code === "please-login-with-email") {
            return true
        }
        return (
            message.indexOf("please login with your email") !== -1 ||
            message.indexOf("please log in with your email") !== -1 ||
            message.indexOf("please sign in with your email") !== -1 ||
            message.indexOf("login with your email") !== -1 ||
            message.indexOf("linked with email and password") !== -1
        )
    }

    /**
     * Remember that this visitor should connect Google after password login.
     * google-connect.js reads this flag on any logged-in page.
     */
    function rememberConnectGoogle() {
        try {
            if (global.sessionStorage) {
                global.sessionStorage.setItem(CONNECT_GOOGLE_FLAG, "1")
            }
        } catch (error) {
            // Private mode can block sessionStorage. The login message still shows.
        }
    }

    /**
     * Clear the connect-Google reminder after a successful Google login.
     */
    function clearConnectGoogleFlag() {
        try {
            if (global.sessionStorage) {
                global.sessionStorage.removeItem(CONNECT_GOOGLE_FLAG)
            }
        } catch (error) {
            // Ignore storage errors so a successful Google login can still continue.
        }
    }

    /**
     * Turn a Google button failure into the page message.
     * A password account is told to log in with password, then connect Google.
     * @param {*} error
     * @returns {string}
     */
    function googleErrorMessage(error) {
        if (isPasswordAccountGoogleError(error)) {
            rememberConnectGoogle()
            return PASSWORD_ACCOUNT_GOOGLE_MESSAGE
        }
        return errorMessage(
            error,
            "Google sign-in failed. Use email and password.",
        )
    }

    /**
     * Start Google for signup or login. Existing Google members are logged in.
     * NSD fields are not required on this click.
     * @param {Element} button
     */
    function startGoogleAuthClick(button) {
        var client = memberstackClient()
        var customFields
        var signupPromise

        showButtonError(button, "")
        if (!client || typeof client.signupWithProvider !== "function") {
            showButtonError(
                button,
                "Google sign-in is not available. Use email and password.",
            )
            return
        }

        // A Google button click must still open Google after a blocked password login.
        blockGoogleAfterPasswordLogin = false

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
            finishGoogleAttempt(googleErrorMessage(error))
            return
        }

        Promise.resolve(signupPromise)
            .then(function () {
                googleBusy = false
                clearConnectGoogleFlag()
                goToDashboard()
            })
            .catch(function (error) {
                finishGoogleAttempt(googleErrorMessage(error))
            })
    }

    /**
     * Handle a Google button click without submitting the email/password form.
     * @param {Event} event
     */
    function onGoogleButtonClick(event) {
        var button = event.currentTarget
        if (event && typeof event.preventDefault === "function") {
            event.preventDefault()
        }
        if (event && typeof event.stopPropagation === "function") {
            event.stopPropagation()
        }
        if (googleBusy) return
        startGoogleAuthClick(button)
    }

    /**
     * Bind one Google button once. Signup and login use the same click path.
     * @param {Element} button
     */
    function bindButton(button) {
        if (!button || button.getAttribute("data-nsd-google-bound") === "true") {
            return
        }
        button.setAttribute("data-nsd-google-bound", "true")
        button.addEventListener("click", onGoogleButtonClick)
    }

    /**
     * Bind every Google button on the page.
     * data-auth="google-btn" is the current Webflow marker. Older classes
     * still bind so a page that has not been republished keeps working.
     */
    function bindGoogleButtons() {
        var buttons = global.document.querySelectorAll(
            GOOGLE_BUTTON_SELECTOR + ", " + LEGACY_GOOGLE_BUTTON_SELECTOR,
        )
        var index
        for (index = 0; index < buttons.length; index++) {
            bindButton(buttons[index])
        }
    }

    /**
     * Re-enable the button when the Google popup is blocked or closed.
     * A blocked or closed popup does not reject the Memberstack promise.
     * Signup and login use the same closed/blocked handling.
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
            !global.document.querySelector(GOOGLE_BUTTON_SELECTOR) &&
            !global.document.querySelector(LEGACY_GOOGLE_BUTTON_SELECTOR)
        ) {
            return
        }
        bindGoogleButtons()
        wrapMemberstackWhenReady()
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

/*
Purpose: Site-wide complete-profile popup for unfinished Google signups.

Brief Logic: After login, reads Memberstack account-type through NSDAuth.
If the member is signed in and account-type is empty, shows the Webflow
`.google-signup-model` popup on whatever page they are on. A valid Submit
closes the popup immediately, then sends the NSD fields to
completeGoogleProfile. Email/password members already have account-type, so
they never see this popup. A save is treated as finished only after
Memberstack account-type is filled.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/staging/google-profile-modal.js" type="text/javascript"></script>
```

The page must already contain the Webflow `google-signup-model` component.
Load this file only after copy-page testing is ready. Do not attach it to
the live site until Google is ready.

Are there any dependent JS files: nsd-auth.js, Memberstack 2.0.
*/
;(function (global) {
    // A second copy of this file must not start another popup check.
    if (global.__nsdGoogleProfileModalLoaded) return
    global.__nsdGoogleProfileModalLoaded = true

    /** How many times to retry save while Mongo or Google names are not ready. */
    var SAVE_RETRY_LIMIT = 10

    /** Wait between not-ready retries. */
    var SAVE_RETRY_MS = 800

    /** How long to wait for nsd-auth.js when this file loads first. */
    var AUTH_READY_TIMEOUT_MS = 8000

    /** How long to wait for the Webflow popup in the navbar. */
    var MODAL_READY_TIMEOUT_MS = 8000

    /** Webflow popup already placed in the site navbars. */
    var MODAL_SELECTOR = ".google-signup-model"

    /** Popup root found on the current page. */
    var modalRoot = null

    /** True while a save request is in flight. */
    var savePending = false

    /**
     * Pause briefly while waiting for NSDAuth.
     * @param {number} ms
     * @returns {Promise<void>}
     */
    function delay(ms) {
        return new Promise(function (resolve) {
            setTimeout(resolve, ms)
        })
    }

    /**
     * Wait until nsd-auth.js has published NSDAuth.getMember.
     * @returns {Promise<boolean>}
     */
    async function waitForAuth() {
        var started = Date.now()
        while (Date.now() - started < AUTH_READY_TIMEOUT_MS) {
            if (global.NSDAuth && typeof global.NSDAuth.getMember === "function") {
                return true
            }
            await delay(50)
        }
        return !!(global.NSDAuth && typeof global.NSDAuth.getMember === "function")
    }

    /**
     * Return the auth API base when the page already set NSD_API.
     * @returns {string}
     */
    function authApiBase() {
        if (!global.NSD_API || !global.NSD_API.AUTH_API_BASE) return ""
        return String(global.NSD_API.AUTH_API_BASE).replace(/\/$/, "")
    }

    /**
     * Read a trimmed value from the first matching control.
     * @param {ParentNode} root
     * @param {string} selector
     * @returns {string}
     */
    function controlValue(root, selector) {
        var input = root && root.querySelector(selector)
        if (!input || input.value == null) return ""
        return String(input.value).trim()
    }

    /**
     * Read the selected account type. Webflow's first option is "select".
     * Live option values are Student/Parent/Coach/Other, so this lowercases.
     * @param {HTMLFormElement} form
     * @returns {string}
     */
    function accountTypeValue(form) {
        var value = controlValue(form, ".role-container select").toLowerCase()
        if (!value || value === "select") return ""
        return value
    }

    /**
     * Read the selected grade and match the backend value.
     * Live Webflow uses Past-highschool; the API stores past-highschool.
     * @param {HTMLFormElement} form
     * @returns {string}
     */
    function gradeValue(form) {
        return controlValue(form, ".google-student-grade").toLowerCase()
    }

    /**
     * Show or hide the grade and phone fields for the selected account type.
     * @param {HTMLFormElement} form
     */
    function syncAccountFields(form) {
        var accountType = accountTypeValue(form)
        var gradeWrap = form.querySelector(".google-student-grade-wrap")
        var phoneWrap = form.querySelector(".google-parent-phone-wrap")
        if (gradeWrap) gradeWrap.style.display = accountType === "student" ? "block" : "none"
        if (phoneWrap) phoneWrap.style.display = accountType === "parent" ? "block" : "none"
    }

    /**
     * Return the first missing popup field message, or "" when the form is ready.
     * @param {HTMLFormElement} form
     * @returns {string}
     */
    function formError(form) {
        var accountType = accountTypeValue(form)
        var grade = gradeValue(form)
        var phone = controlValue(form, ".google-parent-phone-wrap input")
        var acquisition = controlValue(form, ".google-acquisition")
        if (!accountType) return "Select what best describes you."
        if (accountType === "student" && !grade) return "Select a student grade."
        if (accountType === "parent" && !phone) return "Enter a phone number."
        if (!acquisition) return "Tell us how you found NSD."
        return ""
    }

    /**
     * Build the completeGoogleProfile payload from the Webflow popup form.
     * @param {HTMLFormElement} form
     * @param {string} memberId
     * @returns {Object}
     */
    function savePayload(form, memberId) {
        var accountType = accountTypeValue(form)
        var payload = {
            memberId: memberId,
            accountType: accountType,
            acquisition: controlValue(form, ".google-acquisition"),
        }
        if (accountType === "student") {
            payload.studentGrade = gradeValue(form)
        }
        if (accountType === "parent") {
            payload.parentPhone = controlValue(form, ".google-parent-phone-wrap input")
        }
        return payload
    }

    /**
     * Find the Webflow popup and bind it once.
     * @returns {HTMLElement|null}
     */
    function ensureModal() {
        if (modalRoot) return modalRoot
        if (!global.document || typeof global.document.querySelector !== "function") {
            return null
        }

        modalRoot = global.document.querySelector(MODAL_SELECTOR)
        if (!modalRoot) return null

        var form = modalRoot.querySelector("form")
        if (!form) {
            modalRoot = null
            return null
        }

        // Keep Webflow success/fail messages from replacing the popup form.
        var done = modalRoot.querySelector(".w-form-done")
        var fail = modalRoot.querySelector(".w-form-fail")
        if (done) done.style.display = "none"
        if (fail) fail.style.display = "none"

        form.addEventListener("change", function () {
            syncAccountFields(form)
        })
        form.addEventListener("submit", function (event) {
            event.preventDefault()
            event.stopPropagation()
            submitProfile(form)
        })
        // Overlay click and Escape must not dismiss an unfinished profile.
        modalRoot.addEventListener("click", function (event) {
            if (event.target === modalRoot) event.preventDefault()
        })
        global.document.addEventListener("keydown", function (event) {
            if (!modalRoot || modalRoot.style.display === "none") return
            if (event.key === "Escape") {
                event.preventDefault()
                event.stopPropagation()
            }
        })
        syncAccountFields(form)
        return modalRoot
    }

    /**
     * Wait until the navbar popup exists, then bind it.
     * @returns {Promise<HTMLElement|null>}
     */
    async function waitForModal() {
        var started = Date.now()
        while (Date.now() - started < MODAL_READY_TIMEOUT_MS) {
            var root = ensureModal()
            if (root) return root
            await delay(50)
        }
        return ensureModal()
    }

    /**
     * Show the Webflow popup and lock page scroll until the profile is saved.
     * @returns {boolean} True when the popup is on the page and visible.
     */
    function showModal() {
        var root = ensureModal()
        if (!root) return false
        root.style.display = "flex"
        root.setAttribute("aria-hidden", "false")
        global.document.body.style.overflow = "hidden"
        return true
    }

    /**
     * Hide the popup after a successful save.
     */
    function hideModal() {
        if (!modalRoot) return
        modalRoot.style.display = "none"
        modalRoot.setAttribute("aria-hidden", "true")
        global.document.body.style.overflow = ""
    }

    /**
     * Show or clear the Webflow popup error text.
     * @param {string} message
     */
    function showError(message) {
        if (!modalRoot) return
        var error = modalRoot.querySelector(".google-signup-error")
        if (!error) return
        error.textContent = message || ""
        error.style.display = message ? "block" : "none"
    }

    /**
     * True when the save can be retried because Mongo or Google names are late.
     * @param {number} status
     * @param {object} body
     * @returns {boolean}
     */
    function isRetryableSave(status, body) {
        if (status === 409) return true
        var message = body && body.error ? String(body.error).toLowerCase() : ""
        return message.indexOf("not ready") !== -1
    }

    /**
     * Re-read Memberstack and confirm account-type is stored.
     * @returns {Promise<boolean>}
     */
    async function memberstackProfileComplete() {
        if (!global.NSDAuth || typeof global.NSDAuth.getMember !== "function") {
            return false
        }
        var member = await global.NSDAuth.getMember()
        return !!(member && String(member.accountType || "").trim())
    }

    /**
     * POST the popup fields. Retry when the Mongo member row is not ready yet.
     * @param {Object} payload
     * @param {number} attempt
     * @returns {Promise<object>}
     */
    async function saveProfile(payload, attempt) {
        var base = authApiBase()
        if (!base) throw new Error("Auth API is not available.")
        if (!global.NSDAuth || typeof global.NSDAuth.authFetch !== "function") {
            throw new Error("Login token is not available.")
        }

        var response = await global.NSDAuth.authFetch(base + "/completeGoogleProfile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        })
        var body = {}
        try {
            body = await response.json()
        } catch (error) {
            body = {}
        }

        // createMember or Google names can finish after the first page load.
        if (isRetryableSave(response.status, body) && attempt < SAVE_RETRY_LIMIT) {
            await delay(SAVE_RETRY_MS)
            return saveProfile(payload, attempt + 1)
        }
        if (!response.ok) {
            // Only close as complete when Memberstack account-type is actually filled.
            if (body && body.error === "Profile is already complete") {
                if (await memberstackProfileComplete()) return body
                throw new Error("Unable to save profile.")
            }
            throw new Error((body && body.error) || "Unable to save profile.")
        }
        return body
    }

    /**
     * Validate the popup, close it immediately, then save the profile.
     * If the save fails, open the popup again and show the error.
     * @param {HTMLFormElement} form
     */
    async function submitProfile(form) {
        if (savePending) return
        var message = formError(form)
        if (message) {
            showError(message)
            return
        }

        var member = await global.NSDAuth.getMember()
        if (!member || !member.id) {
            showError("Please log in again.")
            return
        }

        savePending = true
        showError("")
        var button = form.querySelector('input[type="submit"], button[type="submit"]')
        if (button) button.disabled = true
        // Close as soon as Submit is valid so the member is not left waiting on the save.
        hideModal()
        try {
            await saveProfile(savePayload(form, member.id), 0)
            // Reload so NSDAuth reads the Memberstack account-type just saved.
            global.location.reload()
        } catch (error) {
            // Keep the unfinished profile blocked until the save actually succeeds.
            showModal()
            showError(error && error.message ? error.message : "Unable to save profile.")
        } finally {
            savePending = false
            if (button) button.disabled = false
        }
    }

    /**
     * Show the popup only for a signed-in member whose account-type is empty.
     * @returns {Promise<void>}
     */
    async function startProfileGate() {
        var ready = await waitForAuth()
        if (!ready) return
        var member = await global.NSDAuth.getMember()
        if (!member || !member.id) return
        if (String(member.accountType || "").trim()) return
        var root = await waitForModal()
        if (!root) {
            console.error(
                "Google profile popup skipped: .google-signup-model is missing",
            )
            return
        }
        showModal()
    }

    /**
     * Boot after the document is ready. A popup error must not break the page.
     */
    function bootWhenReady() {
        var start = function () {
            startProfileGate().catch(function (error) {
                console.error("Google profile popup failed to start:", error)
            })
        }
        try {
            if (!global.document) {
                start()
                return
            }
            if (global.document.readyState === "loading") {
                global.document.addEventListener("DOMContentLoaded", start)
                return
            }
            start()
        } catch (error) {
            console.error("Google profile popup failed to start:", error)
        }
    }

    bootWhenReady()
})(typeof window !== "undefined" ? window : this)

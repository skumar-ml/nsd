/*
Purpose: Site-wide complete-profile popup for unfinished Google signups.

Brief Logic: After login, reads Memberstack account-type through NSDAuth.
If the member is signed in and account-type is empty, shows a non-closeable
popup on whatever page they are on. Submit sends the NSD fields to
completeGoogleProfile. Email/password members already have account-type, so
they never see this popup.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/staging/google-profile-modal.js" type="text/javascript"></script>
```

Load this file only after copy-page testing is ready. Do not attach it to
the live site until Google is ready.

Are there any dependent JS files: nsd-auth.js, Memberstack 2.0.
*/
;(function (global) {
    // A second copy of this file must not start another popup check.
    if (global.__nsdGoogleProfileModalLoaded) return
    global.__nsdGoogleProfileModalLoaded = true

    /** How many times to retry save while the Mongo member row is still missing. */
    var SAVE_RETRY_LIMIT = 6

    /** Wait between Mongo-not-ready retries. */
    var SAVE_RETRY_MS = 700

    /** Grade values accepted by completeGoogleProfile. */
    var GRADE_OPTIONS = [
        ["5th-younger", "5th grade or younger"],
        ["6th", "6th grade"],
        ["7th", "7th grade"],
        ["8th", "8th grade"],
        ["9th", "9th grade"],
        ["10th", "10th grade"],
        ["11th", "11th grade"],
        ["12th", "12th grade"],
        ["past-highschool", "Past highschool"],
    ]

    /** Popup root created by this script. */
    var modalRoot = null

    /** True while a save request is in flight. */
    var savePending = false

    /** How long to wait for nsd-auth.js when this file loads first. */
    var AUTH_READY_TIMEOUT_MS = 2500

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
     * Read a form control value by name.
     * @param {HTMLFormElement} form
     * @param {string} name
     * @returns {string}
     */
    function fieldValue(form, name) {
        var input = form.querySelector('[name="' + name + '"]')
        if (!input || input.value == null) return ""
        return String(input.value).trim()
    }

    /**
     * Show or hide the grade and phone fields for the selected account type.
     * @param {HTMLFormElement} form
     */
    function syncAccountFields(form) {
        var accountType = fieldValue(form, "account-type").toLowerCase()
        var gradeWrap = form.querySelector("[data-google-grade]")
        var phoneWrap = form.querySelector("[data-google-phone]")
        if (gradeWrap) gradeWrap.style.display = accountType === "student" ? "block" : "none"
        if (phoneWrap) phoneWrap.style.display = accountType === "parent" ? "block" : "none"
    }

    /**
     * Return the first missing popup field message, or "" when the form is ready.
     * @param {HTMLFormElement} form
     * @returns {string}
     */
    function formError(form) {
        var accountType = fieldValue(form, "account-type").toLowerCase()
        var grade = fieldValue(form, "student-grade")
        var phone = fieldValue(form, "parent-phone-number")
        var acquisition = fieldValue(form, "acquisition")
        if (!accountType) return "Select what best describes you."
        if (accountType === "student" && !grade) return "Select a student grade."
        if (accountType === "parent" && !phone) return "Enter a phone number."
        if (!acquisition) return "Tell us how you found NSD."
        return ""
    }

    /**
     * Build the completeGoogleProfile payload from the popup form.
     * @param {HTMLFormElement} form
     * @param {string} memberId
     * @returns {Object}
     */
    function savePayload(form, memberId) {
        var accountType = fieldValue(form, "account-type").toLowerCase()
        var payload = {
            memberId: memberId,
            accountType: accountType,
            acquisition: fieldValue(form, "acquisition"),
        }
        if (accountType === "student") {
            payload.studentGrade = fieldValue(form, "student-grade")
        }
        if (accountType === "parent") {
            payload.parentPhone = fieldValue(form, "parent-phone-number")
        }
        return payload
    }

    /**
     * Create the blocking popup once and keep it hidden until needed.
     * @returns {HTMLElement|null}
     */
    function ensureModal() {
        if (modalRoot) return modalRoot
        if (!global.document || !global.document.body) return null

        modalRoot = global.document.createElement("div")
        modalRoot.className = "nsd-google-profile-modal"
        modalRoot.setAttribute("aria-hidden", "true")
        modalRoot.style.cssText =
            "display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.5);align-items:center;justify-content:center;padding:16px;"

        var gradeOptions = GRADE_OPTIONS.map(function (item) {
            return '<option value="' + item[0] + '">' + item[1] + "</option>"
        }).join("")

        modalRoot.innerHTML =
            '<div class="nsd-google-profile-box" role="dialog" aria-modal="true" aria-labelledby="nsd-google-profile-title" style="background:#fff;border-radius:12px;max-width:440px;width:100%;padding:24px;box-sizing:border-box;">' +
            '<h2 id="nsd-google-profile-title" style="margin:0 0 16px;font-size:24px;">Complete your NSD account</h2>' +
            '<form class="nsd-google-profile-form">' +
            '<label style="display:block;margin-bottom:12px;">What best describes you?' +
            '<select name="account-type" style="display:block;width:100%;margin-top:6px;height:40px;">' +
            '<option value="">Select one...</option>' +
            '<option value="student">Student</option>' +
            '<option value="parent">Parent</option>' +
            '<option value="coach">Coach</option>' +
            '<option value="other">Other</option>' +
            "</select></label>" +
            '<label data-google-grade style="display:none;margin-bottom:12px;">Student grade' +
            '<select name="student-grade" style="display:block;width:100%;margin-top:6px;height:40px;">' +
            '<option value="">Select one...</option>' +
            gradeOptions +
            "</select></label>" +
            '<label data-google-phone style="display:none;margin-bottom:12px;">Phone number' +
            '<input name="parent-phone-number" type="tel" style="display:block;width:100%;margin-top:6px;height:40px;box-sizing:border-box;" />' +
            "</label>" +
            '<label style="display:block;margin-bottom:12px;">How did you find out about NSD?' +
            '<input name="acquisition" type="text" style="display:block;width:100%;margin-top:6px;height:40px;box-sizing:border-box;" />' +
            "</label>" +
            '<p class="nsd-google-profile-error" role="alert" style="display:none;color:#b42318;margin:0 0 12px;"></p>' +
            '<button type="submit" style="width:100%;height:44px;border:0;border-radius:40px;background:#a51c30;color:#fff;font-weight:700;cursor:pointer;">Continue</button>' +
            "</form></div>"

        global.document.body.appendChild(modalRoot)

        var form = modalRoot.querySelector("form")
        form.addEventListener("change", function () {
            syncAccountFields(form)
        })
        form.addEventListener("submit", function (event) {
            event.preventDefault()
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
        return modalRoot
    }

    /**
     * Show the popup and lock page scroll until the profile is saved.
     */
    function showModal() {
        var root = ensureModal()
        if (!root) return
        root.style.display = "flex"
        root.setAttribute("aria-hidden", "false")
        global.document.body.style.overflow = "hidden"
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
     * Show or clear the popup error text.
     * @param {string} message
     */
    function showError(message) {
        if (!modalRoot) return
        var error = modalRoot.querySelector(".nsd-google-profile-error")
        if (!error) return
        error.textContent = message || ""
        error.style.display = message ? "block" : "none"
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

        // createMember can finish after the first page load.
        if (response.status === 409 && attempt < SAVE_RETRY_LIMIT) {
            await new Promise(function (resolve) {
                setTimeout(resolve, SAVE_RETRY_MS)
            })
            return saveProfile(payload, attempt + 1)
        }
        if (!response.ok) {
            // A second save after account-type is already stored can close the popup.
            if (body && body.error === "Profile is already complete") return body
            throw new Error((body && body.error) || "Unable to save profile.")
        }
        return body
    }

    /**
     * Validate the popup, save the profile, then close it.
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
        var button = form.querySelector('button[type="submit"]')
        if (button) button.disabled = true
        try {
            await saveProfile(savePayload(form, member.id), 0)
            hideModal()
            global.location.reload()
        } catch (error) {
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

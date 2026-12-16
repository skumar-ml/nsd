/*
Purpose: Require the NSD signup fields before Google creates a member.

Brief Logic: Runs only on the signup page. Takes over the Google button so
Memberstack cannot create an account from the Google email alone. Checks
first name, last name, account type, and acquisition. Also checks student
grade for a student and parent phone for a parent, matching the live form.
When those fields are filled, signupWithProvider sends them as custom
fields, including the hidden utm-source and sign-up-ref values, and
sign-up-source=google so the backend can recognise a Google signup.

Load this script only on the Webflow signup page, after Memberstack 2.0.
Do not load it in the site-wide header. The login page must not use it.

Webflow can keep data-ms-auth-provider="google" on the button. This script
owns that click and does not let Memberstack start Google before the check.

Are there any dependent JS files: Memberstack 2.0 (window.$memberstackDom)
*/
;(function (global) {
    var MEMBERSTACK_READY_TIMEOUT_MS = 2500
    var GOOGLE_BUTTON_SELECTOR =
        '[data-ms-auth-provider="google"], [data-nsd-google-signup], #google-signup'
    var busy = false
    var buttons = []

    /**
     * Return the Memberstack 2.0 DOM client when it is already on the page.
     * @returns {object|null}
     */
    function memberstack2Client() {
        return global.$memberstackDom || null
    }

    /**
     * Wait for the Memberstack 2.0 client. Resolves null when it never appears.
     * @param {number} timeoutMs
     * @returns {Promise<object|null>}
     */
    function waitForMemberstack2(timeoutMs) {
        var existing = memberstack2Client()
        if (existing) return Promise.resolve(existing)

        return new Promise(function (resolve) {
            var settled = false

            /**
             * Resolve once, then stop listening for the ready event.
             * @param {object|null} client
             */
            function finish(client) {
                if (settled) return
                settled = true
                if (global.document) {
                    global.document.removeEventListener(
                        "memberstack.ready",
                        onReady,
                    )
                }
                resolve(client || memberstack2Client())
            }

            /** Memberstack 2.0 finished loading. */
            function onReady() {
                finish(memberstack2Client())
            }

            if (global.document) {
                global.document.addEventListener("memberstack.ready", onReady)
            }

            var started = Date.now()
            var timer = setInterval(function () {
                if (memberstack2Client()) {
                    clearInterval(timer)
                    finish(memberstack2Client())
                    return
                }
                if (Date.now() - started >= timeoutMs) {
                    clearInterval(timer)
                    finish(null)
                }
            }, 50)
        })
    }

    /**
     * Read a trimmed field value. Missing nodes become "".
     * @param {Element|null} field
     * @returns {string}
     */
    function fieldValue(field) {
        if (!field || field.value == null) return ""
        return String(field.value).trim()
    }

    /**
     * Find a signup control by Memberstack custom-field key, then by the live ids.
     * @param {ParentNode} root
     * @param {string} key
     * @param {string} fallbackSelector
     * @returns {Element|null}
     */
    function findField(root, key, fallbackSelector) {
        return (
            root.querySelector('[data-ms-member="' + key + '"]') ||
            (fallbackSelector ? root.querySelector(fallbackSelector) : null)
        )
    }

    /**
     * Signup form on this page. Login-only pages return null.
     * @returns {HTMLFormElement|null}
     */
    function signupForm() {
        return (
            document.querySelector('form[data-ms-form="signup"]') ||
            document.getElementById("wf-form-Signup-Form")
        )
    }

    /**
     * True when the Google control belongs to signup, not login.
     * @param {Element} button
     * @param {HTMLFormElement} form
     * @returns {boolean}
     */
    function isSignupGoogleButton(button, form) {
        if (!button || !form) return false
        if (button.closest('form[data-ms-form="login"]')) return false
        if (button.hasAttribute("data-nsd-google-signup")) return true
        if (form.contains(button)) return true
        // Signup page may place the Google button just under the form.
        return !document.querySelector('form[data-ms-form="login"]')
    }

    /**
     * Collect the Google buttons this script should own.
     * @param {HTMLFormElement} form
     * @returns {Element[]}
     */
    function findGoogleButtons(form) {
        var found = []
        document.querySelectorAll(GOOGLE_BUTTON_SELECTOR).forEach(function (button) {
            if (isSignupGoogleButton(button, form)) found.push(button)
        })
        return found
    }

    /**
     * Read the live signup fields and the two hidden attribution fields.
     * @param {HTMLFormElement} form
     * @returns {object}
     */
    function readSignupFields(form) {
        var utmField = findField(form, "utm-source")
        var signupRefField = findField(form, "sign-up-ref")
        var storedUtm = ""
        try {
            storedUtm = String(
                (global.localStorage && global.localStorage.getItem("utm_source")) ||
                    "",
            ).trim()
        } catch (error) {
            storedUtm = ""
        }

        return {
            firstName: fieldValue(findField(form, "first-name", "#signup-fname")),
            lastName: fieldValue(findField(form, "last-name", "#signup-lname")),
            accountType: fieldValue(
                findField(form, "account-type", "#Type-2"),
            ).toLowerCase(),
            grade: fieldValue(findField(form, "student-grade", "#student-grade")),
            phone: fieldValue(
                findField(form, "parent-phone-number", "#Phone-number"),
            ),
            acquisition: fieldValue(
                findField(form, "acquisition", "#Acquisition"),
            ),
            utmSource: fieldValue(utmField) || storedUtm,
            signupRef: fieldValue(signupRefField) || "sign-up",
            nodes: {
                firstName: findField(form, "first-name", "#signup-fname"),
                lastName: findField(form, "last-name", "#signup-lname"),
                accountType: findField(form, "account-type", "#Type-2"),
                grade: findField(form, "student-grade", "#student-grade"),
                phone: findField(form, "parent-phone-number", "#Phone-number"),
                acquisition: findField(form, "acquisition", "#Acquisition"),
            },
        }
    }

    /**
     * Required-field check that matches the live signup form.
     * Email and password stay off this list because Google supplies the identity.
     * @param {object} fields
     * @returns {{ok: boolean, missing: string[], firstInvalid: Element|null}}
     */
    function validateSignupFields(fields) {
        var missing = []
        var firstInvalid = null

        /**
         * Record one empty required field.
         * @param {string} label
         * @param {string} value
         * @param {Element|null} node
         */
        function requireValue(label, value, node) {
            if (value) return
            missing.push(label)
            if (!firstInvalid && node) firstInvalid = node
        }

        requireValue("First name", fields.firstName, fields.nodes.firstName)
        requireValue("Last name", fields.lastName, fields.nodes.lastName)
        requireValue("Account type", fields.accountType, fields.nodes.accountType)
        requireValue("How you found NSD", fields.acquisition, fields.nodes.acquisition)

        if (fields.accountType === "student") {
            requireValue("Student grade", fields.grade, fields.nodes.grade)
        }
        if (fields.accountType === "parent") {
            requireValue("Phone number", fields.phone, fields.nodes.phone)
        }

        return {
            ok: missing.length === 0,
            missing: missing,
            firstInvalid: firstInvalid,
        }
    }

    /**
     * Custom fields sent with the Google signup. Hidden attribution is optional.
     * @param {object} fields
     * @returns {object}
     */
    function customFieldsFromSignup(fields) {
        var customFields = {
            "first-name": fields.firstName,
            "last-name": fields.lastName,
            "account-type": fields.accountType,
            acquisition: fields.acquisition,
            "sign-up-ref": fields.signupRef,
            "sign-up-source": "google",
        }
        if (fields.grade) customFields["student-grade"] = fields.grade
        if (fields.phone) customFields["parent-phone-number"] = fields.phone
        if (fields.utmSource) customFields["utm-source"] = fields.utmSource
        return customFields
    }

    /**
     * Error line under the Google button. Reuses a page element when present.
     * @param {Element|null} button
     * @returns {HTMLElement}
     */
    function errorNode(button) {
        var existing = document.getElementById("google-signup-error")
        if (existing) return existing

        var node = document.createElement("p")
        node.id = "google-signup-error"
        node.setAttribute("role", "alert")
        node.style.color = "#b42318"
        node.style.marginTop = "8px"
        node.style.display = "none"
        if (button && button.parentNode) {
            button.parentNode.insertBefore(node, button.nextSibling)
        } else if (document.body) {
            document.body.appendChild(node)
        }
        return node
    }

    /**
     * Show or clear the Google signup error.
     * @param {Element|null} button
     * @param {string} message
     */
    function setError(button, message) {
        var node = errorNode(button)
        node.textContent = message || ""
        node.style.display = message ? "block" : "none"
    }

    /**
     * Mark invalid fields and focus the first one.
     * @param {object} result
     * @param {object} fields
     */
    function markInvalid(result, fields) {
        Object.keys(fields.nodes).forEach(function (key) {
            var node = fields.nodes[key]
            if (node) node.removeAttribute("aria-invalid")
        })
        if (!fields.firstName && fields.nodes.firstName) {
            fields.nodes.firstName.setAttribute("aria-invalid", "true")
        }
        if (!fields.lastName && fields.nodes.lastName) {
            fields.nodes.lastName.setAttribute("aria-invalid", "true")
        }
        if (!fields.accountType && fields.nodes.accountType) {
            fields.nodes.accountType.setAttribute("aria-invalid", "true")
        }
        if (!fields.acquisition && fields.nodes.acquisition) {
            fields.nodes.acquisition.setAttribute("aria-invalid", "true")
        }
        if (
            fields.accountType === "student" &&
            !fields.grade &&
            fields.nodes.grade
        ) {
            fields.nodes.grade.setAttribute("aria-invalid", "true")
        }
        if (
            fields.accountType === "parent" &&
            !fields.phone &&
            fields.nodes.phone
        ) {
            fields.nodes.phone.setAttribute("aria-invalid", "true")
        }
        if (result.firstInvalid) {
            if (typeof result.firstInvalid.focus === "function") {
                result.firstInvalid.focus()
            }
        }
    }

    /** Enable or disable the Google buttons this script owns. */
    function setBusy(isBusy) {
        busy = isBusy
        buttons.forEach(function (button) {
            button.setAttribute("aria-disabled", isBusy ? "true" : "false")
            if ("disabled" in button) button.disabled = isBusy
        })
    }

    /**
     * Start Google signup only after the NSD fields pass.
     * @param {Element} button
     * @returns {Promise<void>}
     */
    async function startGoogleSignup(button) {
        var form = signupForm()
        if (!form) return

        var fields = readSignupFields(form)
        var result = validateSignupFields(fields)
        if (!result.ok) {
            markInvalid(result, fields)
            setError(
                button,
                "Fill in these fields before Google sign-up: " +
                    result.missing.join(", ") +
                    ".",
            )
            return
        }

        markInvalid({ missing: [], firstInvalid: null }, fields)
        setError(button, "")
        var client = await waitForMemberstack2(MEMBERSTACK_READY_TIMEOUT_MS)
        if (!client || typeof client.signupWithProvider !== "function") {
            setError(
                button,
                "Google sign-up needs Memberstack 2.0 on this page.",
            )
            return
        }

        setBusy(true)
        try {
            var response = await client.signupWithProvider({
                provider: "google",
                customFields: customFieldsFromSignup(fields),
            })
            var data = (response && response.data) || {}
            global.location.href = data.redirect || "/"
        } catch (error) {
            setBusy(false)
            setError(
                button,
                (error && error.message) ||
                    "Google sign-up failed. Try again or use email and password.",
            )
        }
    }

    /**
     * Own the Google click before Memberstack can create a member from email only.
     * @param {MouseEvent} event
     */
    function onGoogleClick(event) {
        var form = signupForm()
        if (!form) return

        var button = event.target && event.target.closest
            ? event.target.closest(GOOGLE_BUTTON_SELECTOR)
            : null
        if (!button || !isSignupGoogleButton(button, form)) return

        event.preventDefault()
        event.stopPropagation()
        if (typeof event.stopImmediatePropagation === "function") {
            event.stopImmediatePropagation()
        }
        if (busy) return
        startGoogleSignup(button)
    }

    /** Bind the capture listener and remember the Google buttons. */
    function init() {
        var form = signupForm()
        if (!form) return

        buttons = findGoogleButtons(form)
        if (!buttons.length) {
            console.warn(
                "google-signup.js: no Google signup button found on this page",
            )
            return
        }

        document.addEventListener("click", onGoogleClick, true)
        global.addEventListener("memberstack:popup", function (event) {
            var detail = (event && event.detail) || {}
            if (detail.action && detail.action !== "signup") return
            if (detail.status === "blocked" || detail.status === "closed") {
                setBusy(false)
                if (detail.status === "blocked") {
                    setError(
                        buttons[0],
                        "The browser blocked the Google window. Allow popups, or sign up with email.",
                    )
                }
            }
        })
    }

    global.NSDGoogleSignup = {
        readSignupFields: readSignupFields,
        validateSignupFields: validateSignupFields,
        customFieldsFromSignup: customFieldsFromSignup,
        startGoogleSignup: startGoogleSignup,
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init)
    } else {
        init()
    }
})(typeof window !== "undefined" ? window : this)

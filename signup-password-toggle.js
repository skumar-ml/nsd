/*
Purpose: Show and hide the signup password on the sign-up-copy page.

Brief Logic: Runs only on /sign-up-copy. Finds #signup-password, keeps the
Memberstack id, name, and data-ms-member values, and starts with the password
hidden. An open eye shows the password and swaps to a slashed eye. A second
click hides the password again. If Webflow already added the wrap and icons,
those elements are reused. Live /sign-up, login, and other pages are left
unchanged. Form submit is not intercepted.

Webflow usage:

```
<script src="https://cdn.nsdebatecamp.com/signup-password-toggle.js" type="text/javascript"></script>
```

Load this file only on sign-up-copy while the eye toggle is being tested.
Do not attach it to live /sign-up until the copy page is confirmed.

Are there any dependent JS files: none. Memberstack signup still reads
#signup-password through data-ms-member="password".
*/
;(function (global) {
    // A second copy of this file must not wrap the password field again.
    if (global.__nsdSignupPasswordToggleLoaded) return
    global.__nsdSignupPasswordToggleLoaded = true

    /** Copy page that is allowed to show the password eye toggle. */
    var SIGNUP_COPY_PATH = "/sign-up-copy"

    /** Signup password input used by the Memberstack form. */
    var PASSWORD_INPUT_ID = "signup-password"

    /** Wrapper class used to place the eye icons inside the field. */
    var WRAP_CLASS = "password-field-wrap"

    /** Open-eye class. Visible while the password is hidden. */
    var SHOW_ICON_CLASS = "password-eye-show"

    /** Slashed-eye class. Visible while the password is shown. */
    var HIDE_ICON_CLASS = "password-eye-hide"

    /** Marks a field that already has the toggle so a second boot is skipped. */
    var READY_ATTR = "data-nsd-password-toggle"

    /** Style tag id so the eye CSS is injected only once. */
    var STYLE_ID = "nsd-signup-password-toggle-style"

    /** Open-eye SVG shown when the password is hidden. */
    var SHOW_ICON_SVG =
        '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">' +
        '<path fill="currentColor" d="M12 5c5.5 0 9.7 4.1 11 7-1.3 2.9-5.5 7-11 7S2.3 14.9 1 12c1.3-2.9 5.5-7 11-7zm0 2C8.1 7 4.8 9.6 3.2 12 4.8 14.4 8.1 17 12 17s7.2-2.6 8.8-5C19.2 9.6 15.9 7 12 7zm0 2.5A2.5 2.5 0 1 1 9.5 12 2.5 2.5 0 0 1 12 9.5z"/>' +
        "</svg>"

    /** Slashed-eye SVG shown when the password is visible. */
    var HIDE_ICON_SVG =
        '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">' +
        '<path fill="currentColor" d="M3.3 2.3 2 3.6 6.1 7.7C3.8 9.1 2.1 10.8 1 12c1.3 2.9 5.5 7 11 7 1.8 0 3.4-.4 4.9-1.1l3.5 3.5 1.3-1.3L3.3 2.3zM12 17c-3.9 0-7.2-2.6-8.8-5 .7-1.1 1.8-2.3 3.2-3.3l1.7 1.7A2.5 2.5 0 0 0 12 14.5c.3 0 .6 0 .8-.1l1.6 1.6c-.8.3-1.6.5-2.4.5zm9.8-5c-.5 1.1-1.3 2.2-2.3 3.2l-1.5-1.5c.6-.5 1.1-1.1 1.5-1.7C19.2 9.6 15.9 7 12 7c-.5 0-1 .1-1.5.2L8.8 5.5C9.8 5.2 10.9 5 12 5c5.5 0 9.7 4.1 11 7z"/>' +
        "</svg>"

    /**
     * Return true only on the password-protected signup copy page.
     * @returns {boolean}
     */
    function isSignupCopyPage() {
        var path = ""
        // Read the current path and drop a trailing slash so /sign-up-copy/ still matches.
        if (global.location && global.location.pathname) {
            path = String(global.location.pathname).replace(/\/+$/, "")
        }
        return path === SIGNUP_COPY_PATH
    }

    /**
     * Add the wrap and eye CSS once. Existing Webflow icon styles still work.
     */
    function ensureStyles() {
        var doc = global.document
        // Skip when the document is missing or the style tag is already present.
        if (!doc || doc.getElementById(STYLE_ID)) return

        var style = doc.createElement("style")
        style.id = STYLE_ID
        // Keep the icons inside the password box and out of the typed text.
        style.textContent =
            "." + WRAP_CLASS + "{position:relative;width:100%;}" +
            "." + WRAP_CLASS + " input{padding-right:40px;}" +
            "." + SHOW_ICON_CLASS + ",." + HIDE_ICON_CLASS + "{" +
            "position:absolute;right:12px;top:50%;transform:translateY(-50%);" +
            "width:20px;height:20px;cursor:pointer;color:#6b7280;" +
            "display:flex;align-items:center;justify-content:center;" +
            "background:transparent;border:0;padding:0;line-height:0;}" +
            "." + HIDE_ICON_CLASS + "{display:none;}"
        // Prefer head, then body, so the style tag always lands in the document.
        if (doc.head) doc.head.appendChild(style)
        else if (doc.body) doc.body.appendChild(style)
    }

    /**
     * Create one eye control. A button is used so the icon cannot submit the form.
     * @param {string} className
     * @param {string} svg
     * @param {string} label
     * @returns {HTMLElement}
     */
    function createIconButton(className, svg, label) {
        var button = global.document.createElement("button")
        // type=button keeps this control from submitting the Memberstack form.
        button.type = "button"
        button.className = className
        button.setAttribute("aria-label", label)
        button.innerHTML = svg
        return button
    }

    /**
     * Find an existing Webflow icon, or create one when the copy page has none.
     * @param {HTMLElement} wrap
     * @param {string} className
     * @param {string} svg
     * @param {string} label
     * @returns {HTMLElement}
     */
    function getOrCreateIcon(wrap, className, svg, label) {
        var existing = wrap.querySelector("." + className)
        // Reuse the Webflow image or button when the copy page already added it.
        if (existing) {
            existing.setAttribute("aria-label", label)
            if (!existing.getAttribute("role") && existing.tagName !== "BUTTON") {
                existing.setAttribute("role", "button")
                existing.setAttribute("tabindex", "0")
            }
            return existing
        }
        var created = createIconButton(className, svg, label)
        wrap.appendChild(created)
        return created
    }

    /**
     * Show the matching icon for the current password visibility.
     * @param {HTMLInputElement} input
     * @param {HTMLElement} showIcon
     * @param {HTMLElement} hideIcon
     */
    function syncIcons(input, showIcon, hideIcon) {
        var hidden = input.type === "password"
        // Open eye means the password is hidden. Slashed eye means it is visible.
        showIcon.style.display = hidden ? "flex" : "none"
        hideIcon.style.display = hidden ? "none" : "flex"
        showIcon.setAttribute("aria-pressed", hidden ? "false" : "true")
        hideIcon.setAttribute("aria-pressed", hidden ? "false" : "true")
    }

    /**
     * Swap password visibility and the eye icon.
     * @param {Event} event
     * @param {HTMLInputElement} input
     * @param {HTMLElement} showIcon
     * @param {HTMLElement} hideIcon
     */
    function togglePassword(event, input, showIcon, hideIcon) {
        // Stop the click from submitting or focusing away from the password field.
        if (event) {
            event.preventDefault()
            event.stopPropagation()
        }
        input.type = input.type === "password" ? "text" : "password"
        syncIcons(input, showIcon, hideIcon)
        // Keep the caret in the password field after the icon click.
        if (typeof input.focus === "function") input.focus()
    }

    /**
     * Bind click and keyboard activation on one eye icon.
     * @param {HTMLElement} icon
     * @param {HTMLInputElement} input
     * @param {HTMLElement} showIcon
     * @param {HTMLElement} hideIcon
     */
    function bindIcon(icon, input, showIcon, hideIcon) {
        // Mouse click toggles the password and swaps the icon.
        icon.addEventListener("click", function (event) {
            togglePassword(event, input, showIcon, hideIcon)
        })
        // Enter and Space keep the Webflow image usable from the keyboard.
        icon.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.key === " ") {
                togglePassword(event, input, showIcon, hideIcon)
            }
        })
    }

    /**
     * Wrap the signup password field and attach the eye toggle.
     * Memberstack attributes stay on the same input.
     * @param {HTMLInputElement} input
     */
    function enhancePasswordField(input) {
        // Skip a missing field or a field that was already enhanced.
        if (!input || input.getAttribute(READY_ATTR) === "true") return

        var parent = input.parentNode
        if (!parent) return

        ensureStyles()

        var wrap = null
        // Reuse the Webflow wrapper when the copy page already added it.
        if (parent.classList && parent.classList.contains(WRAP_CLASS)) {
            wrap = parent
        } else {
            wrap = global.document.createElement("div")
            wrap.className = WRAP_CLASS
            parent.insertBefore(wrap, input)
            wrap.appendChild(input)
        }

        // Start hidden even if the published Webflow field is still type=text.
        input.type = "password"
        input.setAttribute(READY_ATTR, "true")

        var showIcon = getOrCreateIcon(
            wrap,
            SHOW_ICON_CLASS,
            SHOW_ICON_SVG,
            "Show password",
        )
        var hideIcon = getOrCreateIcon(
            wrap,
            HIDE_ICON_CLASS,
            HIDE_ICON_SVG,
            "Hide password",
        )

        bindIcon(showIcon, input, showIcon, hideIcon)
        bindIcon(hideIcon, input, showIcon, hideIcon)
        syncIcons(input, showIcon, hideIcon)
    }

    /**
     * Find the signup password field and add the eye toggle on the copy page.
     */
    function startSignupPasswordToggle() {
        // Live signup, login, and every other page stay unchanged.
        if (!isSignupCopyPage() || !global.document) return

        var input = global.document.getElementById(PASSWORD_INPUT_ID)
        // A copy page without the Memberstack password field needs no toggle.
        if (!input) return
        enhancePasswordField(input)
    }

    /**
     * Boot after the document is ready, including scripts loaded at the end of body.
     */
    function bootWhenReady() {
        if (!global.document) {
            startSignupPasswordToggle()
            return
        }
        // Wait for the Webflow form when this file loads in the page head.
        if (global.document.readyState === "loading") {
            global.document.addEventListener("DOMContentLoaded", function () {
                startSignupPasswordToggle()
            })
            return
        }
        startSignupPasswordToggle()
    }

    bootWhenReady()
})(typeof window !== "undefined" ? window : this)

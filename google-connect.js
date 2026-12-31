/*
Purpose: Let a logged-in password member connect Google to the same account.

Brief Logic: After a password-account Google collision, google-auth.js stores
nsdConnectGoogle in sessionStorage. On a logged-in page this file shows the
Webflow Connect Google prompt and button. The click calls Memberstack
connectProvider so the member can later log in with either password or
Google. Members who already have Google connected see the Webflow
Google connected status. This file does not create page elements.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/google-connect.js" type="text/javascript"></script>
```

Put these elements in the navbar My Account dropdown, between Portal and
Logout. That dropdown is site-wide, so a password member can connect Google
even if they never clicked Google on the login page. Start every Connect
Google element hidden. The script finds them by data-auth and only shows or
hides them. Classes stay available for Webflow styling. Showing an element
clears the inline hide so the dropdown link can keep display:block.

```
<a href="#" class="main-nav-text bold-500 margin-0 w-dropdown-link" data-auth="google-connect-btn" style="display:none;">Connect Google</a>
<p class="google-connect-prompt" data-auth="google-connect-prompt" style="display:none;">You tried to log in with Google. Connect Google to use either password or Google next time.</p>
<p class="google-connect-status" data-auth="google-connect-status" style="display:none;">Google connected</p>
<p class="google-connect-error" data-auth="google-connect-error" style="display:none;"></p>
```

google-profile-modal.js also loads this file when it is not already on the page.

Are there any dependent JS files: nsd-auth.js, Memberstack 2.0.
*/
;(function (global) {
    // A second copy of this file must not bind the buttons again.
    if (global.__nsdGoogleConnectLoaded) return
    global.__nsdGoogleConnectLoaded = true

    /** sessionStorage key written by google-auth.js after a password-account Google collision. */
    var CONNECT_GOOGLE_FLAG = "nsdConnectGoogle"

    /** How long to wait for nsd-auth.js when this file loads first. */
    var AUTH_READY_TIMEOUT_MS = 8000

    /** How long to wait for Memberstack before giving up on connectProvider. */
    var MEMBERSTACK_READY_TIMEOUT_MS = 8000

    /** Prompt shown after the visitor tried Google on a password account. */
    var PROMPT_SELECTOR = '[data-auth="google-connect-prompt"]'

    /** Connect Google control in the My Account dropdown. */
    var BUTTON_SELECTOR = '[data-auth="google-connect-btn"]'

    /** Status text shown after Google is already connected. */
    var STATUS_SELECTOR = '[data-auth="google-connect-status"]'

    /** Error text shown when Connect Google fails. */
    var ERROR_SELECTOR = '[data-auth="google-connect-error"]'

    /** True while a Connect Google popup is open. */
    var connectBusy = false

    /**
     * Pause briefly while waiting for NSDAuth or Memberstack.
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
     * Return the Memberstack 2.0 client when the page has already loaded it.
     * @returns {object|null}
     */
    function memberstackClient() {
        return global.$memberstackDom || null
    }

    /**
     * Wait until Memberstack can connect a provider.
     * @returns {Promise<object|null>}
     */
    async function waitForMemberstack() {
        var started = Date.now()
        while (Date.now() - started < MEMBERSTACK_READY_TIMEOUT_MS) {
            var client = memberstackClient()
            if (client && typeof client.connectProvider === "function") {
                return client
            }
            await delay(50)
        }
        var ready = memberstackClient()
        if (ready && typeof ready.connectProvider === "function") return ready
        return null
    }

    /**
     * Read the connect-Google reminder saved by google-auth.js.
     * @returns {boolean}
     */
    function shouldPromptConnect() {
        try {
            return !!(
                global.sessionStorage &&
                global.sessionStorage.getItem(CONNECT_GOOGLE_FLAG) === "1"
            )
        } catch (error) {
            return false
        }
    }

    /**
     * Clear the connect-Google reminder after a successful connect or when
     * Google is already linked.
     */
    function clearConnectFlag() {
        try {
            if (global.sessionStorage) {
                global.sessionStorage.removeItem(CONNECT_GOOGLE_FLAG)
            }
        } catch (error) {
            // Ignore storage errors so the My Account UI can still update.
        }
    }

    /**
     * True when the Memberstack member already lists Google as a provider.
     * @param {object|null} member
     * @returns {boolean}
     */
    function hasGoogleProvider(member) {
        var auth = (member && member.auth) || {}
        var providers = auth.providers || (member && member.providers) || []
        var index
        var item
        var name
        if (!Array.isArray(providers)) return false
        for (index = 0; index < providers.length; index++) {
            item = providers[index]
            name = item && typeof item === "object" ? item.provider : item
            if (String(name || "").trim().toLowerCase() === "google") {
                return true
            }
        }
        return false
    }

    /**
     * Read the raw Memberstack member so provider connections are available.
     * NSDAuth.getMember() does not currently return auth.providers.
     * @returns {Promise<object|null>}
     */
    async function currentMemberstackMember() {
        var client = await waitForMemberstack()
        var result
        if (!client || typeof client.getCurrentMember !== "function") return null
        result = await client.getCurrentMember()
        return (result && result.data) || null
    }

    /**
     * Show or hide one Webflow element without removing it from the page.
     * Showing clears the inline hide so Webflow CSS can keep a dropdown
     * link as display:block and a status paragraph as its own display.
     * @param {Element|null} node
     * @param {boolean} visible
     */
    function setVisible(node, visible) {
        if (!node) return
        node.style.display = visible ? "" : "none"
    }

    /**
     * Hide every Connect Google Webflow element.
     * Used for logged-out visitors and while the member state is still loading.
     */
    function hideConnectUi() {
        var nodes
        var index
        if (!global.document) return
        nodes = global.document.querySelectorAll(
            PROMPT_SELECTOR +
                ", " +
                BUTTON_SELECTOR +
                ", " +
                STATUS_SELECTOR +
                ", " +
                ERROR_SELECTOR,
        )
        for (index = 0; index < nodes.length; index++) {
            setVisible(nodes[index], false)
        }
    }

    /**
     * Find the Webflow error node for a Connect Google button.
     * Prefer an error in the same parent, then the first page error node.
     * @param {Element|null} button
     * @returns {Element|null}
     */
    function connectErrorNode(button) {
        var localError
        if (!global.document) return null
        if (button && button.parentNode) {
            localError = button.parentNode.querySelector(ERROR_SELECTOR)
            if (localError) return localError
        }
        return global.document.querySelector(ERROR_SELECTOR)
    }

    /**
     * Show or clear the Webflow Connect Google error text.
     * @param {Element|null} button
     * @param {string} message
     */
    function showButtonMessage(button, message) {
        var error = connectErrorNode(button)
        if (!error) return
        if (!message) {
            error.textContent = ""
            error.style.display = "none"
            return
        }
        error.textContent = message
        // Clear the hide so the Webflow error text keeps its own display.
        setVisible(error, true)
    }

    /**
     * Update every Connect Google Webflow control for the current member state.
     * @param {boolean} googleConnected
     */
    function syncConnectUi(googleConnected) {
        var prompts = global.document.querySelectorAll(PROMPT_SELECTOR)
        var buttons = global.document.querySelectorAll(BUTTON_SELECTOR)
        var statuses = global.document.querySelectorAll(STATUS_SELECTOR)
        var showPrompt = !googleConnected && shouldPromptConnect()
        var index

        for (index = 0; index < prompts.length; index++) {
            setVisible(prompts[index], showPrompt)
        }
        for (index = 0; index < buttons.length; index++) {
            setVisible(buttons[index], !googleConnected)
        }
        for (index = 0; index < statuses.length; index++) {
            setVisible(statuses[index], googleConnected)
        }
        if (googleConnected) {
            clearConnectFlag()
            showButtonMessage(null, "")
        }
    }

    /**
     * Finish a failed or cancelled Connect Google attempt.
     * @param {Element|null} button
     * @param {string} message
     */
    function finishConnectAttempt(button, message) {
        connectBusy = false
        if (button) {
            button.style.pointerEvents = ""
            button.style.opacity = ""
        }
        if (message) showButtonMessage(button, message)
    }

    /**
     * Start Memberstack connectProvider from the click turn so the popup is allowed.
     * @param {Element} button
     */
    function startConnectGoogle(button) {
        var client = memberstackClient()
        var connectPromise

        showButtonMessage(button, "")
        if (!client || typeof client.connectProvider !== "function") {
            showButtonMessage(
                button,
                "Google connect is not available. Refresh the page and try again.",
            )
            return
        }
        if (connectBusy) return

        connectBusy = true
        button.style.pointerEvents = "none"
        button.style.opacity = "0.7"

        // Call connectProvider in the click turn so the browser does not block the popup.
        try {
            connectPromise = client.connectProvider({ provider: "google" })
        } catch (error) {
            finishConnectAttempt(
                button,
                (error && error.message) ||
                    "Unable to connect Google. Use the same email as this account.",
            )
            return
        }

        Promise.resolve(connectPromise)
            .then(function () {
                connectBusy = false
                clearConnectFlag()
                syncConnectUi(true)
            })
            .catch(function (error) {
                finishConnectAttempt(
                    button,
                    (error && error.message) ||
                        "Unable to connect Google. Use the same email as this account.",
                )
            })
    }

    /**
     * Handle a Connect Google click without leaving the page.
     * @param {Event} event
     */
    function onConnectClick(event) {
        var button = event.currentTarget
        if (event && typeof event.preventDefault === "function") {
            event.preventDefault()
        }
        startConnectGoogle(button)
    }

    /**
     * Bind every Webflow Connect Google button once.
     */
    function bindConnectButtons() {
        var buttons = global.document.querySelectorAll(BUTTON_SELECTOR)
        var index
        var button
        for (index = 0; index < buttons.length; index++) {
            button = buttons[index]
            if (button.getAttribute("data-nsd-google-connect-bound") === "true") {
                continue
            }
            button.setAttribute("data-nsd-google-connect-bound", "true")
            button.addEventListener("click", onConnectClick)
        }
    }

    /**
     * Re-enable Connect Google when the popup is blocked or closed.
     * A blocked or closed popup does not reject the Memberstack promise.
     * @param {Event} event
     */
    function onMemberstackPopup(event) {
        var detail = (event && event.detail) || {}
        var button
        if (!connectBusy) return
        if (detail.action && detail.action !== "connect") return
        button = global.document.querySelector(BUTTON_SELECTOR)
        if (detail.status === "blocked") {
            finishConnectAttempt(
                button,
                "Your browser blocked the Google window. Allow popups and try again.",
            )
            return
        }
        if (detail.status === "closed") {
            finishConnectAttempt(button, "")
        }
    }

    /**
     * Show Connect Google for a logged-in member who has not linked Google yet.
     * Missing Webflow elements are left alone. The script does not insert them.
     * @returns {Promise<void>}
     */
    async function startGoogleConnect() {
        var ready = await waitForAuth()
        var nsdMember
        var member
        if (!global.document) return

        // Keep the Webflow controls hidden until the signed-in member is known.
        hideConnectUi()
        if (!ready) return

        nsdMember = await global.NSDAuth.getMember()
        if (!nsdMember || !nsdMember.id) return

        member = await currentMemberstackMember()
        bindConnectButtons()
        syncConnectUi(hasGoogleProvider(member))
        global.addEventListener("memberstack:popup", onMemberstackPopup)
    }

    /**
     * Boot after the document is ready. A connect error must not break the page.
     */
    function bootWhenReady() {
        var start = function () {
            startGoogleConnect().catch(function (error) {
                console.error("Google connect failed to start:", error)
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
            console.error("Google connect failed to start:", error)
        }
    }

    bootWhenReady()
})(typeof window !== "undefined" ? window : this)

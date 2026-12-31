/*
Purpose: Let a logged-in password member connect Google to the same account.

Brief Logic: After a password-account Google collision, google-auth.js stores
nsdConnectGoogle in sessionStorage. On a logged-in page this file shows a
Connect Google prompt and a permanent Connect Google control. The click
calls Memberstack connectProvider so the member can later log in with
either password or Google. Members who already have Google connected see
Google connected instead.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.nsdebatecamp.com/google-connect.js" type="text/javascript"></script>
```

Preferred dashboard markup:

```
<div class="google-connect-prompt" style="display:none;">
  <p>You tried to log in with Google. Connect Google to this account so you can use either password or Google next time.</p>
  <a href="#" class="google-connect-btn">Connect Google</a>
</div>
<a href="#" class="google-connect-btn">Connect Google</a>
<p class="google-connect-status" style="display:none;">Google connected</p>
```

If those classes are missing on the dashboard, this file inserts a fallback
prompt and button next to Update Profile. google-profile-modal.js also
loads this file when it is not already on the page.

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
    var PROMPT_SELECTOR = ".google-connect-prompt"

    /** Connect Google control on the dashboard or profile. */
    var BUTTON_SELECTOR = ".google-connect-btn"

    /** Status text shown after Google is already connected. */
    var STATUS_SELECTOR = ".google-connect-status"

    /** Dashboard Update Profile buttons used to place the fallback UI. */
    var PROFILE_BUTTON_SELECTOR = ".update_profile"

    /** Prompt copy used by the fallback banner. */
    var PROMPT_MESSAGE =
        "You tried to log in with Google. Connect Google to this account so you can use either password or Google next time."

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
            // Ignore storage errors so the dashboard UI can still update.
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
     * True when this page is the portal dashboard.
     * @returns {boolean}
     */
    function isDashboardPage() {
        var path = String((global.location && global.location.pathname) || "")
        if (path.indexOf("/portal/dashboard") !== -1) return true
        return !!(
            global.document &&
            global.document.querySelector(PROFILE_BUTTON_SELECTOR)
        )
    }

    /**
     * Show or hide one element without removing it from the page.
     * @param {Element|null} node
     * @param {boolean} visible
     * @param {string} display
     */
    function setVisible(node, visible, display) {
        if (!node) return
        node.style.display = visible ? display || "block" : "none"
    }

    /**
     * Show a short message under a Connect Google button.
     * @param {Element|null} button
     * @param {string} message
     */
    function showButtonMessage(button, message) {
        var error
        if (!button || !button.parentNode || !global.document) return
        error = button.parentNode.querySelector(".google-connect-error")
        if (!message) {
            if (error) error.style.display = "none"
            return
        }
        if (!error) {
            error = global.document.createElement("div")
            error.className = "google-connect-error"
            error.setAttribute("role", "alert")
            error.style.color = "#b42318"
            error.style.fontSize = "14px"
            error.style.marginTop = "8px"
            button.parentNode.insertBefore(error, button.nextSibling)
        }
        error.textContent = message
        error.style.display = "block"
    }

    /**
     * True when an element is actually on screen.
     * Hidden dashboard copies of Update Profile should not host the fallback UI.
     * @param {Element|null} node
     * @returns {boolean}
     */
    function isVisibleNode(node) {
        var rect
        if (!node || typeof node.getBoundingClientRect !== "function") return false
        rect = node.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
    }

    /**
     * Return the first visible Update Profile button on the dashboard.
     * @returns {Element|null}
     */
    function visibleProfileButton() {
        var buttons
        var index
        if (!global.document) return null
        buttons = global.document.querySelectorAll(PROFILE_BUTTON_SELECTOR)
        for (index = 0; index < buttons.length; index++) {
            if (isVisibleNode(buttons[index])) return buttons[index]
        }
        return null
    }

    /**
     * Insert fallback Connect Google UI when Webflow has not added the classes yet.
     * The fallback is only used on the dashboard, next to a visible Update Profile.
     */
    function ensureFallbackUi() {
        var profileButton
        var host
        var prompt
        var button
        var status
        if (!global.document || !isDashboardPage()) return
        if (
            global.document.querySelector(PROMPT_SELECTOR) ||
            global.document.querySelector(BUTTON_SELECTOR)
        ) {
            return
        }

        profileButton = visibleProfileButton()
        host = global.document.createElement("div")
        host.className = "google-connect-fallback"
        host.style.marginTop = "12px"
        host.style.marginBottom = "12px"

        // Collision prompt stays hidden until sessionStorage asks for it.
        prompt = global.document.createElement("div")
        prompt.className = "google-connect-prompt"
        prompt.style.display = "none"
        prompt.style.marginBottom = "12px"
        prompt.style.padding = "12px"
        prompt.style.border = "1px solid #eee"
        prompt.style.borderRadius = "8px"
        prompt.style.background = "#fff"
        prompt.innerHTML =
            "<p style=\"margin:0 0 8px;\">" +
            PROMPT_MESSAGE +
            "</p>"

        button = global.document.createElement("a")
        button.href = "#"
        button.className = "google-connect-btn main-button blue w-button"
        button.textContent = "Connect Google"

        status = global.document.createElement("p")
        status.className = "google-connect-status"
        status.style.display = "none"
        status.textContent = "Google connected"

        prompt.appendChild(button.cloneNode(true))
        host.appendChild(prompt)
        host.appendChild(button)
        host.appendChild(status)

        if (profileButton && profileButton.parentNode) {
            profileButton.parentNode.appendChild(host)
            return
        }
        // Keep the fallback on the page even when Update Profile is still hidden.
        if (global.document.body) {
            global.document.body.insertBefore(host, global.document.body.firstChild)
        }
    }

    /**
     * Update every Connect Google control for the current member state.
     * @param {boolean} googleConnected
     */
    function syncConnectUi(googleConnected) {
        var prompts = global.document.querySelectorAll(PROMPT_SELECTOR)
        var buttons = global.document.querySelectorAll(BUTTON_SELECTOR)
        var statuses = global.document.querySelectorAll(STATUS_SELECTOR)
        var showPrompt = !googleConnected && shouldPromptConnect()
        var index

        for (index = 0; index < prompts.length; index++) {
            setVisible(prompts[index], showPrompt, "block")
        }
        for (index = 0; index < buttons.length; index++) {
            setVisible(buttons[index], !googleConnected, "inline-block")
        }
        for (index = 0; index < statuses.length; index++) {
            setVisible(statuses[index], googleConnected, "block")
            if (googleConnected) statuses[index].textContent = "Google connected"
        }
        if (googleConnected) clearConnectFlag()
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
     * Bind every Connect Google button once.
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
     * @returns {Promise<void>}
     */
    async function startGoogleConnect() {
        var ready = await waitForAuth()
        var nsdMember
        var member
        if (!ready || !global.document) return

        nsdMember = await global.NSDAuth.getMember()
        if (!nsdMember || !nsdMember.id) return

        member = await currentMemberstackMember()
        ensureFallbackUi()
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

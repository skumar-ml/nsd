/*
Purpose: Shared Memberstack auth helpers for NSD CDN scripts.

Brief Logic: Reads the Memberstack 2.0 session token and current member,
falls back to the Memberstack 1.0 client while the site still loads it,
and attaches the JWT as Authorization: Bearer <token> on fetch / XHR
calls to protected backend APIs.

Load this script site-wide in Webflow BEFORE feature scripts that call AWS APIs.
Depends on the Memberstack 2.0 DOM package (window.$memberstackDom), or the
Memberstack 1.0 client while that package is not installed yet.

Are there any dependent JS files: No (exposes window.NSDAuth)
*/
;(function (global) {
    /** How long to wait for the Memberstack 2.0 client to appear. */
    var MEMBERSTACK_READY_TIMEOUT_MS = 2500

    /**
     * Return the Memberstack 2.0 DOM client when it is already on the page.
     * @returns {object|null}
     */
    function memberstack2Client() {
        return global.$memberstackDom || null
    }

    /**
     * Wait for Memberstack 2.0, or resolve null when the page is still on 1.0.
     * A page that already has MemberStack and no 2.0 client is treated as 1.0
     * immediately so current sessions are not delayed.
     * @param {number} timeoutMs
     * @returns {Promise<object|null>}
     */
    function waitForMemberstack2(timeoutMs) {
        var existing = memberstack2Client()
        if (existing) return Promise.resolve(existing)

        // Current production pages load Memberstack 1.0 before this script runs.
        if (global.MemberStack && !global.$memberstackReady) {
            return Promise.resolve(null)
        }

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
                // 1.0 appeared while waiting; use that client instead.
                if (global.MemberStack && !global.$memberstackReady) {
                    clearInterval(timer)
                    finish(null)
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
     * Read a custom field as a string. Missing values become "".
     * @param {object} fields
     * @param {string} key
     * @returns {string}
     */
    function fieldValue(fields, key) {
        if (!fields || fields[key] == null) return ""
        return String(fields[key])
    }

    /**
     * Normalize a Memberstack 2.0 member into the shape NSD scripts use.
     * @param {object|null} member
     * @returns {object|null}
     */
    function normalizeMemberstack2(member) {
        if (!member) return null
        var customFields = member.customFields || member.custom_fields || {}
        var auth = member.auth || {}
        return {
            id: member.id || "",
            email: String(auth.email || member.email || "").trim(),
            firstName: fieldValue(customFields, "first-name"),
            lastName: fieldValue(customFields, "last-name"),
            accountType: fieldValue(customFields, "account-type"),
            customFields: customFields,
            loggedIn: true,
            source: "memberstack-2",
        }
    }

    /**
     * Normalize the Memberstack 1.0 localStorage payload.
     * @param {object|null} stored
     * @returns {object|null}
     */
    function normalizeMemberstack1(stored) {
        if (!stored || typeof stored !== "object") return null
        var info = stored.information || {}
        var id = info.id || stored.id || ""
        if (!id && !stored.email) return null
        return {
            id: id,
            email: String(stored.email || "").trim(),
            firstName: info["first-name"] || "",
            lastName: info["last-name"] || "",
            accountType: info["account-type"] || "",
            customFields: info,
            loggedIn: true,
            source: "memberstack-1",
        }
    }

    /**
     * Read the logged-in member from Memberstack 2.0, then from the 1.0 store.
     * Returns null when nobody is logged in.
     * @returns {Promise<object|null>}
     */
    async function getMember() {
        var client = await waitForMemberstack2(MEMBERSTACK_READY_TIMEOUT_MS)
        if (client && typeof client.getCurrentMember === "function") {
            var result = await client.getCurrentMember()
            return normalizeMemberstack2(result && result.data)
        }

        try {
            var raw =
                global.localStorage && global.localStorage.getItem("memberstack")
            if (!raw) return null
            return normalizeMemberstack1(JSON.parse(raw))
        } catch (error) {
            console.error("Unable to parse memberstack data:", error)
            return null
        }
    }

    /**
     * Pause briefly while a 2.0 session cookie is restored.
     * @param {number} ms
     * @returns {Promise<void>}
     */
    function delay(ms) {
        return new Promise(function (resolve) {
            setTimeout(resolve, ms)
        })
    }

    /**
     * Read the Memberstack 2.0 session token.
     * Retries when a logged-in member is present but the cookie is not ready yet.
     * @param {object} client
     * @returns {Promise<string>}
     */
    async function readMemberstack2Token(client) {
        var token = client.getMemberCookie()
        if (token) return token

        var loggedIn = false
        if (typeof client.getCurrentMember === "function") {
            try {
                var result = await client.getCurrentMember()
                loggedIn = !!(result && result.data)
            } catch (error) {
                loggedIn = false
            }
        }
        if (!loggedIn) return ""

        // Session restore can lag the first protected request on page load.
        for (var attempt = 0; attempt < 8; attempt++) {
            await delay(150)
            token = client.getMemberCookie()
            if (token) return token
        }
        return ""
    }

    /**
     * Resolve the current member JWT.
     * Uses Memberstack 2.0 getMemberCookie() when that client is present.
     * Otherwise uses the site-header getAuthToken() helper or Memberstack 1.0.
     * @returns {Promise<string>}
     */
    async function getToken() {
        var client = await waitForMemberstack2(MEMBERSTACK_READY_TIMEOUT_MS)
        if (client && typeof client.getMemberCookie === "function") {
            // 2.0 stores the session JWT; getMemberCookie returns it or undefined.
            var token2 = await readMemberstack2Token(client)
            if (token2) return token2
            throw new Error(
                "NSDAuth: no Memberstack token available (is the member logged in?)",
            )
        }

        // Webflow Header custom code still defines the 1.0 getAuthToken().
        if (typeof global.getAuthToken === "function") {
            const token = await global.getAuthToken()
            if (token) return token
        }

        // Fallback when the header helper is missing but Memberstack 1.0 is loaded.
        if (global.MemberStack) {
            await global.MemberStack.onReady
            const token = await global.MemberStack.getToken()
            if (token) return token
        }

        throw new Error(
            "NSDAuth: no Memberstack token available (is the member logged in?)",
        )
    }

    /**
     * Resolve the Memberstack member id used by NSD APIs.
     * A page-supplied id is already the Memberstack member id. When it is
     * missing, use the current session member id.
     * @param {string} [passedId]
     * @returns {Promise<string>}
     */
    async function resolveMemberId(passedId) {
        var id = String(passedId || "").trim()
        if (id) return id
        var member = await getMember()
        return (member && member.id) || ""
    }

    /**
     * Build request headers including Authorization: Bearer <token>.
     * @param {HeadersInit} [extra] - Additional headers to merge (e.g. Content-Type).
     * @returns {Promise<Record<string, string>>}
     */
    async function authHeaders(extra) {
        const token = await getToken()
        const headers = Object.assign({}, extra || {})
        headers.Authorization = "Bearer " + token
        return headers
    }

    /**
     * fetch() wrapper that always sends the Memberstack bearer token.
     * Use for every protected NSD API call (portal, payment, forms, attendance, auth).
     * @param {RequestInfo|URL} url
     * @param {RequestInit} [options]
     * @returns {Promise<Response>}
     */
    async function authFetch(url, options) {
        const opts = Object.assign({}, options || {})
        // Normalize Headers / plain object into a plain object we can augment.
        const extra = {}
        if (opts.headers) {
            if (typeof Headers !== "undefined" && opts.headers instanceof Headers) {
                opts.headers.forEach(function (value, key) {
                    extra[key] = value
                })
            } else {
                Object.assign(extra, opts.headers)
            }
        }
        opts.headers = await authHeaders(extra)
        return fetch(url, opts)
    }

    /**
     * Attach Authorization to an already-opened XMLHttpRequest (before send()).
     * @param {XMLHttpRequest} xhr
     * @returns {Promise<XMLHttpRequest>}
     */
    async function authorizeXhr(xhr) {
        if (!xhr || typeof xhr.setRequestHeader !== "function") {
            throw new Error("NSDAuth: XMLHttpRequest is required")
        }
        const token = await getToken()
        xhr.setRequestHeader("Authorization", "Bearer " + token)
        return xhr
    }

    global.NSDAuth = {
        getToken: getToken,
        getMember: getMember,
        resolveMemberId: resolveMemberId,
        authHeaders: authHeaders,
        authFetch: authFetch,
        authorizeXhr: authorizeXhr,
    }
})(typeof window !== "undefined" ? window : this)

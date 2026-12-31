/*
Purpose: Boot the NSD portal dashboard page.

Brief Logic: Reads the signed-in Memberstack member through NSDAuth, applies
admin testMemberId impersonation, then starts the dashboard widgets that used
to live in the Webflow page embed.

Webflow usage (after Memberstack 2.0, NSD_API, and the widget scripts):

```
<script src="https://cdn.nsdebatecamp.com/utility.js"></script>
<script src="https://cdn.nsdebatecamp.com/update_profile.js"></script>
<script src="https://cdn.nsdebatecamp.com/signInActivity.js"></script>
<script src="https://cdn.nsdebatecamp.com/portal-manage-subscription.js"></script>
<script src="https://cdn.nsdebatecamp.com/portal_briefs_events.js"></script>
<script src="https://cdn.nsdebatecamp.com/new_portal.js"></script>
<script src="https://cdn.nsdebatecamp.com/check-member.js"></script>
<script src="https://cdn.nsdebatecamp.com/portal-supp-program.js"></script>
<script src="https://cdn.nsdebatecamp.com/dashboard.js"></script>
```

Load nsd-auth.js in the site-wide Header before this file. dashboard.js starts
itself on DOMContentLoaded, so the page embed does not need inline member code.

Are there any dependent JS files: nsd-auth.js (current member + Bearer token),
new_portal.js, portal_briefs_events.js, portal-supp-program.js, check-member.js,
signInActivity.js, update_profile.js, portal-manage-subscription.js.
utility.js is optional and rewrites portal links during impersonation.
*/
;(function (global) {
    // A second copy of this file must not boot the widgets again.
    if (global.__nsdDashboardLoaded) return
    global.__nsdDashboardLoaded = true

    /** Prevent a second dashboard boot if start() is called twice. */
    var dashboardStarted = false

    /**
     * Memberstack ids allowed to open another member with ?testMemberId=.
     * These match the live portal dashboard impersonation allowlist.
     */
    var TEST_ADMIN_MEMBER_IDS = [
        "69a357c84c4ec66085afd632",
        "639bd4b4ac07320004d07353",
        "67e229c8cb1dc6fb8791ba6e",
        "6aa2a029a5c5706fa7c2081f",
    ]

    /** Where non-admin impersonation attempts are sent. */
    var LOGIN_ADMIT_URL =
        "https://www.nsdebatecamp.com/portal/login-admit-account"

    /**
     * Read a query-string value, or "" when it is missing.
     * @param {string} name
     * @returns {string}
     */
    function queryParam(name) {
        try {
            return (
                new URLSearchParams(global.location.search).get(name) || ""
            ).trim()
        } catch (error) {
            return ""
        }
    }

    /**
     * Look up a dashboard widget constructor declared by another page script.
     * Webflow files use `class Name`, which is visible as a bare global binding
     * and is not copied onto window.
     * @param {string} name
     * @returns {Function|null}
     */
    function pageConstructor(name) {
        // Only allow simple identifiers so the lookup cannot run arbitrary code.
        if (!/^[A-Za-z_$][\w$]*$/.test(name)) return null
        try {
            var ctor = Function(
                "return typeof " +
                    name +
                    " === 'function' ? " +
                    name +
                    " : null",
            )()
            if (typeof ctor === "function") return ctor
        } catch (error) {
            // Fall through to a window property for scripts that assign window.Name.
        }
        return typeof global[name] === "function" ? global[name] : null
    }

    /**
     * Start one widget and keep later widgets running if this constructor throws.
     * @param {string} name
     * @param {Function} start
     */
    function startWidget(name, start) {
        try {
            start()
        } catch (error) {
            console.error("Dashboard widget failed: " + name, error)
        }
    }

    /**
     * Hide the student self check-in entry for every other account type.
     * @param {string} accountType
     */
    function hideSelfCheckInUnlessStudent(accountType) {
        var selfCheckInPage = global.document
            ? global.document.getElementById("selfCheckInPage")
            : null
        // The dashboard only renders this node on some layouts.
        if (selfCheckInPage && accountType != "student") {
            selfCheckInPage.style.display = "none"
        }
    }

    /**
     * Keep portal links on the impersonated member while ?testMemberId= is set.
     */
    function updatePortalLinksForImpersonation() {
        if (
            global.NSDUtilityClass &&
            typeof global.NSDUtilityClass.updateAllPortalLinks === "function"
        ) {
            global.NSDUtilityClass.updateAllPortalLinks()
        }
    }

    /**
     * Publish the resolved member onto the globals leftover page code still reads.
     * @param {{memberId:string, accountEmail:string, accountType:string, userName:string}} ctx
     */
    function publishMemberGlobals(ctx) {
        global.webflowMemberId = ctx.memberId
        global.accountEmail = ctx.accountEmail
        global.accountType = ctx.accountType
        global.userName = ctx.userName
        global.coachCampId = global.coachCampId || ""
        global.globalMemberId = ctx.memberId
        global.globalAccountEmail = ctx.accountEmail
        global.globalAccountType = ctx.accountType
    }

    /**
     * Fetch competition standings for the current dashboard member.
     * Stores the raw API body in localStorage for the competition widgets.
     * @param {string} memberId
     */
    function competitionsAPI(memberId) {
        if (!memberId) return
        if (!global.NSD_API || !global.NSD_API.PORTAL_API_BASE) {
            console.error("competitionsAPI skipped: NSD_API is missing")
            return
        }
        if (!global.NSDAuth || typeof global.NSDAuth.authorizeXhr !== "function") {
            console.error("competitionsAPI skipped: NSDAuth is missing")
            return
        }

        var xhr = new XMLHttpRequest()
        xhr.open(
            "GET",
            global.NSD_API.PORTAL_API_BASE + "/getCompetitionDetails/" + memberId,
            true,
        )
        xhr.withCredentials = false

        // Attach Authorization: Bearer <token> before sending.
        global.NSDAuth.authorizeXhr(xhr)
            .then(function () {
                xhr.send()
            })
            .catch(function (err) {
                console.error("competitionsAPI auth failed:", err)
            })

        xhr.onload = function () {
            global.localStorage.setItem("competitionData", xhr.responseText)
        }
    }

    /**
     * Resolve the dashboard member from the Memberstack 2.0 session.
     * An admin ?testMemberId= value replaces the session member id.
     * @returns {Promise<{memberId:string, accountEmail:string, accountType:string, userName:string}|null>}
     */
    async function resolveDashboardMember() {
        if (!global.NSDAuth || typeof global.NSDAuth.getMember !== "function") {
            console.error("Dashboard skipped: NSDAuth.getMember is missing")
            return null
        }

        var member = await global.NSDAuth.getMember()
        if (!member || !member.id) {
            console.error("Dashboard skipped: member id is missing")
            return null
        }

        var sessionMemberId = String(member.id).trim()
        var testMemberId = queryParam("testMemberId")

        // Only allowlisted admins may view another member's dashboard.
        if (testMemberId && TEST_ADMIN_MEMBER_IDS.indexOf(sessionMemberId) === -1) {
            global.location.href = LOGIN_ADMIT_URL
            return null
        }

        hideSelfCheckInUnlessStudent(member.accountType || "")
        updatePortalLinksForImpersonation()

        return {
            memberId: testMemberId || sessionMemberId,
            accountEmail: member.email || "",
            accountType: member.accountType || "",
            userName: member.firstName || "",
        }
    }

    /**
     * Start every dashboard widget that the old Webflow embed used to construct.
     * @param {{memberId:string, accountEmail:string, accountType:string, userName:string}} ctx
     */
    function startDashboardWidgets(ctx) {
        // Manage-subscription stays hidden until new_portal.js finds a briefs plan.
        if (typeof global.initManageSubscriptionButton === "function") {
            global.initManageSubscriptionButton({
                memberId: ctx.memberId,
                accountEmail: ctx.accountEmail,
            })
        }

        competitionsAPI(ctx.memberId)

        var DisplaySuppProgramCtor = pageConstructor("DisplaySuppProgram")
        if (DisplaySuppProgramCtor) {
            startWidget("DisplaySuppProgram", function () {
                new DisplaySuppProgramCtor({
                    memberId: ctx.memberId,
                    site_url: "https://www.nsdebatecamp.com/",
                })
            })
        }

        var CheckMemberCtor = pageConstructor("checkMember")
        if (CheckMemberCtor) {
            startWidget("checkMember", function () {
                new CheckMemberCtor(ctx.memberId)
            })
        }

        // Student, parent, and coach accounts all render the main portal.
        var NSDPortalCtor = pageConstructor("NSDPortal")
        if (
            NSDPortalCtor &&
            (ctx.accountType == "student" ||
                ctx.accountType == "parent" ||
                ctx.accountType == "coach")
        ) {
            startWidget("NSDPortal", function () {
                new NSDPortalCtor({
                    memberId: ctx.memberId,
                    accountEmail: ctx.accountEmail,
                    userName: ctx.userName,
                })
            })
        }

        var SigninActivityCtor = pageConstructor("SigninActivity")
        if (SigninActivityCtor) {
            startWidget("SigninActivity", function () {
                new SigninActivityCtor(ctx.memberId)
            })
        }

        var UpdateMemberCtor = pageConstructor("updateMember")
        if (UpdateMemberCtor) {
            startWidget("updateMember", function () {
                new UpdateMemberCtor({
                    memberId: ctx.memberId,
                })
            })
        }
    }

    /**
     * Resolve the member, then start the dashboard once.
     * @returns {Promise<void>}
     */
    async function startDashboard() {
        if (dashboardStarted) return
        dashboardStarted = true

        try {
            var ctx = await resolveDashboardMember()
            if (!ctx) return
            publishMemberGlobals(ctx)
            startDashboardWidgets(ctx)
        } catch (error) {
            dashboardStarted = false
            console.error("Dashboard init failed:", error)
        }
    }

    /**
     * Boot after the document is ready, including scripts loaded at the end of body.
     */
    function bootWhenReady() {
        if (!global.document) {
            startDashboard()
            return
        }
        if (global.document.readyState === "loading") {
            global.document.addEventListener("DOMContentLoaded", function () {
                startDashboard()
            })
            return
        }
        startDashboard()
    }

    // Keep the old page-embed name so leftover markup can still request standings.
    global.competitionsAPI = competitionsAPI
    global.NSDDashboard = {
        start: startDashboard,
        resolveMember: resolveDashboardMember,
    }

    bootWhenReady()
})(typeof window !== "undefined" ? window : this)

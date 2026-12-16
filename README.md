# NSD Scripts

This folder contains utilities scripts used by NSD, including checkout customizations, abandoned cart modals, attendance tracking helpers.

## Used File and Description

- `abandoned-cart-modal.js` – Client-side modal logic that detects stale checkout data and nudges members to recover their cart.
- `add_family.js` – Loader for the family member grid that fetches household profiles, sorts them, and wires edit actions.
- `attendance-leaderboard.js` – Renders the attendance leaderboard grid showing lab names and their current scores.
- `attendance_new.js` – Student self check-in UI that filters sessions, shows lab availability, and submits attendance.
- `briefs-events-checkout.js` – Multi-step checkout wizard for briefs/events that pulls inventory, handles accordions, and updates totals.
- `check-member.js` – Lightweight membership verifier that hits the checkMemberExist API and fills status fields.
- `checkout_with_abandoned.js` – Full checkout experience with abandoned-cart recovery plus briefs upsell modal management.
- `coach-portal.js` – Coach resource loader that maps camp IDs to schedules and injects uploaded materials for the instructor portal.
- `competition.js` – Builds accordion views of competition standings, sorting events and team point totals.
- `google-signup.js` – Signup-page check that requires the NSD fields before Google creates a member, then calls `signupWithProvider` with those custom fields.
- `google_review_modal.js` – Eligibility checker and modal that invites recent students to leave a Google review after completing a program.
- `instructor-attendance_new.js` – Instructor-facing check-in dashboard with filters, pagination, and session management controls.
- `leaderboard_v1.js` – Comprehensive competition leaderboard that fetches member data, builds tabs, and tracks progress bars.
- `new_portal.js` – Primary NSD portal experience that aggregates forms, invoices, briefs, and supplementary data for the current season.
- `new_registration_form.js` – Historical registration portal that lists every completed form and toggles paid/free resources.
- `notification-count.js` – Fetches unread notifications and injects the badge count beside the bell icon.
- `notification.js` – Full notification center with filtering, pagination, and read/unread tracking.
- `nsd_global.css` – Shared styling for modals, navigation, and various responsive tweaks across the NSD portal.
- `nsd_progessbar.css` – Dedicated CSS for the onboarding progress bar widget.
- `payment_confirmation_v2.js` – Success-page logic that reads query params, shows supplementary upsells, and resets checkout UI states.
- `polling-count.js` – Fetches polling assignments and updates the unread polling counter badge.
- `polling.js` – Poll center UI that filters polls, paginates submissions, and highlights outstanding responses.
- `portal-supp-program.js` – Supplementary program carousel/slider that fetches offerings, handles payments, and updates legacy student pricing.
- `portal_briefs_events.js` – Portal component for managing brief downloads, previews, and subscription upsells from API data.
- `signInActivity.js` – Simple logger that posts member sign-in activity to the backend.
- `supplementary-programs.js` – Legacy supplementary form accordion that tracks completion icons and links per category.
- `supplementary.css` – Styling for the supplementary accordion, labels, and expanded content states.
- `update_profile.js` – Update-profile modal handler that loads member details, pre-fills the form, and submits changes.
- `parent-phone-modal.js` – Blocking parent phone capture: shows only when a parent has no phone number; Continues via `updateMemberStack` (phone only).
- `utility.js` – Tiny helper exposing `setupAdminViewListener` to toggle admin-only views via ID allowlists or query params.
- `briefs.js` – View-briefs card grid from public `getBriefDetails` (no auth).
- `nsd-auth.js` – Shared Memberstack auth helpers (`NSDAuth.authFetch` / `NSDAuth.authorizeXhr`) that attach `Authorization: Bearer <token>` to protected AWS API calls.

## Auth (Memberstack Bearer token)

Protected backend endpoints require a Memberstack JWT. Load `nsd-auth.js` in the Webflow **site-wide Header** custom code, before any feature script that calls AWS APIs.

`NSDAuth.getToken()` reads the Memberstack 2.0 session with `window.$memberstackDom.getMemberCookie()`. `NSDAuth.getMember()` reads the current member with `getCurrentMember()` and normalizes `id`, `auth.email`, and `customFields` (`first-name`, `last-name`, `account-type`).

While a page still loads Memberstack 1.0, the same helpers fall back to the header `getAuthToken()` function, `MemberStack.getToken()`, and `localStorage.memberstack`.

Feature scripts call `NSDAuth.authFetch(...)` or `NSDAuth.authorizeXhr(xhr)` before `send()`. Family, checkout, and registration scripts read member data through `NSDAuth.getMember()`. `NSDAuth.resolveMemberId(id)` keeps the Memberstack member id from the page embed and uses the session id when the embed omitted it.

Family rows and profile forms treat a member with `createdOn` as signed up, including members that have no CMS `itemId`. Student grade stays visible from Mongo `grade` data.

## Google signup fields

Load `google-signup.js` only on the Webflow signup page, after the Memberstack 2.0 script. Keep it off the login page and out of the site-wide header.

The script owns the Google button click. It requires first name, last name, account type, and acquisition. A student also needs grade, and a parent also needs phone number. Email and password stay on the normal signup form. After the check passes, it calls `$memberstackDom.signupWithProvider({ provider: "google", customFields })` with those values plus the hidden `utm-source` and `sign-up-ref` fields, and `sign-up-source=google`. Create the `sign-up-source` custom field in Memberstack 2.0 so that key is stored.

**Left unauthenticated (public by design):** `checkMemberExist` / signup, online-class catalog, trial-class funnel, and `getBriefDetails` (briefs catalog).

## API Domains (current)

- `https://aws.nsdebatecamp.com/auth/camp/*` – member/account actions (example: `checkMemberExist`, `signinActivity`)
- `https://aws.nsdebatecamp.com/attendance/camp/*` – attendance flows (example: `getAttendanceDetailsByMemberId`, `addStudentAttendance_v2`)
- `https://aws.nsdebatecamp.com/portal/camp/*` – portal resources and competition data (example: `getCoachPortalData`, `getCompetitionDetails`)
- `https://aws.nsdebatecamp.com/forms/camp/*` – registration/supplementary forms (example: `getCompletedForm`, `getSupplimentaryForm`)

This repository still contains some legacy scripts (especially under `archive/`) that may reference the old API host. Keep new work on `aws.nsdebatecamp.com` endpoints.

# NSD Scripts

This folder contains utilities scripts used by NSD, including checkout customizations, abandoned cart modals, attendance tracking helpers.

## Used File and Description

- `abandoned-cart-modal.js` – Client-side modal logic that detects stale checkout data and nudges members to recover their cart.
- `add_family.js` – Loader for the family member grid that fetches household profiles, sorts them, and wires edit actions.
- `attendance-leaderboard.js` – Renders the attendance leaderboard grid showing lab names and their current scores.
- `attendance_new.js` – Student self check-in UI that filters sessions, shows lab availability, and submits attendance.
- `briefs-events-checkout.js` – Briefs checkout boot. Reads the Memberstack 2.0 session through `NSDAuth.getMember()`, starts the multi-step checkout for a signed-in member, and updates totals from the selected briefs and events.
- `check-member.js` – Lightweight membership verifier that hits the checkMemberExist API and fills status fields.
- `dashboard.js` – Portal dashboard boot script. Reads the Memberstack 2.0 member through `NSDAuth.getMember()`, then starts portal, briefs, supplementary programs, sign-in activity, and profile widgets.
- `checkout_with_abandoned.js` – Full checkout experience with abandoned-cart recovery plus briefs upsell modal management.
- `ui/ui_oc_checkout.js` – Online-class checkout boot. Reads the Memberstack 2.0 session through `NSDAuth.getMember()`, updates the create-account / student-details stepper, loads class offerings, and starts `CheckOutWebflow`.
- `ui/ui_camp_checkout.js` – Camp cart checkout boot. Reads the Memberstack 2.0 session through `NSDAuth.getMember()`, uses the CMS values Webflow substitutes on the cart template, updates the stepper, and starts `CheckOutWebflow`.
- `checkout_with_abandoned_onlineclass.js` – Online-class checkout flow, including saved students, class-slot selection, and Stripe checkout URLs.
- `coach-portal.js` – Coach resource loader that maps camp IDs to schedules and injects uploaded materials for the instructor portal.
- `competition.js` – Builds accordion views of competition standings, sorting events and team point totals.
- `google-auth.js` – Google signup and login. Load `https://cdn.nsdebatecamp.com/google-auth.js` on the signup and login pages. Bind the shared button with `data-auth="google-btn"`. The same button is used on both pages: it starts Google, creates a new member when needed, or logs in an existing Google member. Successful email/password submits stay on the current Memberstack forms. If password signup uses an email that already has an account, the page says `This account already exists. Please try to login.` If password login is used on a Google account, Google does not open and the page says `This account is linked with Google. Please login using Google.` If Google is used on an email that already has a password account, the page says `This email already has a password account. Log in with email and password, then connect Google.` and stores a My Account reminder.
- `google-connect.js` – Connect Google for a logged-in password member. Load `https://cdn.nsdebatecamp.com/google-connect.js` after `nsd-auth.js`, or let `google-profile-modal.js` load it. The navbar My Account dropdown must already contain the Webflow elements `data-auth="google-connect-prompt"`, `google-connect-btn`, `google-connect-status`, and `google-connect-error`. Classes stay for styling. This file only shows, hides, and binds those elements. A logged-in password member without Google sees Connect Google even if they never clicked Google on login. After a password-account Google collision it also shows the prompt. The click calls Memberstack `connectProvider({ provider: "google" })`. After Google is linked, the member can log in with password or Google.
- `google-profile-modal.js` – Complete-profile popup. Load `https://cdn.nsdebatecamp.com/google-profile-modal.js` after `nsd-auth.js`. If the signed-in member has an empty Memberstack `account-type`, it shows the Webflow `.google-signup-model` popup. Fields are read from `data-field="profile-account-type"`, `profile-student-grade`, `profile-parent-phone`, and `profile-acquistion`. A valid Submit closes the popup immediately, then saves the NSD fields through `completeGoogleProfile`. If the save fails, the popup opens again with the error. `Profile is already complete` closes the popup only when Memberstack `account-type` is filled. Email/password members already have `account-type`, so they never see it. This file also loads `google-connect.js` when that script is not already on the page.
- `google_review_modal.js` – Eligibility checker and modal that invites recent students to leave a Google review after completing a program.
- `instructor-attendance_new.js` – Instructor-facing check-in dashboard with filters, pagination, and session management controls.
- `leaderboard_v1.js` – Comprehensive competition leaderboard that fetches member data, builds tabs, and tracks progress bars.
- `login.js` – Login-page boot. Reads the Memberstack 2.0 session through `NSDAuth.getMember()` and sends an already signed-in member to `/portal/dashboard`.
- `signup-password-toggle.js` – Signup password eye toggle for `/sign-up-copy`. Load `https://cdn.nsdebatecamp.com/signup-password-toggle.js` only on that copy page while testing. The script finds `#signup-password`, starts with the password hidden, and swaps the open eye and slashed eye on click. Memberstack still reads the same `data-ms-member="password"` input. Live `/sign-up` and login are left unchanged.
- `new_portal.js` – Primary NSD portal experience that aggregates forms, invoices, briefs, and supplementary data for the current season.
- `new_registration_form.js` – Registration portal boot. Reads the Memberstack 2.0 session through `NSDAuth.getMember()`, sends logged-out visitors to `/log-in`, lists completed forms, and toggles paid/free resources.
- `notification-count.js` – Fetches unread notifications and injects the badge count beside the bell icon.
- `notification.js` – Full notification center with filtering, pagination, and read/unread tracking.
- `nsd_global.css` – Shared styling for modals, navigation, and various responsive tweaks across the NSD portal.
- `nsd_progessbar.css` – Dedicated CSS for the onboarding progress bar widget.
- `payment_confirmation_v2.js` – Success-page boot for camp and online-class confirmation. Clears leftover checkout localStorage, reads the Memberstack 2.0 session through `NSDAuth.getMember()`, sends logged-out visitors to `/log-in`, loads supplementary upsells when that markup is present, and shows the portal button.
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

`NSDAuth.getToken()` reads the Memberstack 2.0 session with `window.$memberstackDom.getMemberCookie()`. The same function is also published as `window.getAuthToken()` so older Webflow embeds can keep calling that name. `NSDAuth.getMember()` reads the current member with `getCurrentMember()` and normalizes `id`, `auth.email`, and `customFields` (`first-name`, `last-name`, `account-type`).

While a page still loads Memberstack 1.0, the same helpers fall back to `MemberStack.getToken()` and `localStorage.memberstack`.

Feature scripts call `NSDAuth.authFetch(...)` or `NSDAuth.authorizeXhr(xhr)` before `send()`. Family, checkout, and registration scripts read member data through `NSDAuth.getMember()`. `NSDAuth.resolveMemberId(id)` keeps the Memberstack member id from the page embed and uses the session id when the embed omitted it.

Family rows and profile forms treat a member with `createdOn` as signed up, including members that have no CMS `itemId`. Student grade stays visible from Mongo `grade` data.

**Left unauthenticated (public by design):** `checkMemberExist` / signup, online-class catalog, trial-class funnel, and `getBriefDetails` (briefs catalog).

## API Domains (current)

- `https://aws.nsdebatecamp.com/auth/camp/*` – member/account actions (example: `checkMemberExist`, `signinActivity`)
- `https://aws.nsdebatecamp.com/attendance/camp/*` – attendance flows (example: `getAttendanceDetailsByMemberId`, `addStudentAttendance_v2`)
- `https://aws.nsdebatecamp.com/portal/camp/*` – portal resources and competition data (example: `getCoachPortalData`, `getCompetitionDetails`)
- `https://aws.nsdebatecamp.com/forms/camp/*` – registration/supplementary forms (example: `getCompletedForm`, `getSupplimentaryForm`)

This repository still contains some legacy scripts (especially under `archive/`) that may reference the old API host. Keep new work on `aws.nsdebatecamp.com` endpoints.

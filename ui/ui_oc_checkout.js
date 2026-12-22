/*
Purpose: Online class checkout page init — session recording, class offering cards, checkout form, login modal, accordion, and iframe mode.

Brief Logic: Reads the current Memberstack session through NSDAuth. On DOMContentLoaded, validates URL params (grade_name, class_detail_id, session_detail_id), updates the create-account / student-details stepper, loads class offerings from the API, and starts CheckOutWebflow. Crazy Egg records when a member is signed in. Program name, price, and dates come from the offerings API so the CDN file does not need Webflow CMS tokens.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.jsdelivr.net/npm/jquery-validation@1.19.5/dist/jquery.validate.min.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/utility.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/ui/ui_oc_checkout.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/checkout_with_abandoned_onlineclass.js" type="text/javascript"></script>
```

Load nsd-auth.js in the site-wide Header before these files. ui_oc_checkout.js
starts itself, so the page embed does not need inline member or stepper code.

Are there any dependent JS files: nsd-auth.js (current member), jquery-validation, utility.js, checkout_with_abandoned_onlineclass.js
*/

// A second copy of this file must not start another checkout boot.
if (window.__nsdOnlineClassCheckoutLoaded) {
  // The first copy already registered the DOMContentLoaded boot.
} else {
  window.__nsdOnlineClassCheckoutLoaded = true

// ─────────────────────────────────────────────────────────────────────
//  Utility helpers
// ─────────────────────────────────────────────────────────────────────

/**
 * Format an Eastern wall-clock time ("19:00:00") as "7:00 PM" / "7:30 PM".
 * Class offerings store the Eastern time the admin picked, so no time zone
 * conversion is done here.
 */
function formatEasternWallClock(wallClock) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(wallClock || "").trim())
  if (!match) return ""
  const hour = Number(match[1])
  if (hour > 23) return ""
  const suffix = hour < 12 ? "AM" : "PM"
  const hour12 = hour % 12 || 12
  return `${hour12}:${match[2]} ${suffix}`
}

/**
 * Display time for a schedule slot: the Eastern wall clock (start_time_et) when
 * the API sends it, otherwise the older UTC value converted by the site helper.
 */
function scheduleClockText(schedule, field) {
  const wallClock = formatEasternWallClock(schedule?.[`${field}_et`])
  if (wallClock) return wallClock
  return utcDateToEasternTime(schedule?.[field], "clock") || ""
}

/**
 * Keep only a 24-character Mongo object id from a query-string value.
 * @param {*} value
 * @returns {string}
 */
function toMongoObjectId(value) {
  if (value == null) return ""
  var str
  if (typeof value === "object" && value && value.$oid) {
    str = String(value.$oid)
  } else {
    str = String(value).trim()
  }
  str = str.replace(/[^0-9a-fA-F]/g, "")
  if (str.length === 24) return str
  if (str.length > 24) return str.slice(-24)
  return str
}

/**
 * Format a numeric class price as a two-decimal string with thousands separators.
 * @param {number} amount
 * @returns {string}
 */
function formatCheckoutAmount(amount) {
  if (amount == null || isNaN(amount)) return "0.00"
  return Number(amount)
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

/**
 * Stripe card fee used by online-class checkout: (amount + 0.30) / 0.971.
 * @param {number} baseAmount
 * @returns {string}
 */
function cardAmountFromAch(baseAmount) {
  if (baseAmount == null || isNaN(baseAmount)) return "0.00"
  return formatCheckoutAmount((baseAmount + 0.3) / 0.971)
}

function setupLoginModalEvents() {
  const loginButton = document.getElementById("loginButton")
  const loginModal = document.getElementById("login-modal")
  const closeModalBtn = document.getElementById("modal-close")
  const modalBg = document.getElementById("login-modal-bg")
  const signupBtnLink = document.getElementById("signup-btn-link")

  function showLoginModal() {
    loginModal?.classList.add("show")
  }

  function closeLoginModal() {
    loginModal?.classList.remove("show")
  }

  loginButton?.addEventListener("click", function (e) {
    e.preventDefault()
    showLoginModal()
  })

  closeModalBtn?.addEventListener("click", function (e) {
    e.preventDefault()
    closeLoginModal()
  })

  modalBg?.addEventListener("click", closeLoginModal)

  signupBtnLink?.addEventListener("click", function (e) {
    e.preventDefault()
    closeLoginModal()
  })
}

function initializeStudentInfoAccordion() {
  const accordions = document.querySelectorAll(
    ".student-info-rounded-accordian"
  )

  accordions.forEach((item) => {
    const header = item.querySelector(".student-info-header-wrapper")
    const body = item.querySelector(".student-info-body-content-div")

    header.addEventListener("click", function () {
      if (item.classList.contains("open")) {
        item.classList.remove("open")
        body.style.maxHeight = "0"
      } else {
        accordions.forEach((otherItem) => {
          otherItem.classList.remove("open")
          const otherBody = otherItem.querySelector(
            ".student-info-body-content-div"
          )
          if (otherBody) otherBody.style.maxHeight = "0"
        })
        item.classList.add("open")
        body.style.maxHeight = body.scrollHeight + "px"
      }
    })
  })
}

/**
 * Move the checkout stepper to student details after a member is signed in.
 * Logged-out visitors stay on the create-account step.
 * @param {boolean} isLoggedIn
 */
function updateOnlineClassCheckoutStepper(isLoggedIn) {
  var createAccount = document.getElementById("create-account-new")
  var studentDetails = document.getElementById("student-details")
  if (!createAccount || !studentDetails) return

  if (isLoggedIn) {
    createAccount.classList.remove("active")
    studentDetails.classList.add("active")
    return
  }

  createAccount.classList.add("active")
  studentDetails.classList.remove("active")
}

/**
 * Read the current member for checkout.
 * Prefers NSDAuth.getMember() so Memberstack 2.0 customFields are used.
 * Falls back to the 2.0 client, then the 1.0 localStorage payload.
 * @returns {Promise<{id: string, email: string, firstName: string, lastName: string, loggedIn: boolean}|null>}
 */
async function readCheckoutMember() {
  if (window.NSDAuth && typeof window.NSDAuth.getMember === "function") {
    return window.NSDAuth.getMember()
  }

  // Checkout pages may load before nsd-auth.js; read Memberstack directly.
  if (
    window.$memberstackDom &&
    typeof window.$memberstackDom.getCurrentMember === "function"
  ) {
    var result = await window.$memberstackDom.getCurrentMember()
    var current = result && result.data
    if (!current) return null
    var customFields = current.customFields || current.custom_fields || {}
    var auth = current.auth || {}
    return {
      id: current.id || "",
      email: String(auth.email || current.email || "").trim(),
      firstName: customFields["first-name"] || "",
      lastName: customFields["last-name"] || "",
      accountType: customFields["account-type"] || "",
      loggedIn: true,
    }
  }

  try {
    var raw = localStorage.getItem("memberstack")
    var stored = raw ? JSON.parse(raw) : {}
    var info = stored.information || {}
    if (!info.id && !stored.email) return null
    return {
      id: info.id || "",
      email: stored.email || "",
      firstName: info["first-name"] || "",
      lastName: info["last-name"] || "",
      accountType: info["account-type"] || "",
      loggedIn: true,
    }
  } catch (error) {
    return null
  }
}

// ─────────────────────────────────────────────────────────────────────
//  Crazy Egg session recording (fires when a member is logged in)
// ─────────────────────────────────────────────────────────────────────

/**
 * Start Crazy Egg when the current Memberstack session has a member.
 */
async function startCrazyEggIfLoggedIn() {
  try {
    var member = await readCheckoutMember()
    if (member && member.loggedIn) {
      ;(window.CE_API || (window.CE_API = [])).push(function () {
        CE2.startRecording()
      })
    }
  } catch (error) {
    console.error("Unable to start session recording:", error)
  }
}

// ─────────────────────────────────────────────────────────────────────
//  Main checkout init
// ─────────────────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", async function () {
  // Ignore a second start if the page boot runs more than once.
  if (window.__nsdOnlineClassCheckoutStarted) return
  window.__nsdOnlineClassCheckoutStarted = true

  startCrazyEggIfLoggedIn()
  localStorage.setItem("redirect_url", window.location.href)

  var query = window.location.search
  var urlPar = new URLSearchParams(query)
  var grade_name = urlPar.get("grade_name") || ""
  var class_detail_id_raw = urlPar.get("class_detail_id") || ""
  var session_detail_id_raw = urlPar.get("session_detail_id") || ""
  var core_product_price = document.getElementById("core_product_price")
  var programCategoryId = ""
  var rendorCheckoutForm = true

  // iFrame mode detection — reuses already-parsed urlPar
  if (urlPar.get("iframe") === "true") {
    document.body.classList.add("iframe-mode")
  }

  // Accordion init
  initializeStudentInfoAccordion()

  var class_detail_id = class_detail_id_raw
    ? toMongoObjectId(class_detail_id_raw)
    : ""
  var session_detail_id = session_detail_id_raw
    ? toMongoObjectId(session_detail_id_raw)
    : ""

  var signupContainer = document.querySelector(".sign-up-form-wrapper-mb-20")
  var checkouterror = document.querySelector(".checkout-error-container")

  var missing = []

  if (!grade_name || String(grade_name).trim() === "")
    missing.push("grade_name")
  if (!class_detail_id || String(class_detail_id).trim() === "")
    missing.push("class_detail_id")
  if (!session_detail_id || String(session_detail_id).trim() === "")
    missing.push("session_detail_id")

  // Validate using raw values as secondary check
  if (!grade_name.trim()) missing.push("grade_name")
  if (!class_detail_id_raw.trim()) missing.push("class_detail_id")
  if (!session_detail_id_raw.trim()) missing.push("session_detail_id")

  if (missing.length > 0) {
    rendorCheckoutForm = false
    if (signupContainer) signupContainer.style.display = "none"
    if (checkouterror) checkouterror.style.display = "block"
  } else {
    rendorCheckoutForm = true
    if (signupContainer) signupContainer.style.display = "block"
    if (checkouterror) checkouterror.style.display = "none"
  }

  setupLoginModalEvents()

  // Stepper sync: keep create-account-new active while sign-up wrapper is visible
  ;(function () {
    var signUpWrapper =
      document.querySelector(".sign-up-form-wrapper-mb-20.w-form") ||
      document.querySelector(".sign-up-form-wrapper-mb-20")
    var createAccountNew = document.getElementById("create-account-new")
    var studentDetails = document.getElementById("student-details")
    var payDeposite = document.getElementById("pay-deposite")

    if (!signUpWrapper || !createAccountNew) return

    function syncActive() {
      var isBlock = window.getComputedStyle(signUpWrapper).display === "block"
      if (!isBlock) return
      if (
        !createAccountNew.classList.contains("active") ||
        (studentDetails && studentDetails.classList.contains("active")) ||
        (payDeposite && payDeposite.classList.contains("active"))
      ) {
        createAccountNew.classList.add("active")
        if (studentDetails) studentDetails.classList.remove("active")
        if (payDeposite) payDeposite.classList.remove("active")
      }
    }

    syncActive()

    var wrapperObserver = new MutationObserver(syncActive)
    wrapperObserver.observe(signUpWrapper, {
      attributes: true,
      attributeFilter: ["style", "class"],
    })

    if (studentDetails) {
      var stepObserver1 = new MutationObserver(syncActive)
      stepObserver1.observe(studentDetails, {
        attributes: true,
        attributeFilter: ["class"],
      })
    }
    if (payDeposite) {
      var stepObserver2 = new MutationObserver(syncActive)
      stepObserver2.observe(payDeposite, {
        attributes: true,
        attributeFilter: ["class"],
      })
    }
  })()

  // ── Class Offerings ──────────────────────────────────────────────

  async function preloadAllClassOfferings(cls_detail_id, sess_detail_id) {
    // Preserve grade_name so a closed-session remap can keep the same grade tab.
    const params = new URLSearchParams({
      class_detail_id: String(cls_detail_id || ""),
      session_detail_id: String(sess_detail_id || ""),
    })
    if (grade_name) params.set("grade_name", grade_name)
    const baseURL = `${window.NSD_API.ONLINE_CLASS_API_BASE}/classes/offerings/list?${params.toString()}`
    const res = await fetch(baseURL)
    const data = await res.json()
    return { ok: res.ok, data }
  }

  /**
   * Closed or past sessions cannot be purchased. Send the visitor to the same
   * class on a current open session, or to class overview when none exists.
   */
  function redirectClosedSessionCheckout(data) {
    const fallback =
      "https://www.nsdebatecamp.com/online-classes/class-overview"
    const target = (data && data.redirect_url) || fallback
    if (!target || target === window.location.href) return false
    window.location.replace(target)
    return true
  }

  /**
   * Load the selected class, fill program name/price/dates, and draw time slots.
   * @returns {Promise<object|null>}
   */
  async function getClassOfferings() {
    if (!class_detail_id || !session_detail_id) return null

    const { ok, data } = await preloadAllClassOfferings(
      class_detail_id,
      session_detail_id
    )

    if (!ok) {
      // Old session links redirect to the current session or class overview.
      if (redirectClosedSessionCheckout(data)) return null

      const gridContainer = document.querySelector(
        ".checkout_offering-grid-container"
      )
      if (gridContainer) {
        gridContainer.innerHTML = ""
        const notice = document.createElement("p")
        notice.className = "checkout_offering-info-text"
        notice.textContent =
          (data && (data.message || data.error)) ||
          "This class is no longer open for registration."
        gridContainer.appendChild(notice)
      }
      return null
    }
    if (!data.success || !data.classes || !data.classes.length) return null

    const cls = data.classes[0]
    const className = cls.className || ""
    const term_name = cls.term_name || ""
    const price = cls.price || 0
    const schedules = cls.schedules || []

    // Show session, year, and dates so Fall and Winter/Spring are distinguishable.
    const sessionBits = [term_name, cls.session_name, cls.year].filter(Boolean)
    const programText = `${className} (${sessionBits.join(" · ") || term_name})`
    const priceText = `$${price}`

    const checkoutPaymentTitle = document.querySelector(
      "#checkout_payment_title"
    )
    if (checkoutPaymentTitle) {
      checkoutPaymentTitle.textContent =
        checkoutPaymentTitle.textContent.replace(/\bClassname\b/, programText)
    }

    document
      .querySelectorAll(".online-program p.dm-sans.font-14.bold")
      .forEach((el) => (el.textContent = programText))

    document
      .querySelectorAll(".oc-price")
      .forEach((el) => (el.textContent = priceText))

    const gridContainer = document.querySelector(
      ".checkout_offering-grid-container"
    )
    if (gridContainer) {
      gridContainer.innerHTML = ""

      schedules.forEach(function (schedule) {
        const class_offering_id = schedule.class_offering_id || ""
        const day = schedule.day || ""
        const totalSpots = schedule.total_spots || 0
        const enrolledCount = schedule.enrolled_count || 0
        const availableSpots =
          schedule.available_spots != null
            ? schedule.available_spots
            : totalSpots - enrolledCount

        let stateClass = "available"
        let message = ""

        if (totalSpots > 0 && availableSpots <= 0) {
          stateClass = "full"
          message = "Seats for this class are full"
        } else if (totalSpots > 0 && enrolledCount / totalSpots > 0.75) {
          stateClass = "almost-full"
          message = "Seats are almost full for this time slot."
        }

        const wrapper = document.createElement("div")
        wrapper.className = "checkout_offering-card-wrapper " + stateClass
        wrapper.setAttribute("data-class-offering-id", class_offering_id)

        const card = document.createElement("div")
        card.className = "checkout_offering-card"
        if (stateClass === "almost-full") card.classList.add("almost-full-seat")
        if (stateClass === "full") card.classList.add("slot-full")

        const timeTextEl = document.createElement("p")
        timeTextEl.className = "checkout_offering-text"
        timeTextEl.textContent = `${day} ${scheduleClockText(schedule, "start_time")} - ${scheduleClockText(schedule, "end_time")}`

        card.appendChild(timeTextEl)
        wrapper.appendChild(card)

        if (stateClass === "full" || stateClass === "almost-full") {
          const infoTextEl = document.createElement("p")
          infoTextEl.className = "checkout_offering-info-text"
          infoTextEl.textContent = message
          wrapper.appendChild(infoTextEl)
        }

        gridContainer.appendChild(wrapper)

        if (stateClass !== "full") {
          card.addEventListener("click", function () {
            document
              .querySelectorAll(".checkout_offering-card")
              .forEach((el) => el.classList.remove("slot-selected"))
            document
              .querySelectorAll(".checkout_offering-card-wrapper")
              .forEach((el) => el.classList.remove("selected"))
            card.classList.add("slot-selected")
            wrapper.classList.add("selected")
            window.selectedClassOfferingId = class_offering_id
            programCategoryId = class_offering_id
            if (
              typeof renderer !== "undefined" &&
              renderer &&
              renderer.memberData
            ) {
              renderer.memberData.programCategoryId = class_offering_id
            }
            const paymentContainer = document.querySelector(
              ".checkout-page_payment-option-container"
            )
            if (paymentContainer) paymentContainer.style.display = "block"
          })
        }
      })
    }

    return cls
  }

  // Member id, name, and email come from the current Memberstack session.
  var sessionMember = (await readCheckoutMember()) || {}
  var isLoggedIn = !!(sessionMember && sessionMember.id)
  updateOnlineClassCheckoutStepper(isLoggedIn)

  // Load class name, price, dates, and time slots before checkout starts.
  var classOffering = rendorCheckoutForm ? await getClassOfferings() : null

  // ── Program dates & pricing ──────────────────────────────────────

  var programStartDate = (classOffering && classOffering.start_date) || ""
  var programEndDate = (classOffering && classOffering.end_date) || ""
  var programDetailId = class_detail_id || ""
  var classPrice = parseFloat(
    String((classOffering && classOffering.price) || "0").replace(/,/g, "")
  )
  if (isNaN(classPrice)) classPrice = 0
  var achAmount = formatCheckoutAmount(classPrice)
  var cardAmount = cardAmountFromAch(classPrice)
  var payLaterAmount = "0.00"
  var programName = (classOffering && classOffering.className) || "Online Class"

  if (core_product_price) {
    core_product_price.value = achAmount
  }

  if (typeof $ !== "undefined") {
    $(".commuter-order-summary").css("display", "none")
    $(".residential-order-summary").css("display", "block")
    $(".commuter-form").css("display", "none")
    $(".residential-form").css("display", "block")
    $(".checkoutFormComPrice").css("display", "none")
    $(".checkoutFormResPrice").css("display", "block")
  }

  // ── Member data & renderer ───────────────────────────────────────

  const apiBaseUrl = `${window.NSD_API.ONLINE_CLASS_API_BASE}/`

  var webflowMemberId = sessionMember.id || ""
  var firstName = sessionMember.firstName || ""
  var lastName = sessionMember.lastName || ""
  var accountEmail = sessionMember.email || ""

  var memberData = {
    name: (firstName + " " + lastName).trim(),
    email: String(accountEmail || "").toLocaleLowerCase(),
    programId: programDetailId,
    programCategoryId: programCategoryId,
    memberId: webflowMemberId,
    accountType: sessionMember.accountType || "",
    productType: "online_class",
    programName: programName,
    achAmount: achAmount,
    cardAmount: cardAmount,
    payLaterAmount: payLaterAmount,
    variant_type: 1,
    site_url: "https://www.nsdebatecamp.com/",
    slug: "online-class",
    hide_upsell: false,
    programStartDate: programStartDate,
    programEndDate: programEndDate,
    isAdmin: true,
  }

  if (rendorCheckoutForm) {
    memberData.grade_name = grade_name || ""
    memberData.class_detail_id = class_detail_id || ""
    memberData.session_detail_id = session_detail_id || ""
  }

  var renderer = ""
  if (rendorCheckoutForm && typeof CheckOutWebflow !== "undefined") {
    renderer = new CheckOutWebflow(apiBaseUrl, memberData)
  }

  // ── Tab click handlers ───────────────────────────────────────────

  var allTabs = document.getElementsByClassName("checkout-tab-link")
  for (var i = 0; i < allTabs.length; i++) {
    allTabs[i].addEventListener(
      "click",
      function () {
        // Online-class prices come from the class offering, including card fees.
        if (
          renderer &&
          typeof renderer.updateOnlineClassPriceForTab === "function"
        ) {
          renderer.updateOnlineClassPriceForTab(this)
        }

        var suppProIdE = document.getElementById("suppProIds")
        if (suppProIdE && suppProIdE.value) {
          try {
            var selectedIds = JSON.parse(suppProIdE.value)
            if (
              selectedIds.length > 0 &&
              renderer &&
              typeof renderer.updateOnlyTotalAmount === "function"
            ) {
              renderer.updateOnlyTotalAmount()
            }
          } catch (e) {}
        }
      },
      false
    )
  }

  if (typeof $ !== "undefined") {
    $(".checkout-tab-link").removeClass("w--current")
    $(".w-tab-pane").removeClass("w--tab-active")
  }

  // ── Form validation ──────────────────────────────────────────────

  if (
    core_product_price &&
    accountEmail &&
    typeof jQuery !== "undefined" &&
    jQuery.fn &&
    jQuery.fn.validate
  ) {
    jQuery("#checkout-form").validate({
      rules: {
        student_email: { notEqual: accountEmail, checkCurrectEmail: true },
        student_first_name: { notEqualName: firstName },
      },
    })
    jQuery.validator.addMethod(
      "notEqual",
      function (value, element, param) {
        return (
          this.optional(element) ||
          (value.replace(/\s/g, "").toLowerCase() !==
            param.replace(/\s/g, "").toLowerCase() &&
            value.replace(/\./g, "").toLowerCase() !==
              param.replace(/\./g, "").toLowerCase())
        )
      },
      "Parent email should be different than the student email "
    )
    jQuery.validator.addMethod(
      "notEqualName",
      function (value, element, param) {
        return (
          this.optional(element) ||
          value.replace(/\s/g, "").toLowerCase() !==
            param.replace(/\s/g, "").toLowerCase()
        )
      },
      "Parent name should be different than the student name "
    )
    jQuery.validator.addMethod(
      "checkCurrectEmail",
      function (value, element) {
        var regex = /^[a-zA-Z0-9._%+-]+@(yahoo|gmail|hotmail)\.[a-zA-Z]{2,}$/
        var other_regex =
          /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\.[a-zA-Z]{2,})?$/
        var match = regex.test(value)
        var other_match = other_regex.test(value)
        if (match) {
          var _regex = /^[a-zA-Z0-9._%+-]+@(yahoo|gmail|hotmail)\.com$/
          return _regex.test(value)
        } else if (other_match) {
          return true
        } else {
          return false
        }
      },
      "Please enter a valid email address."
    )
  }
})

} // end load guard

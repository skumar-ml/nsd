/*
Purpose: Camp cart checkout page init — member session, CMS catalog values, checkout form, accordion, and iframe mode.

Brief Logic: Reads the current Memberstack session through NSDAuth. On DOMContentLoaded, loads camp ids, dates, and prices from the public getCampCheckoutBySlug API, updates the create-account / student-details stepper, and starts CheckOutWebflow. Program name, prices, and dates no longer depend on Webflow CMS tokens.

Webflow usage (after Memberstack 2.0 and nsd-auth.js):

```
<script src="https://cdn.jsdelivr.net/npm/jquery-validation@1.19.5/dist/jquery.validate.min.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/utility.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/ui/ui_camp_checkout.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/checkout_with_abandoned.js" type="text/javascript"></script>
<script src="https://cdn.nsdebatecamp.com/parent-phone-modal.js"></script>
```

Load nsd-auth.js in the site-wide Header before these files. ui_camp_checkout.js
starts itself, so the page embed does not need inline member or CMS code.

Are there any dependent JS files: nsd-auth.js (current member), jquery-validation, utility.js, checkout_with_abandoned.js, parent-phone-modal.js
*/

// A second copy of this file must not start another checkout boot.
if (window.__nsdCampCheckoutLoaded) {
  // The first copy already registered the DOMContentLoaded boot.
} else {
  window.__nsdCampCheckoutLoaded = true

/**
 * Read a hidden input value when the cart template still binds a CMS field.
 * @param {string} id
 * @returns {string}
 */
function readHiddenCheckoutValue(id) {
  var el = document.getElementById(id)
  if (!el) return ""
  return String(el.value || "").trim()
}

/**
 * Normalize a hide flag from CMS, a hidden input, or the catalog API.
 * @param {*} value
 * @returns {string}
 */
function normalizeHideFlag(value) {
  if (value === true || value === "true" || value === "True") return "true"
  return "false"
}

/**
 * Cart slug from `/cart/{slug}`.
 * @returns {string}
 */
function readCampCheckoutSlug() {
  var parts = String(window.location.pathname || "")
    .split("/")
    .filter(Boolean)
  if (parts[0] === "cart" && parts[1]) return parts[1]
  return parts[parts.length - 1] || ""
}

/**
 * Split a CMS-style date label into checkout start and end values.
 * @param {string} dateLabel
 * @returns {{start: string, end: string}}
 */
function splitCampDateLabel(dateLabel) {
  var raw = String(dateLabel || "").trim()
  if (!raw) return { start: "", end: "" }
  if (raw.indexOf(" - ") !== -1) {
    var parts = raw.split("-")
    if (parts.length === 2) {
      return { start: parts[0].trim(), end: parts[1].trim() }
    }
  }
  return { start: raw, end: "" }
}

/**
 * Read a displayed ACH price from the matching order summary.
 * @param {string} selector
 * @returns {string}
 */
function readDisplayedCampPrice(selector) {
  var summary = document.querySelector(selector)
  if (!summary) return ""
  var priceEl =
    summary.querySelector(".price-order-details") ||
    summary.querySelector(".offering-price")
  var text = priceEl ? priceEl.textContent : summary.textContent
  var match = String(text || "").match(/\$?\s*([0-9,]+\.\d{2})/)
  return match ? match[1] : ""
}

/**
 * Read a displayed date label such as ``July 11 - July 31``.
 * @returns {string}
 */
function readDisplayedCampDateLabel() {
  var nodes = document.querySelectorAll(
    ".residential-order-summary, .commuter-order-summary"
  )
  for (var i = 0; i < nodes.length; i++) {
    var match = String(nodes[i].textContent || "").match(
      /\(([A-Za-z]+ \d{1,2}(?: - [A-Za-z]+ \d{1,2})?)\)/
    )
    if (match) return match[1]
  }
  return ""
}

/**
 * Move the checkout stepper to student details after a member is signed in.
 * @param {boolean} isLoggedIn
 */
function updateCampCheckoutStepper(isLoggedIn) {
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

function initializeStudentInfoAccordion() {
  var accordions = document.querySelectorAll(".student-info-rounded-accordian")

  accordions.forEach(function (item) {
    var header = item.querySelector(".student-info-header-wrapper")
    var body = item.querySelector(".student-info-body-content-div")
    if (!header || !body) return

    header.addEventListener("click", function () {
      if (item.classList.contains("open")) {
        item.classList.remove("open")
        body.style.maxHeight = "0"
      } else {
        accordions.forEach(function (otherItem) {
          otherItem.classList.remove("open")
          var otherBody = otherItem.querySelector(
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
 * Hide checkout when a camp package is closed.
 * @param {string} hide
 * @returns {boolean} True when checkout should still render.
 */
function hideCampCheckoutContent(hide) {
  var cartMain = document.getElementById("cart-main-div")
  var cartInfo = document.getElementById("cart-info-div")
  var cardGrid = document.getElementById("card-grid-main")
  if (hide == "true") {
    if (cartMain) cartMain.classList.add("w-condition-invisible")
    if (cartInfo) cartInfo.classList.remove("w-condition-invisible")
    if (cardGrid) cardGrid.classList.add("w-condition-invisible")
    return false
  }
  if (cartMain) cartMain.classList.remove("w-condition-invisible")
  if (cartInfo) cartInfo.classList.add("w-condition-invisible")
  if (cardGrid) cardGrid.classList.remove("w-condition-invisible")
  return true
}

/**
 * Load public camp checkout catalog data for the current cart slug.
 * @param {string} slug
 * @returns {Promise<object|null>}
 */
async function fetchCampCheckoutCatalog(slug) {
  if (!slug || !window.NSD_API || !window.NSD_API.PAYMENT_API_BASE) return null
  try {
    var response = await fetch(
      window.NSD_API.PAYMENT_API_BASE +
        "/getCampCheckoutBySlug/" +
        encodeURIComponent(slug)
    )
    if (!response.ok) return null
    var data = await response.json()
    if (!data || data.success === false) return null
    return data
  } catch (error) {
    console.error("Unable to load camp checkout catalog:", error)
    return null
  }
}

/**
 * Build the CMS checkout config from the API, an optional page object, and DOM fallbacks.
 * @returns {Promise<object>}
 */
async function readCampCheckoutConfig() {
  var pageConfig = window.NSDCampCheckout || {}
  var slug = pageConfig.slug || readCampCheckoutSlug()
  var catalog = await fetchCampCheckoutCatalog(slug)
  var hideUpsellInput = readHiddenCheckoutValue("hide_upsell")
  var displayedDate = readDisplayedCampDateLabel()
  var displayedResidentialPrice = readDisplayedCampPrice(
    ".residential-order-summary"
  )
  var displayedCommuterPrice = readDisplayedCampPrice(".commuter-order-summary")

  var residential = (catalog && catalog.residential) || {}
  var commuter = (catalog && catalog.commuter) || {}
  var online = (catalog && catalog.online) || {}
  var isOnline =
    String((catalog && catalog.slug) || slug).indexOf("online") !== -1 ||
    String((catalog && catalog.programName) || "").toLowerCase().indexOf("online") !==
      -1

  return {
    hideResidential: normalizeHideFlag(
      pageConfig.hideResidential ||
        readHiddenCheckoutValue("hide_residential") ||
        readHiddenCheckoutValue("hide-residential") ||
        (catalog && catalog.unpublish)
    ),
    hideCommuter: normalizeHideFlag(
      pageConfig.hideCommuter ||
        readHiddenCheckoutValue("hide_commuter") ||
        readHiddenCheckoutValue("hide-commuter") ||
        (catalog && catalog.unpublish)
    ),
    programId: String(
      pageConfig.programId ||
        residential.programCategoryId ||
        (isOnline ? 3333 : 1111)
    ),
    programIdCommuter: String(
      pageConfig.programIdCommuter ||
        commuter.programCategoryId ||
        (isOnline ? 3333 : 2222)
    ),
    programDetailId: String(
      pageConfig.programDetailId || (catalog && catalog.programDetailId) || ""
    ),
    name:
      pageConfig.name ||
      (catalog && catalog.programName) ||
      ((document.querySelector(".residential-order-summary") || {}).textContent ||
        "")
        .split("\n")[0]
        .trim(),
    slug: (catalog && catalog.slug) || slug,
    hideUpsell:
      pageConfig.hideUpsell != null
        ? pageConfig.hideUpsell
        : hideUpsellInput === "true",
    dateResidential:
      pageConfig.dateResidential ||
      residential.dateLabel ||
      displayedDate,
    dateCommuter:
      pageConfig.dateCommuter || commuter.dateLabel || displayedDate,
    residentialAch:
      pageConfig.residentialAch ||
      residential.bankTransferPrice ||
      displayedResidentialPrice ||
      "0",
    residentialCard:
      pageConfig.residentialCard || residential.cardPrice || "0",
    residentialPayLater:
      pageConfig.residentialPayLater || residential.payLaterPrice || "0",
    commuterAch:
      pageConfig.commuterAch ||
      commuter.bankTransferPrice ||
      displayedCommuterPrice ||
      "0",
    commuterCard: pageConfig.commuterCard || commuter.cardPrice || "0",
    commuterPayLater:
      pageConfig.commuterPayLater || commuter.payLaterPrice || "0",
  }
}

/**
 * Show residential or commuter order summary, form, and prices.
 * @param {string} product
 * @param {object} config
 * @param {HTMLInputElement|null} coreProductPrice
 * @returns {{achAmount: string, cardAmount: string, payLaterAmount: string}}
 */
function applyCampCheckoutProductDisplay(product, config, coreProductPrice) {
  var isCommuter = product == "commuter" || product == "pf"
  var achAmount = isCommuter ? config.commuterAch : config.residentialAch
  var cardAmount = isCommuter ? config.commuterCard : config.residentialCard
  var payLaterAmount = isCommuter
    ? config.commuterPayLater
    : config.residentialPayLater

  if (typeof $ !== "undefined") {
    $(".commuter-order-summary").css("display", isCommuter ? "block" : "none")
    $(".residential-order-summary").css("display", isCommuter ? "none" : "block")
    $(".commuter-form").css("display", isCommuter ? "block" : "none")
    $(".residential-form").css("display", isCommuter ? "none" : "block")
    $(".checkoutFormComPrice").css("display", isCommuter ? "block" : "none")
    $(".checkoutFormResPrice").css("display", isCommuter ? "none" : "block")
  }

  if (coreProductPrice) coreProductPrice.value = achAmount
  return {
    achAmount: achAmount,
    cardAmount: cardAmount,
    payLaterAmount: payLaterAmount,
  }
}

document.addEventListener("DOMContentLoaded", async function () {
  // Ignore a second start if the page boot runs more than once.
  if (window.__nsdCampCheckoutStarted) return
  window.__nsdCampCheckoutStarted = true

  var query = window.location.search
  var urlPar = new URLSearchParams(query)
  var product = urlPar.get("productType")
  var core_product_price = document.getElementById("core_product_price")
  var renderCheckoutForm = true

  // iFrame mode detection
  if (urlPar.get("iframe") === "true") {
    document.body.classList.add("iframe-mode")
  }

  initializeStudentInfoAccordion()

  // Optional supplementary slider from the old cart embed.
  if (typeof Swiper === "function" && document.querySelector(".swiper.slider-2")) {
    new Swiper(".swiper.slider-2", {
      slidesPerView: 3,
      slidesPerGroup: 1,
      speed: 500,
      loop: true,
      autoplay: false,
      allowTouchMove: false,
      navigation: {
        nextEl: ".swiper-btn-next-2",
        prevEl: ".swiper-btn-prev-2",
      },
      breakpoints: {
        480: {
          slidesPerView: 3,
        },
      },
    })
  }

  var sessionMember = null
  if (window.NSDAuth && typeof window.NSDAuth.getMember === "function") {
    sessionMember = await window.NSDAuth.getMember()
  }
  var isLoggedIn = !!(sessionMember && sessionMember.id)
  updateCampCheckoutStepper(isLoggedIn)

  if (
    isLoggedIn &&
    typeof ParentPhoneModal === "function" &&
    !window.__nsdCampParentPhoneStarted
  ) {
    window.__nsdCampParentPhoneStarted = true
    new ParentPhoneModal({ memberId: sessionMember.id })
  }

  var config = await readCampCheckoutConfig()
  var programCategoryId = config.programId
  var dateParts = splitCampDateLabel(config.dateResidential)
  var programStartDate = dateParts.start
  var programEndDate = dateParts.end

  if (product === "residential") {
    programCategoryId = config.programId
    renderCheckoutForm = hideCampCheckoutContent(config.hideResidential)
  } else if (product === "commuter") {
    dateParts = splitCampDateLabel(config.dateCommuter)
    programStartDate = dateParts.start
    programEndDate = dateParts.end
    programCategoryId = config.programIdCommuter
    renderCheckoutForm = hideCampCheckoutContent(config.hideCommuter)
  }

  var amounts = applyCampCheckoutProductDisplay(
    product,
    config,
    core_product_price
  )

  var firstName = (sessionMember && sessionMember.firstName) || ""
  var lastName = (sessionMember && sessionMember.lastName) || ""
  var accountEmail = (sessionMember && sessionMember.email) || ""
  var webflowMemberId = (sessionMember && sessionMember.id) || ""

  var memberData = {
    name: (firstName + " " + lastName).trim(),
    email: String(accountEmail || "").toLocaleLowerCase(),
    programId: parseInt(config.programDetailId, 10),
    programCategoryId: parseInt(programCategoryId, 10),
    memberId: webflowMemberId,
    productType: product == "supplementary" ? "supplementary" : "core",
    programName: config.name,
    achAmount: amounts.achAmount,
    cardAmount: amounts.cardAmount,
    payLaterAmount: amounts.payLaterAmount,
    hide_residential: config.hideResidential,
    hide_commuter: config.hideCommuter,
    variant_type: 1,
    site_url: "https://www.nsdebatecamp.com/",
    slug: config.slug,
    hide_upsell: Boolean(config.hideUpsell),
    programStartDate: programStartDate,
    programEndDate: programEndDate,
    isAdmin: true,
  }

  var renderer = ""
  if (renderCheckoutForm && typeof CheckOutWebflow !== "undefined") {
    renderer = new CheckOutWebflow("", memberData)
  }

  var allTabs = document.getElementsByClassName("checkout-tab-link")
  for (var i = 0; i < allTabs.length; i++) {
    allTabs[i].addEventListener(
      "click",
      function () {
        var orderDet = typeof $ !== "undefined" ? $(".price-order-details") : null
        var isCommuter = product == "commuter" || product == "pf"
        var nextPrice = amounts.achAmount

        if (this.classList.contains("bank-transfer-tab")) {
          nextPrice = isCommuter ? config.commuterAch : config.residentialAch
        } else if (this.classList.contains("credit-card-tab")) {
          nextPrice = isCommuter ? config.commuterCard : config.residentialCard
        } else if (this.classList.contains("pay-later")) {
          nextPrice = isCommuter
            ? config.commuterPayLater
            : config.residentialPayLater
        }

        if (orderDet) orderDet.html("$" + nextPrice)
        if (core_product_price) core_product_price.value = nextPrice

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

  if (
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

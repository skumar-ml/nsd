var PORTAL_API_BASE = window.NSD_API.PORTAL_API_BASE
var PAYMENT_API_BASE = window.NSD_API.PAYMENT_API_BASE

// Form status icons. Data, not layout: swapped onto the cloned row image.
var FORM_ICON_COMPLETE =
  "https://uploads-ssl.webflow.com/6271a4bf060d543533060f47/639c495f35742c15354b2e0d_circle-check-regular.png"
var FORM_ICON_INCOMPLETE =
  "https://uploads-ssl.webflow.com/6271a4bf060d543533060f47/639c495fdc487955887ade5b_circle-regular.png"

/**
 * NSD Portal - Staging
 * Fetches and renders portal data from getPortalDetails API
 * Based on dummy_api_responce.json structure
 */

class NSDPortal {
  constructor(config) {
    this.webflowMemberId = config.memberId || config.webflowMemberId
    this.accountEmail = config.accountEmail
    this.portalApiBase = PORTAL_API_BASE
    this.paymentApiBase = PAYMENT_API_BASE
    this.allSessions = []
    this.invoiceData = []
    this.classPortalData = null
    this.classStudents = []
    this.userName = config.userName
    this.tpl = {}

    // Log IDs to verify correct member is used
    //console.log('NSDPortal init - memberId:', config.memberId, 'webflowMemberId:', config.webflowMemberId, 'resolvedId:', this.webflowMemberId);

    this.init()
  }

  async init() {
    this.cacheTemplates()
    await this.loadPortalData()
  }

  /**
   * Snapshot the Webflow-authored markup inside #nsdPortal before rendering
   * clears it. Each entry is a detached deep clone used as a template, so
   * rendering clones and fills rather than building markup. A template that is
   * missing disables its own section instead of failing the whole render.
   */
  cacheTemplates() {
    const root = document.getElementById("nsdPortal")
    if (!root) {
      console.warn("Portal container not found; no templates cached")
      return
    }

    // Prefer an explicit data-portal-tpl marker, fall back to the class the
    // Webflow page uses today. Both work, so markers can be added gradually.
    const find = (parent, name, selector) => {
      if (!parent) return null
      return (
        parent.querySelector(`[data-portal-tpl="${name}"]`) ||
        (selector ? parent.querySelector(selector) : null)
      )
    }
    const grab = (parent, name, selector) => {
      const node = find(parent, name, selector)
      return node ? node.cloneNode(true) : null
    }

    const tabsShell = find(root, "student-tabs", ".portal-tab.w-tabs")
    const campInfo = find(root, "camp-info", ".camp-info-wrapper")
    const formsGroup =
      find(campInfo, "forms-group", null) || this.findFormsGroup(campInfo)

    this.tpl = {
      tabsShell: tabsShell ? tabsShell.cloneNode(true) : null,
      studentTabLink: grab(
        tabsShell,
        "student-tab",
        ".student-program-info-link",
      ),
      studentTabPane: grab(
        tabsShell,
        "student-pane",
        ".portal-tab-content > .w-tab-pane",
      ),
      pinkTag: grab(tabsShell, "program-tag-pink", ".student-program-pink-tag"),
      blueTag: grab(tabsShell, "program-tag-blue", ".student-program-blue-tag"),
      campInfo: campInfo ? campInfo.cloneNode(true) : null,
      formsGroup: formsGroup ? formsGroup.cloneNode(true) : null,
      formRow: grab(campInfo, "form-row", ".registration-info-grid"),
      resourceLink: grab(campInfo, "resource-link", ".resources-link-block"),
      pastProgramCard: grab(campInfo, "past-program-card", ".past-program-div"),
      pastProgramRow: grab(
        campInfo,
        "past-program-row",
        ".past-program-flex-wrapper",
      ),
      campTopic: grab(campInfo, "camp-topic", null),
      invoiceRow: grab(campInfo, "invoice-row", null),
      invoiceLink: grab(campInfo, "invoice-link", null),
      tooltip: grab(root, "tooltip", ".tooltip"),
      emptyPortal: grab(root, "empty-portal", ".no-data-message"),
      emptyForms: grab(root, "empty-forms", ".pre-camp_subtitle"),
    }

    const missing = Object.keys(this.tpl).filter((key) => !this.tpl[key])
    if (missing.length) {
      console.warn("Missing Webflow templates:", missing.join(", "))
    }
  }

  /**
   * Deep clone of a cached template, or null when it was never found.
   * A template may be hidden and marked in Webflow; a rendered copy is neither,
   * so the marker and the hidden/active state classes come off the root node.
   */
  cloneTemplate(name) {
    const template = this.tpl ? this.tpl[name] : null
    if (!template) return null

    const clone = template.cloneNode(true)
    clone.classList.remove("hide", "w--current", "w--tab-active")
    clone.removeAttribute("data-portal-tpl")
    return clone
  }

  /**
   * The forms group has no class of its own in Webflow (invoices use
   * .invoice-wrapper). Prefer .forms-wrapper once it is added, otherwise fall
   * back to the group whose title sits outside the invoice wrapper.
   */
  findFormsGroup(campInfo) {
    if (!campInfo) return null

    const explicit = campInfo.querySelector(".forms-wrapper")
    if (explicit) return explicit

    const titles = [...campInfo.querySelectorAll(".registration-info-title")]
    const formsTitle = titles.find(
      (title) => !title.closest(".invoice-wrapper"),
    )
    return formsTitle ? formsTitle.parentElement : null
  }

  // Key shared by sessions, forms and invoices
  getPaymentId(session) {
    return (
      session.studentDetail?.uniqueIdentification || session.paymentId || ""
    )
  }

  // Fetch data from protected API (Memberstack Bearer token via NSDAuth)
  async fetchData(baseUrl, endpoint) {
    try {
      const normalizedEndpoint = String(endpoint).replace(/^\/+/, "")
      const response = await NSDAuth.authFetch(
        `${baseUrl}/${normalizedEndpoint}`,
      )
      if (!response.ok) {
        // Graceful fallback so portal UI can still render empty states on API failure.
        if (normalizedEndpoint.includes("getInvoiceList")) return []
        if (normalizedEndpoint.includes("getPortalDetails")) {
          return { studentData: [], brief: [] }
        }
        if (normalizedEndpoint.includes("getOnlineClassPortalDetails")) {
          return { studentData: [] }
        }
        return null
      }
      const text = await response.text()
      const trimmed = text.trim()
      if (!trimmed || trimmed === "No data Found") {
        if (normalizedEndpoint.includes("getInvoiceList")) return []
        if (normalizedEndpoint.includes("getPortalDetails")) {
          return { studentData: [], brief: [] }
        }
        if (normalizedEndpoint.includes("getOnlineClassPortalDetails")) {
          return { studentData: [] }
        }
        return null
      }
      return JSON.parse(trimmed)
    } catch (error) {
      console.error("Error fetching data:", error)
      return null
    }
  }

  // Transform API response to flat session array
  transformApiResponse(apiResponse) {
    const sessions = []

    if (!apiResponse || !apiResponse.studentData) {
      console.warn("No studentData in API response")
      return sessions
    }

    if (!Array.isArray(apiResponse.studentData)) {
      console.warn(
        "studentData is not an array (got:",
        typeof apiResponse.studentData,
        "), skipping transform",
      )
      return sessions
    }

    console.log(
      "Transforming API response, studentData length:",
      apiResponse.studentData.length,
    )

    // Process each student in studentData array
    apiResponse.studentData.forEach((studentObj, studentIndex) => {
      const studentName = Object.keys(studentObj)[0]
      const studentData = studentObj[studentName]

      console.log(`Processing student ${studentIndex + 1}: ${studentName}`)

      // Process currentSession
      if (
        studentData.currentSession &&
        Array.isArray(studentData.currentSession)
      ) {
        console.log(
          `  - Found ${studentData.currentSession.length} current sessions`,
        )
        studentData.currentSession.forEach((session, sessionIndex) => {
          if (session && session.programDetail && session.studentDetail) {
            sessions.push({
              ...session,
              sessionType: "current",
              studentKey: studentName,
            })
            console.log(
              `    Added current session ${sessionIndex + 1}: ${session.programDetail.programName}`,
            )
          } else {
            console.warn(
              `    Skipping invalid current session ${sessionIndex + 1}`,
            )
          }
        })
      }

      // Process futureSession
      if (
        studentData.futureSession &&
        Array.isArray(studentData.futureSession)
      ) {
        console.log(
          `  - Found ${studentData.futureSession.length} future sessions`,
        )
        studentData.futureSession.forEach((session, sessionIndex) => {
          if (session && session.programDetail && session.studentDetail) {
            sessions.push({
              ...session,
              sessionType: "future",
              studentKey: studentName,
            })
            console.log(
              `    Added future session ${sessionIndex + 1}: ${session.programDetail.programName}`,
            )
          } else {
            console.warn(
              `    Skipping invalid future session ${sessionIndex + 1}`,
            )
          }
        })
      }

      // Process pastSession
      if (studentData.pastSession && Array.isArray(studentData.pastSession)) {
        console.log(`  - Found ${studentData.pastSession.length} past sessions`)
        studentData.pastSession.forEach((session, sessionIndex) => {
          if (session && session.programDetail && session.studentDetail) {
            sessions.push({
              ...session,
              sessionType: "past",
              studentKey: studentName,
            })
            console.log(
              `    Added past session ${sessionIndex + 1}: ${session.programDetail.programName}`,
            )
          } else {
            console.warn(
              `    Skipping invalid past session ${sessionIndex + 1}`,
            )
          }
        })
      }
    })

    console.log(`Total sessions transformed: ${sessions.length}`)
    return sessions
  }

  // Load portal data from API
  async loadPortalData() {
    const spinner = document.getElementById("half-circle-spinner")
    const spinner3 = document.getElementById("half-circle-spinner-3")
    const nsdPortal = document.getElementById("nsdPortal")

    if (spinner) spinner.style.display = "block"
    if (nsdPortal) nsdPortal.style.display = "none"

    try {
      console.log("Step-1: Fetching portal details")
      // Fetch portal details
      let apiResponse = await this.fetchData(
        this.portalApiBase,
        `/getPortalDetails/${this.webflowMemberId}`,
      )

      if (!apiResponse) {
        apiResponse = { studentData: [], brief: [] }
      }

      console.log("Step-2: Transforming API response")
      // Transform and store sessions
      this.allSessions = this.transformApiResponse(apiResponse)
      console.log("Transformed sessions:", this.allSessions.length)

      console.log("Step-3: Fetching invoice data")
      // Fetch invoice data
      this.invoiceData =
        (await this.fetchData(
          this.portalApiBase,
          `/getInvoiceList/${this.webflowMemberId}/current`,
        )) || []
      console.log("Invoice data:", this.invoiceData)

      console.log("Step-4: Extracting briefs data")
      // Extract briefs data
      const briefsData = apiResponse.brief || []

      // Class enrollments (for online classes tab): used alongside brief/camp logic
      console.log("Step-5: Checking class enrollments")
      const hasClassEnrollments = await this.checkClassEnrollments()
      console.log("Class enrollments:", hasClassEnrollments)
      this.setOnlineClassTabVisibility(hasClassEnrollments)
      if (hasClassEnrollments) {
        this.renderClassesTab()
      }

      // Normalize studentData to array (API may return string "No data Found" or object)
      const studentData = Array.isArray(apiResponse.studentData)
        ? apiResponse.studentData
        : []

      // Hide or show free/paid resources (brief + camp + online-classes conditions)
      console.log("Step-6: Hiding or showing free/paid resources")
      this.hidePortalData(studentData, briefsData, hasClassEnrollments)
      this.autoSelectPortalTab()

      // Handle briefs
      console.log("Step-7: Handling briefs")
      if (briefsData.length > 0 && typeof BriefManager !== "undefined") {
        new BriefManager(briefsData, {
          webflowMemberId: this.webflowMemberId,
          accountEmail: this.accountEmail,
          baseUrl: this.portalApiBase,
        })
      }

      // Show the "Manage subscription" button only if the member has a brief
      // subscription (subscription-based access, not one-off brief purchases).
      const hasBriefSubscription = briefsData.some(
        (b) => b && b.subscription === true,
      )
      if (typeof setManageSubscriptionVisible === "function") {
        setManageSubscriptionVisible(hasBriefSubscription)
      }

      // Render portal
      console.log("Step-8: Rendering portal")
      this.renderPortal()
      this.updateHeading()
    } catch (error) {
      console.error("Error loading portal data:", error)
    } finally {
      console.log("Step-9: Finalizing portal data")
      if (spinner) spinner.style.display = "none"
      if (spinner3) spinner3.style.display = "none"
      if (nsdPortal) nsdPortal.style.display = "block"
    }
  }

  // Update the heading
  updateHeading() {
    const headings = document.querySelectorAll('[data-portal="heading"]')
    if (headings) {
      headings.forEach((heading) => {
        heading.textContent = `Welcome, ${this.userName}!`
      })
    }
  }

  // Hides or shows free/paid resources based on API response data (brief + camp + online-classes)
  hidePortalData(responseText, briefsData, hasClassEnrollments = false) {
    // Handle camp-tab visibility based on student data availability
    const campTabs = document.querySelectorAll('[data-portal="camp-tab"]')
    const hasStudentData =
      Array.isArray(responseText) && responseText.length > 0
    campTabs.forEach((tab) => {
      tab.style.display = hasStudentData ? "flex" : "none"
    })

    // Handle briefs-tab visibility based on briefs data availability
    const briefsTabs = document.querySelectorAll('[data-portal="briefs-tab"]')
    const hasBriefsData =
      briefsData && Array.isArray(briefsData) && briefsData.length > 0
    briefsTabs.forEach((tab) => {
      tab.style.display = hasBriefsData ? "flex" : "none"
    })

    // Free/paid resources: brief + camp conditions unchanged; add online-classes (enrollments)
    const freeResources = document.getElementById("free-resources")
    const paidResources = document.getElementById("paid-resources")

    const hasBriefs = briefsData && briefsData.length > 0

    const showPaid = hasBriefs || hasStudentData || hasClassEnrollments

    if (showPaid) {
      if (!(localStorage.getItem("locat") === null)) {
        localStorage.removeItem("locat")
      }
      if (paidResources) paidResources.style.display = "block"
      if (freeResources) freeResources.style.display = "none"
    } else {
      if (freeResources) freeResources.style.display = "block"
      if (paidResources) paidResources.style.display = "none"
    }
  }

  // Returns true if member has class enrollments (for online classes tab). Logs memberId and response.
  async checkClassEnrollments() {
    try {
      console.log(
        "Checking class enrollments for member:",
        this.webflowMemberId,
      )
      const endpoint = `/getOnlineClassPortalDetails/${this.webflowMemberId}`
      const enrollmentData = await this.fetchData(
        this.portalApiBase,
        endpoint,
      )
      console.log("Class enrollments response:", enrollmentData)
      this.classPortalData = enrollmentData
      this.classStudents = this.normalizeClassStudentData(enrollmentData)
      return this.hasClassEnrollmentsData(enrollmentData)
    } catch (error) {
      console.error("Error while checking class enrollments:", error)
      this.classPortalData = null
      this.classStudents = []
      return false
    }
  }

  hasClassEnrollmentsData(enrollmentData) {
    if (!enrollmentData) return false
    if (
      Array.isArray(enrollmentData.studentData) &&
      enrollmentData.studentData.length > 0
    ) {
      return true
    }
    return (
      enrollmentData.success === true &&
      Array.isArray(enrollmentData.enrollments) &&
      enrollmentData.enrollments.length > 0
    )
  }

  // Flatten { studentData: [{ "name": { studentDetail, currentSession, ... } }] } into student cards.
  normalizeClassStudentData(enrollmentData) {
    if (!enrollmentData || !Array.isArray(enrollmentData.studentData)) {
      return []
    }

    return enrollmentData.studentData
      .map((studentObj) => {
        if (!studentObj || typeof studentObj !== "object") return null
        const studentKey = Object.keys(studentObj)[0]
        if (!studentKey) return null

        const data = studentObj[studentKey] || {}
        const detail = data.studentDetail || {}
        const studentName =
          [detail.firstName, detail.lastName].filter(Boolean).join(" ") ||
          studentKey

        return {
          studentKey,
          studentName,
          studentEmail: detail.email || "",
          studentDetail: detail,
          parentDetail: data.parentDetail || {},
          currentSessions: Array.isArray(data.currentSession)
            ? data.currentSession
            : [],
          futureSessions: Array.isArray(data.futureSession)
            ? data.futureSession
            : [],
          pastSessions: Array.isArray(data.pastSession) ? data.pastSession : [],
        }
      })
      .filter(Boolean)
  }

  getVisibleClassSessions(student) {
    if (!student) return []
    if (student.currentSessions && student.currentSessions.length > 0) {
      return student.currentSessions
    }
    return student.futureSessions || []
  }

  formatEasternTime(isoString) {
    if (!isoString) return ""
    const date = new Date(isoString)
    if (Number.isNaN(date.getTime())) return ""
    return date
      .toLocaleTimeString("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
      .replace(/\s/g, "")
  }

  /**
   * Format an Eastern wall-clock time ("19:00:00") as "7:00 PM" / "7:30 PM".
   * Class offerings store the Eastern time the admin picked, so no time zone
   * conversion is done here.
   */
  formatEasternWallClock(wallClock) {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(wallClock || "").trim())
    if (!match) return ""
    const hour = Number(match[1])
    if (hour > 23) return ""
    const suffix = hour < 12 ? "AM" : "PM"
    const hour12 = hour % 12 || 12
    return `${hour12}:${match[2]} ${suffix}`
  }

  formatClassDetails(session) {
    if (!session) return ""
    // Prefer the stored Eastern wall clock; fall back to converting the UTC moment.
    const time =
      this.formatEasternWallClock(session.startTimeEt) ||
      this.formatEasternTime(session.startTime)
    const dayTime = [session.day, time]
      .filter(Boolean)
      .join(" ")
    return [session.className, dayTime, session.termName]
      .filter(Boolean)
      .join(" | ")
  }

  // Map class enrollments onto the Webflow Classes tab (student cards + current program).
  // First student is selected by default, matching camp tab behavior.
  renderClassesTab() {
    const list = document.querySelector(".portal_class-student-debate-maindiv")
    if (!list) {
      console.warn("Classes student list container not found")
      return
    }

    const template = list.querySelector(".portal_class-students-debate")
    if (!template) {
      console.warn("Classes student card template not found")
      return
    }

    const cardTemplate = template.cloneNode(true)
    cardTemplate.classList.remove("selected-border")
    list.innerHTML = ""

    if (!this.classStudents.length) return

    this.classStudents.forEach((student, index) => {
      const card = this.createClassStudentCard(
        cardTemplate,
        student,
        index === 0,
      )
      card.addEventListener("click", () => this.selectClassStudent(index))
      list.appendChild(card)
    })

    this.selectClassStudent(0)
  }

  createClassStudentCard(template, student, isSelected) {
    const card = template.cloneNode(true)
    card.classList.toggle("selected-border", isSelected)

    const nameEl = card.querySelector(".portal_class-student-card-name")
    const emailEl = card.querySelector(".portal_class-student-card-email")
    if (nameEl) nameEl.textContent = student.studentName
    if (emailEl) emailEl.textContent = student.studentEmail

    const cardBody = card.querySelector(".portal_class-student-card")
    const btnTemplate = card.querySelector(".portal_class-student-card-btn")
    const sessions = this.getVisibleClassSessions(student)

    if (btnTemplate) {
      card
        .querySelectorAll(".portal_class-student-card-btn")
        .forEach((btn, btnIndex) => {
          if (btnIndex > 0) btn.remove()
        })

      if (!sessions.length) {
        btnTemplate.textContent = ""
        btnTemplate.style.display = "none"
      } else {
        btnTemplate.style.display = ""
        btnTemplate.textContent = sessions[0].className || ""
        sessions.slice(1).forEach((session) => {
          const extraBtn = btnTemplate.cloneNode(true)
          extraBtn.textContent = session.className || ""
          if (cardBody) {
            cardBody.appendChild(extraBtn)
          } else {
            card.appendChild(extraBtn)
          }
        })
      }
    }

    return card
  }

  selectClassStudent(index) {
    const student = this.classStudents[index]
    if (!student) return

    const list = document.querySelector(".portal_class-student-debate-maindiv")
    if (list) {
      list
        .querySelectorAll(".portal_class-students-debate")
        .forEach((card, cardIndex) => {
          card.classList.toggle("selected-border", cardIndex === index)
        })
    }

    this.renderSelectedClassDetails(student)
  }

  renderSelectedClassDetails(student) {
    const heading = document.querySelector(".portal_class-tab-heading")
    if (!heading) return

    const detailsTemplate = heading.querySelector(".portal_class-details")
    if (!detailsTemplate) return

    const prototype = detailsTemplate.cloneNode(true)
    heading
      .querySelectorAll(".portal_class-details")
      .forEach((el) => el.remove())

    const sessions = this.getVisibleClassSessions(student)
    if (!sessions.length) {
      prototype.textContent = ""
      heading.appendChild(prototype)
      this.updateCalendarTermTabs(student)
      return
    }

    sessions.forEach((session) => {
      const line = prototype.cloneNode(true)
      line.textContent = this.formatClassDetails(session)
      heading.appendChild(line)
    })

    this.updateCalendarTermTabs(student)
  }

  // Show only calendar term tabs that match the selected student's classes.
  updateCalendarTermTabs(student) {
    const root =
      document.getElementById("portal_dashboard_calender_tab") ||
      document.querySelector(".calender_semester-main-div .w-tabs")
    if (!root) return

    const calendarWrapper =
      root.closest(".calender_semester-main-div") || root
    const sessions = this.getVisibleClassSessions(student)
    const availableTerms = new Set(
      sessions
        .map((session) => (session.termName || "").trim().toLowerCase())
        .filter(Boolean),
    )

    const tabs = Array.from(root.querySelectorAll(".w-tab-menu .w-tab-link"))
    const visibleTabs = []

    tabs.forEach((tab) => {
      const isVisible = availableTerms.has(tab.textContent.trim().toLowerCase())
      tab.style.display = isVisible ? "" : "none"
      if (isVisible) visibleTabs.push(tab)
    })

    if (!visibleTabs.length) {
      calendarWrapper.style.display = "none"
      return
    }

    calendarWrapper.style.display = ""

    const preferredTerm = (sessions[0]?.termName || "").trim().toLowerCase()
    const match =
      visibleTabs.find(
        (tab) => tab.textContent.trim().toLowerCase() === preferredTerm,
      ) || visibleTabs[0]

    this.activateCalendarTermTab(root, match)
  }

  activateCalendarTermTab(root, match) {
    if (!root || !match) return

    const tabName = match.getAttribute("data-w-tab")
    root.querySelectorAll(".w-tab-menu .w-tab-link").forEach((tab) => {
      const isCurrent = tab === match
      tab.classList.toggle("w--current", isCurrent)
      tab.setAttribute("aria-selected", isCurrent ? "true" : "false")
      tab.setAttribute("tabindex", isCurrent ? "0" : "-1")
    })

    root.querySelectorAll(".w-tab-content .w-tab-pane").forEach((pane) => {
      pane.classList.toggle(
        "w--tab-active",
        pane.getAttribute("data-w-tab") === tabName,
      )
    })

    if (tabName) {
      root.setAttribute("data-current", tabName)
    }
  }

  // Hide online-class tab and its pane when enrollments are empty; show when enrollments exist
  setOnlineClassTabVisibility(hasEnrollments) {
    const tab = document.querySelector('[data-portal="online-class-tab"]')
    if (!tab) return
    const paneId =
      tab.getAttribute("aria-controls") ||
      (tab.getAttribute("href") || "").replace("#", "")
    const pane = paneId ? document.getElementById(paneId) : null
    tab.style.display = hasEnrollments ? "flex" : "none"
    // Do not set display:flex on the pane — Webflow tabs hide inactive panes with
    // .w-tab-pane { display: none } and show the active one via .w--tab-active.
    // An inline flex on the pane keeps Classes content visible on every tab.
    if (pane) {
      if (hasEnrollments) {
        pane.style.removeProperty("display")
      } else {
        pane.style.display = "none"
        pane.classList.remove("w--tab-active")
      }
    }
  }

  // Auto-select the first visible top-level tab in priority: Camps, Classes, Briefs
  autoSelectPortalTab() {
    const tabSelectors = [
      '[data-portal="camp-tab"]',
      '[data-portal="online-class-tab"]',
      '[data-portal="briefs-tab"]',
    ]

    const targetTab = tabSelectors
      .map((selector) => document.querySelector(selector))
      .find((tab) => {
        if (!tab) return false
        const computedDisplay = window.getComputedStyle(tab).display
        return computedDisplay !== "none"
      })

    if (!targetTab) return

    const paneId =
      targetTab.getAttribute("aria-controls") ||
      (targetTab.getAttribute("href") || "").replace("#", "")
    const targetPane = paneId ? document.getElementById(paneId) : null
    const tabList = targetTab.closest('[role="tablist"]') || targetTab.parentElement
    const tabContent =
      targetTab.closest(".w-tabs")?.querySelector(".w-tab-content") ||
      targetPane?.parentElement

    if (tabList) {
      tabList.querySelectorAll('[role="tab"], .w-tab-link').forEach((link) => {
        link.classList.remove("w--tab-active", "w--current")
        link.setAttribute("aria-selected", "false")
        link.setAttribute("tabindex", "-1")
      })
      targetTab.classList.add("w--tab-active", "w--current")
      targetTab.setAttribute("aria-selected", "true")
      targetTab.setAttribute("tabindex", "0")
    }

    if (tabContent) {
      tabContent
        .querySelectorAll('.w-tab-pane, [role="tabpanel"]')
        .forEach((pane) => {
          pane.classList.remove("w--tab-active")
        })
      if (targetPane) targetPane.classList.add("w--tab-active")
    }
  }

  // Render the main portal
  renderPortal() {
    const container = document.getElementById("nsdPortal")
    if (!container) {
      console.error("Portal container not found")
      return
    }

    // Remove only what this renderer owns, so Webflow siblings and template bin survive
    container
      .querySelectorAll(".portal-tab.w-tabs, .no-data-message")
      .forEach((el) => {
        if (!el.closest('[data-portal-tpl="bin"]')) el.remove()
      })

    if (this.allSessions.length === 0) {
      container.appendChild(this.createEmptyState("No programs found"))
      return
    }

    console.log("Rendering portal with", this.allSessions.length, "sessions")

    // Group sessions by student
    const studentsMap = this.groupSessionsByStudent()
    const students = Object.keys(studentsMap)

    if (students.length === 0) {
      container.appendChild(this.createEmptyState("No students found"))
      return
    }

    // Create student tabs structure
    const tabsContainer = this.createStudentTabsContainer(studentsMap, students)
    if (tabsContainer) container.appendChild(tabsContainer)

    // Initialize Webflow tabs and add event listeners
    this.initializeWebflowTabs()
  }

  createEmptyState(message) {
    const el = this.cloneTemplate("emptyPortal") || document.createElement("div")
    if (!el.classList.contains("no-data-message")) {
      el.className = "no-data-message"
    }
    el.textContent = message
    return el
  }

  // Group sessions by student
  groupSessionsByStudent() {
    const studentsMap = {}

    this.allSessions.forEach((session) => {
      const studentKey = session.studentKey || this.getStudentName(session)
      const studentEmail = session.studentDetail?.studentEmail || ""

      if (!studentsMap[studentKey]) {
        studentsMap[studentKey] = {
          studentName: studentKey,
          studentEmail: studentEmail,
          sessions: [],
        }
      }

      studentsMap[studentKey].sessions.push(session)
    })

    return studentsMap
  }

  // Initialize Webflow tabs with proper event handling
  initializeWebflowTabs() {
    // Wait for DOM to be ready
    setTimeout(() => {
      try {
        // Initialize Webflow tabs if available
        if (typeof Webflow !== "undefined" && Webflow.require("tabs")) {
          Webflow.require("tabs").redraw()
        }

        // Initialize nested program tabs for the first (active) student tab
        this.initializeNestedProgramTabs(0)

        // Use MutationObserver to watch for tab changes
        this.setupTabObserver()

        // Initialize lightbox for forms
        this.initiateLightbox()

        // Initialize tooltips for invoice payment messages
        this.initializeToolTips()

        // Attach event handlers to invoice payment links
        this.attachInvoicePaymentHandlers()

        console.log("Webflow tabs initialized successfully")
      } catch (error) {
        console.error("Error initializing Webflow tabs:", error)
      }
    }, 300)
  }

  // Setup observer for tab changes
  setupTabObserver() {
    const tabsContainer = document.querySelector(".portal-tab")
    if (!tabsContainer) return

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (
          mutation.type === "attributes" &&
          mutation.attributeName === "class"
        ) {
          // Check for student tab changes
          const activeStudentTab = tabsContainer.querySelector(
            ".student-program-info-link.w--current",
          )
          if (activeStudentTab) {
            const studentTabIndex = Array.from(
              tabsContainer.querySelectorAll(".student-program-info-link"),
            ).indexOf(activeStudentTab)
            if (studentTabIndex >= 0) {
              this.onStudentTabChange(studentTabIndex)
            }
          }

          // Check for program tab changes within nested tabs
          const activeProgramTab = document.querySelector(
            ".program-tab-content .w-tab-link.w--current",
          )
          if (activeProgramTab) {
            // Re-initialize lightbox when program tab changes
            setTimeout(() => {
              this.initiateLightbox()
            }, 150)
          }
        }
      })
    })

    observer.observe(tabsContainer, {
      attributes: true,
      attributeFilter: ["class"],
      subtree: true,
    })
  }

  // Handle student tab change event
  onStudentTabChange(studentIndex) {
    console.log("Student tab changed to index:", studentIndex)

    // Initialize nested program tabs for this student
    setTimeout(() => {
      this.initializeNestedProgramTabs(studentIndex)
      this.initiateLightbox()
    }, 200)
  }

  // Initialize nested program tabs for a specific student
  initializeNestedProgramTabs(studentIndex) {
    // Find the student tab pane
    const studentTabPane = document.querySelector(
      `#w-tabs-1-data-w-pane-${studentIndex}`,
    )
    if (!studentTabPane) {
      console.warn(`Student tab pane not found for index ${studentIndex}`)
      return
    }

    // Find the nested program tabs container within this student tab pane
    const nestedTabsContainer =
      studentTabPane.querySelector(".portal-tab.w-tabs")
    if (!nestedTabsContainer) {
      console.warn(
        `Nested program tabs container not found for student index ${studentIndex}`,
      )
      return
    }

    // Re-initialize Webflow tabs for the nested container
    if (typeof Webflow !== "undefined" && Webflow.require("tabs")) {
      try {
        // Force Webflow to re-initialize the nested tabs
        Webflow.require("tabs").redraw()
        console.log(
          `Nested program tabs initialized for student index ${studentIndex}`,
        )
      } catch (error) {
        console.error("Error initializing nested program tabs:", error)
      }
    }
  }

  // Clone the Webflow tab shell and fill it with one tab per student
  createStudentTabsContainer(studentsMap, students) {
    const tabsDiv = this.cloneTemplate("tabsShell")
    if (!tabsDiv) {
      console.warn("Student tabs template missing; cannot render portal")
      return null
    }

    const tabMenu = tabsDiv.querySelector(".w-tab-menu")
    const tabContent = tabsDiv.querySelector(".w-tab-content")
    if (!tabMenu || !tabContent) {
      console.warn("Tab menu/content not found inside the tabs template")
      return null
    }

    tabMenu.innerHTML = ""
    tabContent.innerHTML = ""
    tabsDiv.setAttribute("data-current", "Tab 1")

    students.forEach((studentKey, studentIndex) => {
      const studentData = studentsMap[studentKey]
      const tabIndex = studentIndex + 1

      const header = this.createStudentTabHeader(
        studentData,
        tabIndex,
        studentIndex === 0 ? "w--current" : "",
        studentIndex,
      )
      if (header) tabMenu.appendChild(header)

      const pane = this.createStudentTabPane(
        studentData,
        tabIndex,
        studentIndex === 0 ? "w--tab-active" : "",
        studentIndex,
      )
      if (pane) tabContent.appendChild(pane)
    })

    return tabsDiv
  }

  // Clone one .student-program-info-link and fill in name, email and tags
  createStudentTabHeader(studentData, tabIndex, isActive, studentIndex) {
    const tabHeader = this.cloneTemplate("studentTabLink")
    if (!tabHeader) return null

    tabHeader.className =
      `student-program-info-link w-inline-block w-tab-link ${isActive}`.trim()
    tabHeader.setAttribute("data-w-tab", `Tab ${tabIndex}`)
    tabHeader.setAttribute("id", `w-tabs-1-data-w-tab-${studentIndex}`)
    tabHeader.setAttribute("href", `#w-tabs-1-data-w-pane-${studentIndex}`)
    tabHeader.setAttribute("role", "tab")
    tabHeader.setAttribute(
      "aria-controls",
      `w-tabs-1-data-w-pane-${studentIndex}`,
    )
    tabHeader.setAttribute(
      "aria-selected",
      studentIndex === 0 ? "true" : "false",
    )
    tabHeader.setAttribute("tabindex", studentIndex === 0 ? "0" : "-1")

    const nameEl = tabHeader.querySelector(".student-name")
    const emailEl = tabHeader.querySelector(".student-id")
    if (nameEl) nameEl.textContent = studentData.studentName
    if (emailEl) emailEl.textContent = studentData.studentEmail

    this.renderProgramTags(tabHeader, studentData)
    return tabHeader
  }

  // Pink tag when a program still has forms attached, blue otherwise.
  // Merch / Care Package (programDetailId 21) is never tagged.
  renderProgramTags(tabHeader, studentData) {
    const wrapper = tabHeader.querySelector(".student-programs-wrapper")
    if (!wrapper) return

    const currentSessions = (studentData.sessions || []).filter(
      (s) =>
        s.sessionType === "current" && s.programDetail?.programDetailId != 21,
    )
    const programNames = [
      ...new Set(
        currentSessions
          .map((s) => s.programDetail?.programName)
          .filter(Boolean),
      ),
    ]

    wrapper.innerHTML = ""
    if (!programNames.length) {
      wrapper.style.display = "none"
      return
    }
    wrapper.style.display = ""

    programNames.forEach((programName) => {
      const hasForms = currentSessions.some(
        (s) =>
          s.programDetail?.programName === programName &&
          s.formList &&
          s.formList.length > 0,
      )
      const tag = this.cloneTemplate(hasForms ? "pinkTag" : "blueTag")
      if (!tag) return
      const text = tag.querySelector(".student-prog-text")
      if (text) text.textContent = programName
      wrapper.appendChild(tag)
    })
  }

  // Clone one student pane and hang that student's program tabs inside it
  createStudentTabPane(studentData, tabIndex, isTabActive, studentIndex) {
    const tabPane = this.cloneTemplate("studentTabPane")
    if (!tabPane) return null

    tabPane.className = `w-tab-pane ${isTabActive}`.trim()
    tabPane.setAttribute("data-w-tab", `Tab ${tabIndex}`)
    tabPane.setAttribute("id", `w-tabs-1-data-w-pane-${studentIndex}`)
    tabPane.setAttribute("role", "tabpanel")
    tabPane.setAttribute(
      "aria-labelledby",
      `w-tabs-1-data-w-tab-${studentIndex}`,
    )
    tabPane.innerHTML = ""

    const programTabs = this.createProgramTabsContainer(
      studentData.sessions,
      studentIndex,
    )
    if (programTabs) tabPane.appendChild(programTabs)

    return tabPane
  }

  // Create nested program tabs container for a student's sessions
  createProgramTabsContainer(sessions, studentIndex) {
    const tabsDiv = document.createElement("div")
    tabsDiv.className = "portal-tab w-tabs"
    tabsDiv.setAttribute("data-current", "Tab 1")
    tabsDiv.setAttribute("data-easing", "ease")
    tabsDiv.setAttribute("data-duration-in", "300")
    tabsDiv.setAttribute("data-duration-out", "100")

    const tabMenu = document.createElement("div")
    tabMenu.className = "camp-tabs-wrapper w-tab-menu"
    tabMenu.setAttribute("data-portal", "program-tabs")
    tabMenu.setAttribute("role", "tablist")

    const tabContent = document.createElement("div")
    tabContent.className = "w-tab-content program-tab-content"

    // Filter out past sessions and programDetailId 21(NSD Merch / Care Package program) - they should only show in past program card
    const sessionsToShow = sessions.filter(
      (s) => s.sessionType !== "past" && s.programDetail?.programDetailId != 21,
    )

    // Hide the program tab strip unless there are multiple current/future
    // programs to switch between. An empty camp-tabs-wrapper still has border/
    // padding from Webflow CSS, which shows as a blank bar (e.g. past-only).
    if (sessionsToShow.length < 2) {
      tabMenu.style.display = "none"
    }

    // Create tabs for each program/session (only current/future)
    sessionsToShow.forEach((session, sessionIndex) => {
      const programTabIndex = sessionIndex + 1
      const isActive = sessionIndex === 0 ? "w--current" : ""
      const isTabActive = sessionIndex === 0 ? "w--tab-active" : ""

      // Create program tab button
      const programTabButton = this.createProgramTabButton(
        session,
        programTabIndex,
        isActive,
        studentIndex,
        sessionIndex,
      )
      tabMenu.appendChild(programTabButton)

      // Create program tab pane
      const programTabPane = this.createProgramTabPane(
        session,
        programTabIndex,
        isTabActive,
        studentIndex,
        sessionIndex,
      )
      tabContent.appendChild(programTabPane)
    })

    // If no current/future sessions, show the cloned past-programs card
    if (sessionsToShow.length === 0) {
      const pastSessions = sessions.filter((s) => s.sessionType === "past")
      if (pastSessions.length > 0) {
        const pastProgramCard = this.buildPastProgramCard(pastSessions[0])
        if (pastProgramCard) tabContent.appendChild(pastProgramCard)
      }
    }

    tabsDiv.appendChild(tabMenu)
    tabsDiv.appendChild(tabContent)

    return tabsDiv
  }

  // Create program tab button
  createProgramTabButton(
    session,
    tabIndex,
    isActive,
    studentIndex,
    sessionIndex,
  ) {
    const button = document.createElement("a")
    const programName = session.programDetail?.programName || "Program"
    button.href = `#w-tabs-${studentIndex + 2}-data-w-pane-${sessionIndex}`
    button.className = `camp-program-tab w-tab-link ${isActive}`
    button.textContent = programName
    button.setAttribute("data-w-tab", `Tab ${tabIndex}`)
    button.setAttribute(
      "id",
      `w-tabs-${studentIndex + 2}-data-w-tab-${sessionIndex}`,
    )
    button.setAttribute("role", "tab")
    button.setAttribute(
      "aria-controls",
      `w-tabs-${studentIndex + 2}-data-w-pane-${sessionIndex}`,
    )
    button.setAttribute("aria-selected", sessionIndex === 0 ? "true" : "false")
    button.setAttribute("tabindex", sessionIndex === 0 ? "0" : "-1")
    return button
  }

  // Create program tab pane
  createProgramTabPane(
    session,
    tabIndex,
    isTabActive,
    studentIndex,
    sessionIndex,
  ) {
    const tabPane = document.createElement("div")
    tabPane.className = `w-tab-pane ${isTabActive}`
    tabPane.setAttribute("data-w-tab", `Tab ${tabIndex}`)
    tabPane.setAttribute(
      "id",
      `w-tabs-${studentIndex + 2}-data-w-pane-${sessionIndex}`,
    )
    tabPane.setAttribute("role", "tabpanel")
    tabPane.setAttribute(
      "aria-labelledby",
      `w-tabs-${studentIndex + 2}-data-w-tab-${sessionIndex}`,
    )

    // Get invoice data for this session
    const paymentId =
      session.studentDetail?.uniqueIdentification || session.paymentId
    const sessionInvoices = this.invoiceData.find(
      (i) => i.paymentId === paymentId,
    )

    // Clone the Webflow camp-info block and fill it in
    const campInfoWrapper = this.cloneTemplate("campInfo")
    if (campInfoWrapper) {
      this.populateCampInfo(campInfoWrapper, session, sessionInvoices)
      tabPane.appendChild(campInfoWrapper)
    } else {
      console.warn("camp-info-wrapper template missing; pane left empty")
    }

    return tabPane
  }

  // ---------------------------------------------------------------------------
  // Camp info sections. Each one fills a cloned Webflow template; none of them
  // build markup. A template that is absent disables only its own section.
  // ---------------------------------------------------------------------------

  // Fill a cloned .camp-info-wrapper with one session's data
  populateCampInfo(campInfo, session, invoiceData) {
    const formList = session.formList || []
    const formCompletedList = session.formCompletedList || []
    const progress = this.getFormProgress(session)

    session._totalFormCount = 0

    this.populateProgress(campInfo, session, progress)
    // Invoices first: populateForms can add an "Invoice" category group that
    // also carries .invoice-wrapper, which would shadow the real one.
    this.populateInvoices(campInfo, invoiceData, session)
    this.populateForms(campInfo, formList, formCompletedList, session, progress)
    this.populateResources(campInfo, session)
    this.populatePastPrograms(campInfo, session)
    this.appendCampTopic(campInfo, session)
  }

  // Deadline line, "x% / n of m forms completed", and the bar width
  populateProgress(campInfo, session, progress) {
    const wrapper = campInfo.querySelector(".camp-progress-wrapper")
    if (!wrapper) return

    const deadlineDate = session.programDetail?.deadlineDate
    const deadlineText = deadlineDate
      ? `Needs to be completed by ${this.formatDate(deadlineDate)}`
      : ""

    if (!deadlineText || !progress.totalForms) {
      wrapper.style.display = "none"
      return
    }

    wrapper.style.display = ""
    const text = wrapper.querySelector(".camp-text")
    const gray = wrapper.querySelector(".camp-gray-text")
    const bar = wrapper.querySelector(".camp-progress-bar .sub-div")
    if (text) text.textContent = deadlineText
    if (gray) {
      gray.textContent = `${progress.progressPercentage}% / ${progress.completedForms} of ${progress.totalForms} forms completed`
    }
    if (bar) bar.style.width = `${progress.progressPercentage}%`
  }

  // One cloned group per form category, one cloned row per form
  populateForms(campInfo, formList, formCompletedList, session, progress) {
    const anchor = this.findFormsGroup(campInfo)
    const viewAll = campInfo.querySelector('[data-portal="view-all-forms"]')

    const allCompleted =
      progress.totalForms > 0 &&
      progress.completedForms >= progress.totalForms &&
      progress.progressPercentage === 100

    // Once every form is done the list is replaced by the "View all forms" link
    if (viewAll) {
      viewAll.classList.toggle("hide", !(allCompleted && formList.length > 0))
    }

    if (!anchor) return
    if (!this.tpl.formsGroup || !this.tpl.formRow) {
      console.warn("Form templates missing; forms section left as authored")
      return
    }

    const parent = anchor.parentElement
    if (!parent) return

    if (allCompleted) {
      anchor.remove()
      return
    }

    let totalFormCount = 0
    const groups = []
    const categories = [...formList].sort(
      (a, b) => (a.sequence || 0) - (b.sequence || 0),
    )

    categories.forEach((category) => {
      const categoryName = category.name || "Forms"
      const isInvoiceCategory = categoryName === "Invoice"
      let forms = category.forms || []
      if (isInvoiceCategory) {
        forms = this.filterInvoiceForms(forms, formCompletedList)
      }
      if (!forms.length) return

      if (!isInvoiceCategory) {
        totalFormCount += forms.filter((f) => f.is_live).length
      }

      const group = this.cloneTemplate("formsGroup")
      const title = group.querySelector(".registration-info-title")
      const list = group.querySelector(".registration-info-wrapper")
      if (!list) return

      if (title) title.textContent = categoryName
      group.classList.add(isInvoiceCategory ? "invoice-wrapper" : "forms-wrapper")
      list.innerHTML = ""
      list.classList.add(isInvoiceCategory ? "invoice_grid" : "form_grid")
      list.id = `${isInvoiceCategory ? "invoice" : "form"}_${this.getPaymentId(session)}`

      forms
        .sort((a, b) => (a.sequence || 0) - (b.sequence || 0))
        .forEach((form) => {
          list.appendChild(
            this.buildFormRow(
              form,
              formCompletedList,
              session,
              isInvoiceCategory ? "invoices" : "forms",
            ),
          )
        })

      groups.push(group)
    })

    session._totalFormCount = totalFormCount

    if (groups.length === 0) {
      const emptyForms = this.cloneTemplate("emptyForms")
      if (emptyForms) parent.insertBefore(emptyForms, anchor)
    } else {
      groups.forEach((group) => parent.insertBefore(group, anchor))
    }
    anchor.remove()
  }

  // Reuses the Webflow .invoice-wrapper. Rows still come from
  // createSingleInvoiceElement until an invoice row template exists in Webflow.
  populateInvoices(campInfo, invoiceData, session) {
    const wrapper = campInfo.querySelector(".invoice-wrapper")
    if (!wrapper) return

    const invoices = (invoiceData && invoiceData.invoiceList) || []
    const completed = invoices.filter((i) => i.is_completed).length
    const allCompleted = invoices.length > 0 && completed >= invoices.length

    if (!invoices.length || allCompleted) {
      wrapper.style.display = "none"
      return
    }

    wrapper.style.display = ""
    const list = wrapper.querySelector(".registration-info-wrapper")
    if (!list) return

    const paymentId = this.getPaymentId(session)
    list.id = `invoice_${paymentId}`
    this.updateInvoiceList(list, invoices, paymentId)
  }

  // One cloned .resources-link-block per uploaded file
  populateResources(campInfo, session) {
    const wrapper = campInfo.querySelector(".resources_wrapper")
    if (!wrapper) return

    const section = wrapper.parentElement || wrapper
    const items = (session.uploadedContent || []).filter(
      (item) => item.label && item.uploadedFiles && item.uploadedFiles[0],
    )

    if (!items.length || !this.tpl.resourceLink) {
      section.style.display = "none"
      return
    }

    section.style.display = ""
    wrapper.innerHTML = ""
    items.forEach((item) => {
      const link = this.cloneTemplate("resourceLink")
      if (!link) return
      const text = link.querySelector(".resources-text-blue")
      link.setAttribute("href", item.uploadedFiles[0])
      link.setAttribute("target", "_blank")
      if (text) text.textContent = item.label
      wrapper.appendChild(link)
    })
  }

  // Past programs shown inside a program pane
  populatePastPrograms(campInfo, session) {
    const container = campInfo.querySelector(".past-program-div")
    if (!container) return

    const pastPrograms = this.getPastProgramsForStudent(session)
    if (
      !pastPrograms.length ||
      !this.fillPastProgramCard(container, pastPrograms)
    ) {
      container.style.display = "none"
      return
    }
    container.style.display = ""
  }

  // Standalone past-program card, used when a student has no current programs
  buildPastProgramCard(pastSession) {
    const pastPrograms = this.getPastProgramsForStudent(pastSession)
    if (!pastPrograms.length) return null

    const card = this.cloneTemplate("pastProgramCard")
    if (!card) return null
    return this.fillPastProgramCard(card, pastPrograms) ? card : null
  }

  // Shared row rendering for both past-program cards
  fillPastProgramCard(card, pastPrograms) {
    if (!this.tpl.pastProgramRow) return false

    const list =
      card.querySelector('[data-portal="past-classe-list"]') ||
      card.querySelector(".past-program-flex-wrapper")?.parentElement
    if (!list) return false

    list.setAttribute("data-portal", "past-classe-list")
    list.innerHTML = ""

    pastPrograms.forEach((program) => {
      const row = this.cloneTemplate("pastProgramRow")
      if (!row) return
      const name = row.querySelector(".poppins-para.no-margin-bottom")
      const badge = row.querySelector(".refunded-rounded-div")
      if (name) name.textContent = program.programName
      if (badge && !program.isRefunded) badge.remove()
      list.appendChild(row)
    })

    return true
  }

  appendCampTopic(campInfo, session) {
    const placeholder = campInfo.querySelector('[data-portal-tpl="camp-topic"]')
    const campTopic = session.programDetail?.campTopic || ""

    if (!campTopic) {
      if (placeholder) placeholder.remove()
      return
    }

    const section = this.cloneTemplate("campTopic")
    if (!section) {
      if (placeholder) placeholder.remove()
      return
    }

    const topicText = section.querySelector('[data-portal="camp-topic-text"]')
    if (topicText) topicText.textContent = campTopic

    if (placeholder) {
      placeholder.replaceWith(section)
      return
    }

    const resources = campInfo.querySelector(".resources_wrapper")
    const before = resources ? resources.parentElement : null
    if (before && before.parentElement === campInfo) {
      campInfo.insertBefore(section, before)
    } else {
      campInfo.appendChild(section)
    }
  }

  // Get past programs for a specific student
  getPastProgramsForStudent(session) {
    const studentKey = session.studentKey || this.getStudentName(session)
    const studentEmail = session.studentDetail?.studentEmail || ""

    // Find all past sessions for this student
    const pastSessions = this.allSessions.filter((s) => {
      const sessionStudentKey = s.studentKey || this.getStudentName(s)
      const sessionStudentEmail = s.studentDetail?.studentEmail || ""
      return (
        s.sessionType === "past" &&
        (sessionStudentKey === studentKey ||
          sessionStudentEmail === studentEmail)
      )
    })

    // Extract unique program names
    const uniquePrograms = []
    const seenPrograms = new Set()

    pastSessions.forEach((session) => {
      const programName = session.programDetail?.programName
      if (programName && !seenPrograms.has(programName)) {
        seenPrograms.add(programName)
        uniquePrograms.push({
          programName: programName,
          programDetailId: session.programDetail?.programDetailId,
          isRefunded: session.isRefunded,
        })
      }
    })

    return uniquePrograms
  }

  // Filter invoice-related forms based on completion status of dropoff/pickup forms
  filterInvoiceForms(forms, formCompletedList) {
    return forms.filter((item) => {
      if (item.form_sub_type == "dropoff_invoice") {
        const dFD = formCompletedList.find(
          (item) => item.form_sub_type == "dropoff" && item.isInvoice == "Yes",
        )
        return dFD != undefined
      } else if (item.form_sub_type == "pickup_invoice") {
        const aFD = formCompletedList.find(
          (item) => item.form_sub_type == "pickup" && item.isInvoice == "Yes",
        )
        return aFD != undefined
      } else {
        return true
      }
    })
  }

  // Resolve a form's link, label and completion state. Pure logic, no markup.
  getFormLinkState(form, formCompletedList, session, type = "forms") {
    const isCompleted = formCompletedList.some((f) => f.formId === form.formId)
    const isLive = form.is_live || false
    const formId = form.formId
    const paymentId = this.getPaymentId(session)
    const studentEmail = session.studentDetail?.studentEmail || ""
    const programDetailId = session.programDetail?.programDetailId || ""
    const isLiveProgram = this.checkProgramDeadline(
      session.programDetail?.deadlineDate,
    )

    let link = "#"
    let linkText = "Coming Soon"
    let addedByAdmin = false

    if (isLive) {
      if (isCompleted) {
        const completedForm = formCompletedList.find((f) => f.formId === formId)
        if (completedForm && completedForm.submissionId) {
          if (isLiveProgram && form.is_editable) {
            link = `https://www.jotform.com/edit/${completedForm.submissionId}?memberId=${this.webflowMemberId}&studentEmail=${studentEmail}&accountEmail=${this.accountEmail}&paymentId=${paymentId}&programDetailId=${programDetailId}`
            linkText = "Edit Form"
          } else {
            link = `https://www.jotform.com/submission/${completedForm.submissionId}`
            linkText = "View Form"
          }
        } else {
          addedByAdmin = true
          linkText = "Completed"
        }
      } else {
        link = `https://form.jotform.com/${formId}?memberId=${this.webflowMemberId}&studentEmail=${studentEmail}&accountEmail=${this.accountEmail}&paymentId=${paymentId}&programDetailId=${programDetailId}`
        linkText = "Go to Form"
      }
    }

    // Invoice-subtype forms are labelled "Invoice" rather than "Form"
    const isInvoiceForm =
      form.form_sub_type == "dropoff_invoice" ||
      form.form_sub_type == "pickup_invoice"

    if (isLive && !addedByAdmin && isInvoiceForm) {
      if (isCompleted) {
        linkText =
          isLiveProgram && form.is_editable ? "Edit Invoice" : "View Invoice"
      } else {
        linkText = "Go to Invoice"
      }
    }

    return {
      isCompleted,
      link,
      linkText,
      useLightbox: isLive && window.innerWidth > 1200 && !addedByAdmin,
      iconUrl: isCompleted ? FORM_ICON_COMPLETE : FORM_ICON_INCOMPLETE,
    }
  }

  // Clone a Webflow .registration-info-grid row and fill it in
  buildFormRow(form, formCompletedList, session, type = "forms") {
    const row = this.cloneTemplate("formRow")
    if (!row) return document.createDocumentFragment()

    const state = this.getFormLinkState(form, formCompletedList, session, type)
    const icon = row.querySelector("img")
    const label =
      row.querySelector(".dm-sans.bold-500") || row.querySelector(".dm-sans")
    const link = row.querySelector("a.dashboard_link-block")
    const linkLabel = link ? link.querySelector("div") : null

    if (icon) icon.setAttribute("src", state.iconUrl)
    if (label) {
      label.textContent = form.name || "Form"
      label.classList.toggle("completed_form", state.isCompleted)
      label.removeAttribute("id")
    }
    if (link) {
      link.setAttribute("href", state.link)
      link.classList.toggle("iframe-lightbox-link", state.useLightbox)
      link.removeAttribute("id")
    }
    if (linkLabel) linkLabel.textContent = state.linkText

    return row
  }

  // Fill an invoice list container with one row per invoice
  updateInvoiceList(container, invoices, paymentId) {
    if (!container || !invoices || invoices.length === 0) {
      return
    }

    container.innerHTML = ""

    invoices.forEach((invoice) => {
      const invoiceElement = this.createSingleInvoiceElement(invoice, paymentId)
      container.appendChild(invoiceElement)
    })

    // Tooltips for the payment-process message
    this.initializeToolTips()
  }

  createSingleInvoiceElement(invoice, paymentId) {
    const $this = this
    const row = this.cloneTemplate("invoiceRow")
    if (!row) {
      console.warn("Invoice row template missing; skipping invoice", invoice.invoiceName)
      return document.createDocumentFragment()
    }

    row.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))

    const editable = invoice.is_completed || false
    const completed =
      editable && (invoice.status == "Complete" || !invoice.status)
    const failed = invoice.status == "Failed"
    const processing = invoice.status == "Processing"
    const paymentProcessMsg = invoice.paymentProcessMsg || ""
    const checkedInIcon = this.getCheckedInvoiceIcon(
      completed,
      failed,
      processing,
    )

    const img = row.querySelector("img")
    if (img) img.setAttribute("src", checkedInIcon)

    const label = row.querySelector(".dm-sans.bold-500")
    if (label) {
      label.textContent = invoice.invoiceName
      label.classList.toggle("completed_form", completed)
      label.classList.toggle("inprogress", !completed)
    }

    // TODO: "i" info badge (.info_text) disabled for now. Re-enable once the
    // Webflow template exists.
    // const infoText = row.querySelector(".info_text")
    // if (infoText) {
    //   if (paymentProcessMsg) {
    //     infoText.setAttribute("tip", paymentProcessMsg)
    //     infoText.setAttribute("tip-top", "")
    //     infoText.setAttribute("tip-left", "")
    //   } else {
    //     infoText.remove()
    //   }
    // }

    // Remove template link(s) and clone per payment method directly into the row
    row
      .querySelectorAll('[data-portal-tpl="invoice-link"], a.dashboard_link-block')
      .forEach((el) => el.remove())

    const buildInvoiceLink = (text, paymentType) => {
      const linkEl = this.cloneTemplate("invoiceLink")
      if (!linkEl) return null
      linkEl.removeAttribute("id")
      linkEl.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))
      if (paymentType) linkEl.classList.add(paymentType)
      const textEl = linkEl.querySelector(".dm-sans") || linkEl
      textEl.textContent = text
      return linkEl
    }

    const jotFormUrlLink = invoice.jotFormUrlLink || []
    if (!editable || failed) {
      const sortedLinks = [...jotFormUrlLink].sort((a, b) =>
        a.title > b.title ? 1 : b.title > a.title ? -1 : 0,
      )
      sortedLinks.forEach((link) => {
        const paymentLink = buildInvoiceLink(link.title, link.paymentType)
        if (!paymentLink) return
        paymentLink.addEventListener("click", function (e) {
          e.preventDefault()
          const textEl = paymentLink.querySelector(".dm-sans") || paymentLink
          textEl.textContent = "Processing..."
          $this.initializeStripePayment(
            invoice.invoice_id,
            invoice.invoiceName,
            link.amount,
            link.paymentLinkId,
            paymentLink,
            link.title,
            link.paymentType,
            paymentId,
          )
        })
        row.appendChild(paymentLink)
      })
    } else {
      const statusLink = buildInvoiceLink(
        processing ? "Processing..." : "Completed",
        null,
      )
      if (statusLink) row.appendChild(statusLink)
    }

    return row
  }

  // Returns the appropriate icon URL based on invoice status
  getCheckedInvoiceIcon(status, failed, processing) {
    if (processing) {
      return "https://uploads-ssl.webflow.com/64091ce7166e6d5fb836545e/653a046b720f1634ea7288cc_loading-circles.gif"
    } else if (failed) {
      return "https://uploads-ssl.webflow.com/64091ce7166e6d5fb836545e/6539ec996a84c0196f6009bc_circle-xmark-regular.png"
    } else if (status) {
      return "https://uploads-ssl.webflow.com/6271a4bf060d543533060f47/639c495f35742c15354b2e0d_circle-check-regular.png"
    } else {
      return "https://uploads-ssl.webflow.com/6271a4bf060d543533060f47/639c495fdc487955887ade5b_circle-regular.png"
    }
  }

  // Initializes Stripe payment checkout for invoice payment
  initializeStripePayment(
    invoice_id,
    title,
    amount,
    paymentLinkId,
    span,
    link_title,
    paymentType,
    paymentId,
  ) {
    const centAmount = (amount * 100).toFixed(2)
    const session = this.allSessions.find((s) => {
      const sessionPaymentId =
        s.studentDetail?.uniqueIdentification || s.paymentId
      return sessionPaymentId === paymentId
    })

    const studentName = session?.studentDetail?.studentName || {
      first: "",
      last: "",
    }

    const data = {
      email: this.accountEmail,
      name: studentName,
      label: title,
      paymentType: paymentType,
      amount: parseFloat(centAmount),
      invoiceId: invoice_id,
      paymentId: paymentId,
      paymentLinkId: paymentLinkId,
      memberId: this.webflowMemberId,
      successUrl:
        "https://www.nsdebatecamp.com/portal/dashboard?programName=" + title,
      cancelUrl: "https://www.nsdebatecamp.com/portal/dashboard",
      //"successUrl": encodeURI("https://www.nsdebatecamp.com/members/" + this.webflowMemberId + "?programName=" + title),
      //"cancelUrl": "https://www.nsdebatecamp.com/members/" + this.webflowMemberId,
    }

    const xhr = new XMLHttpRequest()
    const $this = this
    xhr.open("POST", this.paymentApiBase + "/createCheckoutUrlForInvoice", true)
    xhr.withCredentials = false
    NSDAuth.authorizeXhr(xhr)
      .then(function () {
        xhr.send(JSON.stringify(data))
      })
      .catch(function (err) {
        console.error("createCheckoutUrlForInvoice auth failed:", err)
      })
    xhr.onload = function () {
      try {
        const responseText = JSON.parse(xhr.responseText)
        console.log("responseText", responseText)
        if (responseText.success) {
          if (span) {
            span.innerHTML = `<div class='dm-sans opacity-70'>${link_title}</div>`
          }
          window.location.href = responseText.stripe_url
        }
      } catch (error) {
        console.error("Error processing payment response:", error)
      }
    }
  }

  // Match registration page progress: count only live forms shown in the portal
  getFormProgress(session) {
    const formList = session.formList || []
    const formCompletedList = session.formCompletedList || []
    const displayedLiveForms = []

    formList.forEach((category) => {
      let forms = category.forms || []
      if (category.name === "Invoice") {
        forms = this.filterInvoiceForms(forms, formCompletedList)
      }
      forms
        .filter((form) => form.is_live)
        .forEach((form) => displayedLiveForms.push(form))
    })

    const totalForms = displayedLiveForms.length
    const completedForms = displayedLiveForms.filter((form) =>
      formCompletedList.some((completed) => completed.formId === form.formId),
    ).length
    const progressPercentage =
      totalForms > 0
        ? Math.min(100, Math.round((completedForms / totalForms) * 100))
        : 0

    return { totalForms, completedForms, progressPercentage }
  }

  // Helper methods
  getStudentName(session) {
    const studentDetail = session.studentDetail
    if (!studentDetail || !studentDetail.studentName) {
      return ""
    }
    const first = studentDetail.studentName.first || ""
    const last = studentDetail.studentName.last || ""
    return `${first} ${last}`.trim()
  }

  getDateString(session) {
    const programDetail = session.programDetail
    if (!programDetail || programDetail.hideDates) {
      return ""
    }

    const startDate = programDetail.startDate
    const endDate = programDetail.endDate

    if (!startDate || !endDate) {
      return ""
    }

    try {
      const start = new Date(startDate)
      const end = new Date(endDate)
      const startMonth = start.toLocaleString("default", {
        month: "long",
      })
      const endMonth = end.toLocaleString("default", { month: "long" })
      return `| ${startMonth} ${start.getDate()} - ${endMonth} ${end.getDate()}`
    } catch (e) {
      return ""
    }
  }

  formatDate(dateString) {
    try {
      const date = new Date(dateString)
      const month = date.toLocaleString("default", { month: "long" })
      const day = date.getDate()
      const suffix = this.getOrdinalSuffix(day)
      return `${month} ${day}${suffix}`
    } catch (e) {
      return ""
    }
  }

  getOrdinalSuffix(day) {
    if (day > 3 && day < 21) return "th"
    switch (day % 10) {
      case 1:
        return "st"
      case 2:
        return "nd"
      case 3:
        return "rd"
      default:
        return "th"
    }
  }

  countTotalForms(formList, includeInvoices = false, countAllForms = false) {
    if (!formList || !Array.isArray(formList)) {
      return 0
    }
    return formList.reduce((total, category) => {
      const forms = category.forms || []
      // Filter forms based on whether to include invoices
      if (includeInvoices) {
        return total + forms.filter((f) => countAllForms || f.is_live).length
      } else {
        // Exclude invoice forms (dropoff_invoice, pickup_invoice) from count
        return (
          total +
          forms.filter((f) => {
            const isInvoiceForm =
              f.form_sub_type == "dropoff_invoice" ||
              f.form_sub_type == "pickup_invoice"
            return (countAllForms || f.is_live) && !isInvoiceForm
          }).length
        )
      }
    }, 0)
  }

  hasProgramStarted(session) {
    const startDate = session.programDetail?.startDate
    if (!startDate) {
      return false
    }
    try {
      const start = new Date(startDate)
      const now = new Date()
      return now >= start
    } catch (e) {
      return false
    }
  }

  // Initialize iframe lightbox for form previews
  initiateLightbox() {
    if (typeof IframeLightbox === "undefined") {
      return
    }

    const iframeLinks = document.querySelectorAll(".iframe-lightbox-link")
    iframeLinks.forEach((el) => {
      if (!el.lightbox) {
        try {
          el.lightbox = new IframeLightbox(el, {
            onClosed: function () {
              console.log("Iframe closed")
            },
            scrolling: true,
          })
        } catch (error) {
          console.error("Error initializing lightbox:", error)
        }
      }
    })
  }

  // Check if program deadline has passed
  checkProgramDeadline(deadlineDate) {
    if (!deadlineDate) {
      return true // Default to live if no deadline
    }
    try {
      const deadline = deadlineDate.replace(/\\/g, "").replace(/"/g, "")
      const formatedDeadlineDate = new Date(deadline)
      const currentDate = new Date()
      return currentDate < formatedDeadlineDate
    } catch (e) {
      return true // Default to live on error
    }
  }

  // Initializes tooltips for elements with tip attributes
  initializeToolTips() {
    const elements = [...document.querySelectorAll("[tip]")]
    for (const el of elements) {
      // Skip if tooltip already initialized
      if (el.querySelector(".tooltip")) {
        continue
      }

      const tip = this.cloneTemplate("tooltip") || document.createElement("div")
      if (!tip.classList.contains("tooltip")) tip.classList.add("tooltip")
      tip.textContent = el.getAttribute("tip")

      const x = el.hasAttribute("tip-left") ? "calc(-100% - 5px)" : "16px"
      const y = el.hasAttribute("tip-top") ? "-100%" : "0"
      tip.style.transform = `translate(${x}, ${y})`

      el.appendChild(tip)
      el.onpointermove = (e) => {
        if (e.target !== e.currentTarget) return

        const rect = tip.getBoundingClientRect()
        const rectWidth = rect.width + 16
        const vWidth = window.innerWidth - rectWidth
        const rectX = el.hasAttribute("tip-left")
          ? e.clientX - rectWidth
          : e.clientX + rectWidth
        const minX = el.hasAttribute("tip-left") ? 0 : rectX
        const maxX = el.hasAttribute("tip-left") ? vWidth : window.innerWidth
        const x = rectX < minX ? rectWidth : rectX > maxX ? vWidth : e.clientX
        tip.style.left = `${x}px`
        tip.style.top = `${e.clientY}px`
      }
    }
  }

  // Attach event handlers to invoice payment links (for HTML string rendered invoices)
  attachInvoicePaymentHandlers() {
    const $this = this
    const paymentLinks = document.querySelectorAll(
      "[data-invoice-id][data-payment-link-id]",
    )

    paymentLinks.forEach((link) => {
      // Skip if already has handler
      if (link.dataset.handlerAttached === "true") {
        return
      }

      link.addEventListener("click", function (e) {
        e.preventDefault()
        const invoiceId = this.dataset.invoiceId
        const paymentLinkId = this.dataset.paymentLinkId
        const amount = parseFloat(this.dataset.amount)
        const paymentId = this.dataset.paymentId
        const invoiceName = this.dataset.invoiceName || "Invoice"
        const paymentType = this.classList.contains("stripe")
          ? "stripe"
          : this.classList.contains("paypal")
            ? "paypal"
            : "other"
        const linkTitle = this.textContent.trim()

        // Update link text to show processing
        this.innerHTML = '<div class="dm-sans opacity-70">Processing...</div>'

        $this.initializeStripePayment(
          invoiceId,
          invoiceName,
          amount,
          paymentLinkId,
          this,
          linkTitle,
          paymentType,
          paymentId,
        )
      })

      link.dataset.handlerAttached = "true"
    })
  }

  // Method to refresh/update portal data
  async refreshPortalData() {
    console.log("Refreshing portal data...")
    await this.loadPortalData()
  }
}

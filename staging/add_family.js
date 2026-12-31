/*
Purpose: Staging copy of the family member loader used by Add family Member Copy.

Brief Logic: On DOMContentLoaded, reads the Memberstack 2.0 session through NSDAuth and starts FamilyMember. Fetches family data, clones Webflow row templates when present, otherwise draws the current live family cards, and wires add/edit/delete modals plus APIs. Add sends addParentEmail with the member login token.

Are there any dependent JS files: nsd-auth.js (Bearer token for protected API)
*/
var AUTH_API_BASE = window.NSD_API.AUTH_API_BASE
class FamilyMember {
    $editMemberData = []
    $pendingDeleteMember = null
    // Initializes the FamilyMember instance with provided data and sets up family member display
    constructor(data) {
        this.memberId = data.memberId
        this.authApiBase = AUTH_API_BASE
        this.accountType = data.accountType
        this.hideRowTemplates()
        this.bindFamilyModals()
        this.bindDeleteConfirmModal()
        this.displayFamilyMember()
        this.handleEditMember()
        this.bindAddFamilyForm()
    }
    // Fetches data from a protected API endpoint (sends Memberstack Bearer token)
    async fetchData(baseUrl, endpoint) {
        try {
            const normalizedEndpoint = String(endpoint).replace(/^\/+/, "")
            const response = await NSDAuth.authFetch(
                `${baseUrl}/${normalizedEndpoint}`,
                { cache: "no-store" },
            )
            if (!response.ok) {
                throw new Error("Network response was not ok")
            }
            const data = await response.json()
            return data
        } catch (error) {
            console.error("Error fetching data:", error)
            throw error
        }
    }
    // Keeps Webflow template rows out of the visible list.
    // Templates share .family-member-row-template with live rows; data-member-template marks originals.
    hideRowTemplates() {
        document
            .querySelectorAll(
                ".family-member-row-template[data-member-template]",
            )
            .forEach(function (template) {
                template.style.display = "none"
            })
    }
    // Removes previously rendered live rows; leaves templates in place.
    clearLiveFamilyRows(familyContainer) {
        Array.from(familyContainer.children).forEach(function (child) {
            if (child.hasAttribute("data-member-template")) return
            child.remove()
        })
    }
    /**
     * Creates a DOM element with optional class and id attributes.
     * Used by the current live family cards, which are built in script.
     * @param {string} name
     * @param {string} [className]
     * @param {string} [idName]
     * @returns {HTMLElement}
     */
    creEl(name, className, idName) {
        var el = document.createElement(name)
        if (className) {
            el.className = className
        }
        if (idName) {
            el.setAttribute("id", idName)
        }
        return el
    }
    // Fetches and displays all family member data sorted with current member first.
    // The redesigned page clones rows into .family-members-container.
    // The current live page still uses .family-member-grid-wrapper cards.
    async displayFamilyMember() {
        var spinner = document.getElementById("half-circle-spinner")
        const familyContainer = document.querySelector(
            ".family-members-container",
        )
        if (spinner) spinner.style.display = "block"
        if (familyContainer) familyContainer.classList.add("hide")
        try {
            var familyData = await this.fetchData(
                this.authApiBase,
                "/getAllFamilyData/" + this.memberId,
            )
            console.log("family Data", familyData)
            familyData = this.sortDataBasedOnMemberId(
                familyData || [],
                this.memberId,
            )
            // Memberstack custom fields can arrive after the first session read.
            const currentMember = familyData.find(
                (member) => member && member.memberId == this.memberId,
            )
            if (currentMember && currentMember.accountType) {
                this.accountType = currentMember.accountType
                this.updateAddFamilyButton()
            }
            // Prefer the redesigned template list when that markup is published.
            if (familyContainer) {
                this.hideRowTemplates()
                this.clearLiveFamilyRows(familyContainer)
                familyData.forEach((element) => {
                    const row = this.getFamilyMemberRow(element)
                    if (row) familyContainer.appendChild(row)
                })
                return
            }
            // Live Webflow still renders the previous family cards.
            const familyMemberWrapper = document.querySelector(
                ".family-member-grid-wrapper",
            )
            if (!familyMemberWrapper) {
                console.error("Family member list container was not found")
                return
            }
            familyMemberWrapper.innerHTML = ""
            familyData.forEach((element) => {
                familyMemberWrapper.appendChild(
                    this.getSingleFamilyData(element),
                )
            })
        } finally {
            if (spinner) spinner.style.display = "none"
            if (familyContainer) familyContainer.classList.remove("hide")
        }
    }

    // Sorts the data array to move the target member ID to the front
    sortDataBasedOnMemberId(data, targetId) {
        data.sort((a, b) => {
            if (a.memberId) {
                if (a.memberId === targetId) return -1 // Move target ID to the front
                if (b.memberId === targetId) return 1
                return 0 // Keep other order the same
            }
        })
        return data
    }
    // Converts a date string to MM/DD/YYYY format
    convertDate(dateString) {
        if (dateString) {
            const date = new Date(dateString)
            const month = (date.getMonth() + 1).toString().padStart(2, "0") // Months are 0-based
            const day = date.getDate().toString().padStart(2, "0")
            const year = date.getFullYear()
            return `${month}/${day}/${year}`
        }
    }
    /**
     * Signed-up members have createdOn. Invites do not.
     * CMS itemId is leftover data and is not used as signup state.
     * @param {object} data
     * @returns {string}
     */
    getMemberType(data) {
        if (!data || !data.createdOn) return "invited"
        return "sign-up"
    }
    // Picks parent, student, or invited Webflow template for one member.
    getRowTemplateKey(data) {
        const memberType = this.getMemberType(data)
        if (memberType == "invited") return "invited"
        const accountType = String(data.accountType || "").toLowerCase()
        if (accountType == "student") return "student"
        return "parent"
    }
    getRowTemplate(data) {
        const key = this.getRowTemplateKey(data)
        return document.querySelector(
            '.family-member-row-template[data-member-template="' + key + '"]',
        )
    }
    // Clones a Webflow template row and fills it with member data.
    // Parent and student rows use Edit. An invite with no createdOn uses Delete.
    getFamilyMemberRow(data) {
        const template = this.getRowTemplate(data)
        if (!template) {
            console.error("Family member row template was not found")
            return null
        }
        const memberType = this.getMemberType(data)
        const isInvited = memberType == "invited"
        const canManage =
            String(this.accountType || "").toLowerCase() == "parent" ||
            this.memberId == data.memberId
        var $this = this

        const row = template.cloneNode(true)
        row.classList.remove("hide")
        row.removeAttribute("data-member-template")
        row.style.display = ""
        // Keep Webflow w-node-* ids so grid placement CSS still applies to clones.

        const name = row.querySelector(".family-member-name")
        if (name) {
            name.textContent = [data.firstName, data.lastName]
                .filter(Boolean)
                .join(" ")
        }

        const email = row.querySelector(".family-member-email")
        if (email) email.textContent = data.email || ""

        const pill = row.querySelector(
            ".family-member-pill, .student-pill, .account-not-created-pill",
        )
        if (pill && !isInvited) {
            const accountType = String(data.accountType || "").toLowerCase()
            if (accountType == "student") {
                pill.textContent = "student"
            } else if (accountType == "parent") {
                pill.textContent = "Parent"
            } else if (data.accountType) {
                pill.textContent = data.accountType
            }
        }

        const createdOn = row.querySelector(".family-member-creation-date")
        if (createdOn) {
            // Keep the date node in the grid. Hiding it with display:none collapses the row.
            if (data.createdOn) {
                createdOn.textContent =
                    "Created on: " + this.convertDate(data.createdOn)
                createdOn.style.visibility = ""
            } else {
                createdOn.textContent = ""
                createdOn.style.visibility = "hidden"
            }
        }

        const actionButton = row.querySelector(".edit-btn, .delete-btn, a.new-edit")
        if (!canManage) {
            if (actionButton) actionButton.style.display = "none"
            return row
        }
        if (!actionButton) return row

        actionButton.addEventListener("click", function (event) {
            event.preventDefault()
            event.stopPropagation()
            $this.$editMemberData = data
            if (!isInvited) {
                $this.updateSuppData(data)
                const addFamilyMemberEditModals = document.querySelector(
                    ".add-family-member-edit-modal",
                )
                if (!addFamilyMemberEditModals) return
                addFamilyMemberEditModals.classList.add("show")
                addFamilyMemberEditModals.style.display = "flex"
                return
            }
            $this.openDeleteConfirmModal(data)
        })
        return row
    }
    // Builds one card for the current live family page markup.
    getSingleFamilyData(data) {
        const memberType = this.getMemberType(data)
        const isInvited = memberType == "invited"
        var $this = this
        const familyMemberContainer = this.creEl(
            "div",
            "family-member-vertical-flex-container",
        )

        const nameParagraph = this.creEl("p", "dm-sans bold-text")
        nameParagraph.innerHTML =
            [data.firstName, data.lastName].filter(Boolean).join(" ") + "<br>"
        familyMemberContainer.appendChild(nameParagraph)

        const emailLink = this.creEl("a")
        emailLink.href = "#"
        emailLink.classList.add("any-link")
        const emailParagraph = this.creEl("p", "dm-sans")
        emailParagraph.textContent = data.email || ""
        emailLink.appendChild(emailParagraph)
        familyMemberContainer.appendChild(emailLink)

        const roleParagraph = this.creEl("p", "dm-sans italics")
        roleParagraph.innerHTML = isInvited
            ? "Invited member<br>"
            : (data.accountType || "") + "<br>"
        familyMemberContainer.appendChild(roleParagraph)

        const createdOnParagraph = this.creEl("p", "dm-sans")
        createdOnParagraph.textContent = data.createdOn
            ? "Created On - " + this.convertDate(data.createdOn)
            : "Account not created yet"
        familyMemberContainer.appendChild(createdOnParagraph)

        const canManage =
            String(this.accountType || "").toLowerCase() == "parent" ||
            this.memberId == data.memberId
        if (canManage) {
            const btnColor = isInvited ? "red" : "transparent-red"
            const editButton = this.creEl(
                "a",
                "main-button " + btnColor + " edit-btn w-button",
            )
            editButton.href = "#"
            editButton.textContent = isInvited ? "Delete" : "Edit"
            editButton.addEventListener("click", function (event) {
                event.preventDefault()
                $this.$editMemberData = data
                if (!isInvited) {
                    $this.updateSuppData(data)
                    const addFamilyMemberEditModals = document.querySelector(
                        ".add-family-member-edit-modal",
                    )
                    if (!addFamilyMemberEditModals) return
                    addFamilyMemberEditModals.classList.add("show")
                    addFamilyMemberEditModals.style.display = "flex"
                    return
                }
                $this.openDeleteConfirmModal(data)
            })
            familyMemberContainer.appendChild(editButton)
        } else {
            const emptyEl = this.creEl(
                "a",
                "main-button transparent-red edit-btn w-button visibility-hidden",
            )
            emptyEl.innerHTML = "&nbsp"
            familyMemberContainer.appendChild(emptyEl)
        }
        return familyMemberContainer
    }
    // Opens the Webflow delete confirmation dialog for an invited member.
    openDeleteConfirmModal(data) {
        this.$pendingDeleteMember = data
        const modal = document.querySelector(".delete-family-member-modal")
        if (!modal) {
            this.deleteInvitedMember(data)
            return
        }
        modal.classList.add("show")
        if (typeof modal.showModal === "function" && !modal.open) {
            modal.showModal()
        } else {
            modal.style.display = "flex"
        }
    }
    closeDeleteConfirmModal() {
        const modal = document.querySelector(".delete-family-member-modal")
        this.$pendingDeleteMember = null
        if (!modal) return
        // Close the dialog before hiding it, so its backdrop does not keep blocking the page.
        if (typeof modal.close === "function" && modal.open) {
            modal.close()
        }
        modal.classList.remove("show")
        modal.style.display = "none"
    }
    // Yes confirms deleteInvitedMember. No closes the dialog.
    bindDeleteConfirmModal() {
        const modal = document.querySelector(".delete-family-member-modal")
        if (!modal || modal.dataset.deleteFamilyBound === "true") return
        modal.dataset.deleteFamilyBound = "true"
        var $this = this
        const yesBtn = modal.querySelector(".delete-pop-up-yes")
        const noBtn = modal.querySelector(".delete-pop-up-no")
        if (yesBtn) {
            yesBtn.addEventListener("click", function (event) {
                event.preventDefault()
                const memberData = $this.$pendingDeleteMember
                $this.closeDeleteConfirmModal()
                if (memberData) $this.deleteInvitedMember(memberData)
            })
        }
        if (noBtn) {
            noBtn.addEventListener("click", function (event) {
                event.preventDefault()
                $this.closeDeleteConfirmModal()
            })
        }
    }

    // Updates form fields with student data for supplementary program purchase
    updateSuppData(data) {
        var studentFirstName = document.getElementById("Student-First-Name")
        var studentLastName = document.getElementById("Student-Last-Name")
        var studentEmail = document.getElementById("Student-Email")
        var studentGrade = document.getElementById("Student-Grade")
        var parentPhone = document.getElementById("parent-phone")
        var studentSchool = document.getElementById("Student-School")
        var studentGender = document.getElementById("Student-Gender")
        // Grade and phone come from Mongo profile fields. CMS itemId is unused.
        var accountType = String((data && data.accountType) || "").toLowerCase()
        if (accountType == "parent") {
            if (parentPhone && parentPhone.closest("div")) {
                parentPhone.closest("div").classList.remove("hide")
            }
            if (studentGrade && studentGrade.closest("div")) {
                studentGrade.closest("div").classList.add("hide")
            }
        } else {
            if (parentPhone && parentPhone.closest("div")) {
                parentPhone.closest("div").classList.add("hide")
            }
            if (studentGrade && studentGrade.closest("div")) {
                studentGrade.closest("div").classList.remove("hide")
            }
        }

        if (data != null) {
            if (studentEmail) studentEmail.value = data.email || ""
            if (studentFirstName) studentFirstName.value = data.firstName || ""
            if (studentLastName) studentLastName.value = data.lastName || ""

            var grade = data.studentGrade || data.grade || ""
            if (studentGrade && grade) studentGrade.value = grade
            var phone = data.parentPhoneNumber || data.phoneNumber || ""
            if (parentPhone && phone) parentPhone.value = phone
        }
    }

    // Stops the modal's own submit and sends addParentEmail with the login token.
    bindAddFamilyForm() {
        const modal = document.getElementById("add-family-member-modal")
        if (!modal || modal.dataset.addFamilyBound === "true") return
        modal.dataset.addFamilyBound = "true"
        var $this = this
        modal.addEventListener(
            "click",
            function (event) {
                const button = event.target.closest("a, button, input")
                if (!button || !modal.contains(button)) return
                const label = (button.value || button.textContent || "")
                    .replace(/\s+/g, " ")
                    .trim()
                    .toLowerCase()
                if (label !== "submit") return
                event.preventDefault()
                event.stopPropagation()
                $this.submitAddFamilyMember(modal, button)
            },
            true,
        )
    }
    // Text inputs in the add modal, excluding buttons.
    addFamilyInputs(modal) {
        return Array.from(modal.querySelectorAll("input")).filter(function (input) {
            const type = (input.type || "text").toLowerCase()
            return (
                type !== "hidden" &&
                type !== "submit" &&
                type !== "button" &&
                type !== "checkbox"
            )
        })
    }
    // Short label next to one input. Ignores a label that wraps the whole form.
    addFamilyLabel(input) {
        let text = ""
        if (input.labels && input.labels[0]) {
            text = input.labels[0].textContent || ""
        }
        if (!text.trim() || text.trim().length > 40) {
            const prev = input.previousElementSibling
            if (prev) text = prev.textContent || ""
        }
        if (!text.trim() || text.trim().length > 40) {
            const parent = input.parentElement
            const label = parent
                ? parent.querySelector("label")
                : null
            if (label && !label.contains(input)) text = label.textContent || ""
        }
        if (!text.trim() || text.trim().length > 40) {
            text = [
                input.id,
                input.name,
                input.placeholder,
                input.getAttribute("aria-label") || "",
            ].join(" ")
        }
        return text.replace(/\s+/g, " ").trim().toLowerCase()
    }
    // Reads First Name, Last Name, or Email. Email prefers the box that holds an address.
    addFamilyField(modal, kind) {
        const inputs = this.addFamilyInputs(modal)
        const emailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
        const emailInput =
            inputs.find(function (input) {
                return emailLike.test(input.value.trim())
            }) ||
            inputs.find(function (input) {
                return (input.type || "").toLowerCase() === "email"
            }) ||
            inputs.find(function (input) {
                const label = this.addFamilyLabel(input)
                return (
                    label === "email" ||
                    label === "email address" ||
                    label === "e-mail"
                )
            }, this) ||
            inputs[2] ||
            null
        if (kind === "email") return emailInput
        const named = inputs.filter(function (input) {
            return input !== emailInput
        })
        const want = kind === "last" ? "last name" : "first name"
        const byLabel = named.find(function (input) {
            return this.addFamilyLabel(input).indexOf(want) === 0
        }, this)
        if (byLabel) return byLabel
        return kind === "last" ? named[1] || null : named[0] || null
    }
    async submitAddFamilyMember(modal, button) {
        if (this.$addFamilyPending) return
        const firstInput = this.addFamilyField(modal, "first")
        const lastInput = this.addFamilyField(modal, "last")
        const emailInput = this.addFamilyField(modal, "email")
        const firstName = firstInput ? firstInput.value.trim() : ""
        const lastName = lastInput ? lastInput.value.trim() : ""
        const emailId = emailInput ? emailInput.value.trim() : ""
        if (!firstName || !lastName || !emailId) {
            alert("Enter first name, last name, and email")
            return
        }
        const namePattern = /^[\p{L}]+(?:[ '\-][\p{L}]+)*$/u
        if (!namePattern.test(firstName) || !namePattern.test(lastName)) {
            alert("Enter a valid first and last name")
            return
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailId)) {
            alert("Enter a valid email")
            return
        }
        const originalLabel = button.innerHTML || button.value
        this.$addFamilyPending = true
        button.classList.add("disabled")
        button.style.pointerEvents = "none"
        if (button.tagName === "INPUT") button.value = "Processing..."
        else button.innerHTML = "Processing..."
        var $this = this
        try {
            if (!window.NSDAuth || !window.NSDAuth.authFetch) {
                throw new Error("Login token is not available")
            }
            const response = await NSDAuth.authFetch(
                this.authApiBase + "/addParentEmail",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        firstName: firstName,
                        lastName: lastName,
                        emailId: emailId,
                        memberId: this.memberId,
                    }),
                },
            )
            const responseText = await response.text()
            let message = responseText
            try {
                const parsed = JSON.parse(responseText)
                if (typeof parsed === "string") message = parsed
                else if (parsed && (parsed.message || parsed.error)) {
                    message = parsed.message || parsed.error
                }
            } catch (error) {
                message = responseText
            }
            if (!response.ok) {
                alert(message || "Unable to add family member")
                return
            }
            if (firstInput) firstInput.value = ""
            if (lastInput) lastInput.value = ""
            if (emailInput) emailInput.value = ""
            this.closeModal(modal)
            alert(message || "Family member added")
            this.displayFamilyMember()
        } catch (error) {
            console.error("addParentEmail failed:", error)
            alert("Unable to add family member")
        } finally {
            $this.$addFamilyPending = false
            button.classList.remove("disabled")
            button.style.pointerEvents = "auto"
            if (button.tagName === "INPUT") button.value = originalLabel
            else button.innerHTML = originalLabel
        }
    }
    // Sets up event handlers for editing member information and manages add family member button visibility
    handleEditMember() {
        var $this = this
        const editMemberBtn = document.getElementById("editMemberBtn")
        if (editMemberBtn) {
            editMemberBtn.addEventListener("click", function () {
                $this.editMemberInfo($this.$editMemberData)
            })
        }
        this.updateAddFamilyButton()
    }
    // Show Add family member for parents and hide it for every other account.
    updateAddFamilyButton() {
        let addFamilyMember = document.getElementById("add-family-member-btn")
        if (!addFamilyMember) return
        const isParent =
            String(this.accountType || "").toLowerCase() == "parent"
        addFamilyMember.style.display = isParent ? "" : "none"
    }
    // Opens the add modal and closes add/edit/delete modals from Webflow close links.
    bindFamilyModals() {
        if (this.$familyModalsBound) return
        this.$familyModalsBound = true
        var $this = this
        const addFamilyMemberModal = document.getElementById(
            "add-family-member-modal",
        )
        const addFamilyMemberButton = document.getElementById(
            "add-family-member-btn",
        )
        if (addFamilyMemberButton && addFamilyMemberModal) {
            addFamilyMemberButton.addEventListener("click", function (event) {
                event.preventDefault()
                addFamilyMemberModal.classList.add("show")
                addFamilyMemberModal.style.display = "flex"
            })
        }
        document
            .querySelectorAll(".upsell-close-link")
            .forEach(function (closeLink) {
                closeLink.addEventListener("click", function (event) {
                    event.preventDefault()
                    // Yes reads the saved person before it closes. Skip this clear.
                    if (event.target.closest(".delete-pop-up-yes")) return
                    $this.closeModal(addFamilyMemberModal)
                    document
                        .querySelectorAll(".add-family-member-edit-modal")
                        .forEach(function (modal) {
                            $this.closeModal(modal)
                        })
                    $this.closeDeleteConfirmModal()
                })
            })
    }
    // Closes the specified modal by removing show class and hiding it
    closeModal(modal) {
        if (modal) {
            modal.classList.remove("show")
            modal.style.display = "none"
        }
    }
    // Resets the Save button after the update request finishes
    resetEditMemberBtn() {
        const editMemberBtn = document.getElementById("editMemberBtn")
        if (!editMemberBtn) return
        editMemberBtn.innerHTML = "Save"
        editMemberBtn.classList.remove("disabled")
        editMemberBtn.style.pointerEvents = "auto"
    }
    // Sends updated member information to the API and refreshes the family member display
    editMemberInfo(memberData) {
        var $this = this
        var studentFirstName = document.getElementById("Student-First-Name")
        var studentLastName = document.getElementById("Student-Last-Name")
        var studentEmail = document.getElementById("Student-Email")
        var studentGrade = document.getElementById("Student-Grade")
        var parentPhone = document.getElementById("parent-phone")
        var firstName = studentFirstName ? studentFirstName.value.trim() : ""
        var lastName = studentLastName ? studentLastName.value.trim() : ""
        var emailId = studentEmail ? studentEmail.value.trim() : ""
        if (!firstName || !lastName || !emailId) {
            alert("Enter first name, last name, and email")
            return
        }
        const namePattern = /^[\p{L}]+(?:[ '\-][\p{L}]+)*$/u
        if (!namePattern.test(firstName) || !namePattern.test(lastName)) {
            alert("Enter a valid first and last name")
            return
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailId)) {
            alert("Enter a valid email")
            return
        }
        var editMemberBtn = document.getElementById("editMemberBtn")
        if (editMemberBtn) {
            editMemberBtn.innerHTML = "Processing..."
            editMemberBtn.classList.add("disabled")
            editMemberBtn.style.pointerEvents = "none"
        }
        var data = {
            leadId: memberData.id ? memberData.id : "",
            newEmailId: emailId,
            newFirstName: firstName,
            newLastName: lastName,
            newPhoneNo: parentPhone ? parentPhone.value : "",
            newGrade: studentGrade ? studentGrade.value : ""
        }
        console.log("data", data)
        var xhr = new XMLHttpRequest()
        xhr.open("POST", this.authApiBase + "/updateMemberStack", true)
        xhr.withCredentials = false
        // Dual-auth endpoint: send member Bearer token (admin path uses x-admin-key)
        NSDAuth.authorizeXhr(xhr)
            .then(function () {
                xhr.send(JSON.stringify(data))
            })
            .catch(function (err) {
                console.error("updateMemberStack auth failed:", err)
                $this.resetEditMemberBtn()
            })
        xhr.onload = function () {
            var message = xhr.responseText
            try {
                var parsed = JSON.parse(xhr.responseText)
                if (typeof parsed === "string") message = parsed
                else if (parsed && (parsed.error || parsed.message)) {
                    message = parsed.error || parsed.message
                }
            } catch (error) {
                message = xhr.responseText
            }
            if (xhr.status !== 200) {
                alert(message || "Unable to update family member")
                $this.resetEditMemberBtn()
                return
            }
            const addFamilyMemberEditModals = document.querySelector(
                ".add-family-member-edit-modal",
            )
            $this.closeModal(addFamilyMemberEditModals)
            $this.resetEditMemberBtn()
            $this.displayFamilyMember()
        }
        xhr.onerror = function () {
            console.log("Network error while updating family member")
            $this.resetEditMemberBtn()
        }
    }
    // Deletes an invited member from the system via API call, then refreshes the list.
    async deleteInvitedMember(memberData) {
        if (!memberData || !memberData.email) return
        if (this.$deleteFamilyPending) return
        this.$deleteFamilyPending = true
        try {
            if (!window.NSDAuth || !window.NSDAuth.authFetch) {
                throw new Error("Login token is not available")
            }
            const response = await NSDAuth.authFetch(
                this.authApiBase +
                    "/deleteInvitedMember/" +
                    memberData.email,
                {
                    method: "DELETE",
                    cache: "no-store",
                },
            )
            const responseText = await response.text()
            let message = responseText
            try {
                const parsed = JSON.parse(responseText)
                if (typeof parsed === "string") message = parsed
                else if (parsed && (parsed.message || parsed.error)) {
                    message = parsed.message || parsed.error
                }
                console.log(responseText, parsed)
            } catch (error) {
                console.log(responseText)
            }
            if (!response.ok) {
                alert(message || "Unable to delete family member")
                return
            }
            await this.displayFamilyMember()
        } catch (error) {
            console.error("deleteInvitedMember failed:", error)
            alert("Unable to delete family member")
        } finally {
            this.$deleteFamilyPending = false
        }
    }
}

/**
 * Start the family member page from the current Memberstack session.
 * Uses NSDAuth.getMember(), which reads Memberstack 2.0 and falls back to 1.0.
 */
document.addEventListener("DOMContentLoaded", async function () {
    // Family pages need the logged-in member id and account type.
    if (!window.NSDAuth || typeof window.NSDAuth.getMember !== "function") {
        console.error("Memberstack data is required for family members")
        return
    }
    const member = await window.NSDAuth.getMember()
    if (!member || !member.id) {
        window.location.replace("/log-in")
        return
    }
    new FamilyMember({
        memberId: member.id,
        accountType: member.accountType,
    })
})

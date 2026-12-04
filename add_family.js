/*
Purpose: Loader for the family member grid that fetches household profiles, sorts them, and wires edit actions.

Brief Logic: Fetches family member data from API endpoint and sorts it with current member first. On the redesigned page, renders Parent, student, and account-not-created rows. Edit and delete still use the existing modal and APIs. Add sends addParentEmail with the member login token.

Are there any dependent JS files: nsd-auth.js (Bearer token for protected API)
*/
var AUTH_API_BASE = window.NSD_API.AUTH_API_BASE
class FamilyMember {
    $editMemberData = []
    // Initializes the FamilyMember instance with provided data and sets up family member display
    constructor(data) {
        this.memberId = data.memberId
        this.authApiBase = AUTH_API_BASE
        this.accountType = data.accountType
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
    /**
     * Creates a DOM element with optional class and id attributes
     * @param name - HTML element name
     * @param className - HTML element class attribute
     * @param idName - HTML element id attribute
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
    // The redesigned page renders rows inside .family-members-container.
    // A page that still uses .family-member-grid-wrapper keeps the previous cards.
    async displayFamilyMember() {
        var spinner = document.getElementById("half-circle-spinner")
        if (spinner) spinner.style.display = "block"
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
            const familyContainer = document.querySelector(
                ".family-members-container",
            )
            if (familyContainer) {
                familyContainer
                    .querySelectorAll(".edit-family-member-container")
                    .forEach((row) => row.remove())
                familyData.forEach((element) => {
                    familyContainer.appendChild(this.getFamilyMemberRow(element))
                })
                return
            }
            const FamilyMemberWrapper = document.querySelector(
                ".family-member-grid-wrapper",
            )
            if (!FamilyMemberWrapper) {
                console.error("Family member list container was not found")
                return
            }
            FamilyMemberWrapper.innerHTML = ""
            familyData.forEach((element) => {
                let singleFamily = this.getSingleFamilyData(element)
                FamilyMemberWrapper.appendChild(singleFamily)
            })
        } finally {
            if (spinner) spinner.style.display = "none"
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
    // Determines the member type based on createdOn and itemId properties
    getMemberType(data) {
        let memberType = "sign-up"
        if (!data.createdOn) {
            memberType = "invited"
        } else if (!data.itemId) {
            memberType = "not-sign-up"
        }
        return memberType
    }
    // Creates and returns a DOM element representing a single family member card
    getSingleFamilyData(data) {
        const memberType = this.getMemberType(data)
        var $this = this
        const familyMemberContainer = this.creEl(
            "div",
            "family-member-vertical-flex-container",
        )

        const nameParagraph = this.creEl("p", "dm-sans bold-text")
        nameParagraph.innerHTML = data.firstName + " " + data.lastName + "<br>"
        familyMemberContainer.appendChild(nameParagraph)

        const emailLink = this.creEl("a")
        emailLink.href = "#"
        emailLink.classList.add("any-link")
        const emailParagraph = this.creEl("p", "dm-sans")
        emailParagraph.textContent = data.email
        emailLink.appendChild(emailParagraph)
        familyMemberContainer.appendChild(emailLink)

        const roleParagraph = this.creEl("p", "dm-sans italics")
        roleParagraph.innerHTML =
            memberType != "invited"
                ? data.accountType
                : "Invited member" + "<br>"
        familyMemberContainer.appendChild(roleParagraph)

        const accountNotCreatedClass = !data.memberId
            ? "account-not-created"
            : ""
        const createdOnParagraph = this.creEl(
            "p",
            "dm-sans " + accountNotCreatedClass,
        )
        createdOnParagraph.textContent =
            memberType == "sign-up"
                ? "Created On - " + this.convertDate(data.createdOn)
                : "Account not created yet"
        familyMemberContainer.appendChild(createdOnParagraph)

        if (this.accountType == "parent" || this.memberId == data.memberId) {
            const btn_color =
                memberType != "invited" ? "transparent-red" : "red"
            const editButton = this.creEl(
                "a",
                "main-button " + btn_color + " edit-btn w-button",
            )
            editButton.href = "#"
            editButton.textContent = memberType != "invited" ? "Edit" : "Delete"
            editButton.addEventListener("click", function (event) {
                $this.$editMemberData = data
                if (memberType != "invited") {
                    $this.updateSuppData(data)
                    const addFamilyMemberEditModals = document.querySelector(
                        ".add-family-member-edit-modal",
                    )
                    addFamilyMemberEditModals.classList.add("show")
                    addFamilyMemberEditModals.style.display = "flex"
                } else {
                    editButton.innerHTML = "Processing..."
                    $this.deleteInvitedMember(data)
                    event.preventDefault()
                }
            })
            familyMemberContainer.appendChild(editButton)
        } else {
            let emptyEl = this.creEl(
                "a",
                "main-button transparent-red edit-btn w-button visibility-hidden",
            )
            emptyEl.innerHTML = "&nbsp"
            familyMemberContainer.appendChild(emptyEl)
        }
        // return the constructed element to parent container
        return familyMemberContainer
    }

    // Builds one row for the redesigned family list.
    // Parent and student rows use Edit. An invite with no createdOn uses Delete.
    getFamilyMemberRow(data) {
        const memberType = this.getMemberType(data)
        const isInvited = memberType == "invited"
        const accountType = String(data.accountType || "").toLowerCase()
        var $this = this
        const row = this.creEl("div", "edit-family-member-container")

        let detailsClass = "family-member-details"
        let pillClass = "family-member-pill"
        let pillText = "Parent"
        if (isInvited) {
            // Class name matches the Webflow markup, including its spelling.
            detailsClass = "delete-family-member-conatiner"
            pillClass = "account-not-created-pill"
            pillText = "account not created"
        } else if (accountType == "student") {
            detailsClass = "edit-student-container"
            pillClass = "student-pill"
            pillText = "student"
        } else if (accountType != "parent") {
            pillText = data.accountType || ""
        }

        const details = this.creEl("div", detailsClass)
        const nameContainer = this.creEl("div", "family-member-name-container")
        const name = this.creEl("p", "family-member-name")
        name.textContent = [data.firstName, data.lastName]
            .filter(Boolean)
            .join(" ")
        const pill = this.creEl("p", pillClass)
        pill.textContent = pillText
        nameContainer.appendChild(name)
        nameContainer.appendChild(pill)

        const email = this.creEl("p", "family-member-email")
        email.textContent = data.email || ""
        details.appendChild(nameContainer)
        details.appendChild(email)

        const createdOn = this.creEl("p", "family-member-creation-date")
        if (data.createdOn) {
            createdOn.textContent = "Created on: " + this.convertDate(data.createdOn)
        }
        row.appendChild(details)
        row.appendChild(createdOn)

        if (this.accountType == "parent" || this.memberId == data.memberId) {
            const buttonClass = isInvited
                ? "main-button transparent-red edit-btn new-edit delete-btn w-button"
                : "main-button transparent-red edit-btn new-edit w-button"
            const actionButton = this.creEl("a", buttonClass)
            actionButton.href = "#"
            actionButton.textContent = isInvited ? "Delete" : "Edit"
            actionButton.addEventListener("click", function (event) {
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
                } else {
                    actionButton.innerHTML = "Processing..."
                    $this.deleteInvitedMember(data)
                }
            })
            row.appendChild(actionButton)
        }
        return row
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
        if (data.accountType == "parent") {
            parentPhone.closest("div").classList.remove("hide")
            studentGrade.closest("div").classList.add("hide")
        } else {
            parentPhone.closest("div").classList.add("hide")
            studentGrade.closest("div").classList.remove("hide")
            if (!data.itemId) {
                studentGrade.closest("div").classList.add("hide")
            } else {
                studentGrade.closest("div").classList.remove("hide")
            }
        }

        if (data != null) {
            studentEmail.value = data.email
            studentFirstName.value = data.firstName
            studentLastName.value = data.lastName

            if (data.studentGrade) {
                studentGrade.value = data.studentGrade
            }
            if (data.parentPhoneNumber) {
                parentPhone.value = data.parentPhoneNumber
            }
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
        editMemberBtn.addEventListener("click", function () {
            editMemberBtn.innerHTML = "Processing..."
            editMemberBtn.classList.add("disabled")
            editMemberBtn.style.pointerEvents = "none"
            $this.editMemberInfo($this.$editMemberData)
        })
        //only parent can invite the member
        if ($this.accountType != "parent") {
            let addFamilyMember = document.getElementById(
                "add-family-member-btn",
            )
            if (addFamilyMember) addFamilyMember.style.display = "none"
        }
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
        var data = {
            leadId: memberData.id ? memberData.id : "",
            newEmailId: studentEmail.value,
            newFirstName: studentFirstName.value,
            newLastName: studentLastName.value,
            newPhoneNo: parentPhone.value,
            newGrade: studentGrade.value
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
            if (xhr.status !== 200) {
                console.log("Error", xhr.statusText)
                $this.resetEditMemberBtn()
                return
            }
            try {
                let responseText = JSON.parse(xhr.responseText)
                console.log(xhr.responseText, responseText)
            } catch (error) {
                console.log("Error parsing response", error)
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
    // Deletes an invited member from the system via API call
    deleteInvitedMember(memberData) {
        var $this = this
        var xhr = new XMLHttpRequest()
        var $this = this
        xhr.open(
            "DELETE",
            this.authApiBase + "/deleteInvitedMember/" + memberData.email,
            true,
        )
        xhr.withCredentials = false
        NSDAuth.authorizeXhr(xhr)
            .then(function () {
                xhr.send()
            })
            .catch(function (err) {
                console.error("deleteInvitedMember auth failed:", err)
            })
        xhr.onload = function () {
            let responseText = JSON.parse(xhr.responseText)
            console.log(xhr.responseText, responseText)
            $this.displayFamilyMember()
        }
    }
}

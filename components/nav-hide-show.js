function setHidden(el, hidden) {
  if (!el) return
  el.classList.toggle("hide", hidden)
}

function syncNavVisibility() {
  const mainNav = document.getElementById("main-nav-bar")
  const newNav = document.getElementById("sec-nav")
  const pageFooter = document.getElementById("page-footer")

  // ?hideNav=true swaps to the alternate nav and hides the footer
  const showNewNav =
    new URLSearchParams(window.location.search).get("hideNav") === "true"

  setHidden(mainNav, showNewNav)
  setHidden(newNav, !showNewNav)
  setHidden(pageFooter, showNewNav)
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", syncNavVisibility)
} else {
  syncNavVisibility()
}

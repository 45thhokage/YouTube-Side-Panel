/**
 * tab-bar.js — Build / rebuild the sidebar tab bar from prefs
 *
 * Creates the outer tab bar shell (nav arrows + scroll strip) and
 * rebuilds chip buttons whenever tab order or visibility changes.
 */
(function () {
  "use strict";

  var YTSP = window.YTSP;
  var state = YTSP.state;
  var dom = YTSP.dom;

  var scrollWired = false;

  /** The name a chip shows (TAB_LABELS owns the spelling). */
  function chipLabel(tab) {
    return typeof YTSP.tabLabel === "function" ? YTSP.tabLabel(tab) : tab;
  }

  function makeChip(tab) {
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = chipLabel(tab);
    button.dataset.tab = tab;
    button.addEventListener("click", function () {
      YTSP.switchTab(tab);
    });
    return button;
  }

  /** Does the strip already hold exactly these chips, in this order? */
  function chipsMatch(visible) {
    if (!dom.tabScroll || dom.tabScroll.children.length !== visible.length) return false;
    for (var i = 0; i < visible.length; i++) {
      var chip = dom.tabScroll.children[i];
      if (!chip || chip.dataset.tab !== visible[i]) return false;
    }
    return true;
  }

  function ensureShell() {
    if (dom.tabBar) return;

    dom.tabBar = document.createElement("div");
    dom.tabBar.id = "ytsp-tab-bar";

    dom.tabNavLeft = document.createElement("button");
    dom.tabNavLeft.type = "button";
    dom.tabNavLeft.className = "ytsp-tab-nav ytsp-tab-nav-left";
    dom.tabNavLeft.setAttribute("aria-label", "Scroll tabs left");
    dom.tabNavLeft.innerHTML = "&#8249;";

    dom.tabScroll = document.createElement("div");
    dom.tabScroll.id = "ytsp-tab-scroll";

    dom.tabNavRight = document.createElement("button");
    dom.tabNavRight.type = "button";
    dom.tabNavRight.className = "ytsp-tab-nav ytsp-tab-nav-right";
    dom.tabNavRight.setAttribute("aria-label", "Scroll tabs right");
    dom.tabNavRight.innerHTML = "&#8250;";

    dom.tabBar.appendChild(dom.tabNavLeft);
    dom.tabBar.appendChild(dom.tabScroll);
    dom.tabBar.appendChild(dom.tabNavRight);
  }

  /**
   * Recreate tab chips from getVisibleTabs(). Safe to call repeatedly.
   */
  YTSP.rebuildTabBar = function () {
    ensureShell();
    if (!dom.tabScroll) return;

    var visible = typeof YTSP.getVisibleTabs === "function"
      ? YTSP.getVisibleTabs()
      : YTSP.constants.TABS.slice();

    if (!visible.length) {
      visible = [YTSP.constants.TABS[0]];
    }

    /*
     * Reuse the chips that are already there.  A layout pass runs for many
     * reasons — a channel layout landing, prefs reloading — and
     * blowing the row away each time replaced the chip under the user's
     * pointer: the hover state dropped, a click in flight landed on a node that
     * no longer existed, and because an emptied scroller forgets where it was,
     * the whole row snapped back to the left.  That is what made a row that
     * overflows flicker and swallow clicks.  So the
     * row is only rebuilt when the set or the order really changed, and the
     * scroll position survives either way.
     */
    var reuse = chipsMatch(visible);
    var scrollLeft = typeof dom.tabScroll.scrollLeft === "number" ? dom.tabScroll.scrollLeft : 0;

    if (!reuse) {
      while (dom.tabScroll.firstChild) {
        dom.tabScroll.removeChild(dom.tabScroll.firstChild);
      }
    }

    var buttons = {};
    visible.forEach(function (tab, index) {
      var button = reuse ? dom.tabScroll.children[index] : null;
      if (!button) button = makeChip(tab);
      // A label can change without the set changing (TAB_LABELS).
      var label = chipLabel(tab);
      if (button.textContent !== label) button.textContent = label;
      button.classList.toggle("active", tab === state.activeTab);
      if (!reuse) dom.tabScroll.appendChild(button);
      buttons[tab] = button;
    });
    dom.tabBtns = buttons;

    if (!reuse && scrollLeft) dom.tabScroll.scrollLeft = scrollLeft;

    if (!scrollWired && typeof YTSP.setupTabBarScroll === "function") {
      YTSP.setupTabBarScroll();
      scrollWired = true;
    } else if (typeof YTSP.updateTabBarScroll === "function") {
      requestAnimationFrame(YTSP.updateTabBarScroll);
    }
  };

  /**
   * Initial shell + chips (called once from createUI).
   */
  YTSP.createTabBar = function () {
    ensureShell();
    YTSP.rebuildTabBar();
    return dom.tabBar;
  };

})();

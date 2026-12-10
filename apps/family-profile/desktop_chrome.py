"""Native window controls for the shared Family Profile viewer."""

import json

import AppKit
import objc


OPEN_GEDCOM = "Open GEDCOM…"
BUNDLED_TREE = "Bundled Family Tree"
OPEN_ITEM = "OpenGEDCOM"
TAB_INSET = 12
VIEWS = (
    ("Overview", "profile-tab"),
    ("People", "names-tab"),
    ("Analytics", "analytics-tab"),
    ("Data Coverage", "coverage-tab"),
    ("Extraction Planner", "planner-tab"),
    ("Geography", "geography-tab"),
    ("Relationship Graph", "graph-tab"),
    ("Circular Tree", "circular-tab"),
    ("Generation Layers", "layers-tab"),
    ("Surname Stream", "stream-tab"),
)


class DesktopChrome(AppKit.NSObject, protocols=[objc.protocolNamed("NSToolbarDelegate")]):
    @objc.python_method
    def attach(self, window, open_gedcom):
        self.open_gedcom = open_gedcom
        self.webview = window.contentView()
        self.install_tabs(window)

        toolbar = AppKit.NSToolbar.alloc().initWithIdentifier_("FamilyProfileToolbar")
        toolbar.setDelegate_(self)
        toolbar.setDisplayMode_(AppKit.NSToolbarDisplayModeIconOnly)
        window.setToolbarStyle_(AppKit.NSWindowToolbarStyleUnified)
        window.setToolbar_(toolbar)
        window.makeFirstResponder_(self.webview)

        file_menu = AppKit.NSApp.mainMenu().itemWithTitle_("File").submenu()
        file_menu.itemWithTitle_(OPEN_GEDCOM).setKeyEquivalent_("o")

    @objc.python_method
    def install_tabs(self, window):
        self.tabs = AppKit.NSSegmentedControl.segmentedControlWithLabels_trackingMode_target_action_(
            [label for label, _ in VIEWS], AppKit.NSSegmentSwitchTrackingSelectOne, self, "changeView:"
        )
        self.tabs.setSegmentStyle_(AppKit.NSSegmentStyleRounded)
        self.tabs.setSelectedSegment_(0)
        self.tabs.setAccessibilityLabel_("Family views")
        minimum = window.minSize()
        required_width = self.tabs.fittingSize().width + 2 * TAB_INSET
        window.setMinSize_(AppKit.NSMakeSize(max(minimum.width, required_width), minimum.height))

        divider = AppKit.NSBox.alloc().init()
        divider.setBoxType_(AppKit.NSBoxSeparator)
        content = AppKit.NSView.alloc().initWithFrame_(self.webview.frame())
        window.setContentView_(content)
        for view in (self.tabs, divider, self.webview):
            view.setTranslatesAutoresizingMaskIntoConstraints_(False)
            content.addSubview_(view)

        AppKit.NSLayoutConstraint.activateConstraints_([
            self.tabs.topAnchor().constraintEqualToAnchor_constant_(content.topAnchor(), 8),
            self.tabs.leadingAnchor().constraintEqualToAnchor_constant_(content.leadingAnchor(), TAB_INSET),
            self.tabs.trailingAnchor().constraintLessThanOrEqualToAnchor_constant_(content.trailingAnchor(), -TAB_INSET),
            divider.topAnchor().constraintEqualToAnchor_constant_(self.tabs.bottomAnchor(), 8),
            divider.leadingAnchor().constraintEqualToAnchor_(content.leadingAnchor()),
            divider.trailingAnchor().constraintEqualToAnchor_(content.trailingAnchor()),
            self.webview.topAnchor().constraintEqualToAnchor_(divider.bottomAnchor()),
            self.webview.leadingAnchor().constraintEqualToAnchor_(content.leadingAnchor()),
            self.webview.trailingAnchor().constraintEqualToAnchor_(content.trailingAnchor()),
            self.webview.bottomAnchor().constraintEqualToAnchor_(content.bottomAnchor()),
        ])

    @objc.python_method
    def show_selected_view(self):
        tab = json.dumps(VIEWS[self.tabs.selectedSegment()][1])
        self.webview.evaluateJavaScript_completionHandler_(f"window.showProfileView?.({tab})", None)

    @objc.python_method
    def select_people_tab(self):
        people_index = next(index for index, (_, tab) in enumerate(VIEWS) if tab == "names-tab")
        self.tabs.setSelectedSegment_(people_index)

    def changeView_(self, sender):
        self.show_selected_view()

    def toolbarDefaultItemIdentifiers_(self, toolbar):
        return [AppKit.NSToolbarFlexibleSpaceItemIdentifier, OPEN_ITEM]

    def toolbarAllowedItemIdentifiers_(self, toolbar):
        return self.toolbarDefaultItemIdentifiers_(toolbar)

    def toolbar_itemForItemIdentifier_willBeInsertedIntoToolbar_(self, toolbar, identifier, inserted):
        if identifier != OPEN_ITEM:
            return None
        item = AppKit.NSToolbarItem.alloc().initWithItemIdentifier_(identifier)
        item.setLabel_(OPEN_GEDCOM)
        item.setToolTip_(OPEN_GEDCOM)
        item.setImage_(AppKit.NSImage.imageWithSystemSymbolName_accessibilityDescription_("folder", OPEN_GEDCOM))
        item.setTarget_(self)
        item.setAction_("openGEDCOM:")
        return item

    def openGEDCOM_(self, sender):
        self.open_gedcom()

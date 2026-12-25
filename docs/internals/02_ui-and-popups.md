# UI and popups

Approved appearance, settings, contrast, and cross-window interaction rules for PotPlayerChat's Chat Deck interface. Read this before changing UI layout, themes, settings, or popup windows.

The transcript is the primary surface; playback synchronization, instance recovery, and virtualized message rendering remain independent of the appearance layer.

## Approved appearance

- **Layouts**: **Streamlined** combines instance tabs and actions in one toolbar, with a compact status strip below the toolbar only while reading earlier messages. The strip shows Return to playback and the current playback time; clicking the time exposes offset adjustment. The recording title appears only in its tab; recording tabs share the remaining width while Main and actions keep their compact size. **Comfort** separates controls and adds spacing between messages. Both layouts hide the status strip while following playback.
- **Typography and media scale**: Both layouts use 17.5px chat text, 14.5px timestamps, 24px badges, and 40px emotes at the default 16px root, expressed in `rem` so they scale together. Badges and cheers use centered inline alignment with cheer amounts centered beside their icons; regular emote bottoms align with the normal text baseline. Both keep 2px gaps, and these proportions also apply to Search and profile transcripts. Inline preview images are centered within the message width.
- **Palettes and chrome**: Graphite, Blue, and Lavender are independent palette choices; the default is **Streamlined + Blue**. An available update adds an **Update** control before the actions, showing download progress, then **Restart**. Use Segoe UI, restrained separators, compact controls with 4px corners, and visible keyboard focus. Native windows retain their normal frames.
- **Tokens and responsive widths**: Shared CSS tokens live in the renderer's base stylesheet. Layout and palette apply to the document root; message components use density tokens rather than fixed dimensions. All screens must remain usable at 360, 420, and 600 pixels wide. Settings, Search, and profile headers stay compact while their contents scroll. The profile message count sits immediately beside its history label.

## Settings and cross-window behavior

- The config store persists `interface.layout`, `interface.palette`, and `interface.previewMode`. Existing unrelated preferences and per-video offsets must survive migration.
- Defaults are cloned before hydration and reset. Saving is disabled until hydration completes; cross-window appearance notifications update open renderers without writing the notification back to storage.
- Settings categories are **Appearance**, **Chat**, **Previews**, **Search**, **Advanced**, and **Maintenance**, preserving existing fields and units. Changes save immediately; app-cache clearing and seen/clicked-URL clearing remain separate operations.

## Username contrast

- **Improve username contrast** is enabled by default under Appearance and updates all open windows.
- Sender names, mentions, action text, and profile names keep their exact source color when it already has at least 3:1 contrast on the normal chat and profile-header backgrounds. Hover and first-message highlights do not trigger recoloring of already-visible names.
- Only colors below 3:1 are brightened toward 4.5:1 across the active palette's normal, hovered, and first-message backgrounds.
- The renderer caches corrections without mutating stored Twitch colors; disabling the preference restores the source colors.

## Navigation and previews

- Normal username activation opens the profile window; Alt activation searches the bare username. Search and profile windows carry their source recording and message context.
- Returning to a historical message does not seek PotPlayer: chat displays that history until Return to playback is activated.
- Twitch replies and single-message deletion notices link to the original chat message by ID. Search and profile references return to that message in the main chat; an unavailable original shows a message beside the reference.
- **Original hover** is the default preview mode: it follows the pointer, honors placement and sticky preferences, and contains no action or close buttons. **Larger on click** opens independent, non-modal native preview windows; Control activation opens them in either mode when previews are enabled. Inline-image click preferences remain separate.
- Preview windows use the same one-time popup context registry as Search and profiles. Only exact packaged or development renderer routes are allowed; lifetime belongs to the source window. Closing a preview restores its trigger focus when the trigger still exists.
- Expanded links provide **Open link**, **Copy link**, and **SauceNAO**. Copy retains the original URL. SauceNAO encodes the HTTP(S) thumbnail URL and is disabled without one. Retry refreshes only that URL's metadata/cache entry. Tooltip markup continues through the existing sanitizer.

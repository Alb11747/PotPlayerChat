# Transcript and search

Virtualization, Pretext height estimation, Chromium scroll anchoring, and Search/preview loading invariants. Read this before changing `MessageTranscript`, `chat-dom.ts`, `vlist.ts`, or the Search/profile windows.

## Virtual transcript and Pretext estimation

- Main chat, Search, and profile history share one virtual transcript. Pretext prepares text once and estimates mixed text/media row heights; native DOM measurements remain authoritative for wrapping, selection, and interactions.
- Rows are keyed by message identity, with one viewport of overscan on each side. Prepared text and decoded media dimensions survive row recycling.
- Unknown rows initially reserve 48px. Pretext refinement prioritizes the viewport and navigation target, then works through history in batches of at most 64 messages or 4ms, yielding after paint between batches. Published batches update only their changed rows. Asset notifications invalidate dependent messages or channels; data and layout changes cancel obsolete work. Estimates must never synchronously parse the full history or displace a valid DOM measurement.
- Initial mounting renders the viewport before adding overscan after a paint. Large dataset replacement prepares dependency indexes, estimator state, and geometry cooperatively; rows and their presentation context publish together.
- Height updates copy only affected paths in an immutable sum tree with compact blocks of heights. Saved anchors retain their original geometry so a replacement that removes the reading message re-seats its nearest surviving neighbor. Navigation queues by message identity while replacement is pending, and user input cancels it.

## Media sizing

- Inline previews appear once thumbnail metadata is available and use a text-sized image while decoding, then their natural bounded size.
- Unresolved emotes use the larger of the default `2.5rem` square and their temporary text size; badge IDs reserve their boxes before metadata arrives. Loaded media compacts to its actual bounded size.
- Cheers scale to the full emote height even when their decoded asset is smaller, preserving aspect ratio and the `9rem` width cap.
- Media callbacks must update asset state without issuing scroll commands.

## Scroll anchoring invariants

- **The browser owns the reading position.** Rows sit in normal flow between two spacers, and Chromium's scroll anchoring keeps the reader's place when anything above it changes size—including during native smooth scrolling and scrollbar drags. The transcript does not rewrite the scroll offset to correct layout.
- Each row is one anchor candidate, and the anchor is the first message that starts on screen, so a message crossing the top edge can resize (media loading as it scrolls into view, text rewrapping on a width change) without shifting what is below it.
- The transcript writes the scroll offset only to:
  1. Pin the bottom while following playback.
  2. Hold an explicit jump on its target message until the next wheel, pointer, or keyboard input.
  3. Re-seat the reading message once after the dataset is replaced.
     Those positions are always taken from mounted rows, never from estimates.
- Any upward movement leaves follow mode, whatever produced it; arriving at the bottom by user input offers follow mode to the owner.
- **Chromium anchor-suppression trap**: Chromium suppresses scroll anchoring for an entire layout pass when any element in the scroller enters or leaves normal flow (changing `position` to or from `absolute`/`fixed`) or when a layout-affecting property changes on the anchor row or scroller itself. Never toggle `position` on message content after mounting—create the element in its final flow instead. As a backstop, a shift that left the scroll offset untouched is corrected before paint.
- The mounted range uses hysteresis and spacer heights are whole device pixels, so subpixel differences between geometry and layout cannot flip the range or shimmer text under display scaling.

## Search window and shared context

- Search receives original message references through the opener context (`openSearchPopup` / `takeSearchContext`). Source-owned weak caches share ordered snapshots and lazy searchable text across popups; result arrays refer to those same objects.
- Queries also match the plain details text of link previews already loaded by the main window or a Search popup, looked up by URL at match time; Search never requests previews.
- Merging, filtering, and complete color-timeline reconstruction yield in 4ms batches. Previous results keep their matching highlight pattern and colors until replacement rows are ready. Each popup retains its captured recording and its own loading and UI state; history requests stay local to that popup.
- Search opens with a focused native input in its initial HTML. The lightweight entry consumes its popup context before loading transcript and service modules. The full interface binds that same input without moving it—preserving early edits, selection, focus, and native undo history (waiting for active text composition to finish before binding). Loading failure leaves the query editable with an error message.
- Search first renders a bounded neighborhood of up to 200 messages around its opening target, accompanied by ready badges, emotes, and captured mention colors so missing assets never delay readable chat.
- With an empty query, scrolling within one viewport of either end adds up to 200 older or newer messages while retaining the reading anchor. Captured messages are reused; missing history is requested in 5-minute intervals without full-day backfill. The header reports messages loaded with directional loading and retry states.
- A nonempty query starts full-history preparation after the preview has a paint opportunity and retains complete filtering and result counts. Clearing the query returns to a bounded neighborhood around the first visible result, or the opening target when there are no results. Case and regex options alone do not load full history.

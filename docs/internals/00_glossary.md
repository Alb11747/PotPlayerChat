# Glossary

Shared domain terms used across PotPlayerChat's code and docs.

- **PotPlayer instance**: A running PotPlayer window identified by its Windows HWND together with its process ID (Windows can reuse an HWND after a restart) and tracked by `PotPlayerInstanceManager`.
- **Stream metadata**: The resolved Twitch channel and recording start/end timestamps derived from a PotPlayer title, playlist, or history entry to align chat with video playback.
- **Follow mode**: Main-chat state where the transcript stays pinned to the bottom as playback advances. Any upward movement leaves follow mode; reaching the bottom by user input offers follow mode back to the owner.
- **Chat windowing**: Selecting the slice of messages relevant to the current playback time (or a bounded neighborhood around an opening target in Search).
- **Prefetch**: Proactively loading adjacent chat ranges around playback time before the reader reaches them.
- **Popup context**: A one-time handoff payload registered by the source window for Search, profile, or expanded link-preview windows, carrying original message references and captured assets without re-fetching.
- **Reading anchor**: The first message row that starts on screen, preserved by Chromium scroll anchoring when content above it resizes.

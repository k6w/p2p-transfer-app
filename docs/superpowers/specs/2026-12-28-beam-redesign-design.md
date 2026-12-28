# Beam redesign: one line of light

Status: built. The owner said to go ahead, and changed these points along the way; they win over the text below:

- One screen only, very few words. "Marketing" means the name, link preview, tab and README, not a landing page.
- The light runs from warm (you) to cold (them), drawn by a small WebGL shader. The headline stands on the line, is lit by
  it and reflects below it. While sending, the percentage rides the tip of the light.
- Buttons are flat: white for the main action, dark grey with a hairline edge for the rest, each with an
  icon. No glow or gradient on controls.
- File rows keep their size and scroll, with a thin plain scrollbar. No separators, no backgrounds.
- Orange is only for problems. Tailwind and the component kit are gone; file rows carry a Phosphor icon for their type, with sizes aligned right.
- Neither the passcode nor any file name reaches the server, and five wrong codes close the link.

## Intent

Redesign Beam completely, in the spirit of the owner's newer work: one large idea, very few words, neutral surfaces, colour only as a signal, the product as the hero.

**The idea:** the window is the drop area. One horizontal line of light joins you to the other person. It is the
brand, the connection status and the progress bar at once.

## Approaches

- **A, the beam (picked by the owner).** Most distinctive; needs the most motion work.
- **B, the console.** Dense panels. Good for many files, cold for a first-time recipient.
- **C, the quiet sheet.** One narrow light column. Simplest, least memorable.

## Goals

- A first-time recipient knows what to do without reading a paragraph.
- Every state is readable from the line and one headline.
- The line tells the truth: full means that every file arrived.

Non-goals: accounts, more than one recipient, resuming a broken transfer, a TURN server, a separate marketing page.

It fails if it looks good but hides the file list, the passcode or an error, or if it needs motion to be understood.

## Look

| Part | Decision |
|---|---|
| Surface | Black `#000`, text `#f5f5f4`, secondary `#a0a0a0`. Dark only; the theme switch goes |
| Light | The beam is white with a soft neutral glow. No gradients or cards behind it |
| Signal | Orange `#ff4f1a` for the logo square, focus, and anything broken or wrong. Always with words |
| Type | Geist, self-hosted. Headline about 9vw, 600 weight, tight. Geist Mono for the link, passcode and byte counts |
| Text size | 14px minimum, inputs 16px minimum |
| Controls | One white pill for the main action; everything else is a text button |

Layout: logo top left, headline above the line, line at mid-height and edge to edge, files and controls below it. On
phones the line stays horizontal and the headline wraps. Long file lists scroll inside their own area.

## Sender

| State | Headline | Line | Below the line |
|---|---|---|---|
| Empty | Drop it. | A point of light at the left edge | Choose files · Never stored on a server |
| File held over window | Let go. | The point brightens | Nothing else changes |
| Files chosen | 3 files, 7.7 MB. | Short stub | File list with remove, add more, passcode switch, **Create link** |
| Link ready | Send them the link. | Faint line reaching for the far edge | Link, **Copy link**, passcode, "Keep this tab open" |
| Waiting for code | They're here. | Faint line, both ends lit | "Waiting for them to enter the passcode" |
| Sending | 68% | Solid to 68% | Current file, bytes sent of the total |
| Done | They have it. | Full, one bright pulse | **Send more** |
| Broken | The line dropped. | Gap in the line, orange ends | Plain reason, **Start over** |

## Recipient

The same line seen from the other end: light arrives from the left and fills towards the recipient on the right.

| State | Headline | Below the line |
|---|---|---|
| Opening | Finding them. | Nothing |
| Code needed | What's the code? | Six digits, submits on the sixth; a wrong code says so next to the field |
| Connecting | Almost there. | File names and total size |
| Receiving | 68% | Current file, bytes of the total |
| Done | It's yours. | **Save all**, or save each file |
| Expired or bad link | This link is gone. | "Ask for a new one", **Send something yourself** |
| Broken | The line dropped. | Plain reason, **Try again**; files that already arrived can still be saved |

The 404 page uses "Nothing here." with a broken line.

## Transfer fixes included

Found by reading `frontend/src/services/webrtc.ts`; not yet reproduced. Each gets a failing test first.

1. **Passcode transfers send twice.** An accepted passcode starts a send in the service and another in the page, on
   the same channel. Fix: only the page starts it.
2. **Files can lose data silently.** The channel gives up on a chunk after three retries. Fix: a fully reliable
   channel, plus a size check before a file counts as received.
3. **The sender never sees "done" with several files.** The completed count stops one short.
4. **Connections can fail at random.** Network candidates that arrive early are thrown away. Fix: queue them.

For the line to be truthful, progress covers all files together, and the recipient confirms when everything has
arrived. Until that confirmation the sender's line stops just short of full. Empty files must also complete.

## Motion

- Only `transform` and `opacity`, in CSS. No animation library.
- The line follows real progress; no fake loading. State changes take 200 to 400 ms.
- The faint line shimmers slowly while waiting. That is the only loop.
- With reduced motion the line jumps to its value, with no shimmer or pulse.

## Accessibility

- The line is a labelled `progressbar`; state changes are announced, percentages are not read out one by one.
- Everything works by keyboard, with visible focus. Text contrast is at least 4.5:1.
- Dropping always has a button equivalent.

## Build notes (builder's calls)

- Keep React, Vite, Tailwind and the backend. Add no runtime dependencies.
- One shared `Beam` component; sender and recipient pages map their state to it.
- Replace toasts with text in place. Remove components and packages nothing uses afterwards.
- Keep the demo states used for screenshots and add the missing ones, in development builds only.
- New favicon, page title and description. Retake the README screenshots.

## Done means

- `bun test` covers the four fixes and the overall progress calculation.
- A real transfer between two browser pages matches byte for byte: one file, several files, and with a passcode.
- Every state is checked in screenshots at 1440px and 390px wide, and with reduced motion.
- `bun run build` and `bun run lint` pass.
- A different vendor's agent reviews the change before it lands.

# Kivilo design system

Use this standard for the agent app, the browser app and forms opened by landlords or tenants. Start a new screen by naming the person, their task and the decision they can take now. Use a verb and the thing it acts on, such as **Create check-in**, **Review room** or **Send for signature**. Use **Teams** and **Personal** when describing who looks after a property.

[Visual reference with live web styles](design-system/action-reference.png) · [Audit and matched screens](ux-design-evaluation-20261127.md)

## Actions

| Job | Appearance | Implementation |
| --- | --- | --- |
| Advance the current task | Action pink fill with a white semibold label. One primary in the current decision. | Flutter `FilledButton`. Web `action-primary`. |
| Offer another action, including Cancel | Soft pink surface, deep pink text. | Flutter `OutlinedButton` or `TextButton`. Web `action-secondary`. |
| Open optional detail | A short text link with a clear destination. Keep it visually quieter than the task. | Flutter `kiviloTertiary`. Web `text-link` with underline. |
| Delete content or remove access | Red outline to open the decision. A filled red confirmation names the thing being removed. | Flutter `kiviloDangerOutlined` and `kiviloDangerFilled`. Web `action-danger` and `action-danger-confirm`. |
| Choose between valid answers | Give both answers the same weight. Selecting Dispute can open a reason field. Its submit button then records the chosen answer. | Use peer secondary buttons for Agree and Dispute. |
| Switch between lists or sections | Teasa’s view tabs use plain labels, muted when idle and semibold ink when selected. On mobile, centre a 22 × 5 action-pink half-pill beneath the current label. The browser uses an 18 × 3 ink mark. Keep the selected view visible when labels scroll. | Flutter `KiviloViewTabs`. Web `ViewTabs` with real links and `aria-current` for the current page or section. |
| Narrow the current list or choose a field value | Room filters use an ink check and a light grey selected surface. For a few form choices, slide a white segment across a single grey track and use deep pink for its selected label. | Flutter `ChoiceChip`, `KiviloSegmentedControl` and `KiviloSelectField`. |

A page with separate forms can have an action for each form. Never repeat the same primary at the top, in an empty card and over the content. A full-width label and a compact icon are different controls. Compact controls belong beside their field, in a toolbar, or in a clearly related row.

## Colour and interaction

| Token | Value | Use |
| --- | --- | --- |
| Action pink | `#DB2777` | Primary fill with white labels, and the mobile tab marker |
| Brand pink | `#EC4899` | Brand marks |
| Ink | `#111827` | Selected tab text, browser tab indicator, icons and headings |
| Deep pink | `#BE185D` | Text, selected outlines and navigation accents |
| Soft pink | `#FDF2F8` | Secondary and selected surfaces |
| Body / muted | `#374151` / `#6B7280` | Main text and supporting labels |
| White / divider | `#FFFFFF` / `#E5E7EB` | Reading surfaces and group boundaries |
| Danger | `#B91C1C` on native | Deletion, errors and their explicit confirmation. Use the shared red role on web. |

White on action pink measures **4.60:1**. Hover and press deepen the fill so the white label remains legible. Keyboard focus gets a visible outline. Disabled actions use a neutral surface. When the next step is blocked, say what the agent needs to do near the control. Ordinary enabled text needs at least 4.5:1 contrast. [W3C contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

## Width, type and spacing

- A button alone on a line fills its form or card. On a 390-wide phone with 16-unit gutters, the footer button is 358 units wide. On a tablet, align it with the centred form. New check-in caps the form at 720, including gutters. Use `KiviloActionFooter` for a fixed action.
- Use 50 units minimum height for task buttons, a 12-unit radius and a 15-unit semibold label. Allow longer labels to wrap and the control to grow. For compact actions and filters allow at least 44 units of touch area. A larger keyboard or text size must leave the last field and the action reachable.
- Leave 12 units between stacked actions. On web use `action-group` for a decision with multiple buttons. Wide screens may put them side by side. Keep field controls such as Clear alongside their field.
- Use system type. Start with 24–25 units for the page title, 20 for section titles, 16 for input or reading text, 14 for supporting copy and 12 for metadata. Use a persistent label above every field. An example in a placeholder is optional.
- Keep 16-unit page gutters on phones, 12 between a heading and its controls, and 28 before the next section. Put the title and next action before management filters. Put a card around content that belongs together, with one quiet border. Use colour and an explicit label together for errors, completed work and pending uploads.

## Tabs and filters

Use 48-unit tab targets with 14-unit labels. Keep the row horizontally scrollable on narrow screens. Round the mobile marker’s top corners to a 5-unit radius. Its flat bottom meets the top edge of the one-unit divider. The mark slides for 220 ms and changes immediately with reduced motion. Links retain keyboard focus, direct URLs and Back navigation. Within an inventory, choosing a room narrows the items below the tabs. Show its check even when colour is hard to distinguish. [Mobile tab and switch comparison](design-system/native-tab-and-toggle.png) · [Browser comparison](design-system/tabs-web.png)

On mobile view tabs, a neutral circle grows from the touch point to a maximum diameter of 44 units. Keep the entire circle inside the tapped tab, including at its edges. The circle fades after release. With Reduce Motion enabled, it stays at a fixed size. Segmented choices retain their clipped ripple and stationary reduced-motion press. [Compare a quick tap on In progress](design-system/native-tab-press.png).

## Behaviour at a handover

| Situation | What an agent should see |
| --- | --- |
| First use or an empty library | What will appear here and one way to start. A filtered empty list should offer a way back to all properties. |
| Form validation | Mark the field, explain the correction, scroll it into view and retain everything already entered. |
| Saving or offline | A stable action label such as “Saving…”. Show whether photos are saved on the phone or uploaded. Keep the draft through a failed attempt. |
| Restricted or destructive action | Explain who can act or what will be removed. Keep Cancel available before confirmation. |
| Camera and photo markup | Keep the dark work surface, short tool labels and one clear Save or Done. Keep controls out of the evidence area. |
| Report and signing | Keep navigation out of the shared document. Show the signing party and status. Preserve room names, item notes, photo orientation and annotations. |

## Applying the rules

The source for mobile appearance is [the theme](../mobile/lib/ui/kivilo_theme.dart), [layout](../mobile/lib/ui/kivilo_layout.dart) and [shared controls](../mobile/lib/ui/kivilo_components.dart). The source for browser appearance is [the stylesheet](../src/app/globals.css). Add a new role there only when a real task cannot use the existing roles.

For a changed screen, compare before and after at the same size with the same data. Check the shortest and longest supported labels, visible keyboard, increased text size, disabled and error states, keyboard focus on web, and a tablet-width form. The browser style check catches local pink fills. Flutter tests measure contrast and compare the footer with actual field edges. A browser journey measures the rendered action. Keep these checks when adding screens.

## Mobile appearance and Open Door mark

- **Brand mark**: `KiviloOpenDoorMark` (wrapped by `KiviloMark` in [shared controls](../mobile/lib/ui/kivilo_components.dart) and custom-painted in [the vector icons](../mobile/lib/ui/kivilo_icons.dart)) draws the Open Door silhouette in filled mode (rounded doorway frame with an angled door leaf and handle dot) and hairline outline mode for footers. Using `CustomPaint` keeps new icons safe for over-the-air updates without bundling new icon font glyphs.
- **Appearance modes**: `AppAppearance` in [the theme](../mobile/lib/ui/kivilo_theme.dart) presents a first-launch **Choose your look** screen ([appearance onboarding](../mobile/lib/screens/appearance_onboarding_screen.dart)) with live Dark/Light preview cards defaulting to **OLED Dark** (`#000000` canvas, `#141416` borderless cards, `#1C1C1F` raised surfaces, `#E5A93C` warm gold amber accents, `#F59BC0` soft rose active top nav pills and CTAs), plus an optional **Light** theme (`#FFFFFF` canvas, `#F5F5F7` borderless surfaces, `#111114` active pills and primary ink, `#DB2777` stadium-pill CTAs) and **System** tracking selectable in **Settings > Appearance**, exposed to widgets through `KiviloPalette` (`context.kivilo`).
- **Thumb-first shell and calm 2-section Home**: On phones, the agent workspace uses a compact top navigation pill bar (`Properties`, `Repairs`, `Marketing`, height 40 inside 44px tap targets) paired with a neutral avatar trigger (`KiviloMonogramAvatar`, 40px) that opens [the account drawer](../mobile/lib/ui/kivilo_drawer.dart) holding `WorkspacePill` team switching and secondary links. Swiping or tapping between top tabs glides horizontally via a `PageView` transition. Properties follows Phantom's calm 2-section rhythm: (1) an actionable **Up next** header (`24pt`) with one single-color portfolio summary subtitle and a horizontal peeking carousel (`268px` cards) of only non-zero drafts, repairs, renewals, waiting signatures, or client checks, followed by (2) the **Portfolio** section (`22pt` heading), `KiviloViewTabs` filter strip (`All`, `Ready to lease`, `In progress`, `Open repairs`, ... with tabular counts and the short action-pink half-pill marker), editorial `72x54` 4:3 property rows ([the property card](../mobile/lib/screens/property_card.dart)) separated by subtle inset hairlines (`indent: 86` on 1-column phones) showing street-first titles (`propertyDisplayAddress`), real photos with a quiet `1px` edge or deterministic tinted building monogram tiles (`propertyMonogram`), compact stage badges, concise status details, and tabular lease countdowns, an onboarding `Create your first property` card when empty, and a `Support` footer (`View guides`, `Chat with us`, `Privacy & terms`). Primary creation actions live in the persistent floating `[ Search Kivilo ]` and morphing `( + )` thumb bar (`54px` controls, tight bar-only bottom canvas fade preventing scrolled text bleed, staggered frosted speed-dial animation in [the speed dial](../mobile/lib/ui/kivilo_speed_dial.dart)). Standalone onboarding and empty-state CTAs use `56px` height and `16.5pt` labels, while shared form buttons preserve `50px` height so compact 320px split rows never wrap or clip. Shared controls ([shared controls](../mobile/lib/ui/kivilo_components.dart)) and user-journey screens (`mobile/lib/screens/`) read adaptive Dark and Light tokens through `context.kivilo` (`KiviloPalette`), matching the Open Door mark across mobile, web, and `kivilo.app`.


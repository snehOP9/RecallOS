# Accessibility checks

Target WCAG 2.2 AA. The evidence is limited to automated rules and the named interactions. A conformance claim would require additional human review.

| Area | Check | Outcome |
| --- | --- | --- |
| Structure and names | Browser axe runs for WCAG 2 A, AA and 2.1 AA in the signed-out view, both dark dashboards and primary destinations. Separate Light checks on 13 destinations including Planner | No reported violations in those route checks. The Light account deletion button originally measured 2.13 to 1. Dark text on the pink button fixed it and the rerun passed. |
| Focus | Enter on pending, open and done, Escape from More, reader Back, slash search, command input, passphrase and reveal | One pressed filter, retained focus and target restoration in tested cases. |
| Keyboard walkthrough | Chrome at 390 × 844 and 1280 × 844 with reduced motion. Use Tab, Enter, Escape and text input to sign up, load a sample, ask a question, open and dismiss its citation, visit Planner and Settings, then sign out. Use More on the narrow view and the rail on desktop. | Both runs passed without page errors. The center of each target was visible when reached. Moving from Planner to Settings took 38 forward tabs on desktop. At both widths, Ctrl+K followed by the destination name and Enter opened Planner and Settings directly. Focus order still needs review. |
| Accessible controls | Role-based queries for Quick find, active palette and a 237-character Delete label | Matched. Visible filename preserves the extension. The reader exposes the full title. |
| Activity | Open the textual practice history | 28 daily entries accompany the activity colors. |
| Contrast | Browser-computed idle border versus fill, Ember and Glacier | 6.02 and 5.70 to 1. The same border against adjacent raised surfaces is 5.38 and 4.94 to 1 with the current solid color tokens. |
| Touch | Library title, pin, delete, search and avatar at 360 and 390 | All met 44 CSS px on both axes with center of each edge inside the correct target. Rounded transparent corners are excluded. |
| Reflow | Doubled root text size in Library | No horizontal overflow or mid-word bottom navigation breaks. Last visible control scrolls above the measured bar. |

Planner tests also check for horizontal overflow and confirm that the New task label differs from its button fill. Manual inspection caught a color override missed by axe.

Reproduce with `npm run check` and `node acceptance.mjs`. See [CI](test-reports/audit-ci.txt), [additional checks](test-reports/acceptance.txt), [More](evidence/More-390.png) and [Library](evidence/Library-360.png).

Before release, check all workflows with keyboard alone including hidden and nested modal controls, password managers, focus order after validation and dynamically inserted live announcements. Check NVDA, VoiceOver and TalkBack, real zoom, forced colors and real touch keyboards. Automated axe coverage cannot establish screen-reader comprehension, motion comfort or voice control reliability.

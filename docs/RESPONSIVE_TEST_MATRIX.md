# Responsive test matrix

audit.test.ts navigates the 13 menu entries, including the Search alias of Library, in real Chrome. It compares scroll width against viewport width, verifies 1, 30 and 60 character workspace labels, includes an unbroken filename and checks the note dialog. A pass covers the measured overflow checks. The suite does not compare every pixel or device keyboard.

| Viewport in CSS px | Result | Additional coverage |
| --- | --- | --- |
| 320 × 640 | Pass | Small phone |
| 360 × 640 | Pass | Both authentication paths in view |
| 360 × 800 | Pass | Library target dimensions, More, compact filters |
| 375 × 812 | Pass | Phone |
| 390 × 844 | Pass | Large Notebook, all More destinations and three engines |
| 412 × 915 | Pass | Phone |
| 430 × 932 | Pass | Phone |
| 768 × 1024 | Pass | Portrait tablet |
| 844 × 390 | Pass | Landscape phone |
| 1024 × 768 | Pass | Landscape tablet |
| 1280 × 720 | Pass | Small desktop |
| 1366 × 768 | Pass | 540 restored tasks and performance sample |
| 1440 × 900 | Pass | Keyboard, workflows, color themes |
| 1920 × 1080 | Pass | Wide desktop |
| 720 × 450 | Pass | Reflow proxy for a 1440 × 900 window at 200% |

Planner was checked for overflow at 320, 360, 390, 768, 1024 and 1440 px with a long multilingual task. The touch check opens all nine secondary routes through More. The engine check visits Planner before Settings.

The additional browser journey checked Library at 360 × 800 and 390 × 800 with doubled root text at the latter size. The touch-enabled context used 360 × 844 and 390 × 844. Firefox 162.0.1 and WebKit 27.2 ran the 390 × 844 smoke path alongside Chrome 159.0.8154.112. No native Safari, physical iOS or Android, OS text scaling, actual browser zoom or on-screen keyboard test is claimed.

[Width measurements](test-reports/audit-ci.txt) · [Engine output](test-reports/engines.txt) · [Mobile visual](evidence/today-360-640.png) · [Desktop visual](evidence/Today.png)

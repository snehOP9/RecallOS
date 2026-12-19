# Performance and reliability

All values are local lab observations from Windows, Node 26.13.1 and Chromium. The earlier audit and new checks used distinct synthetic data. Heights illustrate rendering behavior and do not establish a device-independent speedup.

| Scenario | Audit | Current |
| --- | --- | --- |
| 540 tasks on desktop | 62,953 px | 4,630 px initially at 1366 × 768. 35 items visible in the DOM before Show more. |
| 510 mobile Notebook clippings | 147,913 px | 11,055 px initially at 390 × 844. 35 clippings rendered. |
| 100-source picker | 4,379 px without search | 6,550 px unfiltered with larger targets. Searching for one source reduced it to 511 px while preserving a checked source. |
| Browser navigation, existing browser.test.ts | 345.5 ms | 325.2 ms in the latest suite, compared with 460.9 ms in the previous suite. Concurrent capture and cold startup make a single run inconclusive. |

## Render cost

audit.test.ts injects synthetic data into the authenticated client. The timing includes navigation and a layout read. It excludes database access.

| Total tasks | Initial rows | Page px | ms |
| ---: | ---: | ---: | ---: |
| 0 | 0 | 844 | 5.5 |
| 1 | 1 | 844 | 6.1 |
| 10 | 10 | 2155 | 10.9 |
| 100 | 35 | 6174 | 15.9 |
| 500 | 35 | 6174 | 19.3 |
| 1000 | 35 | 6174 | 22.4 |

interruption.mjs separately restores 540 records via the API, pages forward, opens Library and returns to the original scroll position. audit.test.ts checks that a filtered query and selection survive Show more.

## Startup and interaction

The mobile CI run measured LCP 2,144 ms, CLS 0 and TTFB 4.1 ms. Run `node performance.mjs` to repeat three fresh desktop contexts against one local server. The earlier 1,296 ms cold result did not recur in these three contexts. The slowest new event was a 232 ms pointerdown with 1.3 ms queued and 0.4 ms in the handler. Most of its time elapsed before paint. The target was detached at observation time, so the specific control is unknown. Recheck on production-like devices before rollout. Event Timing reports the longest sampled interaction with a 16 ms observation threshold, not a field INP percentile.

| Run | TTFB ms | LCP ms | CLS | Initial script ms | Sample save to row ms | Search through next paint ms | Longest event ms | Used JS heap bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 13.7 | 1560 | 0 | 8.2 | 674.9 | 68.2 | 232 | 3909700 |
| 2 | 3.1 | 320 | 0 | 7.7 | 77.5 | 8.3 | 16 | 5127144 |
| 3 | 2.3 | 144 | 0 | 5.3 | 68.0 | 3.7 | 16 | 4535208 |

Desktop initial transfer was 255,464 bytes including HTML, up 26,006 bytes from the preceding branch run. Search uses 100 synthetic passages and two animation frames. Heap is the page JS heap only. PDF and OCR assets load on demand. Focus checks use a small revision response. Full workspace fetches still happen after many writes, and the picker still creates all checkboxes. Hosted percentiles, mobile battery cost, real INP and field Core Web Vitals remain unmeasured.

[Baseline](test-reports/baseline-summary.txt) · [CI](test-reports/audit-ci.txt) · [Latest interaction timings](test-reports/feature-performance.txt) · [Earlier interaction timings](test-reports/performance.txt) · [Recovery and scale](test-reports/interruption.txt)

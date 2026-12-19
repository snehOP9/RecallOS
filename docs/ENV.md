> Historical record from before the audit branch. For current behavior and release gates, see the [QA report](QA_REPORT.md), [runtime settings](ENVIRONMENT.md) and [open checks](KNOWN_LIMITATIONS.md).

# Environment 2026-12-18

v26.13.1
11.20.0
python : Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut
from Settings > Apps > Advanced app settings > App execution aliases.
At line:2 char:240

- ... ironment 2026-12-18";node -v;npm.cmd -v;python --version 2>&1;docker ...
-                                         ~~~~~~~~~~~~~~~~~~~~~
                                      - CategoryInfo : NotSpecified: (Python was not ...cution aliases.:String) [], RemoteException
                                      - FullyQualifiedErrorId : NativeCommandError

29.7.2
docker : failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is
correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file
specified.
At line:2 char:262

- ... ersion 2>&1;docker version --format '{{.Client.Version}} {{.Server.Ve ...
-             ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
          - CategoryInfo : NotSpecified: (failed to conne...file specified.:String) [], RemoteException
          - FullyQualifiedErrorId : NativeCommandError

pnpm psql playwright absent from PATH
.links
chromium-1200
chromium-1208
chromium-1243
chromium_headless_shell-1200
chromium_headless_shell-1208
chromium_headless_shell-1243
ffmpeg-1011
winldd-1007
True
registry.npmjs.org

HTTP/1.1 200 OK
pypi.org
HTTP/1.1 200 OK
X-Frame-Options: deny
github.com
HTTP/1.1 200 OK
X-Frame-Options: deny
supabase.co
HTTP/1.1 307 Temporary Redirect
vercel.com
HTTP/1.1 200 OK
X-Frame-Options: DENY
api.vercel.com
HTTP/1.1 308 Permanent Redirect
generativelanguage.googleapis.com
HTTP/1.1 404 Not Found
huggingface.co
HTTP/1.1 200 OK
x-frame-options: DENY

Node 26.13.1, npm 11.20.0. True above indicates installed Chrome. Local Playwright version in package-lock.json. Embedded PostgreSQL 19.0 and vector 0.8.7 in test-reports/bootstrap.txt. Host probes used HEAD without following redirects. No x-deny-reason observed. Gemini root returned 404. Inference availability unknown.

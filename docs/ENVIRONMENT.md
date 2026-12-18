# Runtime configuration
No environment variables are read for service credentials. Use a separate working directory for each installation. The process binds 127.0.0.1 port 4317. Chrome is required for browser checks. CI uses ephemeral databases and random ports. No preview or production configuration exists. Never put credentials into browser code, reports or the archive. See ENV.md for probes.

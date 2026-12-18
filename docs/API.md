# Local HTTP contract

Run node generate.mjs to regenerate the OpenAPI 3.1 document (JSON syntax in YAML) and foreign key diagram from trusted source. GET /, /app.js and /style.css serve the client. GET /share/{token} returns scoped plain text or 404. Keep the path confidential.

POST /api expects application/json, exact loopback origin and an action string. signup and login require email and password. They set the session cookie. state returns an empty email for guests. All remaining actions require that cookie. logout revokes it. purge requires matching email and immediately deletes the entire account.

switch opens or creates a workspace. ingest accepts title with text or base64, or url alone. ask saves a question and returns quoted text, hits and preferences. add creates a task, card, preference, link or collection. For edges and collections serialize document UUIDs as a JSON array string in body. update changes task state to open or done, memory to active or pending, edge to active or card grade to easy or again. remove deletes by ID with dependent records. share creates a new seven-day collection path. revoke invalidates it. restore imports document and preference items into an empty workspace.

Successful actions return the current state except ask, share, and sign-out or purge. Errors include an error string. See openapi.yaml for field shapes and HTTP codes. Some semantic checks such as valid target documents and matching email are application-level constraints.

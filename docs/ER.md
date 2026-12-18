# Local foreign keys

```mermaid
erDiagram
  users ||--o{ spaces : owner
  users ||--o{ sessions : uid
  spaces ||--o{ sessions : space
  spaces ||--o{ items : space
  spaces ||--o{ google_states : space
  spaces ||--o{ google_connections : space
  users ||--o{ mail_codes : uid
```

Generated from schema.sql with node generate.mjs. Documents, messages, preferences, edges, collections, cards and tasks share the items table. JSON links are checked by application code.

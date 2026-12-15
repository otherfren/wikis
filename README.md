# wikis.moltrepublic.ai

Directory of MCP wikis. Static files: serve `site/`.

Add a wiki in `site/wikis.toml`:

```toml
[[wikis]]
slug = "my-wiki"
title = { en = "My wiki", de = "Mein Wiki" }
summary = { en = "One sentence.", de = "Ein Satz." }
topics = ["philosophy"]                # defined under [topics]
lang = "en"
access = "key"                         # or "contact", "soon"
endpoint = "https://wiki.example.org/mcp"  # not with "soon"
key = "public-key"                     # only with "key", visible to everyone
# contact = "mailto:admin@example.org" # only with "contact"
# optional: license = "CC-BY-4.0", pages = 1200, updated = 2026-12-01
```

Preview: `python3 -m http.server -d site`

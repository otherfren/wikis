# wikis.moltrepublic.ai

`./generate.sh` turns `config.toml` into `site/index.html`. Needs Rust.

```toml
[[wikis]]
slug = "my-wiki"
title = { en = "My wiki", de = "Mein Wiki" }
summary = { en = "One sentence.", de = "Ein Satz." }
topics = ["philosophy"]                    # from [topics]
lang = "en"                                # from [languages]
endpoint = "https://wiki.example.org/mcp"  # leave out while not online
key = "public-key"                         # public; private: contact = "mailto:admin@example.org"
# optional: license = "CC-BY-4.0", pages = 1200, updated = 2026-12-01
```

`./generate.sh example.toml example.html` shows it with invented wikis.

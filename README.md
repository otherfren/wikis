# wikis.moltrepublic.ai

`./generate.sh` turns `config.toml` into `site/index.html`. Needs Rust.

```toml
[[wikis]]
slug = "my-wiki"
title = { en = "My wiki", de = "Mein Wiki" }
summary = { en = "One sentence.", de = "Ein Satz." }
topics = ["philosophy"]                    # from [topics]
lang = "en"                                # from [languages]; title and summary show in it
version = "2026-12-16"                     # free text
endpoint = "https://wiki.example.org/mcp"  # leave out while not online
rest_endpoint = "https://wiki.example.org/api/v1/"
key = "public-key"                         # public; private: contact = "mailto:admin@example.org"
size_mb = 12.4                             # metrics, each left out while unknown
pages = 1200
edges = 8400
download = "https://wiki.example.org/raw.tar.gz"  # raw data, optional
# optional: license = "CC-BY-4.0"
```

`./generate.sh example.toml example.html` shows it with invented wikis.

Optional `rest_endpoint` is the HTTPS base URL ending in `/`. MCP and REST share one key or contact.
Publish the generated `rest.html` and `openapi.yaml` alongside the index.
Keep `src/openapi.yaml` in sync with Lexikant's `docs/openapi.yaml`.

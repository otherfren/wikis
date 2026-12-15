# wikis.moltrepublic.ai

Directory of semantic wikis that AI agents can search over MCP. A static site:
the web server serves `site/`, there is no build step. The wikis themselves
run elsewhere, for example on [lexikant](https://github.com/otherfren/lexikant).

## Add a wiki

Add a block to `site/wikis.toml`, deploy `site/` and look at the page:

```toml
[[wikis]]
slug = "my-wiki"                       # unique; becomes the MCP server name
title = { en = "My wiki", de = "Mein Wiki" }
summary = { en = "One sentence.", de = "Ein Satz." }
topics = ["philosophy"]                # names from [topics] at the top
lang = "en"                            # language of the pages
endpoint = "https://wiki.example.org/mcp"
access = "key"
key = "the-public-key"
license = "CC-BY-4.0"                  # optional
pages = 1200                           # optional
updated = 2026-12-01                   # optional
```

| `access` | Meaning | Needs |
|---|---|---|
| `"key"` | the key is shown to everyone | `endpoint`, `key` |
| `"contact"` | visitors ask the admin for a key | `endpoint`, `contact` (`mailto:` or `https://`) |
| `"soon"` | announced, not online yet | neither |

A new topic is one line under `[topics]`. Filters appear once they would narrow
the list. The site skips an invalid entry and names it in the browser console.
A TOML syntax error replaces the whole list with an error message.

## Preview

```
python3 -m http.server -d site     # http://127.0.0.1:8000/
```

Opening `index.html` as a file does not work: browsers block loading
`wikis.toml` over `file://`.

`site/vendor/smol-toml` is smol-toml 1.9.1 (BSD-3-Clause), unmodified, parser only.

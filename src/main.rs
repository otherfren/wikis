use base64::prelude::{Engine, BASE64_STANDARD};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};
use std::{env, fs, process};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Text {
    en: String,
    de: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    topics: BTreeMap<String, Text>,
    languages: BTreeMap<String, Text>,
    #[serde(default)]
    wikis: Vec<Wiki>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Wiki {
    slug: String,
    title: Text,
    summary: Text,
    topics: Vec<String>,
    lang: String,
    version: String,
    endpoint: Option<String>,
    rest_endpoint: Option<String>,
    key: Option<String>,
    contact: Option<String>,
    license: Option<String>,
    size_mb: Option<f64>,
    pages: Option<u32>,
    edges: Option<u32>,
    download: Option<String>,
}

const ACCESS: [(&str, &str, &str); 2] = [("public", "Public", "Öffentlich"), ("private", "Private", "Privat")];

impl Wiki {
    fn access(&self) -> (&'static str, &'static str, &'static str) {
        ACCESS[usize::from(self.key.is_none())]
    }

    // Visitors paste endpoint and key into shells and configs.
    fn check(&self, c: &Config) -> Result<(), &'static str> {
        let only = |s: &str, extra: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || extra.contains(c));
        if !only(&self.slug, "-") || self.slug.starts_with('-') {
            return Err("slug: letters, digits and - only");
        }
        if !c.languages.contains_key(&self.lang) {
            return Err("lang: not in [languages]");
        }
        if self.topics.iter().any(|t| !c.topics.contains_key(t)) {
            return Err("topics: not in [topics]");
        }
        if self.version.trim().is_empty() {
            return Err("version: empty");
        }
        // Below 0.05 it would show as 0.0 MB.
        if self.size_mb.is_some_and(|mb| !mb.is_finite() || mb < 0.05) {
            return Err("size_mb: needs at least 0.05");
        }
        if self.download.as_ref().is_some_and(|d| !d.strip_prefix("https://").is_some_and(|r| only(r, ".-_~/:%?=&+"))) {
            return Err("download: not a plain https URL");
        }
        if let Some(url) = &self.rest_endpoint {
            if self.endpoint.is_none() {
                return Err("REST requires an MCP endpoint");
            }
            if !url.strip_prefix("https://").is_some_and(|s| only(s, ".-_~/:") && !s.starts_with('/') && s.ends_with('/')) {
                return Err("rest_endpoint: expected an https base URL ending in /");
            }
        }
        match (&self.endpoint, &self.key, &self.contact) {
            (None, None, None) => Ok(()),
            (None, ..) => Err("endpoint: missing"),
            (Some(e), ..) if !e.strip_prefix("https://").is_some_and(|r| only(r, ".-_~/:")) => Err("endpoint: not a plain https URL"),
            (_, Some(k), None) if only(k, "-._~+/=") => Ok(()),
            (_, Some(_), None) => Err("key: invalid characters"),
            (_, None, Some(m)) if m.starts_with("mailto:") || m.starts_with("https://") => Ok(()),
            (_, None, Some(_)) => Err("contact: needs mailto: or https://"),
            _ => Err("needs either key or contact"),
        }
    }
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn both(en: &str, de: &str) -> String {
    format!(r#"<span lang="en">{}</span><span lang="de">{}</span>"#, esc(en), esc(de))
}

// In the wiki's own language; the visitor's only where no such text exists.
fn own(tag: &str, lang: &str, t: &Text) -> String {
    let text = match lang {
        "en" => &t.en,
        "de" => &t.de,
        _ => return format!("<{tag}>{}</{tag}>", both(&t.en, &t.de)),
    };
    format!("<{tag} lang=\"{lang}\">{}</{tag}>", esc(text))
}

fn copy_row(en: &str, de: &str, value: &str) -> String {
    format!(
        "<div class=\"copy\"><b>{}</b><code>{}</code><button type=\"button\">{}</button></div>\n",
        both(en, de),
        esc(value),
        both("Copy", "Kopieren")
    )
}

fn facet(name: &str, en: &str, de: &str, values: Vec<(&str, &str, &str)>) -> String {
    let boxes: String = values
        .iter()
        .map(|(v, en, de)| format!("<label><input type=\"checkbox\" name=\"{name}\" value=\"{}\">{}</label>\n", esc(v), both(en, de)))
        .collect();
    format!("<fieldset><legend>{}</legend>\n{boxes}</fieldset>\n", both(en, de))
}

fn filters(c: &Config) -> String {
    let topics: BTreeSet<&str> = c.wikis.iter().flat_map(|w| w.topics.iter().map(String::as_str)).collect();
    let langs: BTreeSet<&str> = c.wikis.iter().map(|w| w.lang.as_str()).collect();
    facet("topic", "Topic", "Thema", topics.iter().map(|t| (*t, c.topics[*t].en.as_str(), c.topics[*t].de.as_str())).collect())
        + &facet("lang", "Language", "Sprache", langs.iter().map(|l| (*l, c.languages[*l].en.as_str(), c.languages[*l].de.as_str())).collect())
        + &facet("access", "Access", "Zugang", ACCESS.to_vec())
}

fn grouped(number: &str, thousands: char, decimal: char) -> String {
    let (int, frac) = number.split_once('.').unwrap_or((number, ""));
    let mut s = String::new();
    for (i, d) in int.chars().enumerate() {
        if i > 0 && (int.len() - i) % 3 == 0 {
            s.push(thousands);
        }
        s.push(d);
    }
    if !frac.is_empty() {
        s.push(decimal);
        s += frac;
    }
    s
}

fn metric(n: &str, en: &str, de: &str) -> String {
    format!(
        "<span lang=\"en\"><b>{}</b> {en}</span><span lang=\"de\"><b>{}</b> {de}</span>",
        grouped(n, ',', '.'),
        grouped(n, '.', ',')
    )
}

fn metrics(w: &Wiki) -> String {
    let pages = w.pages.map(|n| metric(&n.to_string(), "pages", "Seiten"));
    let edges = w.edges.map(|n| metric(&n.to_string(), "edges", "Kanten"));
    let size = w.size_mb.map(|mb| metric(&format!("{mb:.1}"), "MB", "MB"));
    let mut items: String = pages.into_iter().chain(edges).map(|m| format!("<li>{m}</li>")).collect();
    if let Some(d) = &w.download {
        items += &format!(
            "<li class=\"download\"><a href=\"{}\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3v12M7 10l5 5 5-5M4 20h16\"/></svg>{}</a>{}</li>",
            esc(d),
            both("Download Source", "Quelldaten herunterladen"),
            size.unwrap_or_default()
        );
    } else if let Some(size) = size {
        items += &format!("<li>{size}</li>");
    }
    if items.is_empty() { items } else { format!("<ul class=\"metrics\">{items}</ul>\n") }
}

fn pills(items: &[(&str, String)]) -> String {
    let items: String = items.iter().map(|(kind, text)| format!("<li class=\"{kind}\">{text}</li>")).collect();
    format!("<ul class=\"tags\">{items}</ul>")
}

fn panel(w: &Wiki, c: &Config) -> String {
    let lang = &c.languages[&w.lang];
    let head = [("lang", both(&lang.en, &lang.de)), ("version", esc(&w.version))];
    let mut facts: Vec<_> = w.topics.iter().map(|t| ("topic", both(&c.topics[t].en, &c.topics[t].de))).collect();
    facts.extend(w.license.as_deref().map(|l| ("license", esc(l))));
    let access = w.access();
    facts.push((access.0, both(access.1, access.2)));
    if w.endpoint.is_none() {
        facts.push(("offline", both("Not online yet", "Noch nicht online")));
    }

    let mut connect = String::new();
    if let Some(url) = &w.endpoint {
        connect += &copy_row("MCP URL", "MCP-URL", url);
    }
    if let Some(url) = &w.rest_endpoint {
        connect += &format!(
            r#"<div class="rest">{}<a href="rest.html">{}</a></div>"#,
            copy_row("REST URL", "REST-URL", url),
            both("REST guide for agents", "REST-Anleitung für Agenten")
        );
    }
    if let Some(key) = &w.key {
        connect += &copy_row("API key", "API-Key", key);
    }
    if let Some(m) = &w.contact {
        connect += &format!(
            "<div class=\"copy\"><b>{}</b><span class=\"ask\"><span lang=\"en\">private, contact <a href=\"{m}\">admin</a></span><span lang=\"de\">privat, <a href=\"{m}\">Admin</a> kontaktieren</span></span></div>\n",
            both("API key", "API-Key"),
            m = esc(m)
        );
    }
    format!(
        "<article id=\"{}\" data-pages=\"{}\" data-topic=\"{}\" data-lang=\"{}\" data-access=\"{}\">\n<div class=\"title\">{}{}</div>\n{}\n{}\n<div class=\"connect\">{connect}</div>{}</article>\n",
        w.slug,
        w.pages.unwrap_or(0),
        esc(&w.topics.join(" ")),
        esc(&w.lang),
        access.0,
        own("h2", &w.lang, &w.title),
        pills(&head),
        own("p", &w.lang, &w.summary),
        pills(&facts),
        metrics(w),
    )
}

fn run(config: &str, out: &str) -> Result<usize, String> {
    let text = fs::read_to_string(config).map_err(|e| format!("{config}: {e}"))?;
    let c: Config = toml::from_str(&text).map_err(|e| format!("{config}: {e}"))?;
    let mut seen = BTreeSet::new();
    for w in &c.wikis {
        w.check(&c).map_err(|e| format!("{config}: {}: {e}", w.slug))?;
        if !seen.insert(&w.slug) {
            return Err(format!("{config}: {}: duplicate slug", w.slug));
        }
    }
    let panels: String = c.wikis.iter().map(|w| panel(w, &c)).collect();
    let page = include_str!("template.html")
        .replace("{{icon}}", &BASE64_STANDARD.encode(include_bytes!("icon.png")))
        .replace("{{banner}}", &BASE64_STANDARD.encode(include_bytes!("banner.webp")))
        .replace("{{filters}}", &filters(&c))
        .replace("{{panels}}", &panels);
    if c.wikis.iter().any(|w| w.rest_endpoint.is_some()) {
        for (name, body) in [("rest.html", include_str!("rest.html")), ("openapi.yaml", include_str!("openapi.yaml"))] {
            let path = std::path::Path::new(out).with_file_name(name);
            fs::write(&path, body).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    fs::write(out, page).map_err(|e| format!("{out}: {e}"))?;
    Ok(c.wikis.len())
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let [config, out] = args.as_slice() else {
        eprintln!("usage: wikis CONFIG OUTPUT");
        process::exit(2);
    };
    match run(config, out) {
        Ok(n) => println!("{n} wikis -> {out}"),
        Err(e) => {
            eprintln!("{e}");
            process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(fields: &str) -> Result<String, String> {
        bare(&format!("lang = \"en\"\nversion = \"1\"\n{fields}"))
    }

    fn bare(fields: &str) -> Result<String, String> {
        let text = format!(
            "[topics]\n[languages]\nen = {{ en = \"English\", de = \"Englisch\" }}\n[[wikis]]\nslug = \"w\"\ntitle = {{ en = \"W\", de = \"W\" }}\nsummary = {{ en = \"S\", de = \"S\" }}\ntopics = []\n{fields}"
        );
        let c: Config = toml::from_str(&text).map_err(|e| e.to_string())?;
        c.wikis[0].check(&c)?;
        Ok(panel(&c.wikis[0], &c))
    }

    #[test]
    fn rest_shares_credentials_and_links_to_guide() {
        let base = "endpoint = \"https://example.org/mcp\"\nkey = \"demo\"";
        assert!(!page(base).unwrap().contains("rest.html"));
        let rest = |url: &str| page(&format!("{base}\nrest_endpoint = \"{url}\""));
        let html = rest("https://example.org/api/v1/").unwrap();
        assert_eq!(html.matches("</code><button").count(), 3);
        assert_eq!(html.matches("<code>demo</code>").count(), 1);
        assert!(html.contains("href=\"rest.html\""));
        assert!(rest("http://example.org/").is_err());
        assert!(rest("https://example.org/api").is_err());
    }

    #[test]
    fn metrics_in_both_languages() {
        let html = page("size_mb = 1012.5\npages = 999\nedges = 1234567").unwrap();
        for s in ["<b>1,012.5</b> MB", "<b>1.012,5</b> MB", "<b>999</b> pages", "<b>999</b> Seiten", "<b>1,234,567</b> edges", "<b>1.234.567</b> Kanten"] {
            assert!(html.contains(s), "{s} missing in {html}");
        }
    }

    #[test]
    fn missing_metrics_leave_no_row() {
        assert!(!page("").unwrap().contains("metrics"));
        assert!(!page("pages = 3").unwrap().contains("edges"));
    }

    #[test]
    fn bad_size_is_refused() {
        for v in ["0.0", "-1.0", "nan", "inf", "0.04"] {
            assert!(page(&format!("size_mb = {v}")).is_err(), "{v}");
        }
    }

    #[test]
    fn download_link() {
        let html = page("download = \"https://example.org/w.tar.gz?a=1&b=2\"").unwrap();
        assert!(html.contains("<li class=\"download\"><a href=\"https://example.org/w.tar.gz?a=1&amp;b=2\">"), "{html}");
        assert!(!page("pages = 3").unwrap().contains("download"));
        let html = page("size_mb = 2.0\nedges = 5\ndownload = \"https://example.org/w.zip\"").unwrap();
        assert!(html.contains("</a><span lang=\"en\"><b>2.0</b> MB"), "{html}");
        assert_eq!(html.matches("<b>2.0</b>").count(), 1);
        for v in ["http://example.org/w.zip", "javascript:alert(1)", "https://", "https://example.org/a b"] {
            assert_eq!(page(&format!("download = \"{v}\"")).unwrap_err(), "download: not a plain https URL");
        }
    }

    #[test]
    fn version_is_free_text() {
        for (v, shown) in [("2026-12-16", "2026-12-16"), ("v1.2 <beta>", "v1.2 &lt;beta&gt;")] {
            let html = bare(&format!("lang = \"en\"\nversion = \"{v}\"")).unwrap();
            assert!(html.contains(&format!("<li class=\"version\">{shown}</li>")), "{html}");
        }
        assert_eq!(bare("lang = \"en\"\nversion = \" \"").unwrap_err(), "version: empty");
    }

    #[test]
    fn lang_and_version_are_required() {
        assert!(bare("version = \"1\"").unwrap_err().contains("missing field `lang`"));
        assert!(bare("lang = \"en\"").is_err_and(|e| e.contains("missing field `version`")));
    }

    #[test]
    fn only_admin_is_the_contact_link() {
        let html = page("endpoint = \"https://example.org/mcp\"\ncontact = \"mailto:a@example.org\"").unwrap();
        for s in ["private, contact <a href=\"mailto:a@example.org\">admin</a></span>", "privat, <a href=\"mailto:a@example.org\">Admin</a> kontaktieren</span>"] {
            assert!(html.contains(s), "{s} missing in {html}");
        }
    }

    #[test]
    fn title_and_summary_follow_the_wiki_language() {
        let html = |lang: &str| {
            let text = format!(
                "[topics]\n[languages]\nen = {{ en = \"English\", de = \"Englisch\" }}\nde = {{ en = \"German\", de = \"Deutsch\" }}\nfr = {{ en = \"French\", de = \"Französisch\" }}\n[[wikis]]\nslug = \"w\"\ntitle = {{ en = \"Mushrooms\", de = \"Pilze\" }}\nsummary = {{ en = \"About & on\", de = \"Über & zu\" }}\ntopics = []\nlang = \"{lang}\"\nversion = \"1\""
            );
            let c: Config = toml::from_str(&text).unwrap();
            panel(&c.wikis[0], &c)
        };
        let de = html("de");
        assert!(de.contains("<h2 lang=\"de\">Pilze</h2>") && de.contains("<p lang=\"de\">Über &amp; zu</p>"), "{de}");
        let en = html("en");
        assert!(en.contains("<h2 lang=\"en\">Mushrooms</h2>") && en.contains("<p lang=\"en\">About &amp; on</p>"), "{en}");
        let fr = html("fr");
        assert!(fr.contains(&format!("<h2>{}</h2>", both("Mushrooms", "Pilze"))), "{fr}");
    }
}

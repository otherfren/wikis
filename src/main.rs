use base64::prelude::{Engine, BASE64_STANDARD};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};
use std::{env, fs, process};
use toml::value::Datetime;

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
    endpoint: Option<String>,
    key: Option<String>,
    contact: Option<String>,
    license: Option<String>,
    pages: Option<u32>,
    updated: Option<Datetime>,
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

fn panel(w: &Wiki, c: &Config) -> String {
    let lang = &c.languages[&w.lang];
    let mut facts = vec![both(&lang.en, &lang.de)];
    facts.extend(w.topics.iter().map(|t| both(&c.topics[t].en, &c.topics[t].de)));
    facts.extend(w.pages.map(|n| both(&format!("{n} pages"), &format!("{n} Seiten"))));
    facts.extend(w.updated.map(|d| esc(&d.to_string())));
    facts.extend(w.license.as_deref().map(esc));
    let access = w.access();
    facts.push(both(access.1, access.2));
    if w.endpoint.is_none() {
        facts.push(both("Not online yet", "Noch nicht online"));
    }
    let facts: String = facts.iter().map(|f| format!("<li>{f}</li>")).collect();

    let mut connect: String = [("MCP URL", "MCP-URL", &w.endpoint), ("API key", "API-Key", &w.key)]
        .into_iter()
        .filter_map(|(en, de, v)| v.as_ref().map(|v| copy_row(en, de, v)))
        .collect();
    if let Some(m) = &w.contact {
        connect += &format!(
            "<div class=\"copy\"><b>{}</b><a href=\"{}\">{}</a></div>\n",
            both("API key", "API-Key"),
            esc(m),
            both("private, contact admin", "privat, Admin kontaktieren")
        );
    }
    format!(
        "<article id=\"{}\" data-topic=\"{}\" data-lang=\"{}\" data-access=\"{}\">\n<h2>{}</h2>\n<p>{}</p>\n<ul>{facts}</ul>\n{connect}</article>\n",
        w.slug,
        esc(&w.topics.join(" ")),
        esc(&w.lang),
        access.0,
        both(&w.title.en, &w.title.de),
        both(&w.summary.en, &w.summary.de),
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

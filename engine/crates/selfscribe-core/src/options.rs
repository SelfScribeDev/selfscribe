//! Parse options (03 §5) and the host resolver callback (05 §1, D17).

use crate::plugin::Registry;

/// Host callback that loads a file by canonical key. The engine never does I/O.
pub trait Resolver {
    /// The file's text, or `None` if it does not exist or may not be read.
    fn resolve(&self, key: &str) -> Option<String>;
}

impl<F: Fn(&str) -> Option<String>> Resolver for F {
    fn resolve(&self, key: &str) -> Option<String> {
        self(key)
    }
}

/// Where a rule came from, for the inspector's override chain (06 §3, D52).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Level {
    Builtin,
    Project,
    Workbook,
    Import,
    /// A saved rulebook from the host library (`use NAME`, D72).
    Library,
    Document,
}

impl Level {
    /// Lowercase name used in JSON.
    pub const fn as_str(self) -> &'static str {
        match self {
            Level::Builtin => "builtin",
            Level::Project => "project",
            Level::Workbook => "workbook",
            Level::Import => "import",
            Level::Library => "library",
            Level::Document => "document",
        }
    }
}

/// A host-supplied default rules file (project or workbook, D18).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DefaultRules {
    /// Canonical key passed to the resolver (or a built-in template name).
    pub key: String,
    /// `Level::Project` or `Level::Workbook`.
    pub level: Level,
}

/// Options for [`crate::parse`].
pub struct ParseOptions<'a> {
    /// Canonical key of the main document; relative imports resolve against its directory.
    pub path: String,
    /// Loads imported and included files.
    pub resolver: Option<&'a dyn Resolver>,
    /// Engine-half plugins (built-ins come from `selfscribe-plugins`).
    pub plugins: Option<&'a Registry>,
    /// Names of plugins registered only on the JS side; they get generic markers (D48).
    pub external_plugins: Vec<String>,
    /// Enable full-form `re` rules (also needs the `re` cargo feature).
    pub allow_re: bool,
    /// Pass `scheme://` imports to the resolver.
    pub allow_remote: bool,
    /// Admit refused elements such as `script` (D43).
    pub unsafe_html: bool,
    /// Render `input=` controls enabled (no `disabled`).
    pub forms: bool,
    /// Host data for the `var` target; overrides document variables.
    pub vars: Vec<(String, String)>,
    /// Project and workbook defaults, applied first (D18).
    pub defaults: Vec<DefaultRules>,
}

impl Default for ParseOptions<'_> {
    fn default() -> Self {
        ParseOptions {
            path: "document.self".to_string(),
            resolver: None,
            plugins: None,
            external_plugins: Vec::new(),
            allow_re: false,
            allow_remote: false,
            unsafe_html: false,
            forms: false,
            vars: Vec::new(),
            defaults: Vec::new(),
        }
    }
}

impl std::fmt::Debug for ParseOptions<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ParseOptions")
            .field("path", &self.path)
            .field("resolver", &self.resolver.is_some())
            .field("plugins", &self.plugins.map(Registry::names))
            .field("external_plugins", &self.external_plugins)
            .field("allow_re", &self.allow_re)
            .field("allow_remote", &self.allow_remote)
            .field("unsafe_html", &self.unsafe_html)
            .field("forms", &self.forms)
            .field("vars", &self.vars)
            .field("defaults", &self.defaults)
            .finish()
    }
}

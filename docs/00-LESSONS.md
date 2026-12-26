# Lessons from the earlier attempts

Five prototypes were built before this spec (React notes app, frameworkless CodeJar app,
a showcase site, a syntax guide, and a "worker engine"). They are deleted. This file
records what they taught so nobody has to read them.

## What went wrong

1. **String replacement instead of parsing.** Every engine ran rules as sequential
   regex or `split/join` replacements over the growing HTML string. Rules then matched
   each other's output. Fixes piled up: a "vault" to stash finished HTML behind
   placeholder tokens, `{terminal}` flags, ordering by trigger length, a 5000-iteration
   safety counter, a 150 ms circuit breaker. All of it is symptom management.
   **Rule: parse to an AST once, render from the AST. Rules never see HTML.**

2. **Operator soup.** Rule kinds were spelled `=* =^ =< =( =/ =@ =& =E` and later
   `== =() =>`. Nobody can remember which sigil is "line prefix" versus "inline".
   **Rule: rule kinds are words (`inline`, `line`, `block`, `word`).**

3. **Style shorthand nobody can read.** `=^ # s1.8em bold cEC4899 mb-2 hide`.
   Tailwind-like tokens looked compact and were unreadable a week later.
   **Rule: style is plain CSS in braces. Structure (the target) and style are separate.**
   Since D275 the braces also take whole English words with a fixed meaning (`bold`,
   `pill`, `on warm`, `line below`), which read a year later. Abbreviations stay out.

4. **Structure written as raw HTML strings.** `-> <li>*</li>` mixed template markup,
   capture slots and output. Escaping, nesting and grouping became guesswork.
   **Rule: the output is a target name plus attributes, not markup. HTML is one renderer.**

5. **`[EVAL: ...]` in templates.** The engine evaluated JavaScript from document
   content, then tried to sandbox it. A document should never carry executable code.
   **Rule: documents reference plugins by name; plugin code is registered by the host only.**

6. **Grouping was an afterthought.** `{wrap: ul}` regex-merged adjacent `<li>` tags
   after the fact. Lists and tables need first-class grouping and indentation nesting.
   **Rule: `group`, `nest`, `split` and `verbatim` are kernel-level primitives.**

7. **No provenance.** Once rendered, nothing knew which rule produced which span, so
   the editor could not highlight, fold or inspect from the same source of truth.
   **Rule: every AST node and every compiled rule carries an origin (file, line, rule id).**

## What was right and is kept

- The arrow `->` between "what it matches" and "what it becomes".
- Capture slots inside a literal pattern (`*`, `$1`). Now spelled `_`, `_1`, `_2`.
- Adjacency grouping (`{wrap: ul}`) as an idea. Now `group ul`.
- Verbatim regions (`{terminal}`, `nosubstyles`). Now `verbatim`.
- Named rule scopes (`=@namespace`, `:::use(x)`). Now `scope` / `@scope`.
- Keyword highlighting (`=@ TODO:`). Now `word TODO: -> ...`.
- Custom elements with attributes (`=E image:`). Deferred to v1.1 as `template`.
- Indentation-based folding, tables, a `hidden` flag for the rules block.
- A default that renders a document with no rules block as plain Markdown.

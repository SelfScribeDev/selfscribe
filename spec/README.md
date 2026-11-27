# The Selfscribe specification

This folder says exactly what a Selfscribe engine must do: for people building or changing an
engine, or checking a detail. To *use* Selfscribe, start with the
[guide](../docs/guide/getting-started.self) instead.

Read in order:

1. [01-kernel.md](01-kernel.md): the fixed part that reads the rules block
2. [02-rules.md](02-rules.md): the rule language
3. [03-pipeline.md](03-pipeline.md): from text and rules to a tree and HTML
4. [04-targets-plugins.md](04-targets-plugins.md): what rules can produce, plugins, forms, data, page settings
5. [05-workbook-project.md](05-workbook-project.md): imports, overrides, workbooks and folders
6. [06-editor.md](06-editor.md): what an editor built on the engine shows

[conformance/](conformance/) holds paired `.self` and `.html` files that every engine must
reproduce byte for byte. References like `D48` point to entries in
[docs/01-DECISIONS.md](../docs/01-DECISIONS.md), which record why each rule is as it is.

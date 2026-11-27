//! `progress`: a bar counting the task checkboxes of its section (D91).

use crate::util::{collapse, needs_line, open_tag};
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::push_escaped_text;
use selfscribe_core::Node;

/// A progress bar.
pub struct Progress;

impl Plugin for Progress {
    fn name(&self) -> &'static str {
        "progress"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "progress") {
            return out;
        }
        let (done, total) = ctx.tasks(node.span);
        let label = collapse(&node.text_content());
        let pct = (done * 100).checked_div(total).unwrap_or(0);
        let (max, now) = (total.to_string(), done.to_string());
        let mut html = String::new();
        open_tag(
            &mut html,
            "div",
            &["self-progress"],
            node,
            &[
                ("role", "progressbar"),
                ("aria-valuemin", "0"),
                ("aria-valuemax", &max),
                ("aria-valuenow", &now),
                ("aria-label", &label),
            ],
            &[],
        );
        html.push_str("<span class=\"self-progress-label\">");
        push_escaped_text(&mut html, &label);
        html.push_str(
            "</span><span class=\"self-progress-track\"><span class=\"self-progress-fill\" style=\"width:",
        );
        html.push_str(&pct.to_string());
        html.push_str("%\"></span></span><span class=\"self-progress-count\">");
        if total == 0 {
            html.push_str("no tasks");
        } else {
            html.push_str(&now);
            html.push_str(" of ");
            html.push_str(&max);
        }
        html.push_str("</span></div>");
        PluginOutput::Raw(html)
    }
}

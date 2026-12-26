/**
 * Engine messages in plain words (v1.6). The engine's messages are short and exact
 * ("unknown target 'x'"), made for the spec and the tests; the editor shows people this
 * version instead, which says what is wrong and what to do. Messages without a plain
 * version pass through unchanged.
 */

const PLAIN: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^unknown target '([^']+)'$/, (m) => `Nothing is called “${m[1]}”: it is not an HTML element or a plugin that is on. Check the word after ->, or turn the plugin on in Tools › Manage plugins…`],
  [/^missing target$/, () => 'This rule does not say what the text becomes: add an element after ->, like -> p or -> h2.'],
  [/^missing '->' in rule$/, () => 'This rule has no -> arrow between the pattern and what it becomes.'],
  [/^empty pattern$/, () => 'This rule has nothing to match: write the pattern before ->.'],
  [/^cannot resolve import '([^']+)'$/, (m) => `Cannot find “${m[1]}” to use: check the name, or open the folder it is in.`],
  [/^unknown directive '([^']+)'$/, (m) => `“${m[1]}” is not a rules-block word. A line starts with line, inline, block, word, use, set, off, palette, class, scope or rule.`],
  [/^unknown modifier '([^']+)'$/, (m) => `“${m[1]}” is not a rule option. The rule works without it.`],
  [/^block pattern needs '\.\.\.'$/, () => 'A block rule needs ... between its opening and closing line, like ::: note ... :::'],
  [/^cannot resolve include '([^']+)'$/, (m) => `Cannot find “${m[1]}” to include: check the name, or open the folder it is in.`],
  [/^unknown template '([^']+)'$/, (m) => `There is no rulebook called “${m[1]}”. Tools › Manage rulebooks… lists them.`],
  [/^unknown scope '([^']+)'$/, (m) => `No rules are written for a region called “${m[1]}” (@scope ${m[1]}).`],
  [/^unknown key '([^']+)' in rule$/, (m) => `“${m[1]}” is not a line of a long-form rule (where, match, out, style, editor, doc).`],
  [/^block pattern needs an opening and a closing literal$/, () => 'A block rule needs text to open it and text to close it, like ::: note ... :::'],
  [/^target '([^']+)' is not allowed$/, (m) => `A rule cannot make “${m[1]}”: Selfscribe leaves out elements that could run code or load other pages. For a web page use the embed plugin.`],
  [/^attribute '([^']+)' is not allowed$/, (m) => `The attribute “${m[1]}” is left out: it could run code or load something from the web.`],
  [/^unsafe url dropped$/, () => 'A link or picture address was left out: only http, https, mailto and addresses next to the document are allowed.'],
  [/^unsafe url '([^']+)'(.*)$/, (m) => `The address “${m[1]}” was left out${m[2]}: only http, https, mailto and addresses next to the document are allowed.`],
  [/^unsafe css dropped: '([^']+)'$/, (m) => `Part of this rule's CSS was left out (“${m[1]}”): CSS cannot load files or run anything.`],
  [/^unsafe style attribute dropped$/, () => 'A style attribute was left out: say how it looks in braces after the rule, like { teal bold }.'],
  [/^invalid value for '([^']+)': '([^']*)'$/, (m) => `“${m[2]}” is not something “${m[1]}” can take.`],
  [/^slot (\d+) not in pattern$/, (m) => `_${m[1]} is used after -> but the pattern has no _${m[1]}.`],
  [/^duplicate slot (\d+)$/, (m) => `_${m[1]} appears twice in the pattern. Number each _ once.`],
  [/^adjacent slots in pattern$/, () => 'Two _ in a row cannot be told apart: put some text between them.'],
  [/^word pattern needs a literal$/, () => 'A word rule needs some fixed text around its _, like @_ or #_.'],
  [/^word pattern has at most two slots$/, () => 'A word rule can have one or two _, like #_ or #_/_. Use an inline rule for more.'],
  [/^word pattern cannot contain the digit slot$/, () => 'A word rule cannot use _#. Write _ instead: it takes the whole word, digits included.'],
  [/^inline pattern must start and end with a literal$/, () => 'An inline pattern needs fixed text at both ends, like ==_== or [[_]], so Selfscribe knows where it stops.'],
  [/^pattern longer than (\d+) characters$/, (m) => `This pattern is longer than ${m[1]} characters. Make it shorter.`],
  [/^unclosed rules block$/, () => 'The rules block has no closing ~~~ line, so it is read as ordinary text.'],
  [/^unclosed block: expected closing (.+) for rule (\d+)$/, (m) => `This block is never closed: add a line with ${m[1]} where it should end.`],
  [/^off: no rule matches '([^']+)'$/, (m) => `off “${m[1]}” turns nothing off: no earlier rule has that pattern or name.`],
  [/^include needs a line or block rule$/, () => 'include works on a whole line or a block, not inside a line.'],
  [/^@end without @scope$/, () => 'This @end has no @scope before it.'],
  [/^remote imports are disabled: '([^']+)'$/, (m) => `Rules from the web are switched off here, so “${m[1]}” was not used.`],
  [/^(import|include) cycle: (.+)$/, (m) => `These files ${m[1] === 'import' ? 'use' : 'include'} each other in a circle (${m[2]}), so the loop is skipped.`],
  [/^nesting deeper than (\d+) levels$/, (m) => `Blocks are nested more than ${m[1]} deep. The deepest ones are shown as text.`],
  [/^inline nesting deeper than (\d+) levels$/, (m) => `Marks inside marks go more than ${m[1]} deep. The deepest are shown as text.`],
  [/^duplicate rule name '([^']+)'$/, (m) => `Two rules are named “${m[1]}” (as ${m[1]}). The later one wins.`],
  [/^invalid rule name '([^']*)'$/, (m) => `“${m[1]}” cannot be a rule name: use letters, digits and -.`],
  [/^repeated option '([^']+)'$/, (m) => `The option “${m[1]}” is written twice in this rule.`],
  [/^unknown view kind '([^']+)'$/, (m) => `“${m[1]}” is not a way to show data: table, cards, board, list, calendar, gantt or form.`],
  [/^unknown source '([^']+)'(.*)$/, (m) => `There is no data called “${m[1]}” here${m[2]}. A view needs a data block or a data file of that name.`],
  [/^unknown column '([^']+)'$/, (m) => `The data has no column called “${m[1]}”.`],
  [/^regex rules are disabled$/, () => 'Rules with regular expressions are switched off here.'],
  [/^incomplete rule$/, () => 'This long-form rule is missing a where, match or out line.'],
  [/^palette '([^']+)' has no value$/, (m) => `The colour “${m[1]}” has no value: write one after the name, like palette ${m[1]} #6741d9.`],
  [/^palette '([^']+)': a dark value works for colours only.*$/, (m) => `“${m[1]}” is not a single colour, so it cannot have a dark shade. Make it from palette colours that have one.`],
  [/^palette '([^']+)': unsafe or invalid (?:dark )?value '([^']*)'$/, (m) => `“${m[2]}” is not a colour “${m[1]}” can take. Try a hex colour such as #6741d9, a colour name, or color-mix().`],
  [/^palette name '([^']+)'.*$/, (m) => `“${m[1]}” cannot name a colour: use lower-case letters, digits and -, starting with a letter.`],
  [/^class '([^']+)' has no \{ css \}$/, (m) => `The class “${m[1]}” has no look: say how it looks in braces, like class ${m[1]} { teal bold }.`],
  [/^class '([^']+)': expected \{ css \} after the name$/, (m) => `The class “${m[1]}” needs its look in braces straight after the name.`],
  [/^palette '([^']+)': names starting with (\S+) belong to the editor$/, (m) => `“${m[1]}” starts with ${m[2]}, which the editor keeps for its own colours. Choose another name.`],
  [/^class '([^']+)': names starting with (\S+) belong to (?:Selfscribe|the editor)$/, (m) => `“${m[1]}” starts with ${m[2]}, which ${m[2] === 'self-' ? 'Selfscribe' : 'the editor'} keeps for itself. Choose another name.`],
  [/^class '([^']+)': unexpected '([^']*)' after the css$/, (m) => `“${m[2]}” after the class's braces is not understood. A class line ends with its braces.`],
  [/^class '([^']+)': after the name only an element .*$/, (m) => `After “${m[1]}” write one element, like ${m[1]} h3 or ${m[1]} > p, and at most ::before, ::after, ::marker, :hover, :first-child, :last-child or :nth-child().`],
  [/^class '([^']+)': after the name only .*$/, (m) => `After “${m[1]}” write ::before, ::after, ::marker, :hover, :first-child, :last-child or :nth-child(), or one element like ${m[1]} h3.`],
  [/^class name '([^']+)'.*$/, (m) => `“${m[1]}” cannot name a class: use letters, digits, - and _, starting with a letter.`],
  [/^missing class name$/, () => 'This class line has no name: write class NAME { … }.'],
  [/^input is not valid UTF-8$/, () => 'This file is not UTF-8 text; some characters could not be read.'],
];

/** The plain-words version of an engine message, or the message itself. */
export function plainMessage(message: string): string {
  for (const [re, say] of PLAIN) {
    const m = re.exec(message);
    if (m) return say(m);
  }
  return message;
}

/**
 * Grammars for the code highlighter (D84). Each is a short ordered list of rules (see
 * core.ts): comments and strings first, then the words of the language. Aim: good-looking,
 * predictable colours for the common case, not a full parser.
 */

import { words, type Grammar, type Rule } from "./core.js";

const r = (cls: Rule["cls"], pattern: string, extra: Partial<Rule> = {}): Rule => ({ cls, pattern, ...extra });

// ------------------------------------------------------------------ shared pieces

const NUM = String.raw`\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)[a-zA-Z]*\b|\B\.\d+\b`;
const DQ = String.raw`"(?:\\[\s\S]|[^"\\\n])*"`;
const SQ = String.raw`'(?:\\[\s\S]|[^'\\\n])*'`;
const SLASH_COMMENT = String.raw`\/\/.*`;
const BLOCK_COMMENT = String.raw`\/\*[\s\S]*?(?:\*\/|$(?![\s\S]))`;
const CALL = String.raw`\b[A-Za-z_$][\w$]*(?=\s*\()`;
const PROP = String.raw`(?<=\.)[A-Za-z_$][\w$]*`;
const OPS = String.raw`=>|->|::|\+\+|--|&&|\|\||\?\?=?|[<>!=]=?=?|[-+*/%^&|~?:]=?|<<=?|>>>?=?`;
const PUNCT = String.raw`[()[\]{},;.]`;
const CAPS = String.raw`\b[A-Z][A-Za-z0-9_]*[a-z][A-Za-z0-9_]*\b`;

const ESCAPES: Grammar = { rules: [r("e", String.raw`\\(?:u\{[\da-fA-F]+\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[\s\S])`)] };

interface CLike {
  keywords: string;
  types?: string;
  literals?: string;
  builtins?: string;
  /** Rules tried before comments and strings. */
  pre?: Rule[];
  /** Rules tried after strings, before words. */
  mid?: Rule[];
  strings?: Rule[];
  comments?: Rule[];
  flags?: string;
  caps?: boolean;
}

function clike(o: CLike): Grammar {
  return {
    flags: o.flags,
    rules: [
      ...(o.pre ?? []),
      ...(o.comments ?? [r("c", SLASH_COMMENT), r("c", BLOCK_COMMENT)]),
      ...(o.strings ?? [r("s", DQ, { inside: ESCAPES }), r("s", SQ, { inside: ESCAPES })]),
      ...(o.mid ?? []),
      r("k", words(o.keywords)),
      ...(o.literals ? [r("l", words(o.literals))] : []),
      ...(o.types ? [r("t", words(o.types))] : []),
      ...(o.builtins ? [r("b", words(o.builtins))] : []),
      r("n", NUM),
      r("f", CALL),
      r("x", PROP),
      ...(o.caps === false ? [] : [r("t", CAPS)]),
      r("o", OPS),
      r("p", PUNCT),
    ],
  };
}

// ------------------------------------------------------------------ AutoHotkey (v2, v1 friendly)

const AHK_FUNCS =
  "Abs ACos ASin ATan BlockInput Buffer CallbackCreate CallbackFree CaretGetPos Ceil Chr Click ClipboardAll ClipWait ComCall ComObjActive ComObjArray ComObjConnect ComObject ComObjFlags ComObjFromPtr ComObjGet ComObjQuery ComObjType ComObjValue ComValue ControlAddItem ControlChooseIndex ControlChooseString ControlClick ControlDeleteItem ControlFindItem ControlFocus ControlGetChecked ControlGetChoice ControlGetClassNN ControlGetEnabled ControlGetFocus ControlGetHwnd ControlGetIndex ControlGetItems ControlGetPos ControlGetStyle ControlGetExStyle ControlGetText ControlGetVisible ControlHide ControlHideDropDown ControlMove ControlSend ControlSendText ControlSetChecked ControlSetEnabled ControlSetStyle ControlSetExStyle ControlSetText ControlShow ControlShowDropDown CoordMode Cos Critical DateAdd DateDiff DetectHiddenText DetectHiddenWindows DirCopy DirCreate DirDelete DirExist DirMove DirSelect DllCall Download DriveEject DriveGetCapacity DriveGetFileSystem DriveGetLabel DriveGetList DriveGetSerial DriveGetSpaceFree DriveGetStatus DriveGetStatusCD DriveGetType DriveLock DriveRetract DriveSetLabel DriveUnlock EditGetCurrentCol EditGetCurrentLine EditGetLine EditGetLineCount EditGetSelectedText EditPaste EnvGet EnvSet Exit ExitApp Exp FileAppend FileCopy FileCreateShortcut FileDelete FileEncoding FileExist FileGetAttrib FileGetShortcut FileGetSize FileGetTime FileGetVersion FileInstall FileMove FileOpen FileRead FileRecycle FileRecycleEmpty FileSelect FileSetAttrib FileSetTime Float Floor Format FormatTime GetKeyName GetKeySC GetKeyState GetKeyVK GetMethod GroupActivate GroupAdd GroupClose GroupDeactivate Gui GuiCtrlFromHwnd GuiFromHwnd HasBase HasMethod HasProp HotIf HotIfWinActive HotIfWinExist HotIfWinNotActive HotIfWinNotExist Hotkey Hotstring IL_Add IL_Create IL_Destroy ImageSearch IniDelete IniRead IniWrite InputBox InputHook InstallKeybdHook InstallMouseHook InStr Integer IsAlnum IsAlpha IsDigit IsFloat IsInteger IsLabel IsLower IsNumber IsObject IsSet IsSetRef IsSpace IsTime IsUpper IsXDigit KeyHistory KeyWait ListHotkeys ListLines ListVars ListViewGetContent LoadPicture Log Ln LTrim Map Max Menu MenuBar MenuFromHandle MenuSelect Min Mod MonitorGet MonitorGetCount MonitorGetName MonitorGetPrimary MonitorGetWorkArea MouseClick MouseClickDrag MouseGetPos MouseMove MsgBox Number NumGet NumPut ObjAddRef ObjBindMethod ObjFromPtr ObjFromPtrAddRef ObjGetBase ObjGetCapacity ObjHasOwnProp ObjOwnPropCount ObjOwnProps ObjPtr ObjPtrAddRef ObjRelease ObjSetBase ObjSetCapacity OnClipboardChange OnError OnExit OnMessage Ord OutputDebug Pause Persistent PixelGetColor PixelSearch PostMessage ProcessClose ProcessExist ProcessGetName ProcessGetParent ProcessGetPath ProcessSetPriority ProcessWait ProcessWaitClose Random RegCreateKey RegDelete RegDeleteKey RegExMatch RegExReplace RegRead RegWrite Reload Round RTrim Run RunAs RunWait Send SendEvent SendInput SendLevel SendMessage SendMode SendPlay SendText SetCapsLockState SetControlDelay SetDefaultMouseSpeed SetKeyDelay SetMouseDelay SetNumLockState SetRegView SetScrollLockState SetStoreCapsLockMode SetTimer SetTitleMatchMode SetWinDelay SetWorkingDir Shutdown Sin Sleep Sort SoundBeep SoundGetInterface SoundGetMute SoundGetName SoundGetVolume SoundPlay SoundSetMute SoundSetVolume SplitPath Sqrt StatusBarGetText StatusBarWait StrCompare StrGet String StrLen StrLower StrPtr StrPut StrReplace StrSplit StrTitle StrUpper SubStr Suspend SysGet SysGetIPAddresses Tan Thread ToolTip TraySetIcon TrayTip Trim Type VarSetStrCapacity VerCompare WinActivate WinActivateBottom WinActive WinClose WinExist WinGetAlwaysOnTop WinGetClass WinGetClientPos WinGetControls WinGetControlsHwnd WinGetCount WinGetEnabled WinGetExStyle WinGetID WinGetIDLast WinGetList WinGetMinMax WinGetPID WinGetPos WinGetProcessName WinGetProcessPath WinGetStyle WinGetText WinGetTitle WinGetTransColor WinGetTransparent WinHide WinKill WinMaximize WinMinimize WinMinimizeAll WinMinimizeAllUndo WinMove WinMoveBottom WinMoveTop WinRedraw WinRestore WinSetAlwaysOnTop WinSetEnabled WinSetExStyle WinSetRegion WinSetStyle WinSetTitle WinSetTransColor WinSetTransparent WinShow WinWait WinWaitActive WinWaitClose WinWaitNotActive Array Object Func BoundFunc Closure Enumerator Error OSError TypeError ValueError IndexError MemberError PropertyError MethodError UnsetError UnsetItemError TargetError TimeoutError ZeroDivisionError MemoryError Class Primitive VarRef ComObjRef InputHook";

const AHK_STRING_INSIDE: Grammar = {
  rules: [r("e", "`[\\s\\S]"), r("e", String.raw`\{(?:[!#^+]*(?:[A-Za-z]\w*|[^}\s])(?: (?:down|up|\d+))?)\}`, {}), r("v", "%\\w+%")],
};

export const autohotkey: Grammar = {
  flags: "i",
  rules: [
    r("c", String.raw`^[ \t]*\/\*[\s\S]*?(?:^[ \t]*\*\/|$(?![\s\S]))`),
    r("c", String.raw`(?:^|(?<=[ \t]));.*`),
    // Hotstrings `:*:btw::` and hotkeys `^!s::`, `~LButton & a up::` (before directives: `#n::`).
    r("f", String.raw`^[ \t]*:[\w*?]*:[^\n]*?::`),
    r("f", String.raw`^[ \t]*(?:[~$*!^+#<>]*(?:\w+|[^\s\w:;]))(?:[ \t]+&[ \t]+[~$*]*\w+)?(?:[ \t]+up)?::`),
    r("m", String.raw`^[ \t]*#\w+`),
    r("s", '"(?:`[\\s\\S]|[^"`\\n])*"', { inside: AHK_STRING_INSIDE }),
    r("s", "'(?:`[\\s\\S]|[^'`\\n])*'", { inside: AHK_STRING_INSIDE }),
    r("t", String.raw`(?<=\b(?:class|extends)\s+)[\w.]+`),
    r("k", words("and as break case catch class continue default else extends finally for global goto if in is isset local loop not or return static super switch throw try until while get set new")),
    r("l", words("true false unset this")),
    r("b", String.raw`\bA_\w+`),
    r("b", words(AHK_FUNCS)),
    r("f", String.raw`^[ \t]*\w+:(?=[ \t]*(?:;.*)?$)`),
    r("n", String.raw`\b0x[\da-f]+\b|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b`),
    r("f", String.raw`\b[A-Za-z_]\w*(?=\()`),
    r("x", String.raw`(?<=\.)[A-Za-z_]\w*`),
    r("v", String.raw`%\w+%`),
    r("o", String.raw`:=|\+=|-=|\*=|\/=|\/\/=|\.=|\|=|&=|\^=|>>=|<<=|\?\?|=>|==|!=|<=|>=|&&|\|\||\*\*|\/\/|[-+*/<>=!~^&|?:.]`),
    r("p", String.raw`[()[\]{},]`),
  ],
};

// ------------------------------------------------------------------ JavaScript and TypeScript

const JS_KEYWORDS =
  "async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static switch throw try typeof var void while with yield";
const TS_KEYWORDS = `${JS_KEYWORDS} abstract as asserts declare enum implements infer interface is keyof namespace override private protected public readonly satisfies type unique`;
const JS_LITERALS = "true false null undefined NaN Infinity this super";
const JS_BUILTINS = "console window document globalThis Math JSON Object Array String Number Boolean Promise Map Set WeakMap Symbol Date RegExp Error require module process";
const TEMPLATE: Rule = {
  cls: "s",
  pattern: "`(?:\\\\[\\s\\S]|\\$\\{[^}]*\\}|[^`\\\\])*`",
  inside: { rules: [r("e", String.raw`\\[\s\S]`), r("v", String.raw`\$\{[^}]*\}`)] },
};
const REGEX_LIT: Rule = r("r", String.raw`(?<=(?:^|[=(,:;!&|?{}[+\-*%<>~^]|\breturn|\btypeof)\s*)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[dgimsuyv]*`);

export const javascript: Grammar = clike({
  keywords: JS_KEYWORDS,
  literals: JS_LITERALS,
  builtins: JS_BUILTINS,
  pre: [],
  strings: [r("s", DQ, { inside: ESCAPES }), r("s", SQ, { inside: ESCAPES }), TEMPLATE],
  mid: [REGEX_LIT, r("m", String.raw`@[A-Za-z_]\w*`)],
});

export const typescript: Grammar = clike({
  keywords: TS_KEYWORDS,
  literals: JS_LITERALS,
  types: "string number boolean bigint symbol any unknown never void object",
  builtins: JS_BUILTINS,
  strings: [r("s", DQ, { inside: ESCAPES }), r("s", SQ, { inside: ESCAPES }), TEMPLATE],
  mid: [REGEX_LIT, r("m", String.raw`@[A-Za-z_]\w*`), r("t", String.raw`(?<=:\s*)[A-Za-z_]\w*(?=\s*[=;,)|&[\]>])`)],
});

// ------------------------------------------------------------------ Python

export const python: Grammar = {
  rules: [
    r("c", "#.*"),
    r("s", String.raw`\b[rRbBuUfF]{0,2}(?:"""[\s\S]*?(?:"""|$(?![\s\S]))|'''[\s\S]*?(?:'''|$(?![\s\S])))`),
    r("s", String.raw`\b[rRbBuUfF]{0,2}(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')`, { inside: { rules: [r("e", String.raw`\\.`), r("v", String.raw`\{[^{}\n]*\}`)] } }),
    r("s", String.raw`(?:"""[\s\S]*?(?:"""|$(?![\s\S]))|'''[\s\S]*?(?:'''|$(?![\s\S])))`),
    r("s", String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`, { inside: { rules: [r("e", String.raw`\\.`)] } }),
    r("m", String.raw`^[ \t]*@[\w.]+`),
    r("f", String.raw`(?<=\bdef\s+)\w+`),
    r("t", String.raw`(?<=\bclass\s+)\w+`),
    r("k", words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case")),
    r("l", words("True False None")),
    r("v", words("self cls")),
    r("b", words("print len range int str float list dict set tuple bool open input isinstance enumerate zip map filter sorted sum min max abs any all type super object iter next repr format round hasattr getattr setattr Exception ValueError TypeError KeyError")),
    r("n", String.raw`\b(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:e[+-]?\d+)?j?)\b`),
    r("f", String.raw`\b[A-Za-z_]\w*(?=\()`),
    r("x", String.raw`(?<=\.)[A-Za-z_]\w*`),
    r("t", CAPS),
    r("o", String.raw`\*\*=?|\/\/=?|->|:=|[-+*/%@&|^~<>!=]=?`),
    r("p", String.raw`[()[\]{},;:.]`),
  ],
};

// ------------------------------------------------------------------ Rust, C, C++, C#, Go, Java, Kotlin, Swift, PHP

export const rust: Grammar = clike({
  keywords:
    "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return static struct super trait type unsafe use where while",
  literals: "true false self Self",
  types: "i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box Rc Arc HashMap",
  builtins: "Some None Ok Err",
  strings: [r("s", String.raw`b?r#*"[\s\S]*?"#*`), r("s", DQ, { inside: ESCAPES }), r("s", String.raw`b?'(?:\\.|[^'\\\n])'`)],
  mid: [r("m", String.raw`#!?\[[^\]\n]*\]`), r("m", String.raw`'[a-z_]\w*\b(?!')`), r("f", String.raw`\b\w+!`)],
});

const C_KEYWORDS = "auto break case const continue default do else enum extern for goto if inline register restrict return sizeof static struct switch typedef union volatile while";
const C_TYPES = "void char short int long float double signed unsigned bool size_t int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t FILE";
const PREPROC: Rule = r("m", String.raw`^[ \t]*#[ \t]*\w+(?:[ \t]+(?:<[^>\n]*>|"[^"\n]*"))?`);

export const c: Grammar = clike({ keywords: C_KEYWORDS, types: C_TYPES, literals: "NULL true false", pre: [PREPROC] });

export const cpp: Grammar = clike({
  keywords: `${C_KEYWORDS} alignas alignof catch class concept consteval constexpr constinit co_await co_return co_yield decltype delete explicit export final friend mutable namespace new noexcept operator override private protected public requires static_assert template this throw try typename using virtual`,
  types: `${C_TYPES} auto wchar_t char8_t char16_t char32_t std string vector map unique_ptr shared_ptr`,
  literals: "nullptr NULL true false",
  pre: [PREPROC],
  strings: [r("s", String.raw`R"(?:[^(\s]*)\([\s\S]*?\)[^)"\s]*"`), r("s", DQ, { inside: ESCAPES }), r("s", SQ, { inside: ESCAPES })],
});

export const csharp: Grammar = clike({
  keywords:
    "abstract as base break case catch checked class const continue default delegate do else enum event explicit extern finally fixed for foreach goto if implicit in interface internal is lock namespace new operator out override params private protected public readonly record ref return sealed sizeof stackalloc static struct switch this throw try typeof unchecked unsafe using virtual volatile while async await var dynamic get set init value when where yield nameof",
  types: "bool byte char decimal double float int long object sbyte short string uint ulong ushort void",
  literals: "true false null",
  pre: [r("m", String.raw`^[ \t]*#[ \t]*\w+.*`)],
  strings: [r("s", String.raw`\$?@"(?:""|[^"])*"|@\$"(?:""|[^"])*"`), r("s", String.raw`\$"(?:\\.|\{[^}\n]*\}|[^"\\\n])*"`, { inside: { rules: [r("v", String.raw`\{[^}\n]*\}`), r("e", String.raw`\\.`)] } }), r("s", DQ, { inside: ESCAPES }), r("s", SQ)],
  mid: [r("m", String.raw`(?<=^[ \t]*)\[[A-Z]\w*(?:\([^)\n]*\))?\]`)],
});

export const go: Grammar = clike({
  keywords: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
  types: "bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr any",
  literals: "true false nil iota",
  builtins: "append cap close complex copy delete imag len make new panic print println real recover",
  strings: [r("s", "`[^`]*`"), r("s", DQ, { inside: ESCAPES }), r("s", SQ, { inside: ESCAPES })],
});

export const java: Grammar = clike({
  keywords:
    "abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static strictfp super switch synchronized this throw throws transient try volatile while var record sealed permits yield",
  types: "boolean byte char double float int long short void",
  literals: "true false null",
  strings: [r("s", String.raw`"""[\s\S]*?"""`), r("s", DQ, { inside: ESCAPES }), r("s", SQ, { inside: ESCAPES })],
  mid: [r("m", String.raw`@[A-Za-z_]\w*`)],
});

export const kotlin: Grammar = clike({
  keywords:
    "abstract annotation as break by catch class companion const constructor continue crossinline data do else enum expect external final finally for fun get if import in infix init inline inner interface internal is lateinit noinline object open operator out override package private protected public reified return sealed set super suspend tailrec this throw try typealias val var vararg when where while",
  literals: "true false null",
  strings: [r("s", String.raw`"""[\s\S]*?"""`), r("s", DQ, { inside: { rules: [r("e", String.raw`\\.`), r("v", String.raw`\$\{[^}\n]*\}|\$\w+`)] } }), r("s", SQ, { inside: ESCAPES })],
  mid: [r("m", String.raw`@[A-Za-z_]\w*`)],
});

export const swift: Grammar = clike({
  keywords:
    "associatedtype break case catch class continue default defer deinit do else enum extension fallthrough fileprivate for func guard if import in init inout internal is let open operator private protocol public repeat rethrows return self Self static struct subscript super switch throw throws try typealias var where while async await some any",
  literals: "true false nil",
  types: "Int Double Float String Bool Character Array Dictionary Set Optional",
  mid: [r("m", String.raw`@\w+|#\w+`)],
});

export const php: Grammar = clike({
  keywords:
    "abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile enum extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield",
  literals: "true false null TRUE FALSE NULL",
  pre: [r("m", String.raw`<\?(?:php|=)?|\?>`)],
  comments: [r("c", SLASH_COMMENT), r("c", "#(?!\\[).*"), r("c", BLOCK_COMMENT)],
  mid: [r("v", String.raw`\$\w+`)],
});

export const ruby: Grammar = {
  rules: [
    r("c", "#.*"),
    r("c", String.raw`^=begin[\s\S]*?^=end`),
    r("s", String.raw`"(?:\\.|#\{[^}]*\}|[^"\\])*"`, { inside: { rules: [r("e", String.raw`\\.`), r("v", String.raw`#\{[^}]*\}`)] } }),
    r("s", String.raw`'(?:\\.|[^'\\])*'`),
    r("l", String.raw`:\w+[?!]?`),
    r("k", words("alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require require_relative attr_accessor attr_reader")),
    r("l", words("true false nil")),
    r("v", String.raw`@@?\w+|\$\w+`),
    r("n", NUM),
    r("f", String.raw`(?<=\bdef\s+)[\w.]+[?!=]?`),
    r("t", String.raw`\b[A-Z]\w*`),
    r("o", OPS),
    r("p", PUNCT),
  ],
};

export const lua: Grammar = {
  rules: [
    r("c", String.raw`--\[=*\[[\s\S]*?\]=*\]|--.*`),
    r("s", String.raw`\[(?:=*)\[[\s\S]*?\](?:=*)\]`),
    r("s", DQ, { inside: ESCAPES }),
    r("s", SQ, { inside: ESCAPES }),
    r("k", words("and break do else elseif end for function goto if in local not or repeat return then until while")),
    r("l", words("true false nil self")),
    r("b", words("print pairs ipairs require type tostring tonumber table string math os io error pcall select setmetatable getmetatable")),
    r("n", NUM),
    r("f", CALL),
    r("x", PROP),
    r("o", String.raw`\.\.\.?|[=~<>]=|[-+*/%^#<>=]`),
    r("p", String.raw`[()[\]{},;:.]`),
  ],
};

// ------------------------------------------------------------------ shells

const SH_STRING_INSIDE: Grammar = { rules: [r("e", String.raw`\\.`), r("v", String.raw`\$\{[^}\n]*\}|\$\([^)\n]*\)|\$[\w@#?$!*-]`)] };

export const shell: Grammar = {
  rules: [
    r("m", String.raw`^[$#>][ \t](?=\S)`),
    r("c", String.raw`(?:^|(?<=[ \t;]))#.*`),
    r("s", String.raw`"(?:\\[\s\S]|[^"\\])*"`, { inside: SH_STRING_INSIDE }),
    r("s", String.raw`'[^']*'`),
    r("s", String.raw`<<-?[ \t]*(?:'EOF'|"EOF"|EOF)[\s\S]*?^[ \t]*EOF$`),
    r("v", String.raw`\$\{[^}\n]*\}|\$\([^)\n]*\)|\$[\w@#?$!*-]`),
    r("k", words("if then else elif fi for while until do done case esac in function select return break continue exit export local readonly declare unset shift source time")),
    r("b", words("echo printf cd ls cat grep sed awk find xargs mkdir rm cp mv chmod chown touch curl wget git npm pnpm node npx cargo python pip docker kubectl ssh sudo tar zip unzip head tail sort uniq wc cut tr tee test read eval exec set trap kill ps")),
    r("a", String.raw`(?<=\s)--?[A-Za-z][\w-]*`),
    r("n", String.raw`\b\d+\b`),
    r("x", String.raw`\b[A-Za-z_]\w*(?==)`),
    r("o", String.raw`&&|\|\||;;|[|&;<>]|>>|2>&1`),
    r("p", String.raw`[()[\]{}]`),
  ],
};

const PS_VERBS =
  "Add Approve Assert Backup Block Build Checkpoint Clear Close Compare Complete Compress Confirm Connect Convert ConvertFrom ConvertTo Copy Debug Deny Deploy Disable Disconnect Dismount Edit Enable Enter Exit Expand Export Find Format Get Grant Group Hide Import Initialize Install Invoke Join Limit Lock Measure Merge Mount Move New Open Optimize Out Ping Pop Protect Publish Push Read Receive Redo Register Remove Rename Repair Request Reset Resize Resolve Restart Restore Resume Revoke Save Search Select Send Set Show Skip Sort Split Start Step Stop Submit Suspend Switch Sync Test Trace Unblock Undo Uninstall Unlock Unprotect Unpublish Unregister Update Use Wait Watch Where Write ForEach";

export const powershell: Grammar = {
  flags: "i",
  rules: [
    r("c", String.raw`<#[\s\S]*?#>`),
    r("c", "#.*"),
    r("s", String.raw`@"[\s\S]*?^"@`, { inside: SH_STRING_INSIDE }),
    r("s", String.raw`@'[\s\S]*?^'@`),
    r("s", String.raw`"(?:\`[\s\S]|""|[^"\`])*"`, { inside: { rules: [r("e", "`."), r("v", String.raw`\$\([^)\n]*\)|\$\{[^}\n]*\}|\$[\w:]+`)] } }),
    r("s", "'(?:''|[^'])*'"),
    r("v", String.raw`\$\{[^}\n]*\}|\$[\w:?^$]+`),
    r("f", String.raw`\b(?:${PS_VERBS.split(" ").join("|")})-[A-Za-z]\w*`),
    r("o", String.raw`(?<![\w-])-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|and|or|not|xor|is|isnot|as|f|join|split|band|bor)\b`),
    r("k", words("begin break catch class continue data default do dynamicparam else elseif end enum exit filter finally for foreach from function if in param process return switch throw trap try until using while")),
    r("t", String.raw`\[[\w.]+(?:\[\])?\]`),
    r("a", String.raw`(?<=\s)-[A-Za-z]\w*`),
    r("l", String.raw`\$(?:true|false|null)\b`),
    r("n", String.raw`\b\d+(?:\.\d+)?(?:kb|mb|gb|tb)?\b|\b0x[\da-f]+\b`),
    r("x", String.raw`(?<=\.)[A-Za-z_]\w*`),
    r("o", String.raw`[-+*/%=!<>|]=?`),
    r("p", String.raw`[()[\]{},;.@]`),
  ],
};

export const batch: Grammar = {
  flags: "i",
  rules: [
    r("c", String.raw`^[ \t@]*(?:rem\b|::).*`),
    r("f", String.raw`^[ \t]*:\w+`),
    r("s", String.raw`"[^"\n]*"`, { inside: { rules: [r("v", String.raw`%[\w~:,=-]+%|%~?\w|![\w]+!`)] } }),
    r("v", String.raw`%[\w~:,=-]+%|%%?~?\w|![\w]+!`),
    r("k", words("if else for do in goto call set setlocal endlocal echo exit not exist defined errorlevel equ neq lss leq gtr geq shift pause start cd pushd popd")),
    r("m", String.raw`^[ \t]*@`),
    r("o", String.raw`==|[|&<>]`),
    r("p", String.raw`[()]`),
  ],
};

// ------------------------------------------------------------------ data and config

export const sql: Grammar = {
  flags: "i",
  rules: [
    r("c", "--.*"),
    r("c", BLOCK_COMMENT),
    r("s", String.raw`'(?:''|[^'])*'`),
    r("v", String.raw`"(?:""|[^"])*"|\[[^\]\n]+\]|\x60[^\x60\n]+\x60`),
    r("k", words("add all alter and any as asc begin between by case cast check column commit constraint create cross database default delete desc distinct drop else end exists foreign from full group having if in index inner insert into is join key left like limit not null offset on or order outer primary references replace returning right rollback select set table then transaction truncate union unique update using values view when where with over partition window recursive")),
    r("t", words("int integer bigint smallint tinyint decimal numeric float real double char varchar text nvarchar date time datetime timestamp boolean bool blob json uuid serial")),
    r("l", words("true false null")),
    r("f", String.raw`\b[A-Za-z_]\w*(?=\s*\()`),
    r("n", String.raw`\b\d+(?:\.\d+)?\b`),
    r("v", String.raw`[@:$]\w+`),
    r("o", String.raw`<>|[<>!=]=?|\|\||[-+*/%]`),
    r("p", String.raw`[(),;.]`),
  ],
};

export const json: Grammar = {
  rules: [
    r("c", SLASH_COMMENT),
    r("c", BLOCK_COMMENT),
    r("x", String.raw`"(?:\\.|[^"\\\n])*"(?=\s*:)`),
    r("s", DQ, { inside: ESCAPES }),
    r("l", words("true false null")),
    r("n", String.raw`-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b`),
    r("p", String.raw`[{}[\],:]`),
  ],
};

export const yaml: Grammar = {
  rules: [
    r("c", String.raw`(?:^|(?<=\s))#.*`),
    r("m", String.raw`^(?:---|\.\.\.)(?=\s|$)`),
    r("x", String.raw`(?<=^[ \t]*(?:- +)*)(?:"[^"\n]*"|'[^'\n]*'|[^\s#:'"\-][^#:\n]*?|-[^\s#:][^#:\n]*?)(?=[ \t]*:(?:\s|$))`),
    r("s", String.raw`"(?:\\.|[^"\\\n])*"|'(?:''|[^'\n])*'`),
    r("v", String.raw`[&*][\w-]+`),
    r("t", String.raw`!!?[\w/]+`),
    r("l", String.raw`(?<=:[ \t]+|-[ \t]+)(?:true|false|null|yes|no|on|off|~)(?=[ \t]*(?:#|$))`),
    r("n", String.raw`(?<=:[ \t]+|-[ \t]+)[-+]?(?:\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?|0x[\da-f]+)(?=[ \t]*(?:#|$))`),
    r("o", String.raw`(?<=:[ \t]*)[|>][-+]?\d*(?=[ \t]*$)`),
    r("p", String.raw`^[ \t]*-(?=\s)|[{}[\],:]`),
  ],
};

export const toml: Grammar = {
  rules: [
    r("c", "#.*"),
    r("h", String.raw`^[ \t]*\[\[?[^\]\n]+\]\]?`),
    r("x", String.raw`^[ \t]*[\w."'-]+(?=[ \t]*=)`),
    r("s", String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''`),
    r("s", DQ, { inside: ESCAPES }),
    r("s", String.raw`'[^'\n]*'`),
    r("n", String.raw`\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?\b`),
    r("l", words("true false inf nan")),
    r("n", String.raw`[-+]?\b(?:0x[\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b`),
    r("p", String.raw`[{}[\],=.]`),
  ],
};

export const ini: Grammar = {
  rules: [
    r("c", String.raw`^[ \t]*[;#].*`),
    r("h", String.raw`^[ \t]*\[[^\]\n]*\]`),
    r("x", String.raw`^[ \t]*[^=\n;#[]+?(?=[ \t]*=)`),
    r("o", "="),
    r("s", String.raw`(?<==[ \t]*)[^\n;#]+`),
  ],
};

// ------------------------------------------------------------------ web

const TAG_INSIDE: Grammar = {
  rules: [
    r("g", String.raw`^<\/?[A-Za-z][\w:.-]*`),
    r("s", String.raw`"[^"]*"|'[^']*'`),
    r("a", String.raw`[^\s=/>"']+`),
    r("p", String.raw`\/?>|=`),
  ],
};

export const css: Grammar = {
  flags: "i",
  rules: [
    r("c", BLOCK_COMMENT),
    r("c", String.raw`(?<=^|[ \t;{}])\/\/.*`),
    r("k", String.raw`@[\w-]+`),
    r("s", DQ),
    r("s", SQ),
    r("v", String.raw`--[\w-]+|\$[\w-]+`),
    r("x", String.raw`(?<=[{;]\s*|^[ \t]*)[\w-]+(?=[ \t]*:(?!:)[^{};\n]*(?:;|$|\}))`),
    r("g", String.raw`(?<=^[ \t]*|\}[ \t]*|,[ \t]*)[^{}\s;,][^{};,\n]*?(?=[ \t]*[{,])`),
    r("k", String.raw`!important\b`),
    r("n", String.raw`#[\da-f]{3,8}\b|[-+]?(?:\d*\.\d+|\d+)(?:%|[a-z]+)?`),
    r("f", String.raw`[\w-]+(?=\()`),
    r("o", String.raw`[>+~*]|::?`),
    r("p", String.raw`[{}();,:]`),
  ],
};

export const html: Grammar = {
  flags: "i",
  rules: [
    r("c", String.raw`<!--[\s\S]*?(?:-->|$(?![\s\S]))`),
    r("m", String.raw`<![A-Za-z][^>]*>|<\?[\s\S]*?\?>`),
    r("s", String.raw`<!\[CDATA\[[\s\S]*?\]\]>`),
    {
      cls: null,
      pattern: String.raw`(?<=<script\b[^>]*>)[\s\S]*?(?=<\/script>)`,
      embed: (m) => ["javascript", 0, m.length],
    },
    {
      cls: null,
      pattern: String.raw`(?<=<style\b[^>]*>)[\s\S]*?(?=<\/style>)`,
      embed: (m) => ["css", 0, m.length],
    },
    r("g", String.raw`<\/?[A-Za-z][\w:.-]*(?:\s+[^\s=/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*\s*\/?>`, { inside: TAG_INSIDE }),
    r("e", String.raw`&(?:#\d+|#x[\da-f]+|[a-z]\w*);`),
  ],
};

// ------------------------------------------------------------------ Markdown, Selfscribe, diff, regex

const FENCE = String.raw`^[ \t]*(?:\x60{3,}|~{3,})[^\n]*\n[\s\S]*?\n[ \t]*(?:\x60{3,}|~{3,})[ \t]*$`;

function fenceEmbed(m: string): [string, number, number] | null {
  const nl = m.indexOf("\n");
  const last = m.lastIndexOf("\n");
  if (nl < 0 || last <= nl) return null;
  const lang = m.slice(0, nl).replace(/^[ \t]*(?:`{3,}|~{3,})/, "").trim().split(/\s+/)[0] ?? "";
  return lang ? [lang, nl + 1, last + 1] : null;
}

const MD_INLINE: Rule[] = [
  r("s", String.raw`\x60[^\x60\n]+\x60`),
  r("u", String.raw`!?\[[^\]\n]*\]\([^)\n]*\)|<https?:[^>\s]+>`),
  r("st", String.raw`\*\*[^*\n]+\*\*|__[^_\n]+__`),
  r("em", String.raw`(?<![\w*])\*[^*\s][^*\n]*\*(?!\w)|(?<!\w)_[^_\s][^_\n]*_(?!\w)`),
  r("d", String.raw`~~[^~\n]+~~`),
  r("e", String.raw`\\[\\\x60*_{}\[\]()#+\-.!|~<>]`),
];

export const markdown: Grammar = {
  rules: [
    { cls: "s", pattern: FENCE, embed: fenceEmbed },
    r("c", String.raw`<!--[\s\S]*?-->`),
    r("h", String.raw`^[ \t]*#{1,6}[ \t].*|^.+\n(?:=+|-+)[ \t]*$`),
    r("p", String.raw`^[ \t]*(?:[-*+]|\d+[.)])(?=[ \t])|^[ \t]*>`),
    r("m", String.raw`^[ \t]*(?:---|\*\*\*|___)[ \t]*$`),
    r("p", String.raw`^[ \t]*\|[-: |]+\|[ \t]*$|\|`),
    r("l", String.raw`(?<=^[ \t]*[-*+][ \t]+)\[[ xX]\]`),
    ...MD_INLINE,
    r("g", String.raw`<\/?[A-Za-z][^>\n]*>`),
  ],
};

const SELFSCRIBE_RULES: Grammar = {
  rules: [
    r("m", String.raw`^[ \t]*~~~[ \t]*selfscribe[ \t]*$|^[ \t]*~~~[ \t]*$`),
    r("c", String.raw`^[ \t]*#.*|(?<=\S[ \t]{2,})#[ \t].*`),
    r("k", String.raw`^[ \t]*(?:use|set|off|scope|rule|line|inline|block|word|where|match|re|out|style|editor|doc|palette|class)\b`),
    // The name a palette entry or a class line gives (D129, D130), and a palette block's
    // indented entries.
    r("t", String.raw`(?<=^[ \t]*(?:palette|class)[ \t]+)[a-zA-Z][\w-]*|^[ \t]{2,}[a-z][\w-]*(?=[ \t]{2,}\S)`),
    r("m", String.raw`(?<=[ \t])dark(?=[ \t])`),
    r("n", String.raw`#[\da-fA-F]{3,8}\b`),
    r("s", String.raw`\{[^}\n]*\}`),
    r("s", String.raw`"[^"\n]*"`),
    r("o", "->"),
    r("t", String.raw`(?<=->[ \t]+)[\w.-]+`),
    r("a", String.raw`\b[a-z][\w-]*=(?:"[^"\n]*"|\S+)`),
    r("m", words("verbatim group nest split fold keep bound input checked as")),
    r("v", String.raw`(?<![\w\\])[_$]#?\d?(?!\w)`),
    r("p", String.raw`\.\.\.`),
    r("e", String.raw`\\.`),
  ],
};

export const selfscribe: Grammar = {
  rules: [r(null, String.raw`^[ \t]*~~~[ \t]*selfscribe[ \t]*\n[\s\S]*?^[ \t]*~~~[ \t]*$`, { inside: SELFSCRIBE_RULES }), r("m", String.raw`^[ \t]*@(?:scope\b.*|end\b)`), ...markdown.rules],
};

export const diff: Grammar = {
  rules: [
    r("m", String.raw`^(?:diff|index|similarity|rename|new file|deleted file) .*|^(?:\+\+\+|---)[ \t].*`),
    r("f", String.raw`^@@.*?@@`),
    r("i", String.raw`^[+>].*`),
    r("d", String.raw`^[-<].*`),
    r("k", String.raw`^!.*`),
    r("c", String.raw`^\\ .*`),
  ],
};

export const regex: Grammar = {
  rules: [
    r("s", String.raw`\[(?:\\.|[^\]\\])*\]`, { inside: { rules: [r("e", String.raw`\\.`)] } }),
    r("e", String.raw`\\(?:[dDwWsSbBnrtfv0]|x[\da-fA-F]{2}|u[\da-fA-F]{4}|p\{[^}]*\}|.)`),
    r("f", String.raw`\((?:\?(?:[:=!>]|<[=!]|<\w+>|P<\w+>))?|\)`),
    r("o", String.raw`[*+?]\??|\{\d+(?:,\d*)?\}\??`),
    r("k", String.raw`[\^$|.]`),
  ],
};

// ------------------------------------------------------------------ names

/** Language names and aliases (lower case) to grammars; `null` is plain on purpose. */
export const LANGS: Readonly<Record<string, Grammar | null>> = {
  ahk: autohotkey,
  ahk2: autohotkey,
  autohotkey,
  autohotkey2: autohotkey,
  js: javascript,
  javascript,
  mjs: javascript,
  cjs: javascript,
  jsx: javascript,
  node: javascript,
  ts: typescript,
  typescript,
  tsx: typescript,
  mts: typescript,
  py: python,
  python,
  python3: python,
  rs: rust,
  rust,
  c,
  h: c,
  cpp,
  "c++": cpp,
  cc: cpp,
  cxx: cpp,
  hpp: cpp,
  cs: csharp,
  csharp,
  "c#": csharp,
  go,
  golang: go,
  java,
  kotlin,
  kt: kotlin,
  swift,
  php,
  ruby,
  rb: ruby,
  lua,
  sh: shell,
  bash: shell,
  shell,
  zsh: shell,
  console: shell,
  terminal: shell,
  ps1: powershell,
  powershell,
  pwsh: powershell,
  ps: powershell,
  bat: batch,
  cmd: batch,
  batch,
  sql,
  mysql: sql,
  postgres: sql,
  postgresql: sql,
  sqlite: sql,
  json,
  jsonc: json,
  json5: json,
  jsonl: json,
  yaml,
  yml: yaml,
  toml,
  ini,
  cfg: ini,
  conf: ini,
  properties: ini,
  html,
  htm: html,
  xml: html,
  svg: html,
  xhtml: html,
  vue: html,
  css,
  scss: css,
  less: css,
  md: markdown,
  markdown,
  self: selfscribe,
  selfscribe,
  diff,
  patch: diff,
  regex,
  regexp: regex,
  text: null,
  txt: null,
  plain: null,
  plaintext: null,
};

const NAMES = new Map<Grammar, string>([
  [autohotkey, "AutoHotkey"],
  [javascript, "JavaScript"],
  [typescript, "TypeScript"],
  [python, "Python"],
  [rust, "Rust"],
  [c, "C"],
  [cpp, "C++"],
  [csharp, "C#"],
  [go, "Go"],
  [java, "Java"],
  [kotlin, "Kotlin"],
  [swift, "Swift"],
  [php, "PHP"],
  [ruby, "Ruby"],
  [lua, "Lua"],
  [shell, "Shell"],
  [powershell, "PowerShell"],
  [batch, "Batch"],
  [sql, "SQL"],
  [json, "JSON"],
  [yaml, "YAML"],
  [toml, "TOML"],
  [ini, "INI"],
  [html, "HTML"],
  [css, "CSS"],
  [markdown, "Markdown"],
  [selfscribe, "Selfscribe"],
  [diff, "Diff"],
  [regex, "Regex"],
]);

/** The grammar for a language name (case-insensitive), `null` for plain or unknown. */
export function grammarOf(lang: string): Grammar | null {
  return LANGS[lang.toLowerCase()] ?? null;
}

/** Whether a name is a known language (plain text included). */
export function knownLang(lang: string): boolean {
  return Object.prototype.hasOwnProperty.call(LANGS, lang.toLowerCase());
}

const ALIAS_LABELS: Readonly<Record<string, string>> = {
  xml: "XML",
  svg: "SVG",
  vue: "Vue",
  scss: "SCSS",
  less: "Less",
  jsx: "JSX",
  tsx: "TSX",
  jsonc: "JSONC",
  jsonl: "JSON Lines",
  bash: "Bash",
  zsh: "Zsh",
  console: "Console",
  cmd: "Batch",
  patch: "Patch",
};

/** The display name of a language (`AutoHotkey`), or the name as written. */
export function langLabel(lang: string): string {
  const key = lang.toLowerCase();
  const alias = ALIAS_LABELS[key];
  if (alias) return alias;
  const g = grammarOf(lang);
  if (g) return NAMES.get(g) ?? lang;
  return knownLang(lang) ? "Text" : lang;
}

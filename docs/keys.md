# Keys

One keymap for the Cap. Nemo pane. `core/pane` checks at startup that no tab claims a pane key or a key
twice; `/nemo doctor` reports conflicts.

| Where | Key | Does |
|---|---|---|
| Pane, any tab | `1`–`9` | switch tabs (Tree · Changes · Inventory · Agents · Notes · Guards) |
| A hold | the dialog's own keys | Claude Code's modal dialog with the red details box above it; Cancel is the first option; Esc, an interrupted turn or 10 minutes refuse |
| Changes tab | `r` | preview the revert of the selected entry |
| Band (prompt empty) | `1`–`9` | press the button shown with that digit (`1: Review`); `0` shows or hides the folded rows (`+N`) |

## Tree tab

Derived from data-goblin/claude-code-filetree@ed9ef590ccbe docs/keys.md (MIT). `/tree keys` binds
alt+l / alt+h to move the keyboard to and from the pane (terminal only).

```yaml
j / k:        move down / up; k on the first row selects the root; with entries marked, move only the cursor and keep the marks
h / l:        collapse or go to parent / expand
o, Enter:     open a file or toggle a folder
s:            focus search
i:            search in the folder under the cursor (Backspace on an empty query or × drops it)
z:            jump to a folder: opens on the 10 most recent folders, then ranks zoxide style as you type fragments in order (the last one in the folder name), up/down to pick, Enter re-roots and moves Claude there with /cd where the app has /cd (the Desktop app does not), Esc cancels
c / r:        search: match case / regular expression (Aa / .* in the search row)
q:            search: file contents instead of names (the contents toggle in the search row); j / k pick a match, Enter opens it
a:            auto-collapse: close folders opened for Claude 10 seconds after its last touch; turning it on also closes the ones it opened while off
n / g / m:    sort by name / git changes / value column: desc, asc, off (or click the header)
p:            show or hide the preview or treemap
f / b:        scroll the preview a page
"[ / ]":      previous / next page of a PDF or Word document
d:            diff of the entry under the cursor
t:            open a shell in the folder under the cursor (or the file's folder) in a new tmux or herdr pane
x:            guard or unguard the entry under the cursor (off limits to Claude's edits)
w:            list the files Claude wrote outside the repo this session (shown once there are any)
y / Y:        copy the relative / absolute path of the selected entry, or of every marked entry, one per line
u:            copy the name of the selected entry, or the names of every marked entry
v / V:        mark or unmark the entry under the cursor / clear all marks and keep the entry under the cursor selected; in the Desktop app V arrives as v, so press the "N marked" count in the footer to clear them
shift+j / k:  mark the entry under the cursor, move down / up and mark the next one; shift+down / shift+up do the same
click:        select one entry and clear the marks
double-click: open a file
shift+click:  mark every entry from the anchor (the entry of the last click, ctrl+click, v or move without shift) to the clicked one, in tree order; it replaces the range of the previous shift+click
ctrl+click:   mark or unmark one entry and make it the anchor, without opening it; alt+click on macOS does the same
right-click:  copy the relative path of the entry, or its absolute path when Right-click copies is absolute; shift+right-click copies the other one
"?":          show or hide every key, grouped, over the tree (the Shortcuts button in the Desktop app); j, k, the arrows, f, b, Page Up/Down, Home and End scroll it, and any other key that acts closes it first (? typed in the search field is just a character)
Space:        Quick Look on macOS
```

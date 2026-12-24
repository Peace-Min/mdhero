<script lang="ts">
  import { Bold, Code, Image, Italic, Link, List, ListChecks, ListOrdered, Minus, SquareCode, Strikethrough, Table, TextQuote } from "@lucide/svelte";
  import { t, translate, type MessageKey } from "$lib/i18n";
  import { MOD } from "$lib/utils/platform";
  import type { TextSelection } from "$lib/utils/edit-history";
  import {
    insertCodeBlock,
    insertImage,
    insertLink,
    insertRule,
    insertTable,
    toggleEmphasis,
    toggleHeading,
    toggleList,
    toggleQuote,
    type FormatEdit,
  } from "$lib/utils/markdown-format";

  type Format = (doc: string, selection: TextSelection) => FormatEdit;

  let { onFormat }: { onFormat: (format: Format) => void } = $props();

  interface Button {
    key: MessageKey;
    format: Format;
    icon?: typeof Bold;
    text?: string;
    shortcut?: string;
  }

  const GROUPS: Button[][] = [
    [1, 2, 3].map((level) => ({
      key: `format.heading${level}` as MessageKey,
      text: `H${level}`,
      format: (d: string, s: TextSelection) => toggleHeading(d, s, level),
    })),
    [
      { key: "format.bold", icon: Bold, shortcut: "B", format: (d, s) => toggleEmphasis(d, s, "**") },
      { key: "format.italic", icon: Italic, shortcut: "I", format: (d, s) => toggleEmphasis(d, s, "_") },
      { key: "format.strikethrough", icon: Strikethrough, shortcut: "Shift+X", format: (d, s) => toggleEmphasis(d, s, "~~") },
      { key: "format.inlineCode", icon: Code, format: (d, s) => toggleEmphasis(d, s, "`") },
    ],
    [
      { key: "format.bulletList", icon: List, format: (d, s) => toggleList(d, s, "bullet") },
      { key: "format.numberedList", icon: ListOrdered, format: (d, s) => toggleList(d, s, "numbered") },
      { key: "format.taskList", icon: ListChecks, format: (d, s) => toggleList(d, s, "task") },
      { key: "format.quote", icon: TextQuote, format: toggleQuote },
    ],
    [
      { key: "format.link", icon: Link, shortcut: "K", format: insertLink },
      { key: "format.image", icon: Image, format: insertImage },
      { key: "format.table", icon: Table, format: (d, s) => insertTable(d, s, translate("format.tableHeader")) },
      { key: "format.codeBlock", icon: SquareCode, format: insertCodeBlock },
      { key: "format.rule", icon: Minus, format: insertRule },
    ],
  ];
</script>

<div class="format-toolbar" role="toolbar" aria-label={$t("format.toolbar")}>
  {#each GROUPS as group}
    <div class="format-group">
      {#each group as button (button.key)}
        {@const label = $t(button.key)}
        <!-- mousedown would take the focus, and with it the selection, from the editor. -->
        <button
          type="button"
          class="format-btn"
          title={button.shortcut ? `${label} (${MOD}+${button.shortcut})` : label}
          aria-label={label}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => onFormat(button.format)}
        >
          {#if button.icon}
            {@const Icon = button.icon}
            <Icon size={16} strokeWidth={1.8} />
          {:else}
            {button.text}
          {/if}
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .format-toolbar {
    flex: none;
    align-self: stretch;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    row-gap: 2px;
    padding: 4px 8px;
    background: #f5f5f7;
    border-bottom: 1px solid #e5e5e5;
  }

  :global(html.dark) .format-toolbar {
    background: #1c1c1e;
    border-bottom-color: #2c2c2e;
  }

  .format-group {
    display: flex;
    gap: 2px;
    padding: 0 6px;
  }

  .format-group + .format-group {
    border-left: 1px solid #dcdce0;
  }

  :global(html.dark) .format-group + .format-group {
    border-left-color: #3a3a3c;
  }

  .format-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 28px;
    height: 28px;
    padding: 0 5px;
    border: none;
    border-radius: 6px;
    background: none;
    color: #3a3a3c;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .format-btn:hover {
    background: #e5e5ea;
  }

  :global(html.dark) .format-btn {
    color: #d1d1d6;
  }

  :global(html.dark) .format-btn:hover {
    background: #3a3a3c;
  }

  .format-btn:focus-visible {
    outline: 2px solid #0891B2;
    outline-offset: -2px;
  }
</style>
